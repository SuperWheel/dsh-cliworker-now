import { spawnProbe } from './probe-process.ts'
import { StringDecoder } from 'node:string_decoder'
import { stripVTControlCharacters } from 'node:util'
import { homedir } from 'node:os'
import { join, delimiter } from 'node:path'
import type { AccountStatus } from '../shared/accounts.ts'
import type { ModelChoice } from '../shared/types.ts'
import { METADATA_EXIT_GRACE_MS, ProcessCleanupUnconfirmedError, type ProcessBackend, type RuntimeConfig } from './process.ts'

import { OsCredentialStoreError, decodeMacSecurityHex, keyringHomeDigest, readGenericPassword, type OsCredentialReadOptions } from './os-credential-store.ts'

type Identity = Pick<AccountStatus, 'state' | 'summary' | 'verification'>

/** traex gives a non-empty TRAECLI_HOME precedence over the shared TRAE home. */
export function traeCliHome(env: NodeJS.ProcessEnv = process.env, home = homedir()): string {
  return env.TRAECLI_HOME || join(env.TRAE_HOME || join(home, '.trae'), 'cli')
}

/** Keep TRAE's native configuration and inherited environment; Desktop does not source shell profiles. */
export function traecnEnvironment(env: NodeJS.ProcessEnv = process.env, platform = process.platform, home = homedir()): Record<string, string> {
  const local = join(home, '.local/bin'), path = env.PATH ?? ''
  // DSH scrubs credential-shaped ambient names; forward only TRAE's own route, in child env only.
  const own = Object.fromEntries(['TRAE_HOME', 'TRAECLI_HOME', 'TRAECLI_HOST', 'TRAECLI_PERSONAL_ACCESS_TOKEN']
    .flatMap(name => env[name] === undefined ? [] : [[name, env[name]!]]))
  return { ...own, ...(platform === 'darwin' && !path.split(delimiter).includes(local)
    ? { PATH: path ? `${path}${delimiter}${local}` : local } : {}) }
}

/** Metadata only. Both streams are bounded, and timeout never bypasses process-range cleanup. */
export async function captureTraecnMetadata(backend: ProcessBackend, config: RuntimeConfig, argv: string[], cwd: string,
  signal: AbortSignal, timeoutMs: number): Promise<{ output: string; stdout: string; exitCode: number | null }> {
  const control = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
  control.throwIfAborted()
  const child = await spawnProbe(backend, { argv, cwd, env: traecnEnvironment(), signal: control, graceMs: config.graceMs,
    stdio: { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' } })
  void child.done.catch(() => undefined)
  let bytes = 0, finished = false
  const read = async (stream: typeof child.stdout) => {
    let text = ''
    const decoder = new StringDecoder('utf8')
    if (stream) for await (const chunk of stream) {
      bytes += Buffer.byteLength(chunk)
      if (bytes > Math.min(config.maxRunBytes, 1024 * 1024)) throw new Error('TRAE CN 元数据输出过大')
      text += decoder.write(chunk)
    }
    return text + decoder.end()
  }
  const readers = [read(child.stdout), read(child.stderr)]
  try {
    const [stdout, stderr] = await Promise.all(readers)
    const outcome = await child.done
    finished = true
    control.throwIfAborted()
    const clean = stripVTControlCharacters(stdout)
    return {
      output: [clean, stripVTControlCharacters(stderr)].filter(Boolean).join('\n'),
      stdout: clean,
      exitCode: outcome.exitCode,
    }
  } finally {
    let exited = false
    try {
      if (finished && !control.aborted) exited = await child.waitForExit(AbortSignal.timeout(METADATA_EXIT_GRACE_MS))
      if (!exited) { child.terminate(); exited = await child.waitForExit() }
    } catch (error) { throw new ProcessCleanupUnconfirmedError({ cause: error }) }
    if (!exited) throw new ProcessCleanupUnconfirmedError()
    await Promise.allSettled([...readers, child.done])
  }
}

export function parseTraecnAccount(output: string, exitCode?: number | null): Identity {
  const text = stripVTControlCharacters(output)
  const unsupported = text.split(/\r?\n/).find(line => line.includes('does not support CLI usage'))
  if (unsupported) return { state: 'unavailable', verification: 'cli', summary: unsupported.trim().slice(0, 200) }
  const lines = text.split(/\r?\n/).map(line => line.trim())
  const signedIn = lines.includes('Logged in using Trae'), signedOut = lines.includes('Not logged in')
  if (exitCode === 0 && signedIn && !signedOut)
    return { state: 'authenticated', verification: 'cli', summary: '已登录 TRAE（CLI 不区分个人与企业账号）' }
  if (exitCode === 1 && signedOut && !signedIn)
    return { state: 'unconfigured', verification: 'cli', summary: 'TRAE CN 未登录' }
  return { state: 'unknown', verification: 'cli', summary: '无法确认 TRAE CN 登录状态' }
}

export async function readTraecnAccount(backend: ProcessBackend, config: RuntimeConfig, executable: string, project: string, signal: AbortSignal): Promise<Identity> {
  const result = await captureTraecnMetadata(backend, config, [executable, 'login', 'status'], project, signal, 10_000)
  return parseTraecnAccount(result.output, result.exitCode)
}

export function traecnAccountArguments(action: string, provider?: string): string[] {
  if (action === 'logout') return ['logout']
  if (action !== 'login') throw new Error('TRAE CN 仅支持登录和退出')
  if (provider === 'personal') return ['--enable', 'personal_user_login', 'login', '--personal']
  if (provider === 'enterprise') return ['login', '--enterprise']
  if (provider === 'enterprise-pat') return ['login', '--with-trae-pat']
  throw new Error('不支持的登录方式')
}

export async function discoverTraecnModels(backend: ProcessBackend, config: RuntimeConfig, executable: string, project: string, signal: AbortSignal): Promise<ModelChoice[]> {
  const account = await readTraecnAccount(backend, config, executable, project, signal)
  if (account.state !== 'authenticated') throw new Error(account.summary)
  const { output, stdout, exitCode } = await captureTraecnMetadata(
    backend,
    config,
    [executable, 'models', '--json'],
    project,
    signal,
    20_000,
  )
  const unsupported = parseTraecnAccount(output)
  if (unsupported.state === 'unavailable') throw new Error(unsupported.summary)
  if (exitCode !== 0) throw new Error('TRAE CN 模型查询失败，请检查原生 CLI')
  // Only diagnostics can precede the document. Parse through EOF, never extract a nested array.
  const text = stdout.trim() || output.trim()
  const start = text.search(/^[ \t\uFEFF]*(?:\{|\[(?!(?:info|warn|warning|debug|error)\]))/im)
  if (start < 0) throw new Error('TRAE CN 模型目录格式无效')
  let rows: unknown
  try {
    rows = JSON.parse(text.slice(start).trimStart())
  } catch {
    throw new Error('TRAE CN 模型目录格式无效')
  }
  if (!Array.isArray(rows)) throw new Error('TRAE CN 模型目录格式无效')
  if (!rows.length) throw new Error('TRAE CN 当前账号暂无可确认模型，请刷新或检查套餐')

  const models: ModelChoice[] = []
  for (const row of rows) {
    // traecli 0.215.0 can omit config_name. Neither name nor backend_model proves an ACP option ID.
    if (row && row.config_name === undefined && typeof row.name === 'string' && row.name.trim()) continue
    if (!row || typeof row.config_name !== 'string' || !row.config_name.trim())
      throw new Error('TRAE CN 模型目录格式无效')
    models.push({
      id: row.config_name,
      label: typeof row.name === 'string' ? row.name : row.config_name,
      efforts: ['default'],
    })
  }
  if (!models.length) throw new Error('TRAE CN 模型目录格式无效')
  return models
}

/**
 * traex 0.215.0 (a Codex fork, `keyring` 3.6.3) keeps Codex's keyring scheme: its
 * binary carries the service names `Codex Auth` (the one it saves under) and
 * `TRAE CLI Auth`, read in that order, and the `cli|` account prefix that Codex
 * follows with the first 16 hex characters of SHA-256 over the canonical CLI home.
 * The value is the same JSON document as `auth.json`.
 */
export const TRAE_KEYRING_SERVICES = ['Codex Auth', 'TRAE CLI Auth'] as const

/** The login document of traex's keyring storage, `undefined` when neither item exists. */
export async function readTraecnKeyringAuth(backend: ProcessBackend, config: RuntimeConfig, cliHome: string,
  signal: AbortSignal, options: OsCredentialReadOptions = {}): Promise<unknown> {
  const platform = options.platform ?? process.platform
  const account = `cli|${await keyringHomeDigest(cliHome, platform)}`
  for (const service of TRAE_KEYRING_SERVICES) {
    const raw = await readGenericPassword(backend, config, { service, account }, signal, options)
    if (raw === undefined) continue
    try { return JSON.parse(platform === 'darwin' && !raw.startsWith('{') ? decodeMacSecurityHex(raw) : raw) }
    // Native: "failed to deserialize CLI auth from keyring" is a load error, not a missing login.
    catch { throw new OsCredentialStoreError() }
  }
  return undefined
}
