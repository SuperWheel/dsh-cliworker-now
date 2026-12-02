import { hostServiceFixture } from './fixtures/host-service.ts'
import { mountNativeTools } from './fixtures/harness-native-tools.ts'
import { afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, mkdirSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import type { AskUserQuestionAnswer } from '@deepseek-ai/dsh-user-questions/types'
import { CliAccountBindingError } from '../src/host/cli-account-binding.ts'
import { ACCOUNT_CHANGED } from '../src/host/authorized-catalog.ts'
import { WorkerStorage, type DispatchSetup } from '../src/host/storage.ts'
import { validatePreference, type Catalog } from '../src/host/adapters.ts'
import { resolveModel } from '../src/shared/models.ts'
import type { CliId } from '../src/shared/types.ts'
import { NO_ROLE_LABEL, roleSnapshot } from '../src/host/roles.ts'

// Actual Host selection and private storage, with explicit synthetic catalogs and accounts.
// No executable, credential, native login or model request is used by these fixtures.
const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
})
function fixture() {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'cwn-dispatch-flow-')))
  const storage = new WorkerStorage(join(project, 'state'))
  cleanups.push(
    () => rmSync(project, { recursive: true, force: true }),
    () => storage.close(),
  )
  const requests: Array<{ request: any; resolve: (value: AskUserQuestionAnswer) => void }> = []
  const ask = vi.fn(
    (request: any) => new Promise<AskUserQuestionAnswer>((resolve) => requests.push({ request, resolve })),
  )
  let binding = 'synthetic-account-a',
    enabled = true
  let models: Catalog['models'] = [
    { id: 'fixture-a', label: 'Fixture A', efforts: ['low', 'high'] },
    { id: 'fixture-b', label: 'Fixture B', efforts: ['default'] },
  ]
  const service: any = hostServiceFixture()
  Object.assign(service['host'], {
    nativeRunDone: new Map(),
    disposed: new AbortController(),
    pending: new Map(),
    dispatchWaits: new Map(),
    runtime: {
      storage,
      initialTransport: () => 'kimi-acp-v1',
      changed: vi.fn(),
      assertCliEnabled: () => {
        if (!enabled) throw new Error('CLI 已关闭')
      },
    },
    readAccountBinding: vi.fn(async () => binding),
    assertExecution: vi.fn(),
    queryCatalog: vi.fn(async (cli: CliId) => ({
      catalog: { cli, models, notice: 'Synthetic catalog notice should not enter cards' },
      binding,
    })),
    querySelection: vi.fn(
      async (
        preference: any,
        _backend: any,
        _options: any,
        _project: any,
        signal: AbortSignal,
        expected: string,
      ) => {
        signal.throwIfAborted()
        if (expected !== undefined && expected !== binding) throw new Error(ACCOUNT_CHANGED)
        const catalog = { cli: preference.cli, models, notice: 'Synthetic' }
        validatePreference(preference, catalog)
        return { catalog, binding, preference: resolveModel(preference, models) }
      },
    ),
  })
  const agents = new Map<string, any>()
  const agent = (id = 'parent', cwd = project) => {
    if (!agents.has(id))
      agents.set(id, {
        id,
        session: { header: { cwd, origin: 'user' } },
        ctx: { get: (name: string) => (name === 'userQuestions' ? { ask } : undefined) },
      })
    return agents.get(id)
  }
  const choose = (
    id = 'parent',
    cli: CliId = 'antigravity',
    signal = new AbortController().signal,
    cwd = project,
  ) => service['host'].chooseDispatch(agent(id, cwd), signal, cli) as Promise<DispatchSetup>
  const respond = (index: number, answers: Record<string, string>) =>
    requests[index]!.resolve({
      answers: Object.entries(answers).map(([id, value]) => ({ id, selected: [value] })),
    })
  const ready = async (n: number) => vi.waitFor(() => expect(requests).toHaveLength(n))
  const complete = async (offset = 0, model = 'Fixture A', role = NO_ROLE_LABEL) => {
    await ready(offset + 1)
    respond(offset, { cliworker_model: model })
    await ready(offset + 2)
    respond(offset + 1, {
      ...(model === 'Fixture A' ? { cliworker_effort: 'High' } : {}),
      cliworker_role: role,
    })
  }
  const setup: DispatchSetup = {
    preference: { cli: 'antigravity', model: 'fixture-a', effort: 'low' },
    role: null,
    binding,
  }
  return {
    project,
    storage,
    service,
    requests,
    ask,
    agent,
    choose,
    respond,
    ready,
    complete,
    setup,
    setBinding: (value: string) => {
      binding = value
    },
    disable: () => {
      enabled = false
    },
    setModels: (value: typeof models) => {
      models = value
    },
  }
}

it('first use asks model then only its actual efforts with role, with no detail or option descriptions', async () => {
  const f = fixture(),
    pending = f.choose()
  await f.complete()
  const result = await pending
  expect(result.preference).toEqual({ cli: 'antigravity', model: 'fixture-a', effort: 'high' })
  expect(result.role).toBeNull()
  expect(f.requests[1]!.request.questions.map((x: any) => x.id)).toEqual([
    'cliworker_effort',
    'cliworker_role',
  ])
  expect(f.requests[1]!.request.questions[0].options).toEqual([{ label: 'Low' }, { label: 'High' }])
  for (const { request } of f.requests)
    for (const question of request.questions) {
      expect(question).not.toHaveProperty('detail')
      for (const option of question.options) expect(option).not.toHaveProperty('description')
    }
  expect(f.storage.dispatchSetup(f.project, 'antigravity')).toEqual(result)
  expect(f.storage.conversationSetup('parent', f.project, 'antigravity')).toEqual(result)
  expect(f.service['host'].pending.size).toBe(0)
})

it('one supported effort asks only role and a legacy preference never substitutes for complete setup', async () => {
  const f = fixture()
  f.storage.setPreference(f.project, f.setup.preference)
  const pending = f.choose()
  await f.complete(0, 'Fixture B')
  const result = await pending
  expect(f.requests[0]!.request.questions[0].id).toBe('cliworker_model')
  expect(f.requests[1]!.request.questions.map((x: any) => x.id)).toEqual(['cliworker_role'])
  expect(result.preference.effort).toBe('default')
})

it('same conversation reuses its frozen setup even if project default or role library changes', async () => {
  const f = fixture()
  const role = roleSnapshot(f.storage.rolePresets()[0]!)
  f.storage.setConversationSetup('parent', f.project, { ...f.setup, role })
  f.storage.setDispatchSetup(f.project, {
    ...f.setup,
    preference: { cli: 'antigravity', model: 'fixture-b', effort: 'default' },
  })
  f.storage.deleteRolePreset(role.presetId!)
  expect(await f.choose()).toEqual({ ...f.setup, role })
  expect(await f.choose()).toEqual({ ...f.setup, role })
  expect(f.ask).not.toHaveBeenCalled()
  expect(f.service['host'].queryCatalog).toHaveBeenCalledTimes(2)
  expect(f.service['host'].querySelection).not.toHaveBeenCalled()
})

it('new conversation asks only reuse and captures the offered default without overwriting newer project defaults', async () => {
  const f = fixture()
  f.storage.setDispatchSetup(f.project, f.setup)
  const pending = f.choose('new')
  await f.ready(1)
  expect(f.requests[0]!.request.questions[0]).toMatchObject({
    id: 'cliworker_reuse',
    options: [{ label: '沿用' }, { label: '重新选择' }],
  })
  const newer = {
    ...f.setup,
    preference: { cli: 'antigravity' as const, model: 'fixture-b', effort: 'default' as const },
  }
  f.storage.setDispatchSetup(f.project, newer)
  f.respond(0, { cliworker_reuse: '沿用' })
  expect(await pending).toEqual(f.setup)
  expect(f.storage.dispatchSetup(f.project, 'antigravity')).toEqual(newer)
  expect(f.ask).toHaveBeenCalledTimes(1)
})

it('declining reuse selects and replaces the complete setup for project and only this conversation', async () => {
  const f = fixture()
  f.storage.setDispatchSetup(f.project, f.setup)
  f.storage.setConversationSetup('old', f.project, f.setup)
  const pending = f.choose('new')
  await f.ready(1)
  f.respond(0, { cliworker_reuse: '重新选择' })
  await f.complete(1, 'Fixture B')
  const selected = await pending
  expect(selected.preference.model).toBe('fixture-b')
  expect(f.storage.dispatchSetup(f.project, 'antigravity')).toEqual(selected)
  expect(f.storage.conversationSetup('old', f.project, 'antigravity')).toEqual(f.setup)
})

it('projects and CLIs do not borrow another scope confirmation', async () => {
  const f = fixture()
  f.storage.setConversationSetup('parent', f.project, f.setup)
  f.storage.setDispatchSetup(f.project, f.setup)
  const other = join(f.project, 'another')
  mkdirSync(other)
  const first = f.choose('parent', 'codex')
  await f.complete(0, 'Fixture B')
  expect((await first).preference.cli).toBe('codex')
  const second = f.choose('other', 'antigravity', undefined, other)
  await f.complete(2, 'Fixture B')
  await second
  expect(f.storage.conversationSetup('other', other, 'antigravity')).toBeDefined()
})

it.each(['model', 'effort'] as const)(
  'invalid %s confirmation starts full selection instead of silently changing the route',
  async (invalid) => {
    const f = fixture()
    f.storage.setConversationSetup('parent', f.project, f.setup)
    f.storage.setDispatchSetup(f.project, f.setup)
    if (invalid === 'model') f.setModels([{ id: 'fixture-b', label: 'Fixture B', efforts: ['default'] }])
    else
      f.setModels([
        { id: 'fixture-a', label: 'Fixture A', efforts: ['high'] },
        { id: 'fixture-b', label: 'Fixture B', efforts: ['default'] },
      ])
    const pending = f.choose()
    await f.complete(0, 'Fixture B')
    await pending
    expect(f.requests[0]!.request.questions[0].id).toBe('cliworker_model')
  },
)

it('a confirmed setup outlives an account change that still offers its model and effort', async () => {
  const f = fixture()
  f.storage.setConversationSetup('parent', f.project, f.setup)
  f.storage.setDispatchSetup(f.project, f.setup)
  f.setBinding('synthetic-account-b')
  expect((await f.choose()).preference).toEqual(f.setup.preference)
  expect(f.ask).not.toHaveBeenCalled()
})

it('account change during questions keeps the answers when the current account offers them', async () => {
  const f = fixture(),
    pending = f.choose()
  await f.ready(1)
  f.respond(0, { cliworker_model: 'Fixture A' })
  await f.ready(2)
  f.setBinding('synthetic-account-b')
  f.respond(1, { cliworker_effort: 'High', cliworker_role: NO_ROLE_LABEL })
  const selected = await pending
  expect(selected).toMatchObject({ preference: { model: 'fixture-a', effort: 'high' }, binding: 'synthetic-account-b' })
  expect(f.storage.conversationSetup('parent', f.project, 'antigravity')).toEqual(selected)
})

it('account change during questions still refuses answers the current account does not offer', async () => {
  const f = fixture(),
    pending = f.choose()
  const rejected = expect(pending).rejects.toThrow()
  await f.ready(1)
  f.respond(0, { cliworker_model: 'Fixture A' })
  await f.ready(2)
  f.setBinding('synthetic-account-b')
  f.setModels([{ id: 'fixture-b', label: 'Fixture B', efforts: ['default'] }])
  f.respond(1, { cliworker_effort: 'High', cliworker_role: NO_ROLE_LABEL })
  await rejected
  expect(f.storage.preference(f.project)).toBeUndefined()
  expect(f.storage.conversationSetup('parent', f.project, 'antigravity')).toBeUndefined()
})

it('same conversation concurrency asks one set; followers freshly validate the saved result', async () => {
  const f = fixture(),
    one = f.choose(),
    two = f.choose()
  await f.complete()
  expect(await one).toEqual(await two)
  expect(f.ask).toHaveBeenCalledTimes(2)
  await vi.waitFor(() => expect(f.service['host'].dispatchWaits.size).toBe(0))
  expect(f.service['host'].queryCatalog).toHaveBeenCalledTimes(2)
})

it('different conversations cannot consume another conversation pending answers', async () => {
  const f = fixture(),
    one = f.choose('one'),
    two = f.choose('two')
  await f.ready(2)
  expect(f.requests.map((x) => x.request.agent.id).sort()).toEqual(['one', 'two'])
  f.respond(0, { cliworker_model: 'Fixture B' })
  f.respond(1, { cliworker_model: 'Fixture B' })
  await f.ready(4)
  f.respond(2, { cliworker_role: NO_ROLE_LABEL })
  f.respond(3, { cliworker_role: NO_ROLE_LABEL })
  await Promise.all([one, two])
  expect(f.ask).toHaveBeenCalledTimes(4)
})

it('waiting cancellation is prompt, cannot release the leader slot, and a later waiter still shares its result', async () => {
  const f = fixture(),
    one = f.choose()
  await f.ready(1)
  const abort = new AbortController(),
    two = f.choose('parent', 'antigravity', abort.signal)
  const rejected = expect(two).rejects.toThrow('waiter cancelled')
  abort.abort(new Error('waiter cancelled'))
  await rejected
  const three = f.choose()
  await Promise.resolve()
  expect(f.ask).toHaveBeenCalledTimes(1)
  await f.complete()
  expect(await one).toEqual(await three)
  await vi.waitFor(() => expect(f.service['host'].dispatchWaits.size).toBe(0))
})

it('leader cancellation leaves no partial setup, releases followers, and ignores its late answer', async () => {
  const f = fixture(),
    abort = new AbortController(),
    one = f.choose('parent', 'antigravity', abort.signal)
  const rejected = expect(one).rejects.toThrow('leader cancelled')
  await f.ready(1)
  const two = f.choose()
  abort.abort(new Error('leader cancelled'))
  await rejected
  await f.ready(2)
  f.respond(0, { cliworker_model: 'Fixture A' })
  expect(f.storage.preference(f.project)).toBeUndefined()
  await f.complete(1, 'Fixture B')
  expect((await two).preference.model).toBe('fixture-b')
  expect(f.ask).toHaveBeenCalledTimes(3)
})

it('role cancellation and missing role never save the already selected model', async () => {
  for (const cancel of [true, false]) {
    const f = fixture(),
      abort = new AbortController(),
      pending = f.choose('parent', 'antigravity', abort.signal)
    const rejected = expect(pending).rejects.toThrow(cancel ? 'role cancelled' : '请选择角色')
    await f.ready(1)
    f.respond(0, { cliworker_model: 'Fixture A' })
    await f.ready(2)
    if (cancel) abort.abort(new Error('role cancelled'))
    else f.respond(1, { cliworker_effort: 'High' })
    await rejected
    expect(f.storage.preference(f.project)).toBeUndefined()
    expect(f.storage.dispatchSetup(f.project, 'antigravity')).toBeUndefined()
  }
})

it('plugin disposal cancels questions and waiting callers and clears admission/pending state', async () => {
  const f = fixture(),
    one = f.choose(),
    two = f.choose()
  const failures = Promise.all([
    expect(one).rejects.toThrow('disposed'),
    expect(two).rejects.toThrow('disposed'),
  ])
  await f.ready(1)
  f.service['host'].disposed.abort(new Error('disposed'))
  await failures
  await vi.waitFor(() => expect(f.service['host'].dispatchWaits.size).toBe(0))
  expect(f.service['host'].pending.size).toBe(0)
  expect(f.storage.preference(f.project)).toBeUndefined()
})

it('offered role snapshot remains stable through library edits and final project/CLI changes fail closed', async () => {
  const f = fixture(),
    preset = f.storage.rolePresets()[0]!,
    pending = f.choose()
  await f.ready(1)
  f.respond(0, { cliworker_model: 'Fixture B' })
  await f.ready(2)
  f.storage.saveRolePreset({ ...preset, prompt: 'Synthetic changed later' })
  f.respond(1, { cliworker_role: preset.name })
  expect((await pending).role?.prompt).toBe(preset.prompt)
  const second = fixture(),
    attempt = second.choose(),
    rejected = expect(attempt).rejects.toThrow('CLI 已关闭')
  await second.ready(1)
  second.respond(0, { cliworker_model: 'Fixture B' })
  await second.ready(2)
  second.disable()
  second.respond(1, { cliworker_role: NO_ROLE_LABEL })
  await rejected
  expect(second.storage.preference(second.project)).toBeUndefined()
})

it('current project change at final authorization never persists the old project selection', async () => {
  const f = fixture(),
    pending = f.choose()
  const rejected = expect(pending).rejects.toThrow('项目已变更')
  await f.ready(1)
  f.respond(0, { cliworker_model: 'Fixture B' })
  await f.ready(2)
  f.agent().session.header.cwd = join(f.project, 'state')
  f.respond(1, { cliworker_role: NO_ROLE_LABEL })
  await rejected
  expect(f.storage.preference(f.project)).toBeUndefined()
})

it('unknown/custom model and reuse answers never select an option on behalf of the user', async () => {
  const f = fixture(),
    pending = f.choose()
  const rejected = expect(pending).rejects.toThrow('请选择列表中的模型')
  await f.ready(1)
  f.requests[0]!.resolve({
    answers: [{ id: 'cliworker_model', selected: ['Fixture A'], custom: 'anything' }],
  })
  await rejected
  expect(f.storage.preference(f.project)).toBeUndefined()
  f.storage.setDispatchSetup(f.project, f.setup)
  const retry = f.choose(),
    invalid = expect(retry).rejects.toThrow('请选择沿用或重新选择')
  await f.ready(2)
  f.respond(1, { cliworker_reuse: 'not an option' })
  await invalid
  expect(f.storage.conversationSetup('parent', f.project, 'antigravity')).toBeUndefined()
})

it('failure to persist confirmation returns an error and never leaves partially selected fields', async () => {
  const f = fixture()
  vi.spyOn(f.storage, 'setConversationSetup').mockImplementation(() => {
    throw new Error('synthetic disk failure')
  })
  const pending = f.choose(),
    rejected = expect(pending).rejects.toThrow('synthetic disk failure')
  await f.complete()
  await rejected
  expect(f.storage.dispatchSetup(f.project, 'antigravity')).toEqual({
    preference: { cli: 'antigravity', model: 'fixture-a', effort: 'high' },
    role: null,
    binding: 'synthetic-account-a',
  })
  expect(f.storage.conversationSetup('parent', f.project, 'antigravity')).toBeUndefined()
})

it('reopened Host storage reuses this conversation without any question', async () => {
  const f = fixture()
  f.storage.setConversationSetup('parent', f.project, f.setup)
  f.storage.close()
  const reopened = new WorkerStorage(join(f.project, 'state'))
  cleanups.push(() => reopened.close())
  f.service['host'].runtime.storage = reopened
  f.service['host'].dispatchWaits = new Map()
  f.service['host'].selectionProofs = new WeakMap()
  expect(await f.choose()).toEqual(f.setup)
  expect(f.ask).not.toHaveBeenCalled()
  expect(f.service['host'].queryCatalog).toHaveBeenCalledOnce()
  // Nothing was asked, so the fresh catalog is the check; launch authorizes again.
  expect(f.service['host'].querySelection).not.toHaveBeenCalled()
})

it('parallel dispatches of a settled conversation check the catalog together instead of in turn', async () => {
  const f = fixture()
  f.storage.setConversationSetup('parent', f.project, f.setup)
  const gate = Promise.withResolvers<void>()
  const query = f.service['host'].queryCatalog.getMockImplementation()
  f.service['host'].queryCatalog.mockImplementation(async (...args: any[]) => {
    await gate.promise
    return query(...args)
  })
  const all = Promise.all([f.choose(), f.choose(), f.choose()])
  await vi.waitFor(() => expect(f.service['host'].queryCatalog).toHaveBeenCalledTimes(3))
  gate.resolve()
  expect(await all).toEqual([f.setup, f.setup, f.setup])
  expect(f.ask).not.toHaveBeenCalled()
  await vi.waitFor(() => expect(f.service['host'].dispatchWaits.size).toBe(0))
  expect(f.service['host'].pending.size).toBe(0)
})

it('a settled setup the catalog no longer offers asks once in turn, and parallel callers share the new answer', async () => {
  const f = fixture()
  f.storage.setConversationSetup('parent', f.project, { ...f.setup, preference: { ...f.setup.preference, model: 'retired' } })
  const one = f.choose(),
    two = f.choose()
  await f.complete()
  const [first, second] = await Promise.all([one, two])
  expect(first).toEqual(second)
  expect(first.preference).toMatchObject({ model: 'fixture-a', effort: 'high' })
  expect(f.ask).toHaveBeenCalledTimes(2)
  await vi.waitFor(() => expect(f.service['host'].dispatchWaits.size).toBe(0))
})

it('replays omitted CLI then explicit Hermes without consuming the previous Antigravity setup', async () => {
  const f = fixture()
  const ctx = new Context()
  await ctx.plugin(SystemPrompt, { includeHarnessIdentity: false })
  await mountNativeTools(ctx)
  const launch = vi.fn(async (_agent, _title, _prompt, preference) => JSON.stringify(preference))
  Object.assign(f.service['host'], { ctx, launch })
  f.service['host'].registerTools()
  const agy = structuredClone(f.setup)
  const hermes: DispatchSetup = {
    preference: { cli: 'hermes', model: 'fixture-b', effort: 'default' },
    role: null,
    binding: f.setup.binding,
  }
  f.storage.setDispatchSetup(f.project, agy)
  f.storage.setConversationSetup('parent', f.project, agy)
  f.storage.setDispatchSetup(f.project, hermes)
  const start = ctx.tools.get('cliworker_start')!
  const exec = { agent: f.agent(), signal: new AbortController().signal } as any
  const request = { title: '说一句你好', prompt: '请只回复一句话：你好。' }
  try {
    await expect(start.execute(request, exec)).rejects.toThrow(/cli/)
    expect(f.service['host'].queryCatalog).not.toHaveBeenCalled()
    expect(f.ask).not.toHaveBeenCalled()
    expect(launch).not.toHaveBeenCalled()
    const pending = start.execute({ ...request, cli: 'hermes' }, exec)
    await f.ready(1)
    expect(f.requests[0]!.request.questions).toMatchObject([
      { id: 'cliworker_reuse', question: '是否沿用 Fixture B · 默认 · 不使用角色预设？' },
    ])
    expect(f.service['host'].queryCatalog.mock.calls.map((args: any[]) => args[0])).toEqual(['hermes'])
    expect(launch).not.toHaveBeenCalled()
    f.respond(0, { cliworker_reuse: '沿用' })
    expect(JSON.parse((await pending) as string)).toEqual(hermes.preference)
    expect(f.storage.conversationSetup('parent', f.project, 'hermes')).toEqual(hermes)
    expect(f.storage.conversationSetup('parent', f.project, 'antigravity')).toEqual(agy)
    expect(f.storage.dispatchSetup(f.project, 'antigravity')).toEqual(agy)
    expect(f.service['host'].querySelection.mock.calls[0][0]).toEqual(hermes.preference)
    expect(launch).toHaveBeenCalledOnce()
  } finally {
    await ctx.fiber.dispose()
  }
})

// Ask-before-dispatch switch: synthetic catalogs and accounts only, no CLI process.
it('a missing switch value (older settings) keeps the reuse question for a new conversation', async () => {
  const f = fixture()
  f.storage.setDispatchSetup(f.project, f.setup)
  expect(f.storage.generalSettings().askBeforeDispatch).toBeUndefined()
  const pending = f.choose('new')
  await f.ready(1)
  expect(f.requests[0]!.request.questions[0].id).toBe('cliworker_reuse')
  f.respond(0, { cliworker_reuse: '沿用' })
  expect(await pending).toEqual(f.setup)
})

it('asking off starts with a valid saved setup without any question card and pins its account for launch', async () => {
  const f = fixture()
  const role = roleSnapshot(f.storage.rolePresets()[0]!)
  const saved = { ...f.setup, role }
  f.storage.setDispatchSetup(f.project, saved)
  f.storage.setGeneralSettings({ askBeforeDispatch: false })
  const result = await f.choose('new')
  expect(result).toEqual(saved)
  expect(f.ask).not.toHaveBeenCalled()
  // Checked against the fresh catalog here; launch authorizes it live against this binding.
  expect(f.service['host'].queryCatalog).toHaveBeenCalledOnce()
  expect(f.service['host'].selectionProofs.get(result.preference)?.binding).toBe(saved.binding)
  expect(f.storage.conversationSetup('new', f.project, 'antigravity')).toEqual(saved)
  expect(f.service['host'].pending.size).toBe(0)
})

it('asking off with only a settings-page model and no confirmed role falls back to full selection, then stops asking', async () => {
  const f = fixture()
  f.storage.setPreference(f.project, f.setup.preference)
  f.storage.setGeneralSettings({ askBeforeDispatch: false })
  const pending = f.choose('one')
  await f.complete(0, 'Fixture A')
  const selected = await pending
  expect(f.requests[0]!.request.questions[0].id).toBe('cliworker_model')
  expect(f.storage.dispatchSetup(f.project, 'antigravity')).toEqual(selected)
  expect(await f.choose('two')).toEqual(selected)
  expect(f.ask).toHaveBeenCalledTimes(2)
})

it('asking off keeps using the saved setup after an account change that still offers it', async () => {
  const f = fixture()
  f.storage.setDispatchSetup(f.project, f.setup)
  f.storage.setGeneralSettings({ askBeforeDispatch: false })
  f.setBinding('synthetic-account-b')
  expect((await f.choose('new')).preference).toEqual(f.setup.preference)
  expect(f.ask).not.toHaveBeenCalled()
})

it.each(['model', 'effort'] as const)(
  'asking off with an invalid saved %s falls back to full selection instead of guessing',
  async (invalid) => {
    const f = fixture()
    f.storage.setDispatchSetup(f.project, f.setup)
    f.storage.setGeneralSettings({ askBeforeDispatch: false })
    if (invalid === 'model') f.setModels([{ id: 'fixture-b', label: 'Fixture B', efforts: ['default'] }])
    else
      f.setModels([
        { id: 'fixture-a', label: 'Fixture A', efforts: ['high'] },
        { id: 'fixture-b', label: 'Fixture B', efforts: ['default'] },
      ])
    const pending = f.choose('new')
    await f.complete(0, 'Fixture B')
    expect((await pending).preference.model).toBe('fixture-b')
    expect(f.requests[0]!.request.questions[0].id).toBe('cliworker_model')
  },
)

it('asking off rejects without saving when execution is refused after the setup is chosen', async () => {
  const f = fixture()
  f.storage.setDispatchSetup(f.project, f.setup)
  f.storage.setGeneralSettings({ askBeforeDispatch: false })
  f.service['host'].assertExecution.mockImplementationOnce(() => {}).mockImplementationOnce(() => {
    throw new Error('Harness 当前为只读权限')
  })
  await expect(f.choose('new')).rejects.toThrow('只读')
  expect(f.ask).not.toHaveBeenCalled()
  expect(f.storage.conversationSetup('new', f.project, 'antigravity')).toBeUndefined()
  expect(f.service['host'].pending.size).toBe(0)
})

it('asking off replaces an invalid conversation setup with the valid project setup', async () => {
  const f = fixture()
  f.storage.setConversationSetup('parent', f.project, {
    ...f.setup,
    preference: { cli: 'antigravity', model: 'retired-fixture', effort: 'low' },
  })
  f.storage.setDispatchSetup(f.project, f.setup)
  f.storage.setGeneralSettings({ askBeforeDispatch: false })
  expect(await f.choose()).toEqual(f.setup)
  expect(f.ask).not.toHaveBeenCalled()
  expect(f.storage.conversationSetup('parent', f.project, 'antigravity')).toEqual(f.setup)
})

it('asking off uses each project and CLI setup of its own and never borrows another', async () => {
  const f = fixture()
  f.storage.setDispatchSetup(f.project, f.setup)
  f.storage.setGeneralSettings({ askBeforeDispatch: false })
  // Codex has no saved setup in this project: it asks rather than reusing Antigravity's.
  const codex = f.choose('new', 'codex')
  await f.complete(0, 'Fixture B')
  expect((await codex).preference.cli).toBe('codex')
  const other = join(f.project, 'another')
  mkdirSync(other)
  const second = f.choose('other', 'antigravity', undefined, other)
  await f.complete(2, 'Fixture B')
  expect((await second).preference.model).toBe('fixture-b')
  expect(f.requests[0]!.request.questions[0].id).toBe('cliworker_model')
  expect(f.requests[2]!.request.questions[0].id).toBe('cliworker_model')
  expect(await f.choose('third')).toEqual(f.setup)
  expect(f.ask).toHaveBeenCalledTimes(4)
})

it('asking off reaches launch through cliworker_start with the saved setup and no question', async () => {
  const f = fixture()
  const ctx = new Context()
  await ctx.plugin(SystemPrompt, { includeHarnessIdentity: false })
  await mountNativeTools(ctx)
  const launch = vi.fn(async (_agent, _title, _prompt, preference) => JSON.stringify(preference))
  Object.assign(f.service['host'], { ctx, launch })
  f.service['host'].registerTools()
  const hermes: DispatchSetup = {
    preference: { cli: 'hermes', model: 'fixture-b', effort: 'default' },
    role: null,
    binding: f.setup.binding,
  }
  f.storage.setDispatchSetup(f.project, hermes)
  f.storage.setGeneralSettings({ askBeforeDispatch: false })
  const exec = { agent: f.agent(), signal: new AbortController().signal } as any
  try {
    const result = await ctx.tools
      .get('cliworker_start')!
      .execute({ cli: 'hermes', title: '模拟任务', prompt: '模拟提示' }, exec)
    expect(JSON.parse(result as string)).toEqual(hermes.preference)
    expect(f.ask).not.toHaveBeenCalled()
    expect(launch).toHaveBeenCalledOnce()
    expect(f.storage.conversationSetup('parent', f.project, 'hermes')).toEqual(hermes)
  } finally {
    await ctx.fiber.dispose()
  }
})

it('asks on an explicit sibling initiator surface but saves the complete setup under the main conversation', async () => {
  const f = fixture(), parent = f.agent(), child = f.agent('synthetic-initiator', '/different/child')
  const waiting = f.service['host'].chooseDispatch(parent, new AbortController().signal, 'antigravity', child)
  await f.complete()
  await waiting
  expect(f.requests.every(row => row.request.agent === child)).toBe(true)
  expect(f.storage.conversationSetup(parent.id, f.project, 'antigravity')).toBeDefined()
  expect(f.storage.conversationSetup(child.id, f.project, 'antigravity')).toBeUndefined()
})

// Synthetic DSH job registry. Exercise the real selection, launch and result serialization.
function dispatchJob(f: ReturnType<typeof fixture>, result: Record<string, unknown> = {}) {
  const host = f.service['host']
  let done!: Promise<{ result: string; status: string; detail?: string }>
  const parent = f.agent()
  const get = parent.ctx.get
  parent.ctx.get = (name: string) =>
    name === 'jobs'
      ? {
          start: (spec: any) => {
            done = spec.run().done
            return 'test-job'
          },
        }
      : get(name)
  const worker = {
    id: 'worker',
    runId: 'run',
    agentName: 'fixture-1',
    status: 'completed',
    preference: f.setup.preference,
    ...result,
  }
  Object.assign(host, {
    accounts: { isBusy: () => false },
    assertAccessSupported: vi.fn(),
    permissionReceipt: () => ({
      permission: { level: 'ask', name: '询问', source: 'worker' },
      permissionSummary: '本轮权限：询问',
    }),
  })
  Object.assign(host.runtime, {
    submit: vi.fn(() => ({ worker, done: Promise.resolve(worker) })),
    get: () => worker,
    attachJob: vi.fn(),
  })
  return { parent, host, worker, outcome: () => done }
}

it.each([false, true])(
  'same dispatch with asked=%s probes only selection and question validation',
  async (asked) => {
    const f = fixture()
    const job = dispatchJob(f)
    if (!asked) f.storage.setConversationSetup('parent', f.project, f.setup)
    const choice = f.choose()
    if (asked) await f.complete()
    const setup = await choice
    await job.host.launch(job.parent, 'test', 'test', setup.preference, 'plan')
    expect(job.host.queryCatalog.mock.calls.length + job.host.querySelection.mock.calls.length).toBe(
      asked ? 2 : 1,
    )
    expect(job.host.readAccountBinding).toHaveBeenCalledOnce()
    // The same object cannot authorize a second tool invocation.
    await job.host.launch(job.parent, 'test', 'test', setup.preference, 'plan')
    expect(job.host.querySelection).toHaveBeenCalledTimes(asked ? 2 : 1)
  },
)

it('rechecks the catalog if the selected account or executable source changes before launch', async () => {
  const f = fixture()
  const job = dispatchJob(f)
  const revision = vi.fn(() => 0)
  job.host.options = { cliExecutablePaths: { revision } }
  f.storage.setConversationSetup('parent', f.project, f.setup)
  for (const change of ['account', 'source']) {
    const setup = await f.choose()
    if (change === 'account') f.setBinding('synthetic-account-b')
    else revision.mockReturnValue(1)
    await job.host.launch(job.parent, 'test', 'test', setup.preference, 'plan')
    expect(job.host.runtime.submit.mock.lastCall[8]).toBe('synthetic-account-b')
    expect(job.host.querySelection).toHaveBeenCalled()
    job.host.querySelection.mockClear()
  }
})

it.each(['completed', 'interrupted'])(
  'returns a complete budgeted %s result including the DSH status suffix',
  async (status) => {
    const f = fixture()
    const full = '中文🙂\n\"\\'.repeat(4000) + '回复结束'
    const job = dispatchJob(f, {
      lastResult: full,
      status,
      interruptionReason: 'user',
      resultNotice: '注意'.repeat(900),
      isolation: { state: 'ready', path: '/模拟副本' },
    })
    await job.host.launch(job.parent, 'test', '\u0001'.repeat(300), f.setup.preference, 'plan')
    const outcome = await job.outcome()
    const parsed = JSON.parse(outcome.result)
    const { response, ...metadata } = parsed
    expect(Buffer.byteLength(JSON.stringify(metadata))).toBeLessThanOrEqual(3000)
    expect(Buffer.byteLength(outcome.result + '\n[status: ' + outcome.status + ']')).toBeLessThanOrEqual(
      12000,
    )
    expect(Object.keys(parsed).at(-1)).toBe('response')
    expect(metadata).toMatchObject({
      workerId: 'worker',
      runId: 'run',
      status,
      permissionSummary: '本轮权限：询问',
    })
    expect(metadata.guidance).toContain('cliworker_merge')
    if (status === 'interrupted') {
      expect(metadata.stoppedBy).toBe('user')
      expect(metadata.guidance).toContain('不要调用 cliworker_followup')
    }
    const match = /^（前 (\d+) 字节已省略，完整回复见 Worker 记录）([\s\S]+)$/.exec(response)!
    expect(match).toBeTruthy()
    expect(full.endsWith(match[2]!)).toBe(true)
    expect(match[2]!.isWellFormed()).toBe(true)
    expect(Number(match[1])).toBe(Buffer.byteLength(full) - Buffer.byteLength(match[2]!))
    expect(job.worker.lastResult).toBe(full)
  },
)

it.each(['Qoder', 'Qoder CN', '豆包 CLI', 'TRAE CN', 'Kimi'])(
  'checks explicit read-only for %s before selection and persistence',
  async (name) => {
    const f = fixture()
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, { includeHarnessIdentity: false })
    await mountNativeTools(ctx)
    const host = f.service['host']
    const variant = vi.fn(async () => {
      throw new Error('unexpected variant question')
    })
    Object.assign(host, { ctx, chooseQoderVariant: variant, launch: vi.fn(async () => 'started') })
    host.registerTools()
    try {
      const supported = ['TRAE CN', 'Kimi'].includes(name)
      if (supported)
        f.storage.setConversationSetup('parent', f.project, {
          ...f.setup,
          preference: { ...f.setup.preference, cli: name === 'Kimi' ? 'kimi' : 'traecn' },
        })
      const run = ctx.tools
        .get('cliworker_start')!
        .execute({ cli: name, title: 'test', prompt: 'test', read_only: true }, {
          agent: f.agent(),
          signal: new AbortController().signal,
        } as any)
      if (supported) expect(await run).toBe('started')
      else {
        // Unexpected questions should fail fast in this simulated Host.
        f.ask.mockImplementation(() => {
          throw new Error('unexpected model question')
        })
        await expect(run).rejects.toThrow(
          name.startsWith('Qoder') ? 'Qoder 当前 ACP 未公开只读规划模式' : '豆包 CLI 不支持规划模式',
        )
        expect(
          readdirSync(f.storage.directory).filter((path) =>
            /\.(preference|conversation-setup)\.json$/.test(path),
          ),
        ).toEqual([])
        expect(host.queryCatalog).not.toHaveBeenCalled()
      }
      expect(variant).not.toHaveBeenCalled()
      expect(f.ask).not.toHaveBeenCalled()
    } finally {
      await ctx.fiber.dispose()
    }
  },
)

it('moves undeliverable sibling selection to named parent cards without reasking a cancellation', async () => {
  const f = fixture()
  const parent = f.agent()
  const unavailable = Object.assign(new Error('simulated question provider unavailable'), {
    code: 'NO_PROVIDER',
  })
  const ask = vi.fn(async () => {
    throw unavailable
  })
  const child = { id: 'W1', ctx: { get: () => ({ ask }) } }
  const host = f.service['host']
  const initiator = { kind: 'worker', id: 'W1', name: 'worker-one' }
  const pending = host.chooseDispatch(parent, new AbortController().signal, 'antigravity', child, initiator)
  const completion = pending.catch((error: Error) => error)
  await vi.waitFor(() => expect(f.ask).toHaveBeenCalledOnce())
  expect(f.requests[0]!.request.questions[0].question).toContain('worker-one')
  await f.complete()
  expect(await completion).toMatchObject({ preference: { model: 'fixture-a' } })
  ask.mockRejectedValue(Object.assign(new Error('user cancelled'), { code: 'ASK_ABORTED' }))
  await expect(
    host.chooseDispatch(f.agent('other'), new AbortController().signal, 'antigravity', child, initiator),
  ).rejects.toThrow('user cancelled')
  expect(f.ask).toHaveBeenCalledTimes(2)
})

it('records undeliverable selection in the initiating Worker when neither surface can ask', async () => {
  const f = fixture()
  const parent = f.agent()
  const unavailable = { get: () => undefined }
  parent.ctx = unavailable
  const source = { id: 'W1', parentSessionId: parent.id }
  const append = vi.fn()
  const host = f.service['host']
  host.runtime.storage.workers.set(source.id, source)
  vi.spyOn(host.runtime.storage, 'append').mockImplementation(append)
  await expect(
    host.chooseDispatch(
      parent,
      new AbortController().signal,
      'antigravity',
      { id: 'W1', ctx: unavailable },
      { kind: 'worker', id: 'W1', name: 'worker-one' },
    ),
  ).rejects.toThrow('原审批窗口不可用，已拒绝')
  expect(append).toHaveBeenCalledWith(source, expect.objectContaining({ text: '原审批窗口不可用，已拒绝' }))
})

it('bounds generated metadata with maximum names, escaped descriptions and a long copy path', async () => {
  const f = fixture()
  const job = dispatchJob(f, {
    id: 'a'.repeat(36),
    runId: 'b'.repeat(36),
    agentName: 'c'.repeat(32),
    error: '\u0002'.repeat(1500),
    lastResult: '完整短回复',
    resultNotice: '提示'.repeat(1000),
    isolation: { state: 'conflict', path: '/目录'.repeat(300) },
  })
  job.host.permissionReceipt = () => ({
    permission: { level: 'ask', name: '仅工作区编辑', source: 'parent' },
    permissionSummary: '本轮权限：仅工作区编辑（此 Worker 未选过档位，跟随主对话权限预设）',
  })
  await job.host.launch(job.parent, 'test', '\u0001'.repeat(300), f.setup.preference, 'accept-edits')
  const { response, ...metadata } = JSON.parse((await job.outcome()).result)
  expect(response).toBe('完整短回复')
  expect(metadata.guidance).toContain('/目录'.repeat(300))
  expect(metadata.guidance).toContain('cliworker_merge')
  expect(Buffer.byteLength(JSON.stringify(metadata))).toBeLessThanOrEqual(3000)
})

it('uses the first automatically recorded executable source of the same catalog discovery', async () => {
  const f = fixture()
  const job = dispatchJob(f)
  let revision = 0
  job.host.options = {
    cliExecutablePaths: {
      revision: () => revision,
      read: () => (revision ? { mode: 'auto', path: '/synthetic/agy' } : undefined),
    },
  }
  const query = job.host.queryCatalog.getMockImplementation()
  job.host.queryCatalog.mockImplementation(async (...args: unknown[]) => {
    const result = await query(...args)
    revision = 1
    return result
  })
  f.storage.setConversationSetup('parent', f.project, f.setup)
  const setup = await f.choose()
  await job.host.launch(job.parent, 'test', 'test', setup.preference, 'plan')
  expect(job.host.queryCatalog).toHaveBeenCalledOnce()
  expect(job.host.querySelection).not.toHaveBeenCalled()
})

it('requires full authorization when the one-shot binding cannot be verified', async () => {
  const f = fixture()
  const job = dispatchJob(f)
  f.storage.setConversationSetup('parent', f.project, f.setup)
  const setup = await f.choose()
  job.host.readAccountBinding.mockRejectedValueOnce(new CliAccountBindingError('antigravity'))
  await job.host.launch(job.parent, 'test', 'test', setup.preference, 'plan')
  expect(job.host.querySelection).toHaveBeenCalledOnce()
  expect(job.host.runtime.submit).toHaveBeenCalledOnce()
})
