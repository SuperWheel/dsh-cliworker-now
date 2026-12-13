import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { checkSessionLog } from '@deepseek-ai/dsh-session'
import { ArraySessionData } from '@deepseek-ai/dsh-session-data'
import { PersistedSessionDataService } from '@deepseek-ai/dsh-session-data-persisted'
import { Session, SessionStore } from '@deepseek-ai/dsh-session-store'

export async function mountSessions(ctx: Context) {
  await ctx.plugin(SessionStore)
  await ctx.plugin(PersistedSessionDataService)
}

/** Replay a detached JSON copy without acquiring a second writer on the live session. */
export function replaySession(agent: Agent) {
  const { id, header, log, inheritedEventCount } = agent.session
  const checked = checkSessionLog(
    id,
    header,
    JSON.parse(JSON.stringify(log)),
    inheritedEventCount,
    'snapshot',
  )
  return Session.fromData(new ArraySessionData(checked, agent.ctx.sessionData), { mode: 'restore' })
}
