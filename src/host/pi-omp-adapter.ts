import { prepareOmpNativesDirectory } from './temporary-tree.mjs'
import { mkdir, mkdtemp, realpath, writeFile, lstat, open, rename, rm, chmod } from 'node:fs/promises'
import { constants, existsSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { dirname, join, resolve, toNamespacedPath } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CLI_LABELS, EFFORTS, type ModelChoice, type TaskMode } from '../shared/types.ts'
import { catalogNoticeOf, explainPiOmpScope } from './catalog-notice.ts'
import { ProcessCleanupUnconfirmedError } from './process.ts'

import { snapshotPiOmpNative, safePiOmpAncestors, type PiOmpNativeOptions } from './pi-omp-native.ts'
import { finishPiOmpRefresh } from './pi-omp-refresh.mjs'
import { acquireOwnAccountLease, ownAccountBusy } from './own-account-lease.mjs'
import { assertPiOmpRefreshSources, assertPiOmpRefreshCache } from './pi-omp-refresh.mjs'
import { createPiOmpControl, createNativeStopControl, createNativeApprovalControl } from './pi-omp-control.mjs'
import { buildNativeHarnessInjection } from './native-harness-injection.mjs'
import type { NativeHarnessConnection } from './native-harness-tools.ts'
import type { NativeAttachment } from './native-attachments.mjs'
import type { NativeAccess, NativeApprovalDecision } from './native-approval-policy.ts'
import { checkPiInstallationIntegrity } from './pi-installation.mjs'

export type PiOmpCli = 'pi' | 'omp'
export type PiOmpMetadataPhase = 'native-candidates' | 'account-scope'
export type PiOmpMetadataCapture = (
  argv: string[],
  env?: Record<string, string>,
  phase?: PiOmpMetadataPhase,
  scope?: { leaseDirectory?: string },
) => Promise<string>
export interface PiOmpInput extends PiOmpNativeOptions {
  maxLineBytes?: number
  maxRunBytes?: number
  maxNativeLineBytes?: number
  maxToolPreviewBytes?: number
  managedCredentials?: boolean
  cli: PiOmpCli
  executable: string
  project: string
  preference: { model: string; effort: string }
  mode: TaskMode
  /** The Worker's effective level; below full access Pi asks through its tool_call gate. */
  access?: NativeAccess
  prompt: string
  attachments?: readonly NativeAttachment[]
  conversationId?: string
  stateDirectory: string
  harnessTools?: NativeHarnessConnection
}
const bridgePath = () => {
  const here = dirname(fileURLToPath(import.meta.url))
  for (const candidate of [join(here, 'pi-omp-bridge.mjs'), resolve(here, '../../pi-omp-bridge.mjs')])
    if (existsSync(candidate)) return candidate
  throw new Error('Pi/OMP bridge 未安装，请重新构建插件')
}
async function privateDirectory(path: string) {
  await safePiOmpAncestors(path)
  await mkdir(path, { recursive: true, mode: 0o700 })
  const info = await lstat(path)
  if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Unsafe Pi/OMP state directory symlink')
  if (process.platform === 'win32') {
    // Node's POSIX directory descriptor/chmod path is not supported on Windows.
    // Match account preparation: pin the path and inode around the path-based operation.
    const canonical = await realpath(path)
    await chmod(path, 0o700)
    const current = await lstat(path)
    if (
      current.isSymbolicLink() ||
      !current.isDirectory() ||
      info.dev !== current.dev ||
      info.ino !== current.ino ||
      (await realpath(path)) !== canonical
    )
      throw new Error('Pi/OMP state directory changed while opening')
    return canonical
  }
  const handle = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
  try {
    const opened = await handle.stat()
    if (info.dev !== opened.dev || info.ino !== opened.ino)
      throw new Error('Pi/OMP state directory changed while opening')
    await handle.chmod(0o700)
  } finally {
    await handle.close()
  }
  return realpath(path)
}
async function contextFor(
  input:
    | PiOmpInput
    | ({ cli: PiOmpCli; executable: string; stateDirectory: string; discover: true } & PiOmpNativeOptions),
) {
  const stateDirectory = resolve(input.stateDirectory)
  const root = await privateDirectory(stateDirectory)
  const identity =
    'discover' in input
      ? 'catalog'
      : createHash('sha256')
          .update(await realpath(input.project))
          .digest('hex')
  const cliDirectory = await privateDirectory(join(root, input.cli))
  const isolated = await privateDirectory(join(cliDirectory, identity))
  const agent = await privateDirectory(join(isolated, 'agent'))
  // Rebuild from this CLI's current sources, including on continuation.
  const native = await snapshotPiOmpNative(input.cli, agent, {
    accountRoot: input.accountRoot ?? stateDirectory,
    nativeHome: input.nativeHome,
    signal: input.signal,
    sharedOAuth: true,
  })
  const request = async (extra: Record<string, unknown> = {}) => {
    const leaseNonce = randomUUID()
    const requestDirectory = await mkdtemp(toNamespacedPath(join(isolated, 'request-')))
    const requestPath = join(requestDirectory, 'request.json')
    let control: Awaited<ReturnType<typeof createPiOmpControl>> | undefined
    let stopControl: Awaited<ReturnType<typeof createNativeStopControl>> | undefined
    let approvalControl: Awaited<ReturnType<typeof createNativeApprovalControl>> | undefined
    const temporary = join(requestDirectory, `.request-${randomUUID()}.tmp`)
    const injection = buildNativeHarnessInjection({ cli: input.cli, argv: [input.executable], env: native.env,
      connection: !('discover' in input) && !extra.metadataPhase ? input.harnessTools : undefined })
    try {
      if (!('discover' in input) && !extra.metadataPhase) {
        control = await createPiOmpControl(join(requestDirectory, 'control'))
        stopControl = await createNativeStopControl(join(requestDirectory, 'stop'))
        // OMP's native tool approvals and Pi's tool_call gate reach the Host through this mailbox.
        approvalControl = await createNativeApprovalControl(join(requestDirectory, 'approval'))
      }
      await writeFile(
        temporary,
        JSON.stringify({
          ...input,
          ...extra,
          ...(input.cli === 'omp' ? { ompNativesDirectory: await prepareOmpNativesDirectory(input.accountRoot ?? input.stateDirectory) } : {}),
          // The run capability is child-process environment only, never a
          // persisted request or native account snapshot.
          harnessTools: undefined,
          ...(control ? { controlNonce: control.nonce } : {}),
          ...(stopControl
            ? { stopNonce: stopControl.nonce, stopDirectory: join(requestDirectory, 'stop') }
            : {}),
          ...(approvalControl
            ? { approvalNonce: approvalControl.nonce, approvalDirectory: join(requestDirectory, 'approval') }
            : {}),
          stateDirectory: isolated,
          nativeRoot: native.directory,
          ...(native.leaseDirectory
            ? { leaseDirectory: native.leaseDirectory, leaseNonce, refreshReceipt: native.receipt }
            : {}),
          ...('project' in input ? { project: await realpath(input.project) } : {}),
        }),
        { flag: 'wx', mode: 0o600 },
      )
      await rename(temporary, requestPath)
    } catch (error) {
      await control?.close()
      await stopControl?.close()
      await approvalControl?.close()
      await rm(requestDirectory, { recursive: true, force: true })
      throw error
    } finally {
      await rm(temporary, { force: true })
    }
    const activeApproval = approvalControl
    return {
      argv: [process.execPath, bridgePath(), requestPath],
      env: injection.env,
      leaseDirectory: native.leaseDirectory,
      ...(control ? { steer: control.steer } : {}),
      ...(stopControl ? { stop: stopControl.stop } : {}),
      ...(activeApproval
        ? { answerApproval: (id: string, decision: NativeApprovalDecision) => activeApproval.steer(JSON.stringify(decision), id) }
        : {}),
      activate: async () => {
        if (native.leaseDirectory) {
          await acquireOwnAccountLease(native.leaseDirectory, leaseNonce)
          await assertPiOmpRefreshSources(native.leaseDirectory, native.receipt)
          await assertPiOmpRefreshCache(native.leaseDirectory, native.receipt)
        }
      },
      cleanup: async () => {
        await control?.close()
        await stopControl?.close()
        await approvalControl?.close()
        if (native.leaseDirectory)
          await finishPiOmpRefresh(native.leaseDirectory, leaseNonce, input.executable, native.receipt)
        if (control) await rm(requestDirectory, { recursive: true, force: true })
      },
    }
  }
  return { request }
}

async function confirmedCatalog(
  cli: PiOmpCli,
  context: Awaited<ReturnType<typeof contextFor>>,
  capture: PiOmpMetadataCapture,
) {
  for (const phase of ['native-candidates', 'account-scope'] as const) {
    const launch = await context.request({ metadataPhase: phase })
    let raw: unknown
    let cleanupUnconfirmed = false
    try {
      await launch.activate()
      raw = JSON.parse(
        await capture(launch.argv, launch.env, phase, { leaseDirectory: launch.leaseDirectory }),
      )
    } catch (error) {
      if (error instanceof ProcessCleanupUnconfirmedError) {
        cleanupUnconfirmed = true
        throw error
      }
      // Another reader can take the account between the two phases; that is a wait, not a broken catalog.
      if (ownAccountBusy(error)) throw error
      throw new Error('无法读取 Pi/OMP 原生模型目录，请检查本机配置')
    } finally {
      if (!cleanupUnconfirmed) await launch.cleanup()
    }
    if (phase === 'account-scope') return parseAccountScope(raw, cli)
    if (
      !raw ||
      typeof raw !== 'object' ||
      (raw as any).phase !== phase ||
      !Number.isSafeInteger((raw as any).count) ||
      (raw as any).count < 0
    )
      throw new Error('Invalid Pi/OMP candidate phase result')
  }
  throw new Error('Missing Pi/OMP account scope')
}

/** The bridge validates exact native model capabilities before sending any prompt. */
export async function preparePiOmp(
  input: PiOmpInput,
  capture?: PiOmpMetadataCapture,
): Promise<{
  argv: string[]
  env?: Record<string, string>
  leaseDirectory?: string
  activate: () => Promise<void>
  cleanup: () => Promise<void>
  steer?: (message: string, requestId: string, signal?: AbortSignal) => Promise<void>
  stop?: () => Promise<void>
  answerApproval?: (id: string, decision: NativeApprovalDecision) => Promise<void>
}> {
  if (input.cli !== 'pi' && input.cli !== 'omp') throw new Error('Unsupported Pi/OMP CLI')
  if (!/^[A-Za-z0-9_.:-]+\/[^\s\x00-\x1f]+$/.test(input.preference.model))
    throw new Error('Pi/OMP 需要原生 provider/model 选型')
  if (!(EFFORTS as readonly string[]).includes(input.preference.effort))
    throw new Error('Unsupported native model effort')
  if (!['plan', 'accept-edits'].includes(input.mode)) throw new Error('Unsupported task mode')
  if (!input.prompt.trim()) throw new Error('Prompt must not be empty')
  const context = await contextFor(input)
  // Preparing a request is reversible. Execution requires the Host's two
  // captures on this exact snapshot; an unconfirmed request cannot send prompts.
  const catalog = capture ? await confirmedCatalog(input.cli, context, capture) : undefined
  if (catalog && !catalog.length) throw new Error(catalogNoticeOf(catalog))
  return context.request(catalog ? { confirmedCatalog: catalog } : {})
}
export async function discoverPiOmp(
  cli: PiOmpCli,
  executable: string,
  capture: PiOmpMetadataCapture,
  stateDirectory: string,
  options: PiOmpNativeOptions & { managedCredentials?: boolean } = {},
): Promise<ModelChoice[]> {
  if (cli !== 'pi' && cli !== 'omp') throw new Error('Unsupported Pi/OMP CLI')
  // A truncated install names its missing dependency instead of the catalog's generic failure.
  if (cli === 'pi') await checkPiInstallationIntegrity(executable, { signal: options.signal })
  const context = await contextFor({ cli, executable, stateDirectory, discover: true, ...options })
  return confirmedCatalog(cli, context, capture)
}

function scopeCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Invalid Pi/OMP account scope result')
  return value
}

/** Older bridges returned a bare list or just the rejected credential count. */
function parseAccountScope(raw: unknown, cli: PiOmpCli): ModelChoice[] {
  const label = CLI_LABELS[cli]
  if (Array.isArray(raw)) return explainPiOmpScope(parseCatalog(raw), label, 0, 0, 0)
  const scope = raw as Record<string, unknown> | null
  if (scope?.phase !== 'account-scope') throw new Error('Invalid Pi/OMP account scope result')
  const rejected = scopeCount(scope.authenticationDenied)
  const checked = scope.credentialsChecked === undefined ? rejected : scopeCount(scope.credentialsChecked)
  const transient =
    scope.transientUnconfirmedRoutes === undefined ? 0 : scopeCount(scope.transientUnconfirmedRoutes)
  if (checked < rejected) throw new Error('Invalid Pi/OMP account scope result')
  return explainPiOmpScope(parseCatalog(scope.models), label, rejected, checked, transient)
}

function parseCatalog(raw: unknown): ModelChoice[] {
  if (!Array.isArray(raw)) throw new Error('Invalid Pi/OMP model catalog')
  const ids = new Set<string>()
  return raw.map((model): ModelChoice => {
    if (
      !model ||
      typeof model !== 'object' ||
      typeof model.id !== 'string' ||
      !/^[A-Za-z0-9_.:-]+\/[^\s\x00-\x1f]+$/.test(model.id) ||
      typeof model.label !== 'string' ||
      !Array.isArray(model.efforts) ||
      !model.efforts.length ||
      model.efforts.some((effort: unknown) => !(EFFORTS as readonly unknown[]).includes(effort)) ||
      ids.has(model.id)
    )
      throw new Error('Invalid Pi/OMP native model entry')
    ids.add(model.id)
    return {
      id: model.id,
      label: model.label,
      efforts: [...new Set(model.efforts)] as ModelChoice['efforts'],
      ...(model.cost === 'free' || model.cost === 'paid' || model.cost === 'unknown'
        ? { cost: model.cost }
        : {}),
    }
  })
}
