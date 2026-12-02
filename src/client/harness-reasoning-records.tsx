import type { Context } from '@deepseek-ai/cordis'
import type { SessionStandardProps } from '@deepseek-ai/dsh-client-ui-slots'
import type { ReactNode } from 'react'
import { CLI_IDS } from '../shared/types.ts'
import { useHarnessSessionBinding, type HarnessBindingRegistry } from './harness-binding-registry.ts'

const body = 'conversation.chat.reasoning.body'
const content = 'conversation.chat.reasoning.content'

// Chat is an optional package. Its expanded body receives the display-ready
// text and the public content factory independently of the native disclosure.
type ReasoningBodyProps = Pick<SessionStandardProps, 'sessionId' | 'useSession'> & {
  text: string
  running: boolean
  renderFactorySlot(name: typeof content, owner: { text: string; running: boolean }): ReactNode
}

function HarnessReasoningRecords({
  bindings,
  sessionId,
  useSession,
  text,
  running,
  renderFactorySlot,
}: ReasoningBodyProps & {
  bindings: HarnessBindingRegistry
}) {
  const binding = useHarnessSessionBinding(bindings, sessionId)
  const address = useSession((session) => session.subagent?.address)
  const cli = binding?.cliSelection?.cli
  const enabled =
    !!binding?.workerId &&
    binding.mode === 'continuable' &&
    !!cli &&
    CLI_IDS.some((id) => id === cli) &&
    binding.sessionId === sessionId &&
    binding.parentSessionId !== sessionId &&
    address?.childSessionId === binding.sessionId &&
    address.parentSessionId === binding.parentSessionId
  const native = renderFactorySlot(content, { text, running })
  return enabled ? <div className="cwn-reasoning-records-body">{native}</div> : native
}

export function installHarnessReasoningRecords(
  ctx: Pick<Context, 'slots'>,
  bindings: HarnessBindingRegistry,
): () => void {
  return ctx.slots.inject(body as never, () => {
    // Chat registers the official content factory and the priority-100 default
    // from the same Cordis context. Priority alone cannot identify the owner.
    const Body = (props: ReasoningBodyProps) => <HarnessReasoningRecords {...props} bindings={bindings} />
    let unregister: (() => void) | undefined
    let disposed = false
    const sync = () => {
      if (disposed) return
      const [factory] = ctx.slots.snapshot(`factory:${content}`)
      const chat = factory?.type === 'factory' ? factory.registrant : undefined
      const occupied = ctx.slots
        .entries(body as never)
        .some(
          (entry) =>
            entry.component !== Body &&
            (!chat || entry.registrant !== chat || entry.options.priority !== 100),
        )
      if (occupied) {
        unregister?.()
        unregister = undefined
      } else {
        unregister ??= ctx.slots.register({ name: body, priority: 99 } as never, Body)
      }
    }
    sync()
    const unsubscribe = ctx.slots.subscribe(body as never, sync)
    return () => {
      disposed = true
      unsubscribe()
      unregister?.()
    }
  })
}

export const reasoningRecordsStyles = `
.cwn-reasoning-records-body{min-width:0;max-height:min(400px,50vh);overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;scrollbar-gutter:stable}
`
