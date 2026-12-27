import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'

type Totals = ReadonlyMap<string, number | null>
interface TokenTotalsProvider {
  provideTokenTotals(source: HostObservable<Totals>): () => void
}

/** Host-computed Worker totals for DSH's own subagent lists, keyed by native child Session. */
export class HarnessTokenTotals implements HostObservable<Totals> {
  private totals: Totals = new Map()
  private readonly parents = new Map<string, Readonly<Record<string, number | null>>>()
  private readonly listeners = new Set<() => void>()
  getSnapshot = () => this.totals
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  /** Each snapshot is complete for its parent, so a child it no longer names loses its total. */
  publish(parentSessionId: string, next: Readonly<Record<string, number | null>> = {}) {
    this.parents.set(parentSessionId, next)
    const totals = new Map([...this.parents.values()].flatMap((children) => Object.entries(children)))
    if (totals.size === this.totals.size && [...totals].every(([id, total]) => this.totals.get(id) === total))
      return
    this.totals = totals
    for (const listener of this.listeners) listener()
  }
}

interface ListedSession {
  readonly origin?: string | undefined
  readonly parentId?: string | undefined
}
/** Sessions whose subagent lists the header can open besides the direct parent, as DSH derives its breadcrumb. */
export function headerListOwners(
  byId: Readonly<Record<string, ListedSession | undefined>>,
  sessionId: string,
  parentSessionId: string,
): string[] {
  const chain: string[] = []
  for (let id: string | undefined = sessionId; id && byId[id] && !chain.includes(id); ) {
    chain.push(id)
    const { origin, parentId }: ListedSession = byId[id]!
    id = origin === 'subagent' || origin === 'side' ? parentId : undefined
  }
  return chain.filter((id) => id !== parentSessionId)
}

/** The bundled ui-session owns the list contract; without it DSH keeps its own values. */
export function installHarnessTokenTotals(uiSession: unknown, totals: HarnessTokenTotals): () => void {
  const provider = uiSession as Partial<TokenTotalsProvider>
  return provider.provideTokenTotals?.(totals) ?? (() => {})
}
