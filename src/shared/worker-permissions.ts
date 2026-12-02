import { cliOf, type CliId, type Worker, type WorkerLevel } from './types.ts'

/** The parent conversation's DSH sandbox tier, which a Worker without its own level follows. */
export type ParentAccess = 'read-only' | 'workspace-write' | 'danger-full-access'

export interface WorkerLevelOption {
  value: WorkerLevel
  name: string
  description: string
}
export interface WorkerPermissionState {
  /** The level this Worker runs with now: its own choice, else the parent's. */
  currentValue: WorkerLevel
  /** Every level this CLI offers. */
  options: WorkerLevelOption[]
  /** The plan switch is separate from the level. */
  plan: { supported: boolean; active: boolean }
  writable: boolean
  reason?: string
}

const PARENT_LEVEL: Record<ParentAccess, WorkerLevel> = { 'read-only': 'ask', 'workspace-write': 'auto', 'danger-full-access': 'full' }
const ACCESS: Record<WorkerLevel, ParentAccess> = { ask: 'read-only', auto: 'workspace-write', full: 'danger-full-access' }

/** The level a parent tier stands for. */
export const parentLevel = (access: ParentAccess): WorkerLevel => PARENT_LEVEL[access]
/**
 * The level a run uses. A level the user chose in the Worker menu applies to
 * every turn, the main Agent's included (2026-10-29 decision); a Worker
 * without one follows the parent.
 */
export function effectiveLevel(level: WorkerLevel | undefined, access: ParentAccess): WorkerLevel {
  return level ?? PARENT_LEVEL[access]
}
/** The launch tier adapters receive for a level. */
export const levelAccess = (level: WorkerLevel): ParentAccess => ACCESS[level]

const ASK = { name: '询问', description: '读取和只读命令直接执行；改文件和有副作用的命令先问你，拒绝就不改。' }
const AUTO = {
  name: '自动审批',
  description: '使用此 CLI 原生的自动审批，由 CLI 自行判断放行，可能放行工作区外的操作；它仍要确认的请求会问你。',
}
const FULL = { name: '完全权限', description: '使用此 CLI 原生的完全权限，不再询问。' }
// OpenCode/MiMo rules cannot tell read-only commands apart, so every command asks.
const HTTP_ASK = { name: '询问', description: '读取直接执行；改文件、执行命令和工作区外的操作先问你，拒绝就不改。' }
// Pi's tool_call gate asks per tool, so every command asks as well.
const PI_ASK = { name: '询问', description: '读取直接执行；改文件和执行命令先问你，拒绝就不改。' }
/**
 * Names follow what each CLI can really do (2026-10-29 decision): a first item
 * that cannot ask is named for its actual behavior or absent, and a CLI with
 * no native auto-approval names its middle level for its native edit mode.
 */
const LEVELS: Partial<Record<CliId, { ask?: typeof ASK; auto: typeof AUTO; full?: typeof FULL }>> = {
  codex: { ask: ASK, auto: AUTO },
  claude: { ask: ASK, auto: AUTO },
  kimi: {
    ask: {
      name: '仅工作区编辑',
      description: '使用 Kimi 原生默认模式：工作目录是 Git 仓库时，仓库内的文件编辑自动批准；命令和其他改动先问你。不是 Git 仓库时，编辑也先问你。',
    },
    auto: AUTO,
  },
  qoder: { ask: ASK, auto: AUTO },
  qodercn: { ask: ASK, auto: AUTO },
  codebuddy: { ask: ASK, auto: { name: '自动审批', description: '使用 CodeBuddy 原生 Auto：由其 AI 审查逐项放行或拦截；被拦截的操作不会再问你。' } },
  // 询问 runs TRAE's native read-only sandbox with on-request approval reviewed by the user.
  traecn: { ask: ASK, auto: { name: '仅工作区编辑', description: 'TRAE 原生 Workspace Edit 模式：工作区内的读写和命令自动批准；改工作区外的文件先问你。' } },
  workbuddycn: { ask: ASK, auto: AUTO },
  workbuddy: { ask: ASK, auto: AUTO },
  grok: { ask: ASK, auto: AUTO },
  mimo: { ask: HTTP_ASK, auto: AUTO },
  antigravity: {
    ask: { name: '仅规划', description: 'Antigravity 无法把授权请求转给你，此档以原生规划模式运行，只出方案、不改文件。' },
    auto: AUTO,
  },
  zcode: { ask: ASK, auto: { name: '仅工作区编辑', description: '使用 ZCode 原生编辑模式：文件编辑自动批准，命令等其他操作先问你。' } },
  opencode: { ask: HTTP_ASK, auto: { name: '仅工作区编辑', description: '工作区内的文件编辑自动批准；命令和工作区外的操作先问你。' } },
  hermes: { auto: AUTO },
  doubao: {
    ask: {
      name: '询问',
      description: '豆包直接执行工作区内的改动和命令。需要确认的操作会在本轮被拒绝，包括删除、下载并执行，以及在 macOS 上写入工作区外的文件。Windows 版没有沙箱，工作区外写入会直接执行。本轮结束后会列出被拒操作并询问你。允许后在同一会话重做，重做的整轮都会自动放行。',
    },
    auto: {
      name: '自动审批',
      description: '由豆包 CLI 自行判断并自动放行所有操作，包括写入工作区外的文件和联网；不会询问你。',
    },
    full: { name: '完全权限', description: '使用豆包 CLI 原生完全权限，跳过审批和沙箱，允许不受限的文件和网络访问。' },
  },
  pi: {
    ask: PI_ASK,
    auto: { name: '自动批准编辑', description: '文件编辑自动批准（Pi 不限制编辑目录）；命令先问你。' },
  },
  omp: {
    ask: ASK,
    auto: { name: '自动批准编辑', description: '使用 OMP 原生 write 模式：文件编辑自动批准，命令先问你；不限制编辑目录。' },
  },
}

/** Every level this CLI offers, regardless of the parent. */
export function cliLevelOptions(cli: CliId): WorkerLevelOption[] {
  const levels = LEVELS[cli]
  if (!levels) return []
  return [
    ...(levels.ask ? [{ value: 'ask' as const, ...levels.ask }] : []),
    { value: 'auto' as const, ...levels.auto },
    { value: 'full' as const, ...(levels.full ?? FULL) },
  ]
}
/** This CLI's name for a level, as the timeline and menu show it. */
export function levelName(cli: CliId, level: WorkerLevel): string {
  return cliLevelOptions(cli).find((option) => option.value === level)?.name ?? FULL.name
}
/**
 * The tier a dispatched turn actually runs with, stated in the dispatch receipt
 * so the main Agent reports it as is (it must not infer 询问 for a Worker that
 * follows a parent preset of 自动审批). It does not change the tier rules.
 */
export interface WorkerPermissionReceipt {
  level: WorkerLevel | 'plan'
  name: string
  source: 'worker' | 'parent' | 'plan'
  summary: string
}
export function workerPermissionReceipt(cli: CliId, mode: 'plan' | 'accept-edits', level: WorkerLevel | undefined,
  parent: { sandbox: ParentAccess; planMode: boolean }): WorkerPermissionReceipt {
  if (mode === 'plan' || parent.planMode)
    return { level: 'plan', name: '规划模式', source: 'plan', summary: '本轮权限：规划模式（只读，不改文件）' }
  const effective = effectiveLevel(level, parent.sandbox), name = levelName(cli, effective)
  return level === undefined
    ? { level: effective, name, source: 'parent', summary: `本轮权限：${name}（此 Worker 未选过档位，跟随主对话权限预设）` }
    : { level: effective, name, source: 'worker', summary: `本轮权限：${name}（用户为此 Worker 选定的档位）` }
}
/** Antigravity's 仅规划 runs its first item as a native plan launch. */
export const askRunsAsPlan = (cli: CliId): boolean => cli === 'antigravity'

export function workerLaunchMode(worker: Pick<Worker, 'mode' | 'preference'>, access?: ParentAccess) {
  return access === 'read-only' && askRunsAsPlan(cliOf(worker.preference)) ? 'plan' : worker.mode
}

/**
 * Whether a Worker without its own level may run while the parent is 仅可查看.
 * Hermes has no first item. Antigravity cannot relay approval requests. The
 * first level of Kimi allows workspace edits. Doubao asks only after a turn
 * and can already have run workspace edits and commands.
 */
export const runsUnderViewOnly = (cli: CliId): boolean =>
  !!LEVELS[cli]?.ask && cli !== 'kimi' && cli !== 'antigravity' && cli !== 'doubao'

/** The menu always lists every level this CLI offers, whatever the parent's tier. */
export function workerLevelOptions(worker: Pick<Worker, 'preference'>): WorkerLevelOption[] {
  return cliLevelOptions(cliOf(worker.preference))
}

/** Whether the CLI has a native plan mode this plugin can launch. */
export function workerPlanSupported(worker: Pick<Worker, 'preference' | 'transport'>): boolean {
  const cli = cliOf(worker.preference)
  return cli !== 'hermes' && cli !== 'harness' && cli !== 'qoder' && cli !== 'qodercn' && cli !== 'doubao' &&
    (cli !== 'kimi' || worker.transport === 'kimi-acp-v1')
}
