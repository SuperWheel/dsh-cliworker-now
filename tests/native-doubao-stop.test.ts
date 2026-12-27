import { Context } from '@deepseek-ai/cordis'
import { LocalSubprocessRuntime } from '@deepseek-ai/dsh-subprocess-local'
import { afterEach, expect, it, vi } from 'vitest'
import { spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import type { SubprocessHandle } from '@deepseek-ai/dsh-subprocess'
import { WorkerRuntime } from '../src/host/runtime.ts'
import { WorkerStorage } from '../src/host/storage.ts'
import { DEFAULT_CONFIG, type ProcessBackend } from '../src/host/process.ts'
import { doubaoProcessGate } from '../src/host/doubao-process-gate.mjs'

// 模拟 CLI 和模型目录。macOS 的指定用例使用 SDK 的实际进程组管理器，其余用例注入进程范围观测。
vi.mock('../src/host/cli-account-binding.ts', () => ({ readCliAccountBinding: async () => 'sim-binding' }))
vi.mock('../src/host/authorized-catalog.ts', () => ({
  ACCOUNT_CHANGED: 'sim binding changed',
  authorizeSelection: async (preference: { model: string }) => ({
    binding: 'sim-binding',
    preference,
    catalog: { models: [{ id: preference.model, defaultEffort: 'high' }] },
  }),
}))
vi.mock('../src/host/adapters.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/host/adapters.ts')>()),
  resolveCliExecutable: async (_cli: string, _backend: unknown, config: typeof DEFAULT_CONFIG) =>
    config.doubaoExecutable!,
}))
afterEach(() => {
  // Each case shuts down its simulated Host and cleans up its processes.
  doubaoProcessGate.recoverCleanup()
  vi.unstubAllEnvs()
})

// The simulated CLI waits for EOF and only publishes init once the SIGINT handler is installed.
const fixture = `#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { appendFileSync, writeFileSync } from 'node:fs'
const args = process.argv.slice(2), scenario = args[args.indexOf('-p') + 1].split('\\n\\n').at(-1)
const emit = frame => process.stdout.write(JSON.stringify(frame) + '\\n')
const session_id = 'sim-stop'
if (args[0] !== '-C' || args[1] !== process.cwd() || args.includes('--effort') ||
    process.env.DOUBAO_CLI_NO_UPDATE_CHECK !== '1' || process.env.HTTPS_PROXY !== 'http://sim-proxy.invalid:80') process.exit(6)
process.stdin.resume()
process.stdin.once('end', () => {
  appendFileSync('sim-launches', JSON.stringify(args) + '\\n')
  if (scenario.startsWith('approval-')) {
    emit({ type: 'system', subtype: 'init', session_id })
    emit({ type: 'result', subtype: 'success', is_error: false, session_id,
      result: { type: 'text', content: '模拟首轮' }, permission_denials: [{tool_name: 'Bash', prompt: '模拟被拒操作'}] })
    return
  }
  const timer = setInterval(() => {}, 60000)
  const owned = scenario === 'confirmed' ? spawn(process.execPath, ['-e', 'setTimeout(()=>{},10000)'], { stdio: 'ignore' }) : undefined
  if (owned) {
    writeFileSync('sim-child', String(owned.pid))
    if (process.platform === 'darwin') {
      // A stand-in for a detached, CLI-managed service. It exits on its own marker.
      const service = spawn(process.execPath, ['-e', \`const fs = require('node:fs')
        const poll = setInterval(() => { if (fs.existsSync('sim-release')) process.exit(0) }, 25)
        setTimeout(() => process.exit(0), 15000)\`], { detached: true, stdio: 'ignore' })
      writeFileSync('sim-service', String(service.pid))
      service.unref()
    }
  }
  process.on('SIGINT', async () => {
    appendFileSync('sim-signals', 'SIGINT\\n')
    if (scenario === 'ignore') return
    if (owned) {
      const ended = new Promise(resolve => owned.once('close', resolve))
      owned.kill()
      await ended
    }
    if (scenario !== 'missing') emit({ type: 'result', subtype: 'error_during_execution',
      session_id, is_error: true, errors: ['Cancelled.'], error: { code: 'cancelled' } })
    process.exitCode = scenario === 'wrong-exit' ? 0 : 130
    clearInterval(timer)
  })
  emit({ type: 'system', subtype: 'init', session_id })
  if (args.includes('--resume')) writeFileSync('sim-retry-ready', '')
})
`

const signalScenarios = ['confirmed', 'missing', 'wrong-exit', 'ignore', 'forced-range', 'unknown-range']
const scenarios = [
  ...(process.platform === 'win32' ? [] : [...signalScenarios, 'approval-retry-forced-range']),
  'approval-wait',
  'approval-forced-range',
  'approval-retry',
]
it.each(scenarios)('settles %s stop only after observing CLI and range outcomes', async (scenario) => {
  vi.stubEnv('HTTPS_PROXY', 'http://sim-proxy.invalid:80')
  const root = resolve('.test-data')
  mkdirSync(root, { recursive: true })
  const project = realpathSync(mkdtempSync(join(root, 'sim-doubao-')))
  const executable = join(project, 'sim-cli.mjs')
  writeFileSync(executable, fixture, { mode: 0o700 })
  const owner =
    ['confirmed', 'approval-wait'].includes(scenario) && process.platform === 'darwin'
      ? new Context()
      : undefined
  if (owner) await owner.plugin(LocalSubprocessRuntime)
  const range: string[] = []
  const backend: ProcessBackend = {
    resolveExecutable: async () => executable,
    spawnTerminal: async () => {
      throw new Error('must not track detached Doubao services')
    },
    spawn(spec) {
      if (owner) {
        const handle = owner.subprocess.spawn(spec)
        return {
          ...handle,
          waitForExit: (signal?: AbortSignal) => {
            range.push('inspect')
            return handle.waitForExit(signal)
          },
        }
      }
      const [program, ...args] = spec.argv
      const bridge = spawn(program!, args, {
        cwd: spec.cwd,
        env: { ...process.env, ...spec.env },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      const done = new Promise<{ exitCode: number | null }>((resolve, reject) => {
        bridge.once('error', reject)
        bridge.once('close', (exitCode) => resolve({ exitCode }))
      })
      const terminate = () => {
        range.push('terminate')
        bridge.kill()
      }
      spec.signal?.addEventListener('abort', terminate, { once: true })
      return {
        stdout: bridge.stdout,
        stderr: bridge.stderr,
        done,
        terminate,
        waitForExit: async (signal?: AbortSignal) => {
          await done
          range.push('inspect')
          if (scenario === 'unknown-range') throw new Error('sim range unavailable')
          return !(scenario.endsWith('forced-range') && signal)
        },
      } as SubprocessHandle
    },
  }
  const runtime = new WorkerRuntime(new WorkerStorage(join(project, 'state')), backend, {
    ...DEFAULT_CONFIG,
    stateDirectory: join(project, 'state'),
    doubaoExecutable: executable,
  })
  const asking = scenario.startsWith('approval-')
  const retry = scenario.startsWith('approval-retry')
  if (asking) {
    runtime.setAccessSnapshot(() => ({ access: 'read-only', label: '询问' }))
    runtime.setApprovalHandler(async (_worker, _request, signal) => {
      if (retry) return { decision: 'allow-once', source: 'user' }
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }))
      return { decision: 'deny', source: 'stopped' }
    })
  }
  try {
    const task = runtime.submit(
      'sim-parent',
      project,
      'sim-stop',
      scenario,
      { cli: 'doubao', model: 'sim-model', effort: 'high' },
      'accept-edits',
    )
    await vi.waitFor(
      () => {
        const w = runtime.get('sim-parent', task.worker.id)
        expect(w.conversationId, w.error).toBe('sim-stop')
        if (retry) expect(existsSync(join(project, 'sim-retry-ready'))).toBe(true)
        else if (asking) expect(w.approvalWaiting).toBe(1)
      },
      // A retry starts the simulated CLI twice, about 4 seconds even on an idle machine.
      { timeout: 15000 },
    )
    const stopped = await runtime.stop('sim-parent', task.worker.id)
    expect(await task.done).toMatchObject({ status: stopped.status })
    expect(range).toContain('inspect')
    if (asking) {
      const calls = readFileSync(join(project, 'sim-launches'), 'utf8').trimEnd().split('\n')
      expect(calls).toHaveLength(retry ? 2 : 1)
      expect(existsSync(join(project, 'sim-signals'))).toBe(retry && process.platform !== 'win32')
      expect(stopped.lastResult).toBe('模拟首轮\n\n被豆包拒绝的操作\n- Bash 模拟被拒操作')
      if (retry && process.platform === 'win32') {
        expect(stopped).toMatchObject({ status: 'failed', error: '停止未经豆包确认' })
      } else if (scenario.endsWith('forced-range')) {
        expect(stopped).toMatchObject({ status: 'failed', error: '停止未经豆包确认' })
        expect(range).toContain('terminate')
      } else {
        expect(stopped).toMatchObject({ status: 'interrupted', interruptionReason: 'user' })
      }
      return
    }
    expect(readFileSync(join(project, 'sim-signals'), 'utf8')).toBe('SIGINT\n')
    if (scenario === 'confirmed') {
      expect(stopped).toMatchObject({ status: 'interrupted', interruptionReason: 'user' })
      expect(stopped.error).toBeUndefined()
      const pid = Number(readFileSync(join(project, 'sim-child'), 'utf8'))
      expect(() => process.kill(pid, 0)).toThrow(/ESRCH/)
      expect(range).not.toContain('terminate')
      if (owner)
        expect(() =>
          process.kill(Number(readFileSync(join(project, 'sim-service'), 'utf8')), 0),
        ).not.toThrow()
    } else {
      expect(stopped.status).toBe('failed')
      expect(stopped.error).toContain('停止未经豆包确认')
      if (scenario === 'forced-range' || scenario === 'unknown-range') expect(range).toContain('terminate')
    }
  } finally {
    await runtime.close()
    await owner?.fiber.dispose()
    if (existsSync(join(project, 'sim-service'))) {
      writeFileSync(join(project, 'sim-release'), '')
      const pid = Number(readFileSync(join(project, 'sim-service'), 'utf8'))
      await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(/ESRCH/))
    }
    rmSync(project, { recursive: true, force: true })
  }
})
