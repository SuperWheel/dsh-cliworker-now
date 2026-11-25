export type DoubaoServiceObserver = (
  executable: string,
  scope?: { request?: string; exiting?: boolean },
) => Promise<Set<string> | undefined>

export const observeDoubaoServices: DoubaoServiceObserver

export class DoubaoProcessGate {
  constructor(observe?: DoubaoServiceObserver)
  recoverCleanup(): void
  acquire(
    executable: string,
    signal: AbortSignal,
    mayStartService?: boolean,
  ): Promise<{
    started(request: string): Promise<void>
    finish(options?: {
      launched?: boolean
      confirmExit?: boolean
      cleanupUnconfirmed?: boolean
    }): Promise<void>
  }>
}

export const doubaoProcessGate: DoubaoProcessGate
