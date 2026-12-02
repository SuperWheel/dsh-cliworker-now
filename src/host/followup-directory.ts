import { realpathSync } from 'node:fs'
import type { Worker } from '../shared/types.ts'
import type { WorkerRuntime } from './runtime.ts'
import {
  assertIsolatedCopy,
  createIsolatedWorkspace,
  isolationRoot,
  removeIsolatedWorkspace,
  workspacePaths,
} from './isolated-workspace.ts'

/** Called inside prepareFollowup's reservation, before starting any account or catalog process. */
export async function followupDirectory(runtime: WorkerRuntime, worker: Worker, signal: AbortSignal) {
  const isolation = worker.isolation
  if (!isolation) return worker.project
  const root = isolationRoot(runtime.storage.directory)
  const expected = workspacePaths(realpathSync(root), worker.id, worker.project).copy
  if (expected !== isolation.path) throw new Error('隔离副本路径与会话记录不一致，请新建对话')
  if (isolation.state !== 'released') return assertIsolatedCopy(root, worker.id, worker.project)

  // Merge/discard removed this copy. Rebuild it at the session's bound path before
  // metadata discovery, so project-level CLI configuration is available to both checks.
  signal.throwIfAborted()
  worker.isolation = { state: 'preparing', path: expected }
  runtime.storage.save(worker)
  runtime.changed()
  try {
    const created = await createIsolatedWorkspace({
      root,
      workerId: worker.id,
      project: worker.project,
      signal,
    })
    signal.throwIfAborted()
    worker.isolation = {
      state: 'ready',
      path: created.path,
      createdAt: new Date().toISOString(),
      ...(created.skippedLinks ? { skippedLinks: created.skippedLinks } : {}),
    }
    runtime.storage.save(worker)
    runtime.storage.append(worker, { kind: 'diagnostic', text: '已重新创建隔离副本', detail: created.path })
    return assertIsolatedCopy(root, worker.id, worker.project)
  } catch (error) {
    await removeIsolatedWorkspace(root, worker.id)
    worker.isolation = isolation
    runtime.storage.save(worker)
    throw error
  } finally {
    runtime.changed()
  }
}
