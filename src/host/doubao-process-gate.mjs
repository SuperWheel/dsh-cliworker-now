import { execFile } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

const SERVICE_EXIT_MS = 5_000
const SETTLE_MS = 2_000
const POLL_MS = 100

/**
 * Follow the Worker bridge's ancestry during startup. A probe can finish after
 * its helper reparents, so compare identities around the probe's lifetime.
 * Only keep service identities. Never signal a shared service or retain its argv.
 */
export async function observeDoubaoServices(executable, { request, exiting } = {}) {
  if (process.platform !== 'darwin' && process.platform !== 'linux') return
  const paths = [executable]
  try {
    const target = realpathSync(executable)
    if (target !== executable) paths.push(target)
  } catch {
    // ps may still show the original argv after an installation has moved.
  }
  return new Promise((resolve) => {
    execFile(
      '/bin/ps',
      ['-xww', '-o', 'pid=,ppid=,stat=,lstart=,command='],
      {
        env: { ...process.env, LC_ALL: 'C' },
        timeout: 500,
        killSignal: 'SIGKILL',
        maxBuffer: 4 * 1024 * 1024,
      },
      (error, stdout) => {
        if (error || !stdout.trim()) return resolve(undefined)
        const rows = new Map()
        for (const line of stdout.split('\n')) {
          const row = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\S+\s+\S+\s+\d+\s+\d\d:\d\d:\d\d\s+\d{4})\s+(.*)$/.exec(
            line,
          )
          if (row && !row[3].startsWith('Z'))
            rows.set(row[1], { parent: row[2], start: row[4], command: row[5] })
        }
        const services = new Set()
        for (const [pid, { parent, start, command }] of rows) {
          if (
            !paths.some(
              (path) => command === `${path} --type=service` || command.startsWith(`${path} --type=service `),
            )
          )
            continue
          const frontend = rows.get(parent)
          if (exiting && paths.some((path) => frontend?.command.startsWith(`${path} `))) continue
          if (request) {
            const bridge = rows.get(frontend?.parent)
            if (!bridge?.command.endsWith(`/native-bridge.mjs ${request}`)) continue
          }
          services.add(`${pid} ${start}`)
        }
        resolve(services)
      },
    )
  }).catch(() => undefined)
}

/** Probes are exclusive. Workers hold the same gate only while starting. */
export class DoubaoProcessGate {
  #busy = false
  #waiters = new Set()
  #exiting = new Set()
  #running = new Set()
  #cleanupUnconfirmed = false

  constructor(observe = observeDoubaoServices) {
    this.observe = observe
  }

  recoverCleanup() {
    this.#cleanupUnconfirmed = false
  }

  #unlock() {
    this.#busy = false
    for (const wake of this.#waiters) wake()
  }

  async #settle(exit, signal, deadline = exit.finishedAt + SERVICE_EXIT_MS) {
    if (exit.services.size) {
      for (;;) {
        signal?.throwIfAborted()
        const live = await this.observe(exit.executable)
        signal?.throwIfAborted()
        if (!live) break
        if (![...exit.services].some((service) => live.has(service))) return true
        if (Date.now() >= Math.min(deadline, exit.finishedAt + SERVICE_EXIT_MS)) return false
        await sleep(POLL_MS, undefined, { signal })
      }
    }
    const remaining = Math.min(deadline, exit.finishedAt + SETTLE_MS) - Date.now()
    if (remaining > 0) await sleep(remaining, undefined, { signal })
    return !exit.services.size
  }

  async acquire(executable, signal, mayStartService = true) {
    signal.throwIfAborted()
    while (this.#busy) {
      await new Promise((resolve, reject) => {
        const cleanup = () => {
          this.#waiters.delete(wake)
          signal.removeEventListener('abort', abort)
        }
        const wake = () => {
          cleanup()
          resolve()
        }
        const abort = () => {
          cleanup()
          reject(signal.reason)
        }
        this.#waiters.add(wake)
        signal.addEventListener('abort', abort, { once: true })
      })
      signal.throwIfAborted()
    }
    this.#busy = true
    let before
    try {
      const deadline = Date.now() + SERVICE_EXIT_MS
      do {
        await Promise.all(
          [...this.#exiting].map(async (exit) => {
            if (!(await this.#settle(exit, signal, deadline)) && this.#exiting.has(exit))
              console.warn('[CLI Worker / 豆包] 后台服务退出未经确认，继续启动')
            this.#exiting.delete(exit)
          }),
        )
        signal.throwIfAborted()
        before = await this.observe(executable)
        signal.throwIfAborted()
      } while (this.#exiting.size && Date.now() < deadline)
      if (this.#cleanupUnconfirmed) throw new Error('豆包 CLI 进程清理尚未确认，请先解除暂停')
    } catch (error) {
      this.#unlock()
      signal.throwIfAborted()
      throw error
    }
    let startup
    let running
    return {
      started: (request) =>
        (startup ??= (async () => {
          try {
            running = await this.observe(executable, { request })
            if (running) this.#running.add(running)
          } finally {
            this.#unlock()
          }
        })()),
      finish: async ({ launched = true, confirmExit = false, cleanupUnconfirmed = false } = {}) => {
        if (cleanupUnconfirmed) this.#cleanupUnconfirmed = true
        let exit
        const finishedAt = Date.now()
        try {
          if (startup) {
            await startup
            this.#running.delete(running)
          }
          if (!launched) return
          const after = startup ? undefined : await this.observe(executable, { exiting: true })
          const services =
            running ??
            new Set(
              before && after
                ? [...after].filter(
                    (service) =>
                      !before.has(service) && ![...this.#running].some((active) => active.has(service)),
                  )
                : [],
            )
          if (services.size || mayStartService || !before || !(startup ? running : after)) {
            exit = { executable, services, finishedAt }
            this.#exiting.add(exit)
          }
        } finally {
          if (!startup) this.#unlock()
        }
        if (confirmExit && exit?.services.size) {
          if (!(await this.#settle(exit))) throw new Error('豆包 CLI 后台服务退出未经确认')
          this.#exiting.delete(exit)
        }
      },
    }
  }
}

export const doubaoProcessGate = new DoubaoProcessGate()
