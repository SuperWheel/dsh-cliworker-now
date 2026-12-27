import { readDshChildren } from '../src/host/dsh-subagents.ts'
import { mountSessions } from './fixtures/harness-sessions.ts'
import { afterEach, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { AgentRegistry } from '@deepseek-ai/dsh-agent'
import { LlmRuntime } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { SubagentRuntime } from '@deepseek-ai/dsh-subagent'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import { mountNativeTools } from './fixtures/harness-native-tools.ts'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'
import { HarnessConversationBridge } from '../src/host/harness-conversation.ts'
import { forkWorkerConversation } from '../src/host/worker-fork.ts'
import type { HarnessConversationDependencies, HarnessConversationRecord } from '../src/host/harness-conversation-types.ts'
import type { Worker, WorkerEvent } from '../src/shared/types.ts'

// 模拟 CLI 输出；使用真实已安装 Harness AgentLoop、子会话生命周期和 JSONL 历史服务。
// 不调用真实 CLI、账号或模型。
const runtimeRequire = createRequire(realpathSync(new URL('../node_modules/@deepseek-ai/dsh/package.json', import.meta.url)))
async function loadRuntime(name: string) {
  const module = await import(pathToFileURL(runtimeRequire.resolve(name)).href)
  return { ...module, default: module.default ?? module }
}
const cleanup: Array<() => Promise<void>> = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })

async function fixture({ legacy = false, limit = 8, replacement = false, loseReceipt = false, compaction = false } = {}) {
  const ctx = new Context(), root = realpathSync(mkdtempSync(join(tmpdir(), '模拟分支Harness-')))
  let bridge: HarnessConversationBridge | undefined
  cleanup.push(async () => { await bridge?.dispose(); await ctx.fiber.dispose(); rmSync(root, { recursive: true, force: true }) })
  const [{ default: AgentLoop }, { default: SessionProjection }, { default: Persistence }, { default: Query }, { default: Commands }] = await Promise.all([
    loadRuntime('@deepseek-ai/dsh-agent-loop'), loadRuntime('@deepseek-ai/dsh-session-projection'),
    loadRuntime('@deepseek-ai/dsh-session-persistence-jsonl'), loadRuntime('@deepseek-ai/dsh-session-query'), loadRuntime('@deepseek-ai/dsh-commands'),
  ])
  await mountSessions(ctx); await ctx.plugin(SessionProjection); await ctx.plugin(AgentRegistry)
  await ctx.plugin(LlmRuntime); await ctx.plugin(SystemPrompt, { includeHarnessIdentity: false })
  await mountNativeTools(ctx); await ctx.plugin(Commands)
  ctx.commands.register({ name: 'fork', description: '模拟父会话分支命令', handler: () => ({ kind: 'error', text: '不应调用宿主原生分支' }) })
  await ctx.plugin(Persistence, { root: join(root, 'sessions'), compression: 'none' })
  await ctx.plugin(Query); await ctx.plugin(AgentLoop, { maxParallelToolCalls: 2 })
  if (compaction) {
    await ctx.plugin((await loadRuntime('@deepseek-ai/dsh-token-meter')).default)
    await ctx.plugin((await loadRuntime('@deepseek-ai/dsh-compaction-basic')).default, { auto: true })
  }
  if (SubagentRuntime.inject?.includes('workingDirectory')) {
    await ctx.plugin((await loadRuntime('@deepseek-ai/dsh-fs-local')).default)
    await ctx.plugin((await loadRuntime('@deepseek-ai/dsh-working-directory')).default)
  }
  await ctx.plugin(SubagentRuntime, { maxDepth: 4, maxActiveSubagents: limit })
  const parent = await ctx.agents.create({ sessionId: SessionId(randomUUID()), meta: { cwd: root }, agentOptions: { provider: '模拟不可用宿主', model: '不可调用' } })
  const worker: Worker = { id: randomUUID(), runId: randomUUID(), parentSessionId: parent.agent.id, project: root,
    title: '模拟源 Worker', preference: { cli: 'codex', model: '模拟模型', effort: 'default' }, transport: 'codex-app-v1',
    mode: 'accept-edits', conversationId: '模拟原生源', status: 'completed', createdAt: '2026-10-20T00:00:00Z', updatedAt: '2026-10-20T00:00:00Z' }
  const workers = new Map([[worker.id, worker]]), records: HarnessConversationRecord[] = []
  const events: WorkerEvent[] = [{ kind: 'user', text: '模拟旧任务' }, { kind: 'assistant', text: '模拟旧回复', step: 0 },
    { kind: 'result', text: '模拟旧回复', state: 'SUCCESS', resultScope: 'run' }].map((event, seq) => ({ ...event, seq, runId: worker.runId, time: worker.createdAt } as WorkerEvent))
  const run = vi.fn(async () => { throw new Error('历史复制不得重发旧任务') })
  const fork = vi.fn(async () => '模拟同一分支入口')
  const deps: HarnessConversationDependencies = {
    bindings: () => records, bind: async (record) => { const index = records.findIndex((row) => row.sessionId === record.sessionId); if (index < 0) records.push(structuredClone(record)); else records[index] = structuredClone(record) },
    unbind: async (record) => { const index = records.findIndex((row) => row.sessionId === record.sessionId); if (index >= 0) records.splice(index, 1) },
    getWorker: (parentId, workerId) => { const w = workers.get(workerId); if (!w || w.parentSessionId !== parentId) throw new Error('归属不匹配'); return w },
    busy: () => false, events: (_record, runId, after) => events.filter((event) => event.runId === runId && event.seq > after),
    subscribe: () => () => {}, run, fork, wait: async () => worker, stop: async () => {},
  }
  if (replacement) {
    const previous = { workerId: worker.id, sessionId: randomUUID(), parentSessionId: randomUUID() }
    worker.formerParentSessionIds = [previous.parentSessionId]
    records.push(previous)
    deps.replaceBinding = async (_old, next) => { records[0] = structuredClone(next) }
  }
  const realSubagents = ctx.subagents
  const legacyActivations = new Map<string, Awaited<ReturnType<typeof realSubagents.startActivation>>>()
  const legacyFacade = {
    registerProvider: (provider: any) => realSubagents.registerProvider({ ...provider,
      capabilities: { agentOptions: true, agentPreset: false, depthLimit: false } }),
    startContinuable: async (spec: any) => {
      const activation = await realSubagents.startActivation({
        ...spec.request, provider: spec.provider, label: spec.label,
        childId: spec.childId, signal: spec.signal, delivery: 'caller',
      })
      legacyActivations.set(activation.childId, activation)
      return { childId: activation.childId }
    },
    drainContinuableChildren: async (_agent: any, ids: string[]) => {
      await Promise.all(ids.map(async id => {
        const activation = legacyActivations.get(id)
        if (activation) return activation.dispose()
        // Cold prompt resumes have no startActivation handle. Emulate the old
        // subset drain by waiting for this exact manager-owned epoch to end.
        const child = ctx.agents.get(SessionId(id))
        if (!child || realSubagents.rootOf(child) !== parent.agent) return
        await new Promise<void>(resolve => {
          const off = ctx.on('subagent/end', info => {
            if (info.id === id) { off(); resolve() }
          }, { global: true })
          child.cancel({ kind: 'parent' })
        })
      }))
    },
    prompt: realSubagents.prompt.bind(realSubagents),
  }
  const archiveSession = vi.fn(async (_id: string) => {})
  const starts = vi.fn(async (spec: Parameters<typeof realSubagents.startActivation>[0]) => {
    const result = await realSubagents.startActivation(spec)
    if (loseReceipt) throw new Error('模拟已接纳后回执丢失')
    return result
  })
  const bridgeContext = new Proxy(ctx, { get: (target, key, receiver) => {
    if (key === 'subagents' && legacy) return legacyFacade
    if (key === 'subagents' && loseReceipt) return new Proxy(realSubagents, {
      get: (service, prop) => prop === 'startActivation' ? starts : Reflect.get(service, prop),
    })
    if (key === 'get') return (name: string) => name === 'workspaceRegistry' ? { archiveSession } : target.get(name)
    return Reflect.get(target, key, receiver)
  } })
  bridge = new HarnessConversationBridge(bridgeContext, deps)
  const catalog = () => readDshChildren(ctx.get('sessionQuery'), parent.agent.id, new AbortController().signal)
  return { ctx, bridge, deps, parent, worker, workers, records, events, run, fork, archiveSession, catalog, starts }
}

it.each([false, true])('模拟 CLI：seeds a real same-parent child and cleans up with legacy startup=%s', async (legacy) => {
  const { ctx, bridge, deps, parent, worker, workers, records, run, fork, archiveSession } = await fixture({ legacy })
  worker.harnessConversation = await bridge.ensure(parent.agent, worker)
  const source = ctx.agents.get(SessionId(worker.harnessConversation.sessionId))!
  await source.whenIdle()
  expect((await ctx.commands.execute(source, '/fork', [], new AbortController().signal))?.result).toEqual({ kind: 'success', text: '模拟同一分支入口' })
  expect(fork).toHaveBeenCalledOnce()
  worker.preference.cli = 'hermes'; worker.transport = 'hermes-http-v1'
  expect((await ctx.commands.execute(source, '/fork', [], new AbortController().signal))?.result).toEqual({ kind: 'success', text: expect.stringContaining('不支持') })
  expect(fork).toHaveBeenCalledOnce()
  worker.preference.cli = 'codex'; worker.transport = 'codex-app-v1'
  const sourceEvents = source.session.snapshotEvents()
  const history = await bridge.forkHistory(worker, '', new AbortController().signal)
  expect(history.seed.at(-1)?.type).toBe('turn/end')
  const forked: Worker = { ...structuredClone(worker), id: randomUUID(), conversationId: '模拟原生分支', title: '模拟分支' }
  delete forked.harnessConversation; workers.set(forked.id, forked)
  let createdChild: typeof source | undefined
  ctx.on('agent/created', ({ agent }) => { if (agent.id !== source.id && agent.id !== parent.agent.id) createdChild = agent }, { global: true })
  const branch = await bridge.createFork(parent.agent, forked, history, new AbortController().signal)
  forked.harnessConversation = branch.binding
  expect(records.some((record) => record.workerId === forked.id)).toBe(false)
  const child = createdChild!
  await child.whenIdle()
  expect(child.session.header.parentSession).toBe(parent.agent.id)
  expect(child.session.header.origin).toBe('subagent')
  expect(child.session.header.isSeeded).toBe(true)
  expect(child.session.inheritedEventCount).toBe(history.seed.length)
  expect(child.session.inheritedEventCount).toBeGreaterThan(0)
  const childEvents = child.session.snapshotEvents()
  expect(childEvents.slice(0, history.seed.length)).toEqual(inheritedPrefix(history.seed, forked.id))
  const ownEvents = childEvents.slice(history.seed.length)
  const selected = ownEvents.find((event) => event.type === 'model/selection')
  expect(selected?.data).toEqual({ provider: 'cliworker-native', model: `worker/${forked.id}` })
  expect(ownEvents.some(event => event.type === 'turn/start')).toBe(false)
  expect(child.model.current()).toEqual({ provider: 'cliworker-native', model: `worker/${forked.id}` })
  const text = child.session.deriveMessages().flatMap((message) => message.content.filter((block) => block.type === 'text').map((block) => block.text))
  expect(text).toContain('模拟旧任务'); expect(text).toContain('模拟旧回复')
  expect(run).not.toHaveBeenCalled()
  expect(source.session.snapshotEvents()).toEqual(sourceEvents)
  await branch.commit()
  const bootstrap = child.session.snapshotEvents().slice(history.seed.length).find(event => event.type === 'turn/start')
  expect(selected!.seq).toBeLessThan(bootstrap!.seq)
  expect(run).not.toHaveBeenCalled()
  expect(records.some((record) => record.workerId === forked.id)).toBe(true)
  // A bootstrap noop is not a new native completion and must not shift future fork cutoffs.
  const inherited = await bridge.forkHistory(forked, '', new AbortController().signal)
  expect(inherited.runId).toBe(history.runId)
  await branch.rollback()
  expect(archiveSession).toHaveBeenCalledWith(branch.binding.sessionId)
  expect(records.some((record) => record.workerId === forked.id)).toBe(false)
  expect(ctx.agents.get(SessionId(branch.binding.sessionId))).toBeUndefined()
  // Simulate a failure after the seed was persisted but before prompt admission.
  const rejected = { ...forked, id: randomUUID(), agentName: 'rejected-fork' }
  delete rejected.harnessConversation
  workers.set(rejected.id, rejected)
  deps.acceptedName = () => { throw new Error('synthetic registration failure') }
  await expect(bridge.createFork(parent.agent, rejected, history, new AbortController().signal))
    .rejects.toThrow('synthetic registration failure')
  expect(archiveSession).toHaveBeenCalledTimes(2)
  const rejectedId = archiveSession.mock.calls[1]![0]
  expect(rejectedId).not.toBe(branch.binding.sessionId)
  expect(ctx.agents.get(SessionId(rejectedId))).toBeUndefined()
  expect(bridge.lookup(rejectedId)).toBeUndefined()
  expect(records.some((record) => record.workerId === rejected.id)).toBe(false)
  expect(source.session.snapshotEvents()).toEqual(sourceEvents)
  expect(run).not.toHaveBeenCalled()
})

/** The inherited prefix is byte-identical except for the private route, which must name the fork. */
function inheritedPrefix(seed: readonly any[], workerId: string) {
  const model = `worker/${workerId}`
  return seed.map(event => {
    if (event.type === 'request/header')
      return { ...event, data: { ...event.data, header: { ...event.data.header, config: { ...event.data.header.config, model } } } }
    if (event.type === 'request/context' || event.type === 'model/selection') return { ...event, data: { ...event.data, model } }
    return event
  })
}

async function forkFixture(limit = 8, compaction = false) {
  const f = await fixture({ limit, compaction })
  const { worker, bridge, parent, ctx } = f
  worker.harnessConversation = await bridge.ensure(parent.agent, worker)
  await ctx.agents.get(SessionId(worker.harnessConversation.sessionId))!.whenIdle()
  await vi.waitFor(() => expect(ctx.subagents.capacityOf(parent.agent).running).toBe(0))
  const signal = new AbortController().signal
  const history = await bridge.forkHistory(worker, '', signal)
  const child = { ...worker, id: randomUUID(), agentName: 'fork-test', conversationId: '模拟分支' }
  delete child.harnessConversation
  f.workers.set(child.id, child)
  const create = (caller = signal) => bridge.createFork(parent.agent, child, history, caller)
  const named = async () => (await f.catalog()).filter(row => 'name' in row && row.name === child.agentName)
  return { ...f, create, child, named, signal, history }
}

it('模拟 CLI：an earlier fork never replays a later turn queued during its cutoff', async () => {
  const f = await fixture()
  const { ctx, bridge, worker, parent, deps } = f
  const initial = structuredClone(worker)
  let release!: () => void
  const gate = new Promise<Worker>((resolve) => {
    release = () => resolve(initial)
  })
  deps.wait = () => gate
  cleanup.push(async () => release())
  const run = vi.fn(async (record: HarnessConversationRecord, prompt: string) => {
    const target = f.workers.get(record.workerId)!
    target.runId = randomUUID()
    f.events.push(
      ...f.events.slice(0, 3).map((event, seq) => ({
        ...event,
        seq,
        runId: target.runId,
        text: seq ? '模拟后续回复' : prompt,
      })),
    )
    return { runId: target.runId, done: Promise.resolve(structuredClone(target)) }
  })
  deps.run = run
  const signal = new AbortController().signal
  worker.harnessConversation = await bridge.ensure(parent.agent, worker)
  const source = ctx.agents.get(SessionId(worker.harnessConversation.sessionId))!
  await ctx.subagents.prompt(
    {
      childSessionId: source.id,
      requestId: randomUUID() as never,
      delivery: 'queue',
      content: [{ type: 'text', text: 'queued for later turn' }],
    },
    signal,
  )
  expect(source.inbox.nextTurn).toHaveLength(1)
  release()
  await source.whenIdle()
  await vi.waitFor(() => expect(ctx.subagents.capacityOf(parent.agent).running).toBe(0))
  const before = source.session.snapshotEvents()
  const first = before.find((event) => event.type === 'assistant/message')
  expect(run.mock.calls.map(([, prompt]) => prompt)).toEqual(['queued for later turn'])
  const history = await bridge.forkHistory(worker, first!.data.message.id, signal)
  expect(history.earlier).toBe(true)
  const child = { ...initial, id: randomUUID(), agentName: 'earlier-fork', conversationId: '模拟较早分支' }
  f.workers.set(child.id, child)
  const branch = await bridge.createFork(parent.agent, child, history, signal)
  const agent = ctx.agents.get(SessionId(branch.binding.sessionId))!
  await branch.commit()
  expect(branch.initializationError).toBeUndefined()
  expect(run.mock.calls.map(([, prompt]) => prompt)).toEqual(['queued for later turn'])
  expect(agent.session.snapshotEvents().slice(0, history.seed.length)).toEqual(inheritedPrefix(history.seed, child.id))
  expect(source.session.snapshotEvents()).toEqual(before)
})

it.each(['pre-step', 'caller', 'dispose'] as const)(
  '模拟 CLI：fork bootstrap releases its activation on %s',
  async (failure) => {
    const f = await forkFixture()
    const controller = new AbortController()
    const branch = await f.create(controller.signal)
    const id = SessionId(branch.binding.sessionId)
    const agent = f.ctx.agents.get(id)!
    let markEntered!: () => void
    const entered = new Promise<void>((resolve) => {
      markEntered = resolve
    })
    f.ctx.on(
      'agent/pre-step',
      async (payload, next) => {
        if (payload.agent !== agent) return next()
        markEntered()
        if (failure === 'pre-step') throw new Error('模拟首步失败')
        await new Promise<void>((resolve) =>
          payload.signal.addEventListener('abort', () => resolve(), { once: true }),
        )
        payload.signal.throwIfAborted()
        return next()
      },
      { global: true },
    )
    const committed = branch.commit()
    await entered
    if (failure === 'caller') controller.abort(new Error('模拟调用方中止'))
    const disposed = failure === 'dispose' ? f.bridge.dispose() : undefined
    try {
      await vi.waitFor(() => expect(f.ctx.subagents.capacityOf(f.parent.agent).running).toBe(0))
      expect(f.ctx.agents.get(id)).toBeUndefined()
      expect(agent.inbox.nextTurn).toHaveLength(0)
    } finally {
      // Also allow an unfixed SDK integration to leave this test cleanly.
      if (f.ctx.agents.get(id)) agent.cancel({ kind: 'parent' })
      await Promise.all([committed, disposed])
    }
    expect(branch.initializationError).toBeInstanceOf(Error)
    expect(await f.named()).toMatchObject([{ id }])
    expect(f.run).not.toHaveBeenCalled()
  },
)

it('模拟 CLI：reports a confirmed request failure on the admitted child without rolling back its Worker', async () => {
  const f = await forkFixture()
  const remove = vi.fn()
  const rollback = vi.fn(async () => {})
  let child!: Awaited<ReturnType<typeof f.create>>
  let stagedId = ''
  const ends: string[] = []
  f.ctx.on(
    'subagent/end',
    (info) => {
      ends.push(info.stopReason)
    },
    { global: true },
  )
  f.ctx.on(
    'agent/request',
    async ({ agent }, next) => {
      if (agent.id === child.binding.sessionId) throw new Error('模拟初始化请求失败')
      return next()
    },
    { global: true },
  )
  const failure = await forkWorkerConversation(
    {
      worker: f.worker,
      workers: () => [f.worker],
      assertIdle: () => {},
      history: async () => f.history,
      raw: () =>
        JSON.stringify({
          type: 'native',
          record: {
            method: 'turn/completed',
            params: {
              threadId: f.worker.conversationId,
              turn: { id: '模拟轮', status: 'completed' },
            },
          },
        }),
      native: async () => ({ conversationId: '模拟原生分支', rollback }),
      stage: (worker) => {
        stagedId = worker.id
        f.workers.set(worker.id, worker)
      },
      child: async (worker, history) => {
        child = await f.bridge.createFork(f.parent.agent, worker, history, f.signal)
        return child
      },
      publish: () => {},
      remove,
      changed: () => {},
    },
    '',
    f.signal,
  ).then(
    () => undefined,
    (error: Error) => error,
  )
  // The admitted Worker stays, but the caller is told its bootstrap failed.
  expect(failure?.message).toContain('原生子会话初始化失败')
  expect(failure?.cause).toBe(child.initializationError)
  const result = { workerId: stagedId, childSessionId: child.binding.sessionId }
  expect(ends).toEqual(['error'])
  expect(remove).not.toHaveBeenCalled()
  expect(rollback).not.toHaveBeenCalled()
  expect(child.initializationError).toMatchObject({
    message: expect.stringContaining('初始化未完成'),
    cause: expect.objectContaining({ message: expect.stringContaining('error') }),
  })
  await child.rollback()
  expect(f.archiveSession).not.toHaveBeenCalled()
  expect(await f.catalog()).toContainEqual(expect.objectContaining({ id: result.childSessionId }))
  expect(f.bridge.lookup(result.childSessionId)?.workerId).toBe(result.workerId)
  expect(f.records).toContainEqual(
    expect.objectContaining({ workerId: result.workerId, sessionId: result.childSessionId }),
  )
})

it('模拟 CLI：a lost receipt after successful bootstrap does not mark initialization failed', async () => {
  const f = await forkFixture()
  const start = f.ctx.subagents.startActivation.bind(f.ctx.subagents)
  const lost = vi.spyOn(f.ctx.subagents, 'startActivation').mockImplementationOnce(async (spec) => {
    await start(spec)
    throw new Error('模拟回执丢失')
  })
  const branch = await f.create()
  await branch.commit()
  expect(lost).toHaveBeenCalledOnce()
  expect(branch.initializationError).toBeUndefined()
  expect(await f.named()).toMatchObject([{ id: branch.binding.sessionId }])
  expect(f.archiveSession).not.toHaveBeenCalled()
  expect(f.run).not.toHaveBeenCalled()
})

it.each([true, false])(
  '模拟 CLI：checks persisted seed ownership before pre-announce cleanup, same parent=%s',
  async (sameParent) => {
    const f = await forkFixture()
    const controller = new AbortController()
    const announced: string[] = []
    f.ctx.on(
      'session/created',
      (session) => {
        announced.push(session.id)
      },
      { global: true },
    )
    const sessions = f.ctx.sessionData
    const create = sessions.create.bind(sessions)
    let id!: ReturnType<typeof SessionId>
    const parentSession = sameParent ? f.parent.agent.id : SessionId(randomUUID())
    vi.spyOn(sessions, 'create').mockImplementationOnce(async (sessionId, meta, options) => {
      id = sessionId
      const data = await create(id, { ...meta, parentSession }, options)
      const flush = data.flush.bind(data)
      vi.spyOn(data, 'flush').mockImplementationOnce(async () => {
        await flush()
        controller.abort(new Error('模拟种子已写入时取消'))
      })
      return data
    })
    await expect(f.create(controller.signal)).rejects.toThrow('模拟种子已写入时取消')
    expect(announced).not.toContain(id)
    const data = await f.ctx.sessionData.open(id, { mode: 'read' })
    expect(data.header.parentSession).toBe(parentSession)
    expect((await data.readEvents()).length).toBeGreaterThanOrEqual(f.history.seed.length)
    expect(f.ctx.agents.get(id)).toBeUndefined()
    expect(f.bridge.lookup(id)).toBeUndefined()
    expect(await f.named()).toEqual([])
    expect(f.archiveSession.mock.calls).toEqual(sameParent ? [[id]] : [])
  },
)

it.each(['registration', 'cancel', 'binding'] as const)('模拟 CLI：fork %s failure releases catalog name for retry', async failure => {
  const f = await forkFixture()
  const controller = new AbortController()
  const bind = f.deps.bind
  if (failure === 'binding') f.deps.bind = async () => { throw new Error('模拟绑定失败') }
  else f.deps.acceptedName = () => {
    if (failure === 'cancel') controller.abort(new Error('模拟取消'))
    else throw new Error('模拟名称登记失败')
  }
  if (failure === 'binding') {
    const branch = await f.create()
    await expect(branch.commit()).rejects.toThrow('模拟绑定失败')
    await branch.rollback()
  } else await expect(f.create(controller.signal)).rejects.toThrow()
  expect(await f.named()).toEqual([])
  expect(f.archiveSession).toHaveBeenCalledOnce()
  expect(f.bridge.lookup(f.archiveSession.mock.calls[0]![0])).toBeUndefined()
  f.deps.bind = bind
  delete f.deps.acceptedName
  const retry = await f.create()
  await retry.commit()
  expect(await f.named()).toMatchObject([{ id: retry.binding.sessionId, mode: 'continuable' }])
  expect(f.run).not.toHaveBeenCalled()
})

// 真正进入 SDK 的 local reservation 及容量池，暂停在 catalog 发布之前。模型输出为模拟。
async function pauseNative(f: Awaited<ReturnType<typeof forkFixture>>, name: string) {
  const { ctx, parent, signal } = f
  let release!: () => void, markReached!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const reached = new Promise<void>(resolve => { markReached = resolve })
  const childId = SessionId(randomUUID())
  ctx.subagents.registerProvider({
    name: 'mock-local', continuable: true, inheritsParentContext: false,
    capabilities: { agentOptions: true, agentPreset: false, depthLimit: false },
  })
  ctx.on('agent/created', async ({ agent }) => {
    if (agent.id === childId) { markReached(); await gate }
  }, { global: true })
  ctx.on('llm/stream', async function* (options, next) {
    if (options.sessionId !== childId) return yield* next()
    yield { type: 'text-delta', index: 0, text: '模拟回复' }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }, { global: true })
  const native = ctx.subagents.startActivation({
    provider: 'mock-local', name, parent: parent.agent, childId, signal, delivery: 'caller',
    label: '模拟原生启动', prompt: [{ type: 'text', text: '模拟任务' }],
  })
  cleanup.push(async () => { release(); await (await native).dispose() })
  await Promise.race([reached, native])
  return async () => { release(); return await native }
}

it('模拟 CLI：fork capacity refusal leaves no catalog entry', async () => {
  const f = await forkFixture(1)
  const release = await pauseNative(f, 'other')
  await expect(f.create()).rejects.toThrow()
  await (await release()).dispose()
  expect(await f.named()).toEqual([])
  const retry = await f.create()
  await retry.commit()
  expect(await f.named()).toMatchObject([{ id: retry.binding.sessionId }])
})

it('模拟 CLI：fork respects an unpublished native sibling reservation', async () => {
  const f = await forkFixture()
  const release = await pauseNative(f, f.child.agentName)
  const attempt = await Promise.allSettled([f.create()])
  const native = await release()
  expect(await f.named()).toMatchObject([{ id: native.childId }])
  expect(attempt[0].status).toBe('rejected')
  expect(await f.ctx.subagents.resolveName(f.parent.agent, f.child.agentName, f.signal)).toBe(native.childId)
  expect(f.run).not.toHaveBeenCalled()
})

it.each([false, true])('模拟持久化：archives only the materialized child on binding failure, replacement=%s', async replacement => {
  const f = await fixture({ replacement })
  const before = structuredClone(f.records)
  let id = ''
  const fail = async (record: HarnessConversationRecord) => {
    id = record.sessionId
    throw new Error('模拟写入失败')
  }
  if (replacement) f.deps.replaceBinding = (_previous, next) => fail(next)
  else f.deps.bind = fail
  await expect(f.bridge.ensure(f.parent.agent, f.worker)).rejects.toThrow('模拟写入失败')
  const data = await f.ctx.sessionData.open(SessionId(id), { mode: 'read' })
  expect((await data.readEvents()).map(event => event.type)).toEqual(expect.arrayContaining(['subagent/descriptor', 'model/selection']))
  expect(f.ctx.agents.get(SessionId(id))).toBeUndefined()
  expect(await f.catalog()).toEqual([])
  expect(f.records).toEqual(before)
  expect(f.archiveSession.mock.calls).toEqual([[id]])
})

it('模拟 CLI：fork bootstrap is not a model switch for the host compaction engine', async () => {
  // The real host prices every route change before a step and rejects a route
  // without a known context window. Each Worker has its own private route.
  const f = await forkFixture(8, true)
  const branch = await f.create()
  await branch.commit()
  expect(branch.initializationError).toBeUndefined()
  const data = await f.ctx.sessionData.open(SessionId(branch.binding.sessionId), { mode: 'read' })
  const events = await data.readEvents()
  const headers = events.flatMap(event => event.type === 'request/header' ? [event.data.header.config.model] : [])
  expect(headers.length).toBeGreaterThan(0)
  expect(new Set(headers)).toEqual(new Set([`worker/${f.child.id}`]))
  // Provenance of inherited answers stays with the Worker that wrote them.
  const sources = events.slice(0, f.history.seed.length).flatMap(event =>
    event.type === 'assistant/message' ? [event.data.message.source] : [])
  expect(sources.length).toBeGreaterThan(0)
  expect(sources.every(source => source.kind === 'model' && source.model === `worker/${f.worker.id}`)).toBe(true)
  expect(f.run).not.toHaveBeenCalled()
})

it('模拟宿主写队列：a blocked workspace archive holds neither failed creation nor fork rollback', async () => {
  // The host owns the queue until session-stop settles, and that can wait for these very calls.
  let release!: () => void
  const queue = new Promise<void>(resolve => { release = resolve })
  const failed = await fixture()
  failed.archiveSession.mockImplementation(() => queue)
  failed.deps.bind = async () => { throw new Error('模拟写入失败') }
  await expect(failed.bridge.ensure(failed.parent.agent, failed.worker)).rejects.toThrow('模拟写入失败')
  expect(failed.archiveSession).toHaveBeenCalledOnce()

  const f = await forkFixture()
  f.archiveSession.mockImplementation(() => queue)
  const branch = await f.create()
  await branch.rollback()
  expect(f.archiveSession.mock.calls).toEqual([[branch.binding.sessionId]])
  release()
})

it('模拟归档失败：keeps the original creation error', async () => {
  const f = await fixture()
  f.archiveSession.mockRejectedValue(new Error('模拟归档失败'))
  f.deps.bind = async () => { throw new Error('模拟写入失败') }
  const error = await f.bridge.ensure(f.parent.agent, f.worker).catch((reason: unknown) => reason)
  expect(error).toMatchObject({ message: expect.stringContaining('模拟写入失败') })
  expect(error).not.toBeInstanceOf(AggregateError)
})

it.each([false, true])('模拟持久化：keeps accepted binding on lost receipt, replacement=%s', async replacement => {
  const f = await fixture({ replacement, loseReceipt: true })
  await expect(f.bridge.ensure(f.parent.agent, f.worker)).rejects.toThrow('回执未确认')
  const [published] = await f.catalog()
  expect(f.records).toMatchObject([{ sessionId: published!.id }])
  expect((await f.bridge.ensure(f.parent.agent, f.worker)).sessionId).toBe(published!.id)
  expect(f.starts).toHaveBeenCalledOnce()
  expect(f.archiveSession).not.toHaveBeenCalled()
})

it('模拟 CLI：staged fork holds the SDK name until rollback and accepts no prompt', async () => {
  const f = await forkFixture()
  const branch = await f.create()
  const { parent, signal, ctx } = f
  expect(await f.named()).toEqual([])
  expect(ctx.subagents.capacityOf(parent.agent).running).toBe(1)
  ctx.subagents.registerProvider({
    name: 'mock-contender', continuable: true, inheritsParentContext: false,
    capabilities: { agentOptions: true, agentPreset: false, depthLimit: false },
  })
  await expect(ctx.subagents.startActivation({
    name: f.child.agentName, provider: 'mock-contender', parent: parent.agent,
    label: '模拟原生争用', prompt: [{ type: 'text', text: '模拟任务' }], delivery: 'caller', signal,
  })).rejects.toMatchObject({ code: 'DUPLICATE_AGENT_NAME' })
  await branch.rollback()
  expect(ctx.subagents.capacityOf(parent.agent).running).toBe(0)
  expect(await f.named()).toEqual([])
  expect(f.archiveSession.mock.calls).toEqual([[branch.binding.sessionId]])
  const retry = await f.create()
  await retry.commit()
  expect(await f.named()).toMatchObject([{ id: retry.binding.sessionId }])
  expect(f.run).not.toHaveBeenCalled()
})

it('模拟 CLI：cancellation after fork binding and before Inbox admission removes the staged owner', async () => {
  const f = await forkFixture()
  const controller = new AbortController()
  const branch = await f.create(controller.signal)
  f.ctx.on('subagent/start', info => {
    if (info.id === branch.binding.sessionId) controller.abort(new Error('模拟准入取消'))
  }, { global: true })
  await expect(branch.commit()).rejects.toThrow('模拟准入取消')
  await branch.rollback()
  expect(await f.named()).toEqual([])
  expect(f.records.some(record => record.workerId === f.child.id)).toBe(false)
  expect(f.archiveSession.mock.calls).toEqual([[branch.binding.sessionId]])
  expect(f.run).not.toHaveBeenCalled()
})
