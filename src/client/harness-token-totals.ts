import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'

type Totals = ReadonlyMap<string, number | null>
interface TokenTotalsProvider {
  provideTokenTotals(source: HostObservable<Totals>): () => void
}

/** Host-computed Worker totals for DSH's own subagent lists, keyed by native child Session. */
export class HarnessTokenTotals implements HostObservable<Totals> {
  private totals: Totals = new Map()
  private readonly listeners = new Set<() => void>()
  getSnapshot = () => this.totals
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  publish(next: Readonly<Record<string, number | null>> = {}) {
    const changed = Object.entries(next).filter(([id, total]) => this.totals.get(id) !== total)
    if (!changed.length) return
    this.totals = new Map([...this.totals, ...changed])
    for (const listener of this.listeners) listener()
  }
}

/** The bundled ui-session owns the list contract; without it DSH keeps its own values. */
export function installHarnessTokenTotals(uiSession: unknown, totals: HarnessTokenTotals): () => void {
  const provider = uiSession as Partial<TokenTotalsProvider>
  return provider.provideTokenTotals?.(totals) ?? (() => {})
}
