import type { Worker } from '../shared/types.ts'

const RETENTION_MS = 10 * 60_000

/** Terminal snapshots waiting for a display projection, grouped by Worker in completion order. */
export class CompletedRuns {
  private workers = new Map<
    string,
    Map<string, { outcome: Worker; expiresAt: number; timer: NodeJS.Timeout }>
  >()

  retain(outcome: Worker): void {
    const { id, runId } = outcome
    const runs = this.workers.get(id) ?? new Map()
    runs.set(runId, {
      outcome: structuredClone(outcome),
      expiresAt: Date.now() + RETENTION_MS,
      timer: setTimeout(() => this.read(id, runId), RETENTION_MS).unref(),
    })
    this.workers.set(id, runs)
    if (runs.size > 4) this.read(id, runs.keys().next().value!)
  }

  read(workerId: string, runId: string, consume = true): Worker | undefined {
    const runs = this.workers.get(workerId)
    const entry = runs?.get(runId)
    if (!entry || !runs) return undefined
    const expired = Date.now() >= entry.expiresAt
    if (consume || expired) {
      clearTimeout(entry.timer)
      runs.delete(runId)
      if (!runs.size) this.workers.delete(workerId)
    }
    return expired ? undefined : entry.outcome
  }

  clear(): void {
    for (const runs of this.workers.values()) for (const { timer } of runs.values()) clearTimeout(timer)
    this.workers.clear()
  }
}
