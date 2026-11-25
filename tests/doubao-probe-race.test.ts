import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import type { SubprocessHandle, SubprocessSpawnSpec } from '@deepseek-ai/dsh-subprocess'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { discoverDoubaoCatalog, readDoubaoAccount } from '../src/host/adapters.ts'
import { authorizeSelection } from '../src/host/authorized-catalog.ts'
import { doubaoAppRoot } from '../src/host/doubao-installation.ts'
import { DoubaoProcessGate, type DoubaoServiceObserver } from '../src/host/doubao-process-gate.mjs'
import { DEFAULT_CONFIG, type ProcessBackend } from '../src/host/process.ts'
import { WorkerRuntime } from '../src/host/runtime.ts'
import { WorkerStorage } from '../src/host/storage.ts'

// 模拟进程表、CLI、账号标记和 bridge 输出。没有真正的豆包进程或模型调用。
const simulated = vi.hoisted(() => ({ gate: undefined as DoubaoProcessGate | undefined }))
vi.mock('../src/host/doubao-process-gate.mjs', async (original) => ({
  ...(await original<typeof import('../src/host/doubao-process-gate.mjs')>()),
  doubaoProcessGate: {
    acquire: (...args: Parameters<DoubaoProcessGate['acquire']>) => simulated.gate!.acquire(...args),
  },
}))

const pref = { cli: 'doubao', model: 'sim-model', effort: 'high' } as const
const parent = 'sim-parent'
let project: string
let home: string
let runtime: WorkerRuntime | undefined

beforeEach(() => {
  const root = resolve('.test-data')
  mkdirSync(root, { recursive: true })
  home = realpathSync(mkdtempSync(join(root, 'sim-doubao-probes-')))
  project = join(home, 'project')
  mkdirSync(project)
  vi.stubEnv('HOME', home)
  vi.stubEnv('USERPROFILE', home)
  vi.stubEnv('LOCALAPPDATA', join(home, 'local'))
  vi.stubEnv('XDG_DATA_HOME', join(home, 'data'))
})

afterEach(async () => {
  vi.useRealTimers()
  await runtime?.close()
  runtime = undefined
  rmSync(home, { recursive: true, force: true })
  vi.unstubAllEnvs()
})

function result(stdout = '') {
  return {
    stdout: Readable.from([Buffer.from(stdout)]),
    stderr: Readable.from([]),
    done: Promise.resolve({ exitCode: 0, signal: null }),
    waitForExit: vi.fn(async () => true),
    terminate: vi.fn(),
  } as unknown as SubprocessHandle
}

function pending() {
  const stderr = new PassThrough()
  const stdout = new PassThrough()
  let finish!: (outcome: { exitCode: number; signal: null }) => void
  const done = new Promise<{ exitCode: number; signal: null }>((resolve) => {
    finish = resolve
  })
  const exit = (code: number) => {
    stdout.end()
    stderr.end()
    finish({ exitCode: code, signal: null })
  }
  const terminate = vi.fn(() => exit(1))
  const waitForExit = vi.fn(async () => {
    await done
    return true
  })
  return {
    handle: { stdout, stderr, done, terminate, waitForExit } as unknown as SubprocessHandle,
    stdout,
    exit,
    terminate,
    waitForExit,
  }
}

function fixture({ finishService = true } = {}) {
  const executable = join(project, process.platform === 'win32' ? 'doubao.exe' : 'doubao')
  writeFileSync(executable, '模拟程序入口', { mode: 0o700 })
  const marker = join(dirname(doubaoAppRoot()), 'doubao-cli-pc-login', 'generation')
  mkdirSync(dirname(marker), { recursive: true })
  writeFileSync(marker, '模拟标记')
  const config = { ...DEFAULT_CONFIG, stateDirectory: join(project, 'state'), doubaoExecutable: executable }
  const services = new Set(['42 Tue Nov 24 00:00:00 2026'])
  const previousService = '43 Tue Nov 24 00:00:01 2026'
  const observe = vi.fn<DoubaoServiceObserver>(async () => {
    const snapshot = new Set(services)
    if (finishService) services.delete(previousService)
    return snapshot
  })
  simulated.gate = new DoubaoProcessGate(observe)
  let model: string = pref.model
  const spawn = vi.fn((spec: SubprocessSpawnSpec) => {
    if (spec.argv[1] === '--version') return result('doubao 2.37.2')
    services.add(previousService)
    if (spec.argv[1] === 'auth') return result('模拟登录输出')
    if (spec.argv[1] === 'model')
      return result(
        JSON.stringify({
          type: 'result',
          subtype: 'success',
          is_error: false,
          result: {
            type: 'model_list',
            models: [
              { id: model, name: '模拟模型', efforts: ['high'], default_effort: 'high', is_default: true },
            ],
          },
        }),
      )
    return result(
      [
        { type: 'session', id: 'sim-session' },
        { type: 'result', status: 'SUCCESS', response: '模拟结果' },
      ]
        .map((frame) => JSON.stringify(frame) + '\n')
        .join(''),
    )
  })
  const backend: ProcessBackend = { spawn, resolveExecutable: async () => executable }
  return {
    config,
    executable,
    marker,
    backend,
    spawn,
    services,
    previousService,
    observe,
    setModel: (id: string) => {
      model = id
    },
  }
}

it('模拟并发探测依序启动并等待上一个已脱离前端的服务', async () => {
  const f = fixture({ finishService: false })
  const first = pending()
  f.spawn.mockImplementationOnce(() => {
    f.services.add(f.previousService)
    return first.handle
  })
  const signal = new AbortController().signal
  const account = readDoubaoAccount(f.backend, f.config, f.executable, project, signal)
  await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledTimes(1))
  const catalog = discoverDoubaoCatalog(f.backend, f.config, f.executable, project, signal)
  await vi.waitFor(() => expect(f.observe).toHaveBeenCalledTimes(1))
  expect(f.spawn).toHaveBeenCalledTimes(1)
  first.exit(0)
  await expect(account).resolves.toMatchObject({ state: 'authenticated' })
  await vi.waitFor(() => expect(f.observe.mock.calls.length).toBeGreaterThanOrEqual(3))
  expect(f.spawn).toHaveBeenCalledTimes(1)
  f.services.delete(f.previousService)
  // An unrelated preexisting service and a recycled PID are not this invocation.
  f.services.add('43 Tue Nov 24 00:00:02 2026')
  await expect(catalog).resolves.toMatchObject({ cli: 'doubao' })
  expect(f.spawn.mock.calls.map(([spec]) => spec.argv[1])).toEqual(['auth', 'model'])
})

it.each([
  ['登录检查', readDoubaoAccount, 10_000],
  ['模型目录', discoverDoubaoCatalog, 15_000],
] as const)('模拟%s无输出超时仅重试一次并报告阶段', async (stage, query, timeout) => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const f = fixture()
  const attempts = [pending(), pending()]
  f.spawn.mockImplementation(() => {
    f.services.add(f.previousService)
    return attempts[f.spawn.mock.calls.length - 1]!.handle
  })
  const probe = query(f.backend, f.config, f.executable, project, new AbortController().signal)
  const failure = expect(probe).rejects.toThrow(`豆包 CLI ${stage}超时`)
  await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledTimes(1))
  await vi.advanceTimersByTimeAsync(timeout)
  await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledTimes(2))
  await vi.advanceTimersByTimeAsync(timeout)
  await failure
  for (const attempt of attempts) {
    expect(attempt.terminate).toHaveBeenCalledTimes(1)
    expect(attempt.waitForExit).toHaveBeenCalledTimes(1)
  }
  expect(f.spawn).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it.each(['已收到输出', '调用方已取消'])('模拟%s时探测超时不重试', async (mode) => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const f = fixture()
  const first = pending()
  f.spawn.mockReturnValue(first.handle)
  const controller = new AbortController()
  const query = readDoubaoAccount(f.backend, f.config, f.executable, project, controller.signal)
  const abort = new Error('模拟调用方取消')
  const failure =
    mode === '调用方已取消'
      ? expect(query).rejects.toBe(abort)
      : expect(query).rejects.toThrow('豆包 CLI 登录检查超时')
  await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledTimes(1))
  if (mode === '调用方已取消') controller.abort(abort)
  else first.handle.stdout!.push(Buffer.from('模拟输出'))
  await vi.advanceTimersByTimeAsync(10_000)
  await failure
  expect(f.spawn).toHaveBeenCalledTimes(1)
  expect(first.waitForExit).toHaveBeenCalledTimes(1)
  expect(vi.getTimerCount()).toBe(0)
})

it('模拟等待上一个服务时可取消，取消后下一次探测仍须等待', async () => {
  const f = fixture({ finishService: false })
  const controller = new AbortController()
  await readDoubaoAccount(f.backend, f.config, f.executable, project, controller.signal)
  const catalog = discoverDoubaoCatalog(f.backend, f.config, f.executable, project, controller.signal)
  await vi.waitFor(() => expect(f.observe.mock.calls.length).toBeGreaterThanOrEqual(3))
  const abort = new Error('模拟取消等待')
  controller.abort(abort)
  await expect(catalog).rejects.toBe(abort)
  const later = discoverDoubaoCatalog(
    f.backend,
    f.config,
    f.executable,
    project,
    new AbortController().signal,
  )
  await vi.waitFor(() => expect(f.observe.mock.calls.length).toBeGreaterThanOrEqual(4))
  expect(f.spawn).toHaveBeenCalledTimes(1)
  f.services.delete(f.previousService)
  await expect(later).resolves.toMatchObject({ cli: 'doubao' })
})

it('模拟已识别的服务超过等待上限时记录诊断并继续探测', async () => {
  const f = fixture({ finishService: false })
  const signal = new AbortController().signal
  await readDoubaoAccount(f.backend, f.config, f.executable, project, signal)
  const catalog = discoverDoubaoCatalog(f.backend, f.config, f.executable, project, signal)
  await vi.waitFor(() => expect(f.observe.mock.calls.length).toBeGreaterThanOrEqual(3))
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5_001)
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    await expect(catalog).resolves.toMatchObject({ cli: 'doubao' })
    expect(f.spawn).toHaveBeenCalledTimes(2)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('后台服务退出未经确认，继续启动'))
  } finally {
    clock.mockRestore()
    warn.mockRestore()
  }
})

it('模拟探测在调用方未取消时也有独立的启动门控等待上限', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const f = fixture()
  const signal = new AbortController().signal
  const lease = await simulated.gate!.acquire(f.executable, signal)
  try {
    const catalog = discoverDoubaoCatalog(f.backend, f.config, f.executable, project, signal)
    const failure = expect(catalog).rejects.toThrow('豆包 CLI 模型目录前等待启动超时')
    await vi.advanceTimersByTimeAsync(6_500)
    await failure
    expect(f.spawn).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    await lease.finish({ launched: false })
  }
  await expect(
    discoverDoubaoCatalog(f.backend, f.config, f.executable, project, signal),
  ).resolves.toMatchObject({
    cli: 'doubao',
  })
})

it('模拟多个 Worker 退出后逐个结清服务，仍在运行的 Worker 不参与等待', async () => {
  const live = new Set(['sim-one', 'sim-two', 'sim-active'])
  const observe = vi.fn<DoubaoServiceObserver>(async (_exe, scope) =>
    scope?.request ? new Set([scope.request]) : new Set(live),
  )
  const gate = new DoubaoProcessGate(observe)
  const signal = new AbortController().signal
  const leases = []
  for (const request of live) {
    const lease = await gate.acquire('sim-doubao', signal)
    await lease.started(request)
    leases.push(lease)
  }
  await leases[0]!.finish()
  await leases[1]!.finish()
  let entered = false
  const queued = gate.acquire('sim-doubao', signal).then((lease) => {
    entered = true
    return lease
  })
  await vi.waitFor(() => expect(observe.mock.calls.length).toBeGreaterThanOrEqual(8))
  const observed = observe.mock.calls.length
  live.delete('sim-two')
  await vi.waitFor(() => expect(observe.mock.calls.length).toBeGreaterThan(observed))
  expect(entered).toBe(false)
  live.delete('sim-one')
  const probe = await queued
  expect(live.has('sim-active')).toBe(true)
  await probe.finish({ launched: false })
  await leases[2]!.finish()
})

it('模拟进程表不可用时在版本探测后使用可取消的兜底等待', async () => {
  const observe = vi.fn<DoubaoServiceObserver>(async () => undefined)
  const gate = new DoubaoProcessGate(observe)
  const controller = new AbortController()
  const lease = await gate.acquire('sim-doubao', controller.signal, false)
  await lease.finish()
  const acquisition = gate.acquire('sim-doubao', controller.signal)
  const reason = new Error('模拟取消兜底等待')
  const failure = expect(acquisition).rejects.toBe(reason)
  await Promise.resolve()
  expect(observe).toHaveBeenCalledTimes(2)
  controller.abort(reason)
  await failure
  expect(observe).toHaveBeenCalledTimes(2)
})

it.each(['首段输出', '启动时间上限'])('模拟 Worker 在%s后允许探测和其他目录的 Worker 并行', async (ready) => {
  const f = fixture()
  if (ready === '启动时间上限') vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const native: Array<ReturnType<typeof pending>> = []
  const owned = new Map<string, string>()
  const secondProject = join(home, 'another-project')
  mkdirSync(secondProject)
  const normalSpawn = f.spawn.getMockImplementation()!
  f.spawn.mockImplementation((spec) => {
    if (!spec.argv.some((arg) => arg.endsWith('/native-bridge.mjs'))) return normalSpawn(spec)
    const task = pending()
    native.push(task)
    const id = `sim-session-${native.length}`
    const service = `${60 + native.length} Tue Nov 24 00:00:00 2026`
    owned.set(spec.argv.at(-1)!, service)
    f.services.add(service)
    if (ready === '首段输出') task.stdout.write(JSON.stringify({ type: 'session', id }) + '\n')
    return task.handle
  })
  f.observe.mockImplementation(async (_executable, scope) => {
    const ownedService = scope?.request && owned.get(scope.request)
    const services = new Set(scope?.request ? (ownedService ? [ownedService] : []) : f.services)
    f.services.delete(f.previousService)
    return services
  })
  runtime = new WorkerRuntime(new WorkerStorage(f.config.stateDirectory), f.backend, f.config)
  const first = runtime.submit(parent, project, '模拟一', '模拟首轮', pref, 'accept-edits')
  try {
    await vi.waitFor(() => expect(native).toHaveLength(1))
    const probe = discoverDoubaoCatalog(
      f.backend,
      f.config,
      f.executable,
      project,
      new AbortController().signal,
    )
    const second = runtime.submit(parent, secondProject, '模拟二', '模拟并行', pref, 'accept-edits')
    if (ready === '启动时间上限') {
      await vi.advanceTimersByTimeAsync(2_900)
      expect(native).toHaveLength(1)
      expect(f.spawn.mock.calls.filter(([spec]) => spec.argv[1] === 'model')).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(100)
    }
    await expect(probe).resolves.toMatchObject({ cli: 'doubao' })
    await vi.waitFor(() => expect(native).toHaveLength(2))
    expect(runtime.get(parent, first.worker.id).status).toBe('running')
    expect(runtime.get(parent, second.worker.id).status).toBe('running')
  } finally {
    for (const task of native) task.exit(0)
  }
})

it.each(['相同账号', '账号变更', '受理已过期'])(
  '模拟同一 Worker 续聊复用受理时的目录：%s',
  async (condition) => {
    const f = fixture()
    runtime = new WorkerRuntime(new WorkerStorage(f.config.stateDirectory), f.backend, f.config)
    const first = await runtime.submit(parent, project, '模拟', '模拟首轮', pref, 'accept-edits').done
    expect(first.status, first.error).toBe('completed')
    f.spawn.mockClear()
    const admission = await authorizeSelection(
      pref,
      f.backend,
      f.config,
      project,
      new AbortController().signal,
    )
    if (condition === '账号变更') {
      renameSync(f.marker, f.marker + '.old')
      writeFileSync(f.marker, '模拟新标记')
      f.setModel('different-model')
    }
    if (condition === '受理已过期') admission.doubao!.expiresAt = Date.now() - 1
    const followup = await runtime.submit(
      parent,
      project,
      '模拟',
      '模拟续聊',
      pref,
      'accept-edits',
      first.id,
      undefined,
      admission.binding,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      admission,
    ).done
    const authCount = f.spawn.mock.calls.filter(([spec]) => spec.argv[1] === 'auth').length
    const catalogCount = f.spawn.mock.calls.filter(([spec]) => spec.argv[1] === 'model').length
    expect([authCount, catalogCount]).toEqual(condition === '相同账号' ? [1, 1] : [2, 2])
    if (condition === '账号变更') {
      expect(followup.status).toBe('failed')
      expect(followup.error).toMatch(/模型/)
      expect(
        f.spawn.mock.calls.some(([spec]) => spec.argv.some((arg) => arg.endsWith('/native-bridge.mjs'))),
      ).toBe(false)
    } else {
      expect(followup.status, followup.error).toBe('completed')
      expect(followup.conversationId).toBe(first.conversationId)
    }
  },
)
