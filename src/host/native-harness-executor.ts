import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { createScope } from '@deepseek-ai/dsh-scope'
import type {
  ToolDefinition,
  ToolExecutionInput,
  ToolExecutionResult,
  ToolRegistry,
} from '@deepseek-ai/dsh-tools'

type NativeHarnessCall = Pick<ToolExecutionInput, 'callId' | 'name' | 'arguments' | 'agent' | 'signal'>

/** A run-owned, single-call native path, independent of the scope's model executor. */
export interface NativeHarnessExecutor {
  getAll(agent: Agent): Promise<readonly ToolDefinition[]>
  execute(input: NativeHarnessCall): Promise<ToolExecutionResult>
  dispose(): void
}

/** rc.5's scoped presentation API identifies its single-call execute contract. */
interface LegacyTools {
  presentAs(mode: 'native'): () => void
  execute(input: NativeHarnessCall): Promise<ToolExecutionResult>
}

function isLegacyTools(tools: unknown): tools is LegacyTools {
  return typeof tools === 'object' && tools !== null
    && 'presentAs' in tools && typeof tools.presentAs === 'function'
    && 'execute' in tools && typeof tools.execute === 'function'
}

/**
 * rc.1 exposes bindings() on the PTC registry, but no public root accessor.
 * setRoot supplies the same live, scope-filtered registrations to each root.
 * Use a private scope, never the Agent's. Per setRoot's contract the inclusion
 * stays live after unloading, so we can release the scope immediately.
 */
async function scopedRegistrations(ctx: Context) {
  const { ToolEntries } = await import('@deepseek-ai/dsh-tools/pipeline')
  const entries = new ToolEntries('CLI Worker bindings')
  const scope = createScope(ctx, {})
  try {
    await scope.ctx.inject(['tools'], (inner) => inner.tools.setRoot(entries))
    return entries
  } finally {
    await scope.dispose()
  }
}

export function createHarnessToolLookup(ctx: Context, purpose: 'routing' | 'bridge') {
  const tools = ctx.tools
  let registrations: ReturnType<typeof scopedRegistrations> | undefined
  return async (agent?: Agent): Promise<Pick<ToolRegistry, 'get' | 'getAll'>> => {
    if (!agent || isLegacyTools(tools)) return tools
    const program = tools.get('run_code', agent)
    // A host-bound wrapper may select a different machine. Never bypass that
    // selection by treating its nested bindings as local tools.
    if (!program || (purpose === 'bridge' && program.resolveHost)) return tools
    const entries = await (registrations ??= scopedRegistrations(ctx).catch((error) => {
      registrations = undefined
      throw error
    }))
    // The SDK repeats get() after policy and approval, just before dispatch.
    const current = () => tools.get('run_code', agent) === program
    return {
      get: (name, scope) => (scope === agent && current() ? entries.get(name, agent) : undefined),
      getAll: (scope) => (scope === agent && current() ? entries.resolveAll(agent) : []),
    }
  }
}

/**
 * Use the same native scheduler/policy pipeline as NativeToolExecutor without
 * registering an executor (a child may already select PTC). Load the new
 * subpath only on new hosts; rc.5 keeps its scoped presentation and disposer.
 */
export async function createNativeHarnessExecutor(ctx: Context): Promise<NativeHarnessExecutor> {
  const tools = ctx.tools
  const lookup = createHarnessToolLookup(ctx, 'bridge')
  const getAll: NativeHarnessExecutor['getAll'] = async (agent) => (await lookup(agent)).getAll(agent)
  if (isLegacyTools(tools)) {
    const dispose = tools.presentAs('native')
    return { getAll, execute: (input) => tools.execute(input), dispose }
  }
  const { ToolExecutionPipeline, executeToolBatch } = await import('@deepseek-ai/dsh-tools/pipeline')
  return {
    getAll,
    async execute(input) {
      const argumentsJson = JSON.stringify(input.arguments)
      if (argumentsJson === undefined) throw new Error('DSH 工具参数不是有效 JSON')
      const source = await lookup(input.agent)
      const pipeline = new ToolExecutionPipeline(ctx, {
        get: (name, scope) => (name === 'run_code' ? undefined : source.get(name, scope)),
      })
      const batch = await executeToolBatch({
        calls: [{ type: 'tool-call', id: input.callId, name: input.name, arguments: argumentsJson }],
        agent: input.agent,
        signal: input.signal,
        // No log: this call is outside a Harness model response.
      }, pipeline)
      const settled = batch.results.find(result => result.callId === input.callId)
      if (settled) return settled.result
      input.signal.throwIfAborted()
      throw new Error(`DSH 工具调用未返回结果：${input.callId}；未自动重试`)
    },
    // The pipeline mounts no scoped effects or executor selection.
    dispose() {},
  }
}
