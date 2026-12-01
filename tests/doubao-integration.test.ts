import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import {
  classifyDoubaoAccount,
  doubaoPermissionArguments,
  readDoubaoAccount,
  resolveCliExecutable,
} from '../src/host/adapters.ts'
import { authorizedCatalog } from '../src/host/authorized-catalog.ts'
import { readCliAccountBinding } from '../src/host/cli-account-binding.ts'
import { CliExecutablePathStore } from '../src/host/cli-executable-paths.ts'
import { identifyInstallation } from '../src/host/cli-management/identity.ts'
import { operationArgv, planCliOperation, sameInstallation } from '../src/host/cli-management/planner.ts'
import { currentVersion } from '../src/host/cli-management/versions.ts'
import { parseDoubaoCatalog } from '../src/host/doubao-catalog.ts'
import { DOUBAO_PACKAGE, doubaoAppRoot, doubaoCurrentEntry } from '../src/host/doubao-installation.ts'
import { transportFor, usesNativeBridge } from '../src/host/native-worker.ts'
import { DEFAULT_CONFIG, type ProcessBackend } from '../src/host/process.ts'
import { resolveCliName } from '../src/host/routing.ts'
import { windowsCliCandidates } from '../src/host/windows-cli-installation.ts'
import { GUIDED_ACCOUNT_CLIS, SINGLE_ACCOUNT_CLIS } from '../src/shared/account-links.ts'
import { bridgedFeatureSupport } from '../src/shared/conversation-features.ts'
import { supportsNativeSteering } from '../src/shared/running-message.ts'
import { CLI_LABELS, CLI_SHORT_NAMES } from '../src/shared/types.ts'
import { cliLevelOptions, runsUnderViewOnly } from '../src/shared/worker-permissions.ts'

// 模拟文件、进程流和目录。这些安装、账号及目录用例没有共享服务；竞态另有模拟用例。
vi.mock('../src/host/doubao-process-gate.mjs', async (original) => {
  const actual = await original<typeof import('../src/host/doubao-process-gate.mjs')>()
  const gate = new actual.DoubaoProcessGate(async () => new Set())
  return {
    ...actual,
    doubaoProcessGate: {
      acquire: (executable: string, signal: AbortSignal) => gate.acquire(executable, signal, false),
    },
  }
})
let root: string
const signal = () => new AbortController().signal
const file = (path: string, contents: string) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, contents, { mode: 0o700 })
  return path
}
const child = (stdout = '', stderr = '', exitCode = 0) => ({
  stdout: Readable.from([Buffer.from(stdout)]),
  stderr: Readable.from([Buffer.from(stderr)]),
  done: Promise.resolve({ exitCode, signal: null }),
  waitForExit: vi.fn(async () => true),
  terminate: vi.fn(),
})
const result = (models: unknown) =>
  JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: { type: 'model_list', models },
  })
const defaultModel = {
  id: 'simulated-auto',
  name: 'Simulated Auto',
  efforts: ['low', 'high'],
  default_effort: 'high',
  is_default: true,
}
const accountMarker = () => join(dirname(doubaoAppRoot()), 'doubao-cli-pc-login', 'generation')

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'cwn-doubao-simulated-')))
  vi.stubEnv('HOME', root)
  vi.stubEnv('USERPROFILE', root)
  vi.stubEnv('APPDATA', join(root, 'roaming'))
  vi.stubEnv('LOCALAPPDATA', join(root, 'local'))
  vi.stubEnv('XDG_DATA_HOME', join(root, 'data'))
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

function fixture(stdout = 'doubao 2.37.2\n') {
  const config = { ...DEFAULT_CONFIG, stateDirectory: join(root, 'state') }
  const executable = file(join(root, process.platform === 'win32' ? 'doubao.exe' : 'doubao'), 'SIMULATED')
  const resolveExecutable = vi.fn(async (path: string) => (path === 'doubao' ? executable : path))
  const spawn = vi.fn(() => child(stdout))
  const backend = { resolveExecutable, spawn } as unknown as ProcessBackend
  return { config, executable, resolveExecutable, spawn, backend }
}

describe('Doubao registration and native permissions (simulated)', () => {
  it.each(['豆包', '豆包 cli', 'doubao', 'doubao cli', 'doubao-cli'])('routes %s to Doubao', (alias) => {
    expect(resolveCliName(alias)).toMatchObject({ status: 'resolved', cli: 'doubao' })
  })

  it('maps all three levels and refuses plan, inherited read-only, fork and steering', () => {
    expect(CLI_LABELS.doubao).toBe('豆包 CLI')
    expect(CLI_SHORT_NAMES.doubao).toBe('doubao')
    expect(SINGLE_ACCOUNT_CLIS.has('doubao')).toBe(true)
    expect(GUIDED_ACCOUNT_CLIS.has('doubao')).toBe(false)
    expect(cliLevelOptions('doubao').map(({ value, name }) => [value, name])).toEqual([
      ['ask', '询问'],
      ['auto', '自动审批'],
      ['full', '完全权限'],
    ])
    for (const platform of ['darwin', 'linux', 'win32'] as const)
      expect(doubaoPermissionArguments('accept-edits', 'read-only', platform)).toEqual([
        '--permission-mode',
        platform === 'win32' ? 'ask_risky' : 'ask_always',
      ])
    expect(doubaoPermissionArguments('accept-edits', 'workspace-write')).toEqual([
      '--permission-mode',
      'always_allow',
    ])
    expect(doubaoPermissionArguments('accept-edits', 'danger-full-access')).toEqual([
      '--dangerously-bypass-approvals-and-sandbox',
    ])
    expect(() => doubaoPermissionArguments('plan', 'danger-full-access')).toThrow('不支持规划模式')
    expect(runsUnderViewOnly('doubao')).toBe(false)
    expect(transportFor('doubao')).toBe('doubao-stream-v1')
    const worker = { preference: { cli: 'doubao', model: 'simulated', effort: 'default' } } as const
    expect(bridgedFeatureSupport({ ...worker, transport: 'doubao-stream-v1' })).toMatchObject({
      plan: { supported: false },
      fork: { supported: false },
      forkEarlier: { supported: false },
    })
    expect(supportsNativeSteering('doubao')).toBe(false)
    expect(usesNativeBridge({ ...worker, transport: 'doubao-stream-v1' })).toBe(true)
    for (const transport of [undefined, 'legacy', 'doubao-text-v1'])
      expect(() => usesNativeBridge({ ...worker, transport })).toThrow('需要原生通信协议')
  })
})

function npmLauncher(name = DOUBAO_PACKAGE) {
  const prefix = join(root, 'npm-prefix')
  const pkg = join(prefix, ...(process.platform === 'win32' ? [] : ['lib']), 'node_modules', name)
  const script = file(join(pkg, 'scripts', 'run.cjs'), '#!/usr/bin/env node\n// SIMULATED launcher')
  file(
    join(pkg, 'package.json'),
    JSON.stringify({ name, version: '2.37.2', bin: { doubao: 'scripts/run.cjs' } }),
  )
  const launcher = join(
    prefix,
    ...(process.platform === 'win32' ? [] : ['bin']),
    process.platform === 'win32' ? 'doubao.cmd' : 'doubao',
  )
  if (process.platform === 'win32')
    file(launcher, '@node "%~dp0\\node_modules\\' + name.replaceAll('/', '\\') + '\\scripts\\run.cjs" %*\r\n')
  else {
    mkdirSync(dirname(launcher), { recursive: true })
    symlinkSync(script, launcher)
  }
  return { prefix, pkg, launcher }
}

it('normalizes the official npm launcher and updates its existing npm prefix (simulated)', async () => {
  const f = fixture(),
    npm = npmLauncher()
  const native = file(doubaoCurrentEntry(), 'SIMULATED native executable')
  f.resolveExecutable.mockImplementation(async (path) => (path === 'doubao' ? npm.launcher : path))
  const config = { ...f.config, doubaoExecutable: npm.launcher }
  expect(await resolveCliExecutable('doubao', f.backend, config, signal())).toBe(native)
  expect(f.spawn).toHaveBeenCalledWith(
    expect.objectContaining({
      argv: [native, '--version'],
      env: expect.objectContaining({ DOUBAO_CLI_NO_UPDATE_CHECK: '1' }),
    }),
  )
  const identity = (await identifyInstallation('doubao', f.backend, config, signal()))!
  // classifyInstallation reports npm prefixes with forward slashes on every platform.
  const prefix = npm.prefix.replace(/\\/g, '/')
  expect(identity).toMatchObject({
    source: 'npm',
    executable: npm.launcher,
    prefix,
    packageRoot: npm.pkg,
    updateRoot: doubaoAppRoot(),
  })
  await expect(currentVersion('doubao', identity, f.backend, config, signal())).resolves.toBe('2.37.2')
  const artifact = join(root, 'simulated-update.tgz')
  const plan = planCliOperation(
    'doubao',
    'update',
    identity,
    '2.37.2',
    '2.38.0',
    'https://registry.npmjs.org/',
  )
  const argv = await operationArgv(plan, f.backend, artifact, process.platform, ['node', 'npm-cli.js'])
  expect(argv).toEqual([
    'node',
    'npm-cli.js',
    'install',
    '--global',
    '--prefix',
    prefix,
    artifact,
    '--registry',
    'https://registry.npmjs.org/',
    '--prefer-offline',
    '--include=optional',
  ])
  expect(sameInstallation(identity, { ...identity, manifestVersion: '2.38.0' }, 'doubao')).toBe(true)
  expect(sameInstallation(identity, { ...identity, updateRoot: join(root, 'other-app') }, 'doubao')).toBe(
    false,
  )
  expect(sameInstallation(identity, { ...identity, prefix: join(root, 'other-npm') }, 'doubao')).toBe(false)
})

it('resolves a manual entry ahead of deployment and automatic discovery (simulated)', async () => {
  const f = fixture(),
    manual = file(join(root, 'manual'), 'SIMULATED')
  const store = new CliExecutablePathStore(f.config.stateDirectory!)
  const config = { ...f.config, doubaoExecutable: f.executable, cliExecutablePaths: store }
  store.setManual('doubao', manual)
  await expect(resolveCliExecutable('doubao', f.backend, config, signal())).resolves.toBe(manual)
  store.reset('doubao')
  await expect(resolveCliExecutable('doubao', f.backend, config, signal())).resolves.toBe(f.executable)
  expect(f.resolveExecutable.mock.calls).toEqual([[manual], [f.executable]])
})

it('rejects the community package before launching a version probe (simulated)', async () => {
  const f = fixture(),
    npm = npmLauncher('doubao-cli')
  await expect(
    resolveCliExecutable('doubao', f.backend, { ...f.config, doubaoExecutable: npm.launcher }, signal()),
  ).rejects.toThrow('不是官方豆包 CLI')
  expect(f.spawn).not.toHaveBeenCalled()
})

it.each([
  ['doubao 2.31.3\n', '请更新到 2.37.2'],
  ['Doubao CLI 2.37.2', '不是官方豆包 CLI'],
  ['doubao 2.37.2\nextra', '不是官方豆包 CLI'],
])('rejects unsupported version output %j (simulated)', async (output, message) => {
  const f = fixture(output)
  await expect(
    resolveCliExecutable('doubao', f.backend, { ...f.config, doubaoExecutable: f.executable }, signal()),
  ).rejects.toThrow(message)
})

it('declares the Windows local runtime and npm shim hints (simulated)', () => {
  expect(windowsCliCandidates('doubao', { home: root })).toEqual(
    expect.arrayContaining([
      join(process.env.APPDATA!, 'npm', 'doubao.cmd'),
      join(process.env.LOCALAPPDATA!, 'doubao_cli', 'app', 'current', 'doubao.exe'),
    ]),
  )
})

it.each([
  [0, 'login_required: simulated ineligible', 'authenticated', '已登录'],
  [
    4,
    '[cli-chat] simulated diagnostic\nlogin_required: simulated ineligible',
    'unconfigured',
    'simulated ineligible',
  ],
  [5, 'conflict: simulated', 'unknown', '正在切换账号'],
  [2, 'simulated unrecognized failure', 'unknown', '登录状态未知'],
] as const)(
  'classifies exit %s and only known stderr prefixes (simulated)',
  (code, stderr, state, summary) => {
    expect(classifyDoubaoAccount(code, stderr)).toMatchObject({
      state,
      summary: expect.stringContaining(summary),
    })
  },
)

it('drains successful auth stdout without projecting it and closes stdin (simulated)', async () => {
  const f = fixture()
  f.spawn.mockReturnValue(child('SIMULATED status payload', 'SIMULATED successful diagnostic'))
  expect(await readDoubaoAccount(f.backend, f.config, f.executable, root, signal())).toEqual({
    state: 'authenticated',
    summary: '已登录',
    verification: 'cli',
  })
  expect(f.spawn).toHaveBeenCalledWith(
    expect.objectContaining({
      argv: [f.executable, 'auth', 'status', '--verify'],
      stdio: { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
      env: expect.objectContaining({ DOUBAO_CLI_NO_UPDATE_CHECK: '1' }),
    }),
  )
})

it('terminates a cancelled auth probe and waits for its process range (simulated)', async () => {
  const f = fixture()
  const stdout = new PassThrough(),
    stderr = new PassThrough()
  const controller = new AbortController()
  let finish!: (outcome: { exitCode: number; signal: null }) => void
  const done = new Promise<{ exitCode: number; signal: null }>((resolve) => {
    finish = resolve
  })
  const terminate = vi.fn(() => {
    stdout.end()
    stderr.end()
    finish({ exitCode: 1, signal: null })
  })
  let exit!: (confirmed: boolean) => void
  const waitForExit = vi.fn(
    () =>
      new Promise<boolean>((resolve) => {
        exit = resolve
      }),
  )
  f.spawn.mockReturnValue({ stdout, stderr, done, terminate, waitForExit })
  const query = readDoubaoAccount(f.backend, f.config, f.executable, root, controller.signal)
  const failure = expect(query).rejects.toMatchObject({ name: 'AbortError' })
  await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledTimes(1))
  controller.abort()
  await vi.waitFor(() => expect(waitForExit).toHaveBeenCalledTimes(1))
  expect(terminate).toHaveBeenCalledTimes(1)
  exit(true)
  await failure
})

it('projects the catalog envelope, exact IDs and model-specific defaults (simulated)', () => {
  const second = {
    id: 'simulated-model-20261124',
    name: 'Simulated model',
    efforts: ['max', 'medium'],
    default_effort: 'medium',
    is_default: false,
  }
  expect(parseDoubaoCatalog(result([second, defaultModel]))).toEqual([
    {
      id: 'simulated-auto',
      label: 'Simulated Auto',
      efforts: ['default', 'low', 'high'],
      defaultEffort: 'high',
      isDefault: true,
    },
    {
      id: second.id,
      label: second.name,
      efforts: ['default', 'medium', 'max'],
      defaultEffort: 'medium',
      isDefault: false,
    },
  ])
  expect(() => parseDoubaoCatalog('simulation')).toThrow('无法识别')
  expect(() => parseDoubaoCatalog(result([{ ...defaultModel, default_effort: 'max' }]))).toThrow('无法识别')
})

it('binds the catalog to generation metadata and drops it if the marker changes (simulated)', async () => {
  const f = fixture()
  const config = { ...f.config, doubaoExecutable: f.executable }
  const marker = file(accountMarker(), 'SIMULATED marker')
  chmodSync(marker, 0o200)
  const binding = await readCliAccountBinding('doubao', f.backend, config, root, signal())
  expect(binding).toMatch(/^cli-account-v1:[a-f0-9]{64}$/)
  f.spawn
    .mockReturnValueOnce(child('doubao 2.37.2'))
    .mockReturnValueOnce(child())
    .mockReturnValueOnce(child(result([defaultModel])))
  expect(await authorizedCatalog('doubao', f.backend, config, root, signal())).toMatchObject({
    binding,
    catalog: { models: [{ id: defaultModel.id }] },
  })
  f.spawn
    .mockReturnValueOnce(child('doubao 2.37.2'))
    .mockReturnValueOnce(child())
    .mockImplementationOnce(() => {
      rmSync(marker)
      file(marker, 'SIMULATED generation replacement')
      return child(result([defaultModel]))
    })
  await expect(authorizedCatalog('doubao', f.backend, config, root, signal(), binding)).rejects.toThrow(
    '账号已变更',
  )
  expect(await readCliAccountBinding('doubao', f.backend, config, root, signal())).not.toBe(binding)
})

it.each(['signed out', 'nonzero exit', 'invalid JSON'])(
  'publishes no catalog on %s (simulated)',
  async (mode) => {
    const f = fixture(),
      config = { ...f.config, doubaoExecutable: f.executable }
    file(accountMarker(), 'SIMULATED marker')
    f.spawn
      .mockReturnValueOnce(child('doubao 2.37.2'))
      .mockReturnValueOnce(
        mode === 'signed out' ? child('', 'login_required: simulated sign-in required', 4) : child(),
      )
      .mockReturnValueOnce(
        mode === 'nonzero exit' ? child(result([defaultModel]), '', 2) : child('simulated bad JSON'),
      )
    await expect(authorizedCatalog('doubao', f.backend, config, root, signal())).rejects.toThrow()
    expect(f.spawn).toHaveBeenCalledTimes(mode === 'signed out' ? 2 : 3)
  },
)
