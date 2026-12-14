import { CatalogChoiceUnavailable } from './catalog-choice-unavailable.ts'
import { withCodebuddyCatalogSnapshot } from './codebuddy-account.ts'
import { isWorkBuddyCli } from './workbuddy-variant.ts'
import { withWorkBuddyMetadataSnapshot } from './workbuddy-metadata.ts'
import {
  catalogFor,
  discoverDoubaoCatalog,
  readDoubaoAccount,
  resolveCliExecutable,
  validatePreference,
  type Catalog,
} from './adapters.ts'
import { CliAccountBindingError, readCliAccountBinding } from './cli-account-binding.ts'
import { withWindowsAgyAccountSnapshot } from './agy-windows-account.ts'
import { withQoderCatalogSnapshot } from './qoder-accounts.ts'
import { ModelUnavailableError, resolveModel } from '../shared/models.ts'
import { cliOf, type CliId, type Preference } from '../shared/types.ts'
import type { ProcessBackend, RuntimeConfig } from './process.ts'

export const ACCOUNT_CHANGED = '账号已变更，请重新选择或新建任务'

export interface AuthorizedCatalog {
  catalog: Catalog
  binding: string
  doubao?: { executable: string; project: string; expiresAt: number; sourceRevision?: number }
}

export type AuthorizedSelection = AuthorizedCatalog & { preference: Preference }

/** Private authorization state: never spread this object into a Remote response. */
export async function authorizedCatalog(
  cli: CliId,
  backend: ProcessBackend,
  config: RuntimeConfig,
  project: string,
  signal: AbortSignal,
  expected?: string,
): Promise<AuthorizedCatalog> {
  try {
    return await authorizedCatalogOnce(cli, backend, config, project, signal, expected)
  } catch (error) {
    // The account changed while its catalog was read: read the one signed in now,
    // silently, unless the caller holds a specific account.
    if (expected || !(error instanceof Error) || error.message !== ACCOUNT_CHANGED) throw error
    signal.throwIfAborted()
    return authorizedCatalogOnce(cli, backend, config, project, signal)
  }
}

async function authorizedCatalogOnce(
  cli: CliId,
  backend: ProcessBackend,
  config: RuntimeConfig,
  project: string,
  signal: AbortSignal,
  expected?: string,
): Promise<AuthorizedCatalog> {
  if (cli === 'doubao') {
    const executable = await resolveCliExecutable(cli, backend, config, signal)
    const sourceRevision = config.cliExecutablePaths?.revision(cli)
    const readBinding = () =>
      readCliAccountBinding(cli, backend, config, project, signal).catch((error) => {
        signal.throwIfAborted()
        if (!(error instanceof CliAccountBindingError)) throw error
        return undefined
      })
    const binding = await readBinding()
    if (expected && binding !== expected) throw new Error(ACCOUNT_CHANGED)
    const status = await readDoubaoAccount(backend, config, executable, project, signal)
    if (status.state !== 'authenticated') throw new Error(status.summary)
    if (!binding) throw new CliAccountBindingError(cli)
    const catalog = await discoverDoubaoCatalog(backend, config, executable, project, signal)
    if (binding !== (await readBinding())) throw new Error(ACCOUNT_CHANGED)
    if (!catalog.models.length) throw new Error('暂无可确认的可用模型，请登录或刷新')
    return {
      catalog,
      binding,
      doubao: { executable, project, expiresAt: Date.now() + 5_000, sourceRevision },
    }
  }
  // traecn uses the normal before/after auth.json binding checks; no Qoder SDK snapshot.
  const discover = async () => {
    const binding = await readCliAccountBinding(cli, backend, config, project, signal)
    if (expected && binding !== expected) throw new Error(ACCOUNT_CHANGED)
    const catalog = await catalogFor(cli, backend, config, project, signal)
    // Keep the second CodeBuddy binding read inside the one-query scope; local login/site are still re-read.
    if (
      cli === 'codebuddy' &&
      binding !== (await readCliAccountBinding(cli, backend, config, project, signal))
    )
      throw new Error(ACCOUNT_CHANGED)
    return { binding, catalog }
  }
  const { binding, catalog } =
    cli === 'codebuddy'
      ? await withCodebuddyCatalogSnapshot(
          backend,
          config,
          await resolveCliExecutable(cli, backend, config, signal),
          signal,
          discover,
        )
      : isWorkBuddyCli(cli)
        ? await withWorkBuddyMetadataSnapshot(
            cli,
            await resolveCliExecutable(cli, backend, config, signal),
            project,
            signal,
            discover,
          )
        : cli === 'qoder' || cli === 'qodercn'
          ? await withQoderCatalogSnapshot(
              backend,
              config,
              await resolveCliExecutable(cli, backend, config, signal),
              project,
              signal,
              discover,
              cli,
            )
          : cli === 'antigravity' && process.platform === 'win32'
            ? await withWindowsAgyAccountSnapshot(backend, config, signal, discover)
            : await discover()
  signal.throwIfAborted()
  // Qoder verifies fresh complete local sources after its combined native
  // account/catalog operation. Other protocols re-read their native binding.
  if (
    !isWorkBuddyCli(cli) &&
    cli !== 'qoder' &&
    cli !== 'qodercn' &&
    cli !== 'codebuddy' &&
    binding !== (await readCliAccountBinding(cli, backend, config, project, signal))
  )
    throw new Error(ACCOUNT_CHANGED)
  if (catalog.cli !== cli) throw new Error('CLI 模型目录身份不匹配')
  if (!catalog.models.length) throw new Error('暂无可确认的可用模型，请登录或刷新')
  return { catalog, binding }
}

export async function authorizeSelection(
  preference: Preference,
  backend: ProcessBackend,
  config: RuntimeConfig,
  project: string,
  signal: AbortSignal,
  expected?: string,
): Promise<AuthorizedSelection> {
  const cli = cliOf(preference)
  const result = await authorizedCatalog(cli, backend, config, project, signal, expected)
  try {
    validatePreference(preference, result.catalog)
  } catch (error) {
    if (error instanceof ModelUnavailableError && (isWorkBuddyCli(cli) || cli === 'zcode'))
      throw new CatalogChoiceUnavailable(result)
    throw error
  }
  return { ...result, preference: resolveModel(preference, result.catalog.models) }
}

/** Consulted only by the run that received this private follow-up admission. */
export async function reuseDoubaoSelection(
  admission: AuthorizedSelection,
  preference: Preference,
  backend: ProcessBackend,
  config: RuntimeConfig,
  project: string,
  signal: AbortSignal,
  expected: string,
) {
  const proof = admission.doubao
  if (
    !proof ||
    proof.project !== project ||
    Date.now() >= proof.expiresAt ||
    config.cliExecutablePaths?.revision('doubao') !== proof.sourceRevision ||
    admission.binding !== expected ||
    cliOf(preference) !== 'doubao' ||
    admission.preference.model !== preference.model ||
    admission.preference.effort !== preference.effort
  )
    return
  const binding = await readCliAccountBinding('doubao', backend, config, project, signal).catch((error) => {
    if (!(error instanceof CliAccountBindingError)) throw error
    return undefined
  })
  if (binding !== expected) throw new Error(ACCOUNT_CHANGED)
  return proof
}
