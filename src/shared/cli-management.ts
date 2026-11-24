import { z } from 'zod'
import { CLI_IDS, type ActiveCliId } from './types.ts'

/**
 * Contract for the "Update CLI" settings page (openspec change v0.9.0-cli-update-page-leeyl).
 * Plain data only: no executable commands, URLs chosen by the client, or secrets cross this boundary.
 * The Host validates every value it receives; the Client renders every string as untrusted text.
 */

/** Page sections in display order. `checking` holds rows that have no usable result yet. */
/**
 * `manual`: a newer compatible version is verified (or the install needs repair) but the plugin cannot apply it.
 * `channel`: versions were not compared; the original channel (WinGet, an app bundle, …) owns updates.
 */
export const CLI_UPDATE_GROUPS = ['checking', 'failed', 'updatable', 'manual', 'channel', 'latest', 'notInstalled'] as const
export type CliUpdateGroup = (typeof CLI_UPDATE_GROUPS)[number]

/** Installation owner recognised from the real executable path. */
export const CLI_INSTALL_SOURCES = [
  'npm',
  'brew',
  'self-update',
  'official-installer',
  'desktop-app',
  /** Runtime deployed by CLI Worker itself (ZCode full CLI); no official updater applies. */
  'plugin-runtime',
  'winget',
  'scoop',
  'nix',
  'bun',
  'pnpm',
  'unknown',
] as const
export type CliInstallSource = (typeof CLI_INSTALL_SOURCES)[number]

/** Why a row is not plainly "update available" or "latest". */
export const CLI_UPDATE_REASONS = [
  'NOT_INSTALLED',
  'APP_MANAGED',
  'UNSUPPORTED_MANAGER',
  'UNKNOWN_INSTALLATION',
  'UNKNOWN_VERSION',
  'NO_RELEASE_SOURCE',
  'RELEASE_UNREACHABLE',
  'RELEASE_TIMEOUT',
  'INCOMPATIBLE_TARGET',
  'PREREQUISITE_MISSING',
  'CLI_BUSY',
  'MAINTENANCE',
] as const
export type CliUpdateReason = (typeof CLI_UPDATE_REASONS)[number]

/** A row that is still being read: `local` = installation and current version, `remote` = release source. */
export type CliCheckStage = 'local' | 'remote'

export interface CliPrerequisite {
  /** Display name, e.g. `Node.js`. */
  name: string
  /** Required range in display form, e.g. `≥ 18.20`. */
  required: string
  /** Version found on this machine; absent when not found. */
  found?: string
  satisfied: boolean
}

export interface CliManualMethod {
  /** One short sentence telling the user what to do. */
  note: string
  /** Display-only argv the user can copy into a terminal; never executed by the Client. */
  command?: string[]
  /** Official documentation page from the Host's built-in source list. */
  guideUrl?: string
}

export interface CliInstallOffer {
  method: 'npm' | 'script' | 'desktop' | 'manual'
  /** Where the CLI lands by default, in display form (`~/.local/bin/agy`). */
  defaultLocation?: string
  /** Only ZCode, WorkBuddy CN and WorkBuddy. */
  selectableLocation: boolean
  /** Official script URL shown in the row; from the Host's built-in list. */
  scriptUrl?: string
  prerequisites: CliPrerequisite[]
  guideUrl?: string
  /** Experimental CLIs are marked in the description. */
  experimental?: boolean
}

export interface CliUpdateEntry {
  cli: ActiveCliId
  group: CliUpdateGroup
  /** Present while this row is being read; the row keeps its last group meanwhile. */
  stage?: CliCheckStage
  installed: boolean
  source?: CliInstallSource
  /** True when the npm source is not the official registry (`npm 全局安装 · 国内镜像`). */
  mirrored?: boolean
  currentVersion?: string
  /** Desktop app version is separate from the bundled CLI version. */
  appVersion?: string
  /** Nonblocking compatibility/channel/migration notice, shown before updating. */
  notice?: string
  /** Verified installation channel, never supplied by the Client. */
  channel?: string
  /** Newest release on the source. */
  latestVersion?: string
  /** Newest release this plugin supports; differs from `latestVersion` for OpenCode V1 compatibility. */
  latestCompatibleVersion?: string
  reason?: CliUpdateReason
  /** Short safe text for `failed` rows, e.g. the HTTP status. */
  reasonDetail?: string
  /** Workers currently using this CLI; update is disabled while > 0. */
  busyWorkers?: number
  manual?: CliManualMethod
  install?: CliInstallOffer
  /** Opaque fingerprint digest of the checked installation; `startCliOperation` refuses when it no longer matches. */
  planToken?: string
  /** The updater's own receipt says the code is updated but later steps are still owed (Hermes); the row offers 「重试」. */
  incomplete?: CliUpdateIncomplete
  /** Epoch ms of the last local read and the last release-source read. */
  checkedAt?: number
  latestCheckedAt?: number
}

/**
 * "Code updated, follow-up steps not finished": read from the updater's own receipt, never inferred.
 * Not a success and not a failure; a retry continues from the owed steps without re-applying the code.
 */
export interface CliUpdateIncomplete {
  /** Step names the receipt reports as failed or owed, e.g. `build`. */
  steps: string[]
  /** One redacted, shortened line from the updater's log naming the cause; absent when the log has none. */
  detail?: string
  /** Finished operation only, after a rename stayed blocked: processes running from the install directory. Absent = not listed or unreadable. */
  processes?: { name: string; pid: number }[]
}
export const cliUpdateIncompleteSchema = z.object({
  steps: z.array(z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/)).max(8),
  detail: z.string().min(1).max(320).optional(),
  processes: z.array(z.object({ name: z.string().min(1).max(64), pid: z.number().int().positive() }).strict()).max(8).optional(),
}).strict()

/** Download progress built from real bytes only; no invented percentages. */
export interface CliDownloadProgress {
  /** False when the external command does not expose bytes ("下载进度无法读取"). */
  readable: boolean
  channel?: 'official' | 'takeover'
  stage?: string
  elapsedSeconds?: number
  byteProgress?: boolean
  /** Explicitly distinguish byte counts without a denominator from phase-only progress. */
  byteProgressState?: 'none' | 'unknown-total' | 'known-total'
  /** Real observed step/package ordinal, independent of any byte percentage. */
  currentStep?: number
  totalSteps?: number
  stepName?: string
  /** downloadedBytes / totalBytes / resumeCount are sums across these files. */
  fileCount?: number
  completedFiles?: number
  reason?: CliChannelReason
  /** Epoch milliseconds; only meaningful for OFFICIAL_RECENT_FAILURE. */
  officialFailedAt?: number
  downloadedBytes?: number
  totalBytes?: number
  bytesPerSecond?: number
  /** Automatic resumes after a stall, interruption or slow window; at most 200. */
  resumeCount: number
  /** External-command retries, not HTTP Range resumes. */
  retryCount?: number
  /** Host currently supplying the plugin-owned download. */
  sourceHost?: string
  /** Seconds since the last byte, shown while waiting for the stall check. */
  stalledSeconds?: number
}

export const CLI_CHANNEL_REASONS = ['OFFICIAL_MANUAL', 'OFFICIAL_INTERRUPTED', 'OFFICIAL_STALLED', 'OFFICIAL_RESTARTED', 'OFFICIAL_SLOW', 'OFFICIAL_DEADLINE', 'OFFICIAL_BUDGET', 'OFFICIAL_EXIT', 'OFFICIAL_RECENT_FAILURE', 'ALREADY_LATEST', 'UPDATE_LOCKED'] as const
export type CliChannelReason = (typeof CLI_CHANNEL_REASONS)[number]
const nonnegative = z.number().finite().nonnegative()
export const cliDownloadProgressSchema = z.object({
  readable: z.boolean(), channel: z.enum(['official', 'takeover']).optional(), stage: z.string().max(2048).optional(),
  elapsedSeconds: nonnegative.optional(), byteProgress: z.boolean().optional(),
  byteProgressState: z.enum(['none', 'unknown-total', 'known-total']).optional(),
  currentStep: nonnegative.int().optional(), totalSteps: nonnegative.int().positive().optional(), stepName: z.string().trim().min(1).max(2048).optional(),
  downloadedBytes: nonnegative.optional(), totalBytes: nonnegative.optional(), bytesPerSecond: nonnegative.optional(),
  resumeCount: nonnegative.int(), retryCount: nonnegative.int().optional(), sourceHost: z.string().max(253).optional(),
  stalledSeconds: nonnegative.optional(), fileCount: nonnegative.int().optional(), completedFiles: nonnegative.int().optional(),
  reason: z.enum(CLI_CHANNEL_REASONS).optional(), officialFailedAt: nonnegative.optional(),
}).superRefine((p, ctx) => {
  if (p.officialFailedAt !== undefined && p.reason !== 'OFFICIAL_RECENT_FAILURE') ctx.addIssue({ code: 'custom', message: '官方失败时间只允许用于近期官方失败原因' })
  if (p.byteProgress !== undefined && p.byteProgress !== p.readable) ctx.addIssue({ code: 'custom', message: '字节进度标记与可读性不一致' })
  if (p.byteProgress === false && [p.downloadedBytes, p.totalBytes, p.bytesPerSecond].some(v => v !== undefined)) ctx.addIssue({ code: 'custom', message: '阶段进度不能携带字节值' })
  if (p.fileCount !== undefined && p.completedFiles !== undefined && p.completedFiles > p.fileCount) ctx.addIssue({ code: 'custom', message: '已完成文件数超过合计' })
  if ([p.currentStep, p.totalSteps, p.stepName].some(v => v !== undefined) && (p.currentStep === undefined || p.totalSteps === undefined || p.stepName === undefined || p.currentStep > p.totalSteps)) ctx.addIssue({ code: 'custom', message: '阶段步数必须包含当前步、总步数和步骤名，且当前步不能超过总步数' })
  if (p.byteProgressState === 'none' && (p.readable || p.byteProgress === true || [p.downloadedBytes, p.totalBytes, p.bytesPerSecond].some(v => v !== undefined))) ctx.addIssue({ code: 'custom', message: '无字节进度状态不能携带字节值' })
  if (p.byteProgressState && p.byteProgressState !== 'none' && (!p.readable || p.byteProgress === false || p.downloadedBytes === undefined || (p.byteProgressState === 'known-total') !== (p.totalBytes !== undefined))) ctx.addIssue({ code: 'custom', message: '字节进度状态必须匹配已接收字节与总量是否已知' })
})

export const CLI_OPERATION_PHASES = [
  'preparing',
  'downloading',
  'verifying-download',
  'installing',
  'awaiting-user',
  'verifying-installation',
  'cancelling',
  'succeeded',
  /** Code updated, follow-up steps owed (`operation.incomplete`); neither success nor failure. */
  'incomplete',
  'failed',
  'cancelled',
  'cleanup-unconfirmed',
] as const
export type CliOperationPhase = (typeof CLI_OPERATION_PHASES)[number]
export const CLI_OPERATION_TERMINAL: readonly CliOperationPhase[] = ['succeeded', 'incomplete', 'failed', 'cancelled', 'cleanup-unconfirmed']

export const CLI_OPERATION_ERRORS = [
  'NETWORK',
  'STALL_LIMIT',
  'DOWNLOAD_TIMEOUT',
  'INSTALL_TIMEOUT',
  'VERIFY_TIMEOUT',
  'INTEGRITY_MISMATCH',
  'EXIT_CODE',
  'VERSION_UNCHANGED',
  'VERSION_MISMATCH',
  'IDENTITY_CHANGED',
  'PLAN_EXPIRED',
  'PERMISSION_DENIED',
  'FILE_LOCKED',
  'UPDATE_LOCKED',
  'OFFICIAL_UNAVAILABLE',
  'PREREQUISITE_MISSING',
  'LOCATION_INVALID',
  'CLI_BUSY',
  'CLEANUP_UNCONFIRMED',
  'UNKNOWN',
] as const
export type CliOperationErrorCode = (typeof CLI_OPERATION_ERRORS)[number]

export const cliCancellationCheckSchema = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('unchanged'), version: z.string().min(1).max(128) }).strict(),
  z.object({ outcome: z.literal('advanced'), version: z.string().min(1).max(128) }).strict(),
  z.object({ outcome: z.literal('broken'), reason: z.string().min(1).max(32768) }).strict(),
])
export type CliCancellationCheck = z.infer<typeof cliCancellationCheckSchema>

export interface CliUpdateOperation {
  id: string
  intent: 'update' | 'install'
  cli: ActiveCliId
  phase: CliOperationPhase
  startedAt: number
  finishedAt?: number
  beforeVersion?: string
  targetVersion?: string
  afterVersion?: string
  /** Display-only argv actually run (with `--registry` when a mirror is used). */
  command?: string[]
  /** Where integrity values came from when a mirror was used. */
  integritySource?: string
  progress?: CliDownloadProgress
  /** Present only while an eligible official process is running or stopping for takeover. */
  officialTakeover?: 'available' | 'pending'
  /** This run continues an update whose code is already applied: only the owed follow-up steps are redone. */
  resume?: boolean
  /** Present with phase `incomplete`. */
  incomplete?: CliUpdateIncomplete
  /** Read-only verification after cancellation and cleanup; absent when inconclusive. */
  cancellationCheck?: CliCancellationCheck
  /** Plain text, ANSI stripped, secrets redacted, last 32 KiB. */
  outputTail: string
  installDirectory?: string
  error?: { code: CliOperationErrorCode; message: string; retryable: boolean }
}

/** Host-wide page state. `revision` grows on every change and orders stream updates. */
export interface CliUpdateSnapshot {
  revision: number
  /** `preloading` = background low-load pass; `checking` = foreground check the page asked for. */
  activity: 'idle' | 'preloading' | 'checking'
  /** Last finished full check, epoch ms. */
  checkedAt?: number
  entries: CliUpdateEntry[]
  /** The single running operation, if any. */
  operation?: CliUpdateOperation
  /** CLIs waiting in the "update all" queue, in order. */
  queue: ActiveCliId[]
  /** Last finished operation per CLI, shown until the user's next full check (`check('all')`). */
  results: CliUpdateOperation[]
}

export const CLI_DOWNLOAD_SOURCES = ['follow', 'official', 'npmmirror', 'custom'] as const
export type CliDownloadSource = (typeof CLI_DOWNLOAD_SOURCES)[number]
export const OFFICIAL_NPM_REGISTRY = 'https://registry.npmjs.org/'
export const NPMMIRROR_REGISTRY = 'https://registry.npmmirror.com/'

export interface CliDownloadSourceSettings {
  source: CliDownloadSource
  /** Only for `custom`: https, no user name or password. */
  customUrl?: string
  /** Registry from this machine's npm config, shown for `follow`. */
  followRegistry?: string
}

/** Result of picking or checking an install directory for ZCode, WorkBuddy CN or WorkBuddy. */
export interface CliInstallDirectoryCheck {
  /** Absolute path; '' when the picker was dismissed or the default location is meant. */
  path: string
  freeBytes?: number
  requiredBytes?: number
  /** Present when the location cannot be used; the Client disables 「开始安装」. */
  problem?: 'ADMIN_REQUIRED' | 'NO_SPACE' | 'NOT_EMPTY' | 'INVALID'
  message?: string
}

export interface CliDownloadSourceTest {
  ok: boolean
  /** Round trip in ms when ok. */
  elapsedMs?: number
  message?: string
}

/** Validation shared by Host and Client for a custom registry. */
export function customRegistryProblem(value: string): string | undefined {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return '请输入完整的地址，例如 https://npm.example.com/'
  }
  if (url.protocol !== 'https:') return '只接受 https 地址'
  if (url.username || url.password) return '地址里不能包含用户名或密码'
  if (url.search || url.hash) return '地址里不能包含查询参数'
  return undefined
}

/** Display order inside every section follows the navigation order of CLI_IDS. */
export function cliUpdateGroupLabel(group: CliUpdateGroup): string {
  return {
    checking: '检查中',
    failed: '检查失败',
    updatable: '可更新',
    manual: '需要手动更新',
    channel: '由原渠道管理',
    latest: '已是最新',
    notInstalled: '未安装',
  }[group]
}

/** Bound to an operation ID so a delayed click cannot switch a newer update of the same CLI. */
export const cliTakeoverRequestSchema = z.object({
  cli: z.enum(CLI_IDS), operationId: z.string().trim().min(1).max(256),
}).strict()
export const cliTakeoverResultSchema = z.object({
  operationId: z.string().trim().min(1).max(256),
  status: z.enum(['switched', 'already-switched', 'finished', 'not-official', 'cancelled', 'cleanup-unconfirmed']),
}).strict()
export type CliTakeoverResult = z.infer<typeof cliTakeoverResultSchema>
