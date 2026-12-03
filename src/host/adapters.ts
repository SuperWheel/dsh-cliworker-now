import {
  DOUBAO_NOT_FOUND,
  DOUBAO_OLD_VERSION,
  DOUBAO_WRONG_ENTRY,
  DoubaoInstallationError,
  doubaoCurrentEntry,
  doubaoEnvironment,
  inspectDoubaoEntry,
  parseDoubaoVersion,
  supportedDoubaoVersion,
} from './doubao-installation.ts'
import { parseDoubaoCatalog } from './doubao-catalog.ts'
import { doubaoProcessGate } from './doubao-process-gate.mjs'
import type { AccountStatus } from '../shared/accounts.ts'
import { abortable, spawnProbe } from './probe-process.ts'
import { discoverCodebuddyModels } from './codebuddy-account.ts'
import { StringDecoder } from 'node:string_decoder'
import { setTimeout as sleep } from 'node:timers/promises'
import { isWorkBuddyCli, workbuddyVariant } from './workbuddy-variant.ts'
import { findWorkBuddyWindowsCandidates, resolveWorkBuddyInstallation, WorkBuddyUnavailableError } from './workbuddy-installation.ts'
import { readWorkBuddyMetadata } from './workbuddy-metadata.ts'
import { qoderVariant } from './qoder-variant.ts'
import { readClaudeOwnRoute, claudeNativeSettingsArguments } from './claude-own-route.ts'
import { discoverClaudeNativeOAuth } from './claude-native-oauth.ts'
import { discoverCodexModels } from './codex-models.ts'
import { readCodexCustomRouteVersion } from './cli-account-binding.ts'
import { discoverAgyAccountModels } from './agy-models.ts'
import { agyBackgroundEnvironment } from './agy-background-environment.ts'
import { discoverQoderModels } from './qoder-accounts.ts'
import { discoverTraecnModels } from './traecn-accounts.ts'
import { verifyTraecnExecutable } from './traecn-executable.ts'
import { discoverFirstPartySources, discoverMimoModels, readFirstPartyModelSources } from './first-party-models.ts'
import { nativeAgyAccountIdentity } from './agy-windows-account.ts'
import { extendedCatalog, isExtendedCli } from './extended-adapters.ts'
import { ZCodeProtocol, managedZCodeEntry } from './zcode-adapter.ts'
import { probeZCodeAppRuntime, setZCodeMigrationNotice, verifiedZCodeApp, zcodeMigrationDeferred, ZCODE_MIGRATION_PENDING_NOTICE } from './zcode-launch.ts'
import { HermesProtocol } from './hermes-adapter.ts'
import { GrokProtocol } from './grok-adapter.ts'
import { OpenCodeProtocol } from './opencode-adapter.ts'
import { BridgeProtocol } from './bridge-protocol.ts'
import { verifyPiOmpExecutable } from './pi-omp-identity.ts'
import { inspectPiInstallation } from './pi-installation.mjs'
import { isVersionedAutoEntry } from './cli-auto-entry.ts'
import { codebuddyNativeLayout } from './codebuddy-native-layout.ts'
import {
  findWindowsCodexAppx,
  hasWindowsHermesInstallDirectory,
  presentWindowsCliCandidate,
  windowsQoderCliEntry,
  rejectWindowsQoderCrossVariant,
  windowsCliCommands,
  validateWindowsCliCandidate,
  WindowsCliInstallationError,
  WindowsCliNotFoundError,
} from './windows-cli-installation.ts'
import { findWindowsPathCommand } from './windows-cli-path.ts'
import { findWindowsDesktopCli, windowsOpenCodeDesktopCli } from './windows-desktop-cli-installation.ts'
import { resolveModel } from '../shared/models.ts'
import { existsSync, statSync, lstatSync, realpathSync, accessSync, constants } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { SubprocessExecutableNotFoundError } from '@deepseek-ai/dsh-subprocess'
import {
  CLI_LABELS,
  EFFORTS,
  cliOf,
  type CliId,
  type ModelChoice,
  type Preference,
  type TaskMode,
} from '../shared/types.ts'
import { AgyProtocol, type EventInput } from './protocol.ts'
import { CliProtocol } from './cli-protocol.ts'
import { catalogNoticeOf, emptyAccountCatalog } from './catalog-notice.ts'
import type { NativeAccess } from './native-approval-policy.ts'
import {
  agyArguments,
  machineDirectory,
  METADATA_EXIT_GRACE_MS,
  ProcessCleanupUnconfirmedError,
  type ProcessBackend,
  type RuntimeConfig,
} from './process.ts'

export interface Catalog {
  cli: CliId
  models: ModelChoice[]
  notice: string
}
const managedPiEntry = () =>
  join(
    homedir(),
    '.local/share/cliworker-now/runtimes/pi-1.0.2/node_modules/@earendil-works/pi-coding-agent/dist/cli.js',
  )
function entryPresent(path: string): boolean {
  try {
    lstatSync(path)
    return true
  } catch (error: any) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false
    throw error
  }
}
/**
 * ZCode's automatic entry on macOS/Linux: the desktop app's own CLI for all
 * users, then this user's copy. The private runtime earlier plugin versions
 * deployed is only the last candidate and never outranks an installed app.
 */
export function zcodeDefaultEntry(
  home = homedir(),
  present: (path: string) => boolean = entryPresent,
  applications: readonly string[] = ['/Applications', join(home, 'Applications')],
): string {
  const apps = applications.map((root) => join(root, 'ZCode.app/Contents/Resources/glm/zcode.cjs'))
  const legacy = managedZCodeEntry(home)
  return apps.find(present) ?? (present(legacy) ? legacy : apps[0]!)
}
export const executableFor = (cli: CliId, config: RuntimeConfig): string => {
  if (cli === 'harness') throw new Error('Harness CLI 已移除，请新建 Hermes 任务')
  const configured = configuredCliExecutable(cli, config)
  if (configured) return configured
  if (isWorkBuddyCli(cli)) return cli
  if (cli === 'traecn') return 'traecli'
  if (process.platform === 'win32')
    return presentWindowsCliCandidate(cli) ?? windowsCliCommands(cli)[0]!
  if (cli === 'codebuddy' || cli === 'doubao') return cli
  if (cli === 'antigravity') return config.executable
  if (cli === 'zcode') return zcodeDefaultEntry()
  if (cli === 'grok') return join(homedir(), '.grok/bin/grok')
  if (cli === 'pi') {
    const native = join(homedir(), '.local/bin/pi')
    if (entryPresent(native)) return native
    const official = join(homedir(), '.pi/agent/bin/pi')
    if (entryPresent(official)) return official
  }
  // Desktop processes do not source .zshrc. Recognize official per-user installers.
  const nativeDirectory = cli === 'kimi' ? '.kimi-code/bin' : cli === 'mimo' ? '.mimocode/bin' : '.local/bin'
  const nativePath = join(homedir(), nativeDirectory, cli)
  return existsSync(nativePath) ? nativePath : (configured ?? cli)
}
/** Read-only discovery with bounded output. Never persist or expose provider credentials. */
export async function captureCatalogMetadata(
  backend: ProcessBackend,
  config: RuntimeConfig,
  argv: string[],
  cwd: string,
  signal: AbortSignal,
  env?: Record<string, string>,
  allowedExitCodes: readonly number[] = [0],
) {
  const { output, exitCode } = await captureCliMetadata(backend, config, argv, cwd, signal, env)
  if (exitCode === null || !allowedExitCodes.includes(exitCode))
    throw Object.assign(new Error('CLI 模型查询失败，请在终端检查该 CLI 配置'), { exitCode })
  return output
}

async function captureCliMetadata(
  backend: ProcessBackend,
  config: RuntimeConfig,
  argv: string[],
  cwd: string,
  signal: AbortSignal,
  env?: Record<string, string>,
  channel: 'stdout' | 'stderr' = 'stdout',
  onOutput?: () => void,
) {
  signal.throwIfAborted()
  const control = onOutput ? signal : AbortSignal.any([signal, AbortSignal.timeout(15000)])
  const process = await spawnProbe(backend, {
    argv,
    cwd,
    env,
    stdio: { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
    graceMs: config.graceMs,
    signal: control,
  })
  void process.done.catch(() => undefined)
  let output = '',
    bytes = 0
  const read = async (stream: typeof process.stdout, keep: boolean, measure = true) => {
    if (!stream) return
    // A multi-byte UTF-8 character may be split across chunks.
    const decoder = new StringDecoder('utf8')
    for await (const chunk of stream) {
      if (chunk.length) onOutput?.()
      if (measure) bytes += Buffer.byteLength(chunk)
      if (bytes > config.maxRunBytes) throw new Error('CLI discovery output too large')
      if (keep) output += decoder.write(chunk)
    }
    if (keep) output += decoder.end()
  }
  const readers = [read(process.stderr, channel === 'stderr')]
  // In the stderr-only probe, drain stdout without decoding or retaining it.
  readers.push(read(process.stdout, channel === 'stdout', channel === 'stdout'))
  let finished = false
  try {
    const [outcome] = await abortable(Promise.all([process.done, ...readers]), control)
    finished = true
    control.throwIfAborted()
    return { output, exitCode: outcome.exitCode }
  } finally {
    try {
      let exited = false
      // A completed query gets a brief natural-exit window. Cleanup has its own deadline.
      if (finished && !control.aborted) {
        const natural = AbortSignal.timeout(METADATA_EXIT_GRACE_MS)
        try { exited = await abortable(process.waitForExit(natural), natural) }
        catch (error) { if (!natural.aborted || error !== natural.reason) throw error }
      }
      const cleanup = AbortSignal.timeout(config.graceMs + METADATA_EXIT_GRACE_MS)
      if (!exited) {
        process.terminate()
        exited = await abortable(process.waitForExit(), cleanup)
      }
      if (!exited) throw new ProcessCleanupUnconfirmedError()
      await abortable(Promise.allSettled([...readers, process.done]), cleanup)
    } catch (error) {
      if (error instanceof ProcessCleanupUnconfirmedError) throw error
      throw new ProcessCleanupUnconfirmedError({ cause: error })
    }
  }
}
const capture = captureCatalogMetadata

export class DoubaoProbeError extends Error {}

async function captureDoubaoMetadata(
  backend: ProcessBackend,
  config: RuntimeConfig,
  argv: [string, ...string[]],
  cwd: string,
  signal: AbortSignal,
  stage: '登录检查' | '模型目录' | '版本检查',
  timeoutMs: number,
  channel: 'stdout' | 'stderr' = 'stdout',
) {
  for (let attempt = 0; ; attempt++) {
    // Bound lock queueing and service observation independently of the native command.
    const gateTimeout = new AbortController()
    const gateTimer = setTimeout(() => gateTimeout.abort(), 6_500)
    const lease = await doubaoProcessGate
      .acquire(argv[0], AbortSignal.any([signal, gateTimeout.signal]), stage !== '版本检查')
      .catch((error) => {
        signal.throwIfAborted()
        if (gateTimeout.signal.aborted)
          throw new DoubaoProbeError(`豆包 CLI ${stage}前等待启动超时，请稍后重试`)
        throw error
      })
      .finally(() => clearTimeout(gateTimer))
    const timeout = new AbortController()
    const timer = setTimeout(() => timeout.abort(), timeoutMs)
    let received = false
    let cleanupUnconfirmed = false
    const control = AbortSignal.any([signal, timeout.signal])
    try {
      return await captureCliMetadata(
        backend,
        config,
        argv,
        cwd,
        control,
        doubaoEnvironment(),
        channel,
        () => {
          received = true
        },
      )
    } catch (error) {
      // A failed range cleanup always wins over cancellation or the probe timeout.
      if (error instanceof ProcessCleanupUnconfirmedError) {
        cleanupUnconfirmed = true
        throw new ProcessCleanupUnconfirmedError({ cause: new Error(`豆包 CLI ${stage}进程退出未经确认`) })
      }
      signal.throwIfAborted()
      if (!timeout.signal.aborted) throw new DoubaoProbeError(`豆包 CLI ${stage}失败`)
      if (attempt || received) throw new DoubaoProbeError(`豆包 CLI ${stage}超时，请稍后重试`)
    } finally {
      clearTimeout(timer)
      await lease.finish({ cleanupUnconfirmed })
    }
    // The next acquisition also waits for this attempt's service to settle.
    try {
      await sleep(200, undefined, { signal })
    } catch (error) {
      signal.throwIfAborted()
      throw error
    }
  }
}

export async function readDoubaoVersion(
  backend: ProcessBackend,
  config: RuntimeConfig,
  executable: string,
  cwd: string,
  signal: AbortSignal,
  timeoutMs = 15_000,
) {
  const { output, exitCode } = await captureDoubaoMetadata(
    backend,
    config,
    [executable, '--version'],
    cwd,
    signal,
    '版本检查',
    timeoutMs,
  )
  if (exitCode !== 0) throw new DoubaoProbeError('豆包 CLI 版本检查失败')
  return output
}

export function classifyDoubaoAccount(exitCode: number | null, stderr: string): Pick<AccountStatus, 'state' | 'summary' | 'verification'> {
  if (exitCode === 0) return { state: 'authenticated', summary: '已登录', verification: 'cli' }
  for (const line of stderr.split(/\r?\n/)) {
    const error = /^(login_required|conflict)(?:\s*[:：]\s*(.*))?$/.exec(line.trim())
    if (error?.[1] === 'login_required') {
      const detail = error[2]?.slice(0, 1024)
      return {
        state: 'unconfigured',
        summary: detail ? `尚未登录或账号不符合要求 · ${detail}` : '尚未登录或账号不符合要求',
        verification: 'cli',
      }
    }
    if (error?.[1] === 'conflict') return { state: 'unknown', summary: '豆包 CLI 正在切换账号，请稍后重试', verification: 'cli' }
  }
  return { state: 'unknown', summary: '豆包 CLI 登录状态未知，请在原生终端检查' }
}

export async function readDoubaoAccount(
  backend: ProcessBackend, config: RuntimeConfig, executable: string, cwd: string, signal: AbortSignal,
) {
  // Successful stdout carries personal IDs. Drain it as raw bytes.
  const { output, exitCode } = await captureDoubaoMetadata(
    backend,
    { ...config, maxRunBytes: 64 * 1024 },
    [executable, 'auth', 'status', '--verify'],
    cwd,
    signal,
    '登录检查',
    10_000,
    'stderr',
  )
  return classifyDoubaoAccount(exitCode, output)
}
export async function discoverDoubaoCatalog(
  backend: ProcessBackend, config: RuntimeConfig, executable: string, cwd: string, signal: AbortSignal,
): Promise<Catalog> {
  const { output, exitCode } = await captureDoubaoMetadata(
    backend,
    config,
    [executable, 'model', 'list', '--json'],
    cwd,
    signal,
    '模型目录',
    15_000,
  )
  if (exitCode !== 0) throw new DoubaoProbeError('豆包 CLI 模型目录查询失败，请在原生终端检查')
  return { cli: 'doubao', models: parseDoubaoCatalog(output), notice: '豆包 CLI 原生账号模型目录' }
}

export async function catalogFor(
  cli: CliId,
  backend: ProcessBackend,
  config: RuntimeConfig,
  cwd: string,
  signal: AbortSignal,
): Promise<Catalog> {
  const executable = await resolveCliExecutable(cli, backend, config, signal)
  signal.throwIfAborted()
  if (cli === 'doubao') {
    const status = await readDoubaoAccount(backend, config, executable, cwd, signal)
    if (status.state !== 'authenticated') throw new Error(status.summary)
    return discoverDoubaoCatalog(backend, config, executable, cwd, signal)
  }
  if (cli === 'codebuddy') return { cli, models: await discoverCodebuddyModels(backend, config, executable, signal, { project: cwd }),
    notice: 'CodeBuddy 原生账号模型目录；调用权限以实际请求为准' }
  if (cli === 'traecn') return { cli, models: await discoverTraecnModels(backend, config, executable, cwd, signal),
    notice: 'TRAE CN 原生账号模型目录；不提供强度选择' }
  if (isWorkBuddyCli(cli)) {
    const { models } = await readWorkBuddyMetadata(cli, executable, cwd, signal)
    return { cli, models, notice: `${workbuddyVariant(cli).label} 原生账号模型目录；试验性：依赖 WorkBuddy 桌面端非公开接口` }
  }
  if ((cli === 'qoder' || cli === 'qodercn')) {
    const models = await discoverQoderModels(backend, config, executable, cwd, signal, cli)
    if (!models.length) throw new Error(`${qoderVariant(cli).label} 当前账号暂无可确认模型，请登录或刷新`)
    return { cli, models, notice: `${qoderVariant(cli).label} 原生账号模型目录；调用权限以实际请求为准` }
  }
  if (isExtendedCli(cli)) {
    const models = await extendedCatalog(
      cli,
      executable,
      (argv, env) => capture(backend, config, argv, cwd, signal, env),
      config.stateDirectory ?? join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'cliworker-now'),
      config,
      signal,
      { backend, signal, graceMs: config.graceMs },
    )
    const scopeNotice = catalogNoticeOf(models)
    if (!models.length) throw new Error(scopeNotice ?? emptyAccountCatalog(CLI_LABELS[cli]))
    return {
      cli,
      models,
      notice: scopeNotice ?? '当前账号可用模型',
    }
  }
  if (cli === 'antigravity') {
    const models = await discoverAgyAccountModels(
      () => capture(backend, config, [executable, 'models'], cwd, signal, agyBackgroundEnvironment(cli)),
      signal,
      undefined,
      nativeAgyAccountIdentity(backend, config),
    )
    return { cli, models, notice: '当前账号可用模型' }
  }
  if (cli === 'codex') {
    const relay = (await readCodexCustomRouteVersion(cwd, signal)) !== undefined
    const models = await discoverCodexModels(backend, config, executable, cwd, signal)
    if (!models.length) throw new Error('Codex 当前账号暂无可确认模型，请刷新')
    return { cli, models, notice: relay ? 'Codex 自定义路由模型；来自 Codex 自带列表，中转是否支持以实际调用为准' : '当前账号可用模型' }
  }
  if (cli === 'mimo') {
    const { models, stale } = await discoverMimoModels(
      executable,
      cwd,
      (argv, env) => capture(backend, config, argv, cwd, signal, env),
      signal,
    )
    if (!models.length)
      throw new Error(
        stale
          ? 'MiMo 本地模型列表与当前账号可用模型不一致，请更新 MiMo 或运行 mimo models --refresh 后刷新'
          : 'MiMo 当前账号暂无可确认模型，请检查配置',
      )
    return { cli, models, notice: '当前账号可用模型' }
  }
  if (cli === 'claude' || cli === 'kimi') {
    const claudeRoute = cli === 'claude' ? await readClaudeOwnRoute(cwd, signal) : undefined
    if (claudeRoute?.kind === 'native') {
      const { models, quota } = await discoverClaudeNativeOAuth(
        backend,
        config,
        executable,
        cwd,
        signal,
        claudeNativeSettingsArguments(claudeRoute.suppressedEnvironment),
      )
      return {
        cli,
        models,
        notice:
          quota === 'confirmed'
            ? 'Claude 官方账号当前可用模型'
            : 'Claude 官方账号可用模型；剩余额度暂无法确认，以实际调用为准',
      }
    }
    const sources = await readFirstPartyModelSources(
      cli,
      executable,
      cwd,
      (argv, env) => capture(backend, config, argv, cwd, signal, env),
      signal,
    )
    const models = await discoverFirstPartySources(sources, signal)
    if (!models.length) throw new Error(`${CLI_LABELS[cli]} 当前账号暂无可确认模型，请检查配置`)
    return {
      cli,
      models,
      notice: claudeRoute
        ? 'Claude 路由模型；目录未提供时使用自身配置，远端可用性以实际调用为准'
        : '当前账号可用模型',
    }
  }
  throw new Error('Unsupported CLI')
}
/** Official models --verbose prints provider/model followed by a pretty JSON object. */
export function parseMimoModels(output: string): ModelChoice[] {
  const models: ModelChoice[] = []
  let id = '',
    buffer = ''
  for (const line of output.split(/\r?\n/)) {
    if (!buffer && /^[A-Za-z0-9_.:-]+\/[^\s]+/.test(line)) {
      id = line.split(/\s/)[0]!
      continue
    }
    if (!buffer && line.trim() !== '{') continue
    buffer += line + '\n'
    try {
      const model = JSON.parse(buffer)
      if (id)
        models.push({
          id,
          label: String(model.name ?? id),
          efforts: [
            'default',
            ...Object.keys(model.variants ?? {}).filter((e) => e !== 'default' && EFFORTS.includes(e as any)),
          ] as ModelChoice['efforts'],
        })
      id = ''
      buffer = ''
    } catch {
      /* Wait for the rest of the pretty-printed JSON object. */
    }
  }
  return models
}
export function validatePreference(preference: Preference, catalog: Catalog): void {
  if (cliOf(preference) !== catalog.cli) throw new Error('CLI 配置不匹配')
  resolveModel(preference, catalog.models)
}
export function doubaoPermissionArguments(mode: TaskMode, access?: NativeAccess, platform: NodeJS.Platform = process.platform): string[] {
  if (mode === 'plan') throw new Error('豆包 CLI 不支持规划模式')
  if (access === 'read-only') return ['--permission-mode', platform === 'win32' ? 'ask_risky' : 'ask_always']
  return access === 'danger-full-access' ? ['--dangerously-bypass-approvals-and-sandbox'] : ['--permission-mode', 'always_allow']
}

export function workerArguments(
  executable: string,
  project: string,
  preference: Preference,
  mode: TaskMode,
  prompt: string,
  timeoutMs: number,
  conversationId?: string,
  nativeTransport = false,
  /** DSH permission tier for this run; absent keeps the historical workspace mapping. */
  access?: NativeAccess,
): string[] {
  const cli = cliOf(preference)
  if (cli === 'doubao') {
    if (!nativeTransport) throw new Error('豆包 CLI 需要原生通信协议，请新建任务')
    // The bridge supplies the prompt, chosen model and resume arguments.
    return [executable, ...doubaoPermissionArguments(mode, access)]
  }
  const task = `任务：\n${prompt}`
  if (cli === 'traecn') {
    if (!nativeTransport) throw new Error('TRAE CN 必须通过原生 ACP 桥运行')
    if (preference.effort !== 'default') throw new Error('TRAE CN 不支持强度选择')
    // The TRAE runner owns its mode argv; no prompt, model or foreign flags at launch.
    return [executable]
  }
  if (isWorkBuddyCli(cli)) {
    if (!nativeTransport) throw new Error('WorkBuddy 必须通过原生 ACP 桥运行，请新建任务')
    // prepareNativeWorker resolves and verifies the app runtime and built-in entry.
    return [executable]
  }
  if (cli === 'antigravity')
    return agyArguments(executable, project, preference, mode, prompt, timeoutMs, conversationId, access)
  if (cli === 'codebuddy') {
    if (!nativeTransport) throw new Error('CodeBuddy 必须通过原生 ACP 桥运行')
    return [executable, '--acp']
  }
  if ((cli === 'qoder' || cli === 'qodercn')) {
    if (!nativeTransport) throw new Error('Qoder 仅支持已确认的原生 ACP 通信，请新建任务')
    if (mode === 'plan') throw new Error('Qoder 当前 ACP 未公开只读规划模式，无法安全执行规划任务')
    return [executable, '--acp', '--permission-mode', access === 'read-only' ? 'default' : access === 'danger-full-access' ? 'bypass_permissions' : 'auto', '--model', preference.model]
  }
  if (cli === 'codex')
    return [
      executable,
      'exec',
      ...(conversationId ? ['resume', conversationId] : []),
      '--json',
      '--skip-git-repo-check',
      '--model',
      preference.model,
      '-c',
      `model_reasoning_effort=${JSON.stringify(preference.effort)}`,
      '-c',
      `sandbox_mode=${JSON.stringify(mode === 'plan' ? 'read-only' : (access ?? 'workspace-write'))}`,
      '-c',
      `approval_policy=${JSON.stringify(mode === 'plan' || !access || access === 'danger-full-access' ? 'never' : 'on-request')}`,
      ...(mode !== 'plan' && access ? ['-c', `approvals_reviewer=${JSON.stringify(access === 'workspace-write' ? 'auto_review' : 'user')}`] : []),
      task,
    ]
  if (cli === 'claude')
    return [
      executable,
      '--print',
      '--verbose',
      '--output-format',
      'stream-json',
      '--include-partial-messages',
      '--model',
      preference.model,
      ...(preference.effort !== 'default' ? ['--effort', preference.effort] : []),
      '--permission-mode',
      mode === 'plan' ? 'plan' : access === 'danger-full-access' ? 'bypassPermissions' : access === 'read-only' ? 'manual' : access === 'workspace-write' ? 'auto' : 'acceptEdits',
      ...(conversationId ? ['--resume', conversationId] : []),
      task,
    ]
  if (cli === 'kimi') {
    if (mode === 'plan' && !nativeTransport)
      throw new Error('Kimi 当前非交互模式不支持只读派遣，请使用其他 CLI 或明确授权写入任务')
    if (preference.effort !== 'default') throw new Error('Kimi CLI 不支持传入思考强度')
    return [
      executable,
      '--model',
      preference.model,
      '--output-format',
      'stream-json',
      ...(conversationId ? ['--session', conversationId] : []),
      '-p',
      task,
    ]
  }
  if (cli === 'mimo')
    return [
      executable,
      'run',
      '--format',
      'json',
      '--model',
      preference.model,
      '--agent',
      mode === 'plan' ? 'plan' : 'build',
      ...(preference.effort !== 'default' ? ['--variant', preference.effort] : []),
      ...(conversationId ? ['--session', conversationId] : []),
      task,
    ]
  throw new Error(`${CLI_LABELS[cli]} 尚未接入`)
}
export function protocolFor(
  cli: CliId,
  emit: (event: EventInput) => void,
  identify: (id: string) => void,
  maxLineBytes: number,
  expectedModel?: string,
) {
  if (cli === 'harness') throw new Error('Harness CLI 已移除，历史记录仅供查看')
  if (cli === 'traecn') throw new Error('TRAE CN 必须通过原生 ACP 桥运行')
  if (isWorkBuddyCli(cli)) throw new Error('WorkBuddy 必须通过原生 ACP 桥运行')
  if ((cli === 'qoder' || cli === 'qodercn')) throw new Error('Qoder 必须通过原生 ACP 桥运行')
  if (cli === 'zcode') return new ZCodeProtocol(emit, identify, maxLineBytes, expectedModel)
  if (cli === 'hermes') return new HermesProtocol(emit, identify, maxLineBytes)
  if (cli === 'grok') return new GrokProtocol(emit, identify, maxLineBytes)
  if (cli === 'opencode') return new OpenCodeProtocol(emit, identify, maxLineBytes)
  if (cli === 'pi' || cli === 'omp') return new BridgeProtocol(emit, identify, maxLineBytes)
  return cli === 'antigravity'
    ? new AgyProtocol(emit, identify, maxLineBytes)
    : new CliProtocol(cli, emit, identify, maxLineBytes)
}

export function configuredCliExecutable(cli: CliId, config: RuntimeConfig): string | undefined {
  if (cli === 'harness') return undefined
  const value = cli === 'antigravity' ? config.executable : config[`${cli}Executable`]
  return value && value !== (cli === 'antigravity' ? 'agy' : cli === 'traecn' ? 'traecli' : cli) ? value : undefined
}

function configWithExecutable(cli: CliId, config: RuntimeConfig, path: string): RuntimeConfig {
  return { ...config, [cli === 'antigravity' ? 'executable' : `${cli}Executable`]: path }
}

function stableCodebuddyExecutable(path: string): string {
  const native = codebuddyNativeLayout(path)
  if (!native?.versioned) return path
  const target = codebuddyNativeLayout(realpathSync(native.stableEntry))
  const fold = (value: string) => process.platform === 'win32' ? value.toLowerCase() : value
  if (!target || fold(target.root) !== fold(native.root)) throw new Error('CodeBuddy 原生稳定入口已改变，请重新检查安装路径')
  accessSync(native.stableEntry, constants.R_OK)
  if (!statSync(native.stableEntry).isFile()) throw new Error('CodeBuddy 原生稳定入口不是文件')
  return native.stableEntry
}

/** Reuse a verified location; discovery never overwrites a later manual choice. */
export async function resolveCliExecutable(
  cli: CliId,
  backend: ProcessBackend,
  config: RuntimeConfig,
  signal: AbortSignal = AbortSignal.timeout(15000),
  options: { management?: boolean; readOnly?: boolean } = {},
): Promise<string> {
  signal.throwIfAborted()
  const store = config.cliExecutablePaths
  if (!store || cli === 'harness') return resolveUncachedCliExecutable(cli, backend, config, signal, false, undefined, options.management)
  let entry = store.read(cli)
  const deployment = configuredCliExecutable(cli, config)
  const nativeEntry = cli === 'codebuddy' && entry?.mode === 'auto' && !deployment && codebuddyNativeLayout(entry.path)?.versioned
    ? stableCodebuddyExecutable(entry.path) : undefined
  if (entry?.mode === 'auto' && !deployment) {
    let present: boolean
    try {
      present = statSync(entry.path).isFile()
      if (present) accessSync(entry.path, constants.R_OK)
    } catch (error: any) {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error
      present = false
    }
    if (!present) {
      if (!options.readOnly) store.reset(cli)
      entry = undefined
    }
  }
  const revision = store.revision(cli)
  const migrate = entry?.mode === 'auto' && !deployment && isVersionedAutoEntry(cli, entry.path)
  let selected = entry?.mode === 'manual' ? entry.path : nativeEntry ?? (deployment || migrate ? undefined : entry?.path)
  // An automatic record of the old private runtime moves to the desktop app's
  // own CLI once that app proves its identity and starts; otherwise it stays.
  // A read-only (cli-management identity) pass and a held maintenance operation
  // never migrate: an update is verified against the installation it started on.
  if (
    cli === 'zcode' && entry?.mode === 'auto' && !deployment && sameZCodeEntry(entry.path, managedZCodeEntry()) &&
    !options.readOnly && !config.cliMaintenance?.isHeld('zcode')
  )
    selected = (await migratedZCodeEntry(backend, config, signal, options.management)) ?? entry.path
  let discovered: string | undefined
  const result = await resolveUncachedCliExecutable(
    cli,
    backend,
    selected ? configWithExecutable(cli, config, selected) : config,
    signal,
    entry?.mode === 'auto' && !deployment,
    path => { discovered = path },
    options.management,
  )
  // The launch probe is awaited before the revision is validated: nothing below
  // yields, so a path changed meanwhile is never overridden or reported usable.
  if (cli === 'zcode') await probeZCodeRuntime(result, backend, config, signal)
  signal.throwIfAborted()
  const current = store.read(cli)
  if (store.revision(cli) !== revision) {
    // Concurrent identical initial discovery is harmless; a new manual source
    // or any different location must not admit work from this old request.
    if (current?.mode === 'auto' && current.path === discovered && entry?.mode !== 'manual') return result
    throw new Error('CLI 路径已更新，请刷新后重试')
  }
  if (!options.readOnly && entry?.mode !== 'manual' && !deployment && !store.remember(cli, discovered ?? result, revision))
    throw new Error('CLI 路径已更新，请刷新后重试')
  return result
}

const sameZCodeEntry = (left: string, right: string) =>
  process.platform === 'win32' ? left.replace(/\\/g, '/').toLowerCase() === right.replace(/\\/g, '/').toLowerCase() : left === right
/** One read-only `--version` per installed app build; decides app runtime or Host Node. */
async function probeZCodeRuntime(executable: string, backend: ProcessBackend, config: RuntimeConfig, signal: AbortSignal) {
  return probeZCodeAppRuntime(executable, (argv, env) =>
    captureCatalogMetadata(backend, { ...config, maxRunBytes: Math.min(config.maxRunBytes, 65_536) }, argv, homedir(), signal, env), signal)
}
/**
 * Where an automatic record of the old private runtime should point now.
 * `undefined` keeps that record: no app, an app that is not ZCode, or one whose
 * own runtime does not start. Manual records and configured paths never get here.
 */
async function migratedZCodeEntry(
  backend: ProcessBackend,
  config: RuntimeConfig,
  signal: AbortSignal,
  management = false,
): Promise<string | undefined> {
  if (zcodeMigrationDeferred()) return undefined
  let candidate: string | undefined
  try {
    candidate = await resolveUncachedCliExecutable('zcode', backend, config, signal, true, undefined, management)
  } catch (error) {
    if (error instanceof ProcessCleanupUnconfirmedError) throw error
    signal.throwIfAborted()
  }
  if (
    candidate && !sameZCodeEntry(candidate, managedZCodeEntry()) &&
    (await verifiedZCodeApp(candidate)) &&
    (await probeZCodeRuntime(candidate, backend, config, signal))?.ok
  ) {
    setZCodeMigrationNotice(undefined)
    return candidate
  }
  signal.throwIfAborted()
  setZCodeMigrationNotice(ZCODE_MIGRATION_PENDING_NOTICE)
  return undefined
}

async function resolveUncachedCliExecutable(
  cli: CliId,
  backend: ProcessBackend,
  config: RuntimeConfig,
  signal: AbortSignal = AbortSignal.timeout(15000),
  automaticSelection = false,
  discovered?: (path: string) => void,
  management = false,
): Promise<string> {
  signal.throwIfAborted()
  if (isWorkBuddyCli(cli)) {
    const manualPath = configuredCliExecutable(cli, config)
    let install
    try {
      install = await resolveWorkBuddyInstallation(cli, { manualPath })
    } catch (error) {
      // A user-chosen install folder (e.g. D:\Software\workbuddy) is only in the
      // uninstall registration. Explicit paths never fall back.
      if (manualPath || process.platform !== 'win32' || !(error instanceof WorkBuddyUnavailableError)) throw error
      signal.throwIfAborted()
      const candidates = await findWorkBuddyWindowsCandidates(
        (argv, cwd) => captureCatalogMetadata(backend, { ...config, maxRunBytes: Math.min(config.maxRunBytes, 65_536) }, argv, cwd, signal),
        signal,
      ).catch(() => [] as string[])
      signal.throwIfAborted()
      if (!candidates.length) throw error
      install = await resolveWorkBuddyInstallation(cli, { candidates })
    }
    signal.throwIfAborted()
    discovered?.(install.entry)
    return install.entry
  }
  const executable = executableFor(cli, config)
  const explicit = !!configuredCliExecutable(cli, config)
  const desktopCli = process.platform === 'win32' && (cli === 'zcode' || cli === 'opencode')
  let resolved: string
  if ((isExtendedCli(cli) || cli === 'codebuddy' || (cli === 'qoder' || cli === 'qodercn')) && /\.[cm]?js$/.test(executable) && existsSync(executable)) {
    // JavaScript launchers run through Node and need readability, not an executable bit.
    // A directory ending in .js is a broken configuration, not an installed CLI.
    if (!statSync(executable).isFile()) throw new Error('CLI 脚本路径不是普通文件')
    accessSync(executable, constants.R_OK)
    resolved = executable
  } else {
    const lookup = async () => {
      try {
        return await backend.resolveExecutable(executable)
      } catch (error: any) {
        if (process.platform === 'darwin' && cli === 'codebuddy' && executable === 'codebuddy' && !explicit &&
            (error instanceof SubprocessExecutableNotFoundError || ['ENOENT', 'ENOTDIR'].includes(error.code))) {
          for (const path of ['/opt/homebrew/bin/codebuddy', '/usr/local/bin/codebuddy', join(homedir(), '.local/bin/codebuddy')]) {
            signal.throwIfAborted()
            try { return await backend.resolveExecutable(path) }
            catch (candidate: any) {
              if (!(candidate instanceof SubprocessExecutableNotFoundError) && !['ENOENT', 'ENOTDIR'].includes(candidate.code)) throw candidate
            }
          }
        }
        if (cli === 'doubao' && !explicit &&
          (error instanceof SubprocessExecutableNotFoundError || ['ENOENT', 'ENOTDIR'].includes(error.code))) {
          const candidates = [
            ...(process.platform === 'darwin' ? ['/opt/homebrew/bin/doubao', '/usr/local/bin/doubao'] : []),
            doubaoCurrentEntry(),
          ]
          for (const path of candidates) {
            signal.throwIfAborted()
            if (entryPresent(path)) return backend.resolveExecutable(path)
          }
          if (process.platform !== 'win32') throw new DoubaoInstallationError(DOUBAO_NOT_FOUND, false, 'not-installed')
        }
        // Only an absent default PATH entry can use the legacy private install.
        if (cli === 'traecn' && process.platform !== 'win32' && !explicit &&
          (error instanceof SubprocessExecutableNotFoundError || ['ENOENT', 'ENOTDIR'].includes(error.code)))
          return backend.resolveExecutable(join(homedir(), '.local/bin/traecli'))
        // A broken or incompatible native/configured entry must remain an error.
        if (cli === 'pi' && executable === 'pi' && ['ENOENT', 'ENOTDIR'].includes(error.code)) {
          const managed = managedPiEntry()
          if (existsSync(managed) && statSync(managed).isFile()) {
            accessSync(managed, constants.R_OK)
            return managed
          }
        }
        throw error
      }
    }
    // Path lookup owns no process; it may be abandoned, but no late resolution
    // may start an identity probe after its caller has cancelled.
    const pathLookup = (read: () => Promise<string>) =>
      new Promise<string>((resolve, reject) => {
        const abort = () => reject(signal.reason)
        signal.addEventListener('abort', abort, { once: true })
        void read()
          .then(resolve, reject)
          .finally(() => signal.removeEventListener('abort', abort))
        if (signal.aborted) abort()
      })
    try {
      resolved = await pathLookup(lookup)
    } catch (error: any) {
      signal.throwIfAborted()
      const absent =
        error instanceof SubprocessExecutableNotFoundError || ['ENOENT', 'ENOTDIR'].includes(error.code)
      const refreshPath =
        process.platform === 'win32' && cli !== 'harness' && !explicit &&
        executable === windowsCliCommands(cli)[0] && absent
      const refreshed = refreshPath
        ? await findWindowsPathCommand(
            windowsCliCommands(cli),
            (argv, cwd) => captureCatalogMetadata(
              backend, { ...config, maxRunBytes: Math.min(config.maxRunBytes, 131_072) }, argv, cwd, signal,
            ),
            signal,
          )
        : undefined
      signal.throwIfAborted()
      if (refreshed) {
        const entry = validateWindowsCliCandidate(cli as Exclude<CliId, 'harness'>, refreshed)
        resolved = /\.[cm]?js$/i.test(entry) ? entry : await pathLookup(() => backend.resolveExecutable(entry))
      } else if (refreshPath && cli === 'doubao')
        throw new DoubaoInstallationError(DOUBAO_NOT_FOUND, false, 'not-installed')
      else if (refreshPath && cli === 'traecn')
        throw new WindowsCliNotFoundError('traecn')
      else if (refreshPath && cli === 'hermes' && hasWindowsHermesInstallDirectory())
        throw new WindowsCliInstallationError('检测到 Hermes 安装目录，但未找到可用 CLI 入口，请完成安装或配置已有入口')
      else if (process.platform === 'win32' && (cli === 'qoder' || cli === 'qodercn') && executable === qoderVariant(cli).executable && !explicit && absent) {
        try { resolved = await pathLookup(() => backend.resolveExecutable(cli)) } catch (legacy: any) {
          signal.throwIfAborted()
          if (legacy instanceof SubprocessExecutableNotFoundError || ['ENOENT', 'ENOTDIR'].includes(legacy.code))
            throw new WindowsCliNotFoundError(cli)
          throw legacy
        }
      } else if (desktopCli && executable === cli && !explicit && absent) {
        const entry = await findWindowsDesktopCli(
          cli,
          (argv, cwd) =>
            captureCatalogMetadata(
              backend,
              { ...config, maxRunBytes: Math.min(config.maxRunBytes, 65_536) },
              argv,
              cwd,
              signal,
            ),
          signal,
        )
        signal.throwIfAborted()
        // No desktop installation anywhere: the private runtime earlier versions
        // deployed is the last candidate, never preferred over an app.
        const legacy = !entry && cli === 'zcode' && entryPresent(managedZCodeEntry()) ? managedZCodeEntry() : undefined
        if (!entry && !legacy) throw new WindowsCliNotFoundError(cli)
        // The helper already checked the current, readable CJS file. Do not
        // ask PATH to rediscover it or interpret a Desktop executable as a task.
        const found = (entry ?? legacy)!
        if (legacy && !statSync(legacy).isFile()) throw new Error('CLI 脚本路径不是普通文件')
        resolved = /\.[cm]?js$/i.test(found)
          ? found
          : await pathLookup(() => backend.resolveExecutable(found))
      } else {
        if (process.platform !== 'win32' || cli !== 'codex' || executable !== cli || !absent) throw error
        // Appx metadata owns a child process. Unlike pure PATH lookup, cancellation
        // must await its cleanup and preserve ProcessCleanupUnconfirmedError.
        const entry = await findWindowsCodexAppx(
          (argv, cwd) => captureCatalogMetadata(backend, config, argv, cwd, signal),
          signal,
        )
        signal.throwIfAborted()
        if (!entry) throw error
        resolved = await pathLookup(() => backend.resolveExecutable(entry))
      }
    }
  }
  signal.throwIfAborted()
  if (cli === 'codebuddy' && (!explicit || automaticSelection)) {
    resolved = stableCodebuddyExecutable(resolved)
  }
  if (process.platform === 'win32' && (cli === 'qoder' || cli === 'qodercn')) {
    rejectWindowsQoderCrossVariant(resolved, cli)
    if (!explicit || automaticSelection) resolved = windowsQoderCliEntry(resolved, cli)
  }
  if (process.platform === 'win32' && cli === 'opencode') {
    const bundled = windowsOpenCodeDesktopCli(resolved, explicit)
    if (bundled) resolved = bundled
  }
  // Keep the PATH/launcher spelling before Pi identity resolves a release entity.
  // dsh-subprocess-local resolves PATH to an entry without dereferencing symlinks.
  discovered?.(resolved)
  if (cli === 'pi' && management) {
    inspectPiInstallation(resolved, { allowUnsupported: true })
    return resolved
  }
  if (cli === 'doubao') {
    const entry = inspectDoubaoEntry(resolved)
    // Management retains the selected launcher to prove the original npm prefix.
    if (management) return resolved
    const raw = await readDoubaoVersion(
      backend,
      config,
      entry.executable,
      machineDirectory(config.stateDirectory),
      signal,
    )
    const version = parseDoubaoVersion(raw)
    if (!version) throw new DoubaoInstallationError(DOUBAO_WRONG_ENTRY, false)
    if (!supportedDoubaoVersion(version)) throw new DoubaoInstallationError(DOUBAO_OLD_VERSION, true)
    return entry.executable
  }
  if (cli === 'traecn') return verifyTraecnExecutable(resolved, backend, config, signal)
  if (cli === 'pi' || cli === 'omp')
    return verifyPiOmpExecutable(cli, resolved, (argv, cwd, env) =>
      captureCatalogMetadata(backend, config, argv, cwd, signal, env),
      config.stateDirectory,
    )
  return resolved
}
