import { createElement } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SlotCore } from '@deepseek-ai/dsh-client-ui-slots'
import { apply, inject as services } from '../src/client/index.tsx'
import { useWorkers } from '../src/client/workers.ts'
import { nativeSidebarConversation } from './fixtures/native-sidebar-conversation.ts'

const nativeSidebar = nativeSidebarConversation()

// Simulated presentation and native services, with real Cordis lifecycles
// and real SlotCore ownership, declaration notifications and store rules.
vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  Button: () => null, Tooltip: () => null, rankByName: (items: unknown[]) => items,
  IconBranchOutlineRegular: () => null, IconDataOutlineRegular: () => null, IconGoalOutlineRegular: () => null,
  IconPaperPlaneOutlineRegular: () => null, IconPaperclipOutlineRegular: () => null, IconPlanOutlineRegular: () => null,
  PermissionIconFullAccessRegular: () => null,
}))
vi.mock('../src/client/panel.tsx', () => ({ Panel: () => null }))
vi.mock('../src/client/icons.tsx', () => ({ BrandIcon: () => null }))
vi.mock('../src/client/workers.ts', () => ({ useWorkers: vi.fn(() => ({ snapshot: { workers: [] } })) }))
vi.mock('dsh-cliworker-now/remote', () => ({ default: {} }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.mocked(useWorkers).mockReturnValue({ snapshot: { workers: [] } } as any)
})

function fixture(hasOpenSection = true) {
  const core = new SlotCore()
  const noop = () => null
  core.register(
    {
      name: 'root',
      children: {
        'sidebar.settings': { kind: 'single', scope: 'root' },
        'shell.overlay': { kind: 'list', scope: 'root' },
        'sidebar.right.pane.tab': { kind: 'keyed', scope: 'session' },
        'conversation.session.header.utilities': { kind: 'list', scope: 'session' },
        'conversation.chat.turnTail': { kind: 'list', scope: 'session' },
        'conversation.chat.node': { kind: 'keyed', scope: 'session' },
        'conversation.composer': { kind: 'chain', scope: 'session' },
        'conversation.composer.bar': { kind: 'single', scope: 'session-maybe' },
        'conversation.input.dock': { kind: 'list', scope: 'session' },
        'conversation.input.model': { kind: 'single', scope: 'session' },
        'conversation.input.permission': { kind: 'single', scope: 'session' },
        'conversation.input.plan': { kind: 'single', scope: 'session' },
        'sidebar.chat.conversation': { kind: 'single', scope: 'session' },
      },
    } as any,
    noop,
  )
  core.register(nativeSidebar.options as any, nativeSidebar.component)
  let state = { open: false, activeId: '' }
  const actions = {
    close: () => {
      state = { ...state, open: false }
    },
    ...(hasOpenSection
      ? {
          openSection: (id: string) => {
            state = { open: true, activeId: id }
          },
        }
      : {}),
  }
  const nativeInstance = { actions, getSnapshot: () => state }
  // Synthetic native shell handle: registration must share this exact object;
  // production code must let the renderer bind actions rather than call create.
  const nativeHandle = {
    spec: { init: () => state, actions },
    create: vi.fn(() => nativeInstance),
  }
  const nativeSettings = () =>
    core.register(
      {
        name: 'sidebar.settings',
        store: nativeHandle,
        children: { 'settings.section': { kind: 'list', scope: 'root' } },
      } as any,
      noop,
    )
  const root = new Context()
  const ctx: any = {
    slots: {
      provideRoot: vi.fn(() => vi.fn()),
      inject: (name: string, callback: () => () => void) => {
        let current: (() => void) | undefined
        const update = () => {
          current?.()
          current = core.specDynamic(name) ? callback() : undefined
        }
        const off = core.subscribeDeclaration(name, update)
        update()
        return () => {
          off()
          current?.()
          current = undefined
        }
      },
      register: core.register.bind(core),
      registerFactory: core.registerFactory.bind(core),
      entriesOfSlot: core.entriesOfSlot.bind(core),
      entries: core.entries.bind(core),
      snapshot: core.snapshot.bind(core),
      subscribe: core.subscribe.bind(core),
    },
    remote: { $mount: () => () => {}, cliworker: {} },
    configForms: { get: () => undefined },
    sidebarRightTabs: { register: () => () => {} },
  }
  vi.stubGlobal('document', {
    createElement: () => ({ textContent: '', remove: vi.fn() }),
    head: { append: vi.fn() },
  })
  return {
    core,
    ctx,
    nativeSettings,
    nativeHandle,
    nativeInstance,
    provideRemote: () => root.provide('remote:cliworker', ctx.remote.cliworker),
    start(withRemote = true) {
      for (const name of new Set([...services, ...Object.keys(ctx)])) root.provide(name, ctx[name] ?? {})
      if (withRemote) this.provideRemote()
      return root.plugin({ name: 'simulated-client', inject: services, apply })
    },
    dispose: () => root.fiber.dispose(),
  }
}

it('waits for the simulated remote:cliworker service before registering the client', async () => {
  const f = fixture()
  try {
    await f.start(false)
    expect(f.ctx.slots.provideRoot).not.toHaveBeenCalled()
    f.provideRemote()
    await vi.waitFor(() => expect(f.ctx.slots.provideRoot).toHaveBeenCalledOnce())
  } finally {
    await f.dispose()
  }
})

it('模拟：Client 加载时注册页头名称源，卸载时释放', async () => {
  const f = fixture()
  await f.start()
  expect(f.ctx.slots.provideRoot).toHaveBeenCalledWith({
    props: { cliworkerHeaderNames: expect.any(Function) },
  })
  await f.dispose()
  expect(f.ctx.slots.provideRoot.mock.results[0].value).toHaveBeenCalledOnce()
})

it('keeps only permission and plan guards installed without a mounted Worker', async () => {
  const f = fixture()
  const model = 'conversation.input.model'
  const guards = ['conversation.input.permission', 'conversation.input.plan']
  for (const name of [model, ...guards]) f.core.register({ name, priority: 0 } as any, () => null)
  const native = f.core.entriesOfSlot(model)[0]
  await f.start()
  try {
    expect(f.core.entriesOfSlot(model)[0]).toBe(native)
    expect(f.core.entries(model)).toHaveLength(1)
    for (const name of guards) expect(f.core.entriesOfSlot(name)[0]!.options.priority).toBe(-1)
  } finally {
    await f.dispose()
  }
  for (const name of [model, ...guards]) expect(f.core.entries(name)).toHaveLength(1)
})

it('registers and releases native commands only when their optional services are available', async () => {
  const f = fixture()
  const unregisterAttachments = vi.fn()
  const unregisterCommands = vi.fn()
  f.ctx.sessions = {}
  f.ctx.inputTriggers = { registerSource: vi.fn()
    .mockReturnValueOnce(unregisterAttachments)
    .mockReturnValueOnce(unregisterCommands) }
  f.ctx.commandUi = {}
  await f.start()
  expect(f.ctx.inputTriggers.registerSource).toHaveBeenCalledTimes(2)
  expect(f.ctx.inputTriggers.registerSource.mock.calls[0][0]).toMatchObject({
    trigger: '@',
    name: 'cliworker-selected-files',
    codec: { serialize: expect.any(Function) },
  })
  expect(f.ctx.inputTriggers.registerSource.mock.calls[1][0]).toMatchObject({
    trigger: '/',
    name: 'cliworker-settings',
  })
  await f.dispose()
  expect(unregisterAttachments).toHaveBeenCalledOnce()
  expect(unregisterCommands).toHaveBeenCalledOnce()
})

it('declares the session projection service needed by the native child data attachment', () => {
  expect(services).toContain('uiSession')
})

it('preserves the native assistant, process and tail while installing only the reasoning body', async () => {
  const f = fixture()
  f.ctx.sessions = {}
  f.ctx.conversation = { blocks: {} }
  const NativeProcess = () => null
  const NativeTail = () => null
  f.core.register({ name: 'conversation.chat.node', key: 'turn-process' } as any, NativeProcess)
  f.core.register({ name: 'conversation.chat.turnTail', id: 'native-tail' } as any, NativeTail)
  const body = 'conversation.chat.reasoning.body'
  const images = 'conversation.chat.message.images'
  const NativeAssistant = () => null
  f.core.register(
    {
      name: 'conversation.chat.node',
      key: 'assistant-step',
      children: {
        [body]: { kind: 'single', scope: 'session' },
        [images]: { kind: 'single', scope: 'session' },
      },
    } as any,
    NativeAssistant,
  )
  const before = ['conversation.chat.node', 'conversation.chat.turnTail'].map((name) => f.core.entries(name))
  await f.start()
  expect(f.core.entries('conversation.chat.node')).toEqual(before[0])
  expect(f.core.entries('conversation.chat.turnTail')).toEqual(before[1])
  expect(f.core.entries(body)).toHaveLength(1)
  await f.dispose()
  expect(f.core.entries(body)).toHaveLength(0)
  expect(f.core.specDynamic(images)).toEqual({ kind: 'single', scope: 'session' })
  expect(f.core.entries('conversation.chat.node')).toEqual(before[0])
  expect(f.core.entries('conversation.chat.turnTail')[0]!.component).toBe(NativeTail)
})

it('preserves the native composer, queue and pending-interaction entries without a second data or action adapter', async () => {
  const f = fixture()
  f.ctx.sessions = {}
  f.ctx.conversation = { blocks: {} }
  const openWorkspace = vi.fn(async (_id: string, _adopt: () => void) => {})
  f.ctx.uiWorkspace = { openWorkspace }
  const NativeBar = () => null
  const NativeQueue = () => null
  const NativeApproval = () => null
  const inject = vi.fn(() => ({ keyboard: {}, hooks: {} }))
  f.core.register({ name: 'conversation.composer.bar', inject } as any, NativeBar)
  f.core.register({ name: 'conversation.input.dock', id: 'queue' } as any, NativeQueue)
  f.core.register({ name: 'conversation.composer', select: () => ({ pending: true }) } as any, NativeApproval)
  const before = ['conversation.composer.bar', 'conversation.input.dock', 'conversation.composer'].map(
    (name) => f.core.entries(name),
  )
  await f.start()
  for (const [index, name] of [
    'conversation.composer.bar',
    'conversation.input.dock',
    'conversation.composer',
  ].entries())
    expect(f.core.entries(name)).toEqual(before[index])
  expect(inject).not.toHaveBeenCalled()
  expect(f.core.specDynamic('cliworker.harness.conversation')).toBeUndefined()
  const children = f.core.entries('sidebar.right.pane.tab')[0]!.children
  expect(children).toEqual({
    'cliworker.native.sidebar': { kind: 'single', scope: 'session', inject: { openWorkspace: expect.any(Function) } },
  })
  const sidebar = children!['cliworker.native.sidebar']!.inject as { openWorkspace: typeof openWorkspace }
  const adopt = vi.fn()
  await sidebar.openWorkspace('workspace-1', adopt)
  expect(openWorkspace).toHaveBeenCalledExactlyOnceWith('workspace-1', adopt)
  expect(f.core.factory('cliworker.native.frame')).toBeUndefined()
  expect(f.core.entries('cliworker.native.sidebar')).toHaveLength(1)
  expect(f.core.entries('cliworker.native.sidebar')[0]!.component).toBe(nativeSidebar.component)
  await f.dispose()
  expect(f.core.entries('conversation.composer.bar')[0]!.component).toBe(NativeBar)
  expect(f.core.entries('conversation.input.dock')[0]!.component).toBe(NativeQueue)
})

it('keeps CLI child runs in the native child conversation without automatically reopening the management sidebar', async () => {
  const f = fixture()
  let current = 'child'
  const openTab = vi.fn()
  f.ctx.sidebarRight = { mounted: { getSnapshot: () => current }, openTab }
  vi.mocked(useWorkers).mockReturnValue({
    snapshot: { workers: [{ id: 'worker', runId: 'active', status: 'running' }] },
  } as any)
  await f.start()
  const useSessions = (select: any) =>
    select({ byId: {
      grandparent: {},
      parent: { origin: 'subagent', parentId: 'grandparent' },
      child: { origin: 'subagent', parentId: 'parent' },
    } })
  const Header = f.core.entries('conversation.session.header.utilities')[0]!.component as any
  let renderer!: ReactTestRenderer
  await act(async () => {
    renderer = create(
      createElement(Header, {
        sessionId: 'child',
        useSessions,
        useSession: (select: any) =>
          select({
            subagent: {
              address: {
                parentSessionId: 'parent',
                childSessionId: 'child',
                mode: 'continuable',
              },
            },
          }),
      }),
    )
  })
  expect(openTab).not.toHaveBeenCalled()
  // The breadcrumb also opens the lists of the child itself and of the ancestors.
  expect(new Set(vi.mocked(useWorkers).mock.calls.map(([, session]) => session))).toEqual(
    new Set(['parent', 'child', 'grandparent']),
  )
  current = 'parent'
  await act(async () =>
    renderer.update(
      createElement(Header, {
        sessionId: 'parent',
        useSessions,
        useSession: (select: any) => select({ subagent: null }),
      }),
    ),
  )
  expect(openTab).toHaveBeenCalledExactlyOnceWith('cliworker')
  await act(async () => renderer.unmount())
  await f.dispose()
})

it.each(['native-first', 'plugin-first'])(
  'shares the native root store without claiming settings slots: %s',
  async (order) => {
    const f = fixture()
    if (order === 'native-first') f.nativeSettings()
    await f.start()
    if (order === 'plugin-first') expect(f.nativeSettings).not.toThrow()
    expect(f.core.entries('sidebar.right.pane.tab')).toHaveLength(1)
    expect(f.core.entries('conversation.session.header.utilities')).toHaveLength(1)
    const panel = f.core.entries('sidebar.right.pane.tab')[0]!
    const openNative = panel.inject!().openNativeSettings as () => void
    expect(openNative).toThrow('Harness 原生设置入口暂不可用')
    const bridge = f.core.entries('shell.overlay')[0]!
    expect(bridge.store).toBe(f.nativeHandle)
    expect(f.nativeHandle.create).not.toHaveBeenCalled()
    expect(f.core.specDynamic('settings.section')).toEqual({ kind: 'list', scope: 'root' })
    let renderer!: ReactTestRenderer
    await act(async () => {
      renderer = create(
        createElement(bridge.component as any, bridge.inject!(f.nativeInstance.actions as never)),
      )
    })
    openNative()
    expect(f.nativeInstance.getSnapshot()).toEqual({ open: true, activeId: 'models' })
    expect(f.nativeHandle.create).not.toHaveBeenCalled()
    await act(async () => renderer.unmount())
    expect(openNative).toThrow('Harness 原生设置入口暂不可用')
    await f.dispose()
    expect(f.core.entries('sidebar.right.pane.tab')).toHaveLength(0)
    expect(f.core.entries('conversation.session.header.utilities')).toHaveLength(0)
    expect(f.core.entries('shell.overlay')).toHaveLength(0)
    expect(f.core.specDynamic('settings.section')).toEqual({ kind: 'list', scope: 'root' })
    expect(f.core.entries('sidebar.settings')).toHaveLength(1)
    f.nativeInstance.actions.close()
    expect(f.nativeInstance.getSnapshot().open).toBe(false)
  },
)

it('keeps the plugin available when native settings has no compatible root-store action', async () => {
  const f = fixture(false)
  f.nativeSettings()
  await f.start()
  expect(f.core.entries('shell.overlay')).toHaveLength(0)
  expect(f.core.entries('conversation.session.header.utilities')).toHaveLength(1)
  const panel = f.core.entries('sidebar.right.pane.tab')[0]!
  expect(panel.inject!().openNativeSettings).toThrow('Harness 原生设置入口暂不可用')
  expect(f.nativeHandle.create).not.toHaveBeenCalled()
  await f.dispose()
})

it('revokes native navigation immediately when its owner unloads while keeping plugin conversations registered', async () => {
  const f = fixture()
  const closeNative = f.nativeSettings()
  await f.start()
  const bridge = f.core.entries('shell.overlay')[0]!
  const panel = f.core.entries('sidebar.right.pane.tab')[0]!
  const openNative = panel.inject!().openNativeSettings as () => void
  let renderer!: ReactTestRenderer
  await act(async () => {
    renderer = create(
      createElement(bridge.component as any, bridge.inject!(f.nativeInstance.actions as never)),
    )
  })
  closeNative()
  expect(f.core.entries('shell.overlay')).toHaveLength(0)
  expect(openNative).toThrow('Harness 原生设置入口暂不可用')
  expect(f.core.entries('sidebar.right.pane.tab')).toHaveLength(1)
  await act(async () => renderer.unmount())
  await f.dispose()
})

it.each(['older-first', 'newer-first'])(
  'a second window installation takes over all client effects: %s',
  async (order) => {
    const first = fixture()
    const second = fixture()
    // Simulated services for two plugin contexts in the same renderer window.
    // Independent slot ledgers also expose stale entries after a service replacement.
    await first.start()
    expect(first.core.entries('sidebar.right.pane.tab')).toHaveLength(1)
    await second.start()
    expect(first.core.entries('sidebar.right.pane.tab')).toHaveLength(0)
    expect(first.ctx.slots.provideRoot.mock.results[0].value).toHaveBeenCalledOnce()
    expect(second.core.entries('sidebar.right.pane.tab')).toHaveLength(1)
    if (order === 'older-first') {
      await first.dispose()
      expect(second.core.entries('sidebar.right.pane.tab')).toHaveLength(1)
      await second.dispose()
    } else {
      await second.dispose()
      await first.dispose()
    }
    expect(second.core.entries('sidebar.right.pane.tab')).toHaveLength(0)
    expect(second.ctx.slots.provideRoot.mock.results[0].value).toHaveBeenCalledOnce()
  },
)

it('waits for asynchronous disposal before registering on the same slots, even across three generations', async () => {
  const first = fixture()
  const waiting = fixture()
  const last = fixture()
  waiting.ctx.slots = last.ctx.slots = first.ctx.slots
  let finishUnload!: () => void
  const gate = new Promise<void>((resolve) => {
    finishUnload = resolve
  })
  const releaseRemote = vi.fn(() => gate)
  first.ctx.remote.$mount = () => releaseRemote
  waiting.ctx.remote.$mount = vi.fn(() => () => {})
  last.ctx.remote.$mount = vi.fn(() => () => {})
  await first.start()
  const initial = first.core.entries('sidebar.right.pane.tab')[0]
  expect(initial).toBeDefined()
  const middle = waiting.start()
  await vi.waitFor(() => expect(releaseRemote).toHaveBeenCalledOnce())
  const newest = last.start()
  try {
    await Promise.resolve()
    expect(waiting.ctx.remote.$mount).not.toHaveBeenCalled()
    expect(last.ctx.remote.$mount).not.toHaveBeenCalled()
  } finally {
    finishUnload()
  }
  await Promise.all([middle, newest])
  expect(waiting.ctx.remote.$mount).not.toHaveBeenCalled()
  expect(last.ctx.remote.$mount).toHaveBeenCalledOnce()
  const live = first.core.entries('sidebar.right.pane.tab')
  expect(live).toHaveLength(1)
  expect(live[0]).not.toBe(initial)
  await Promise.all([first.dispose(), waiting.dispose()])
  expect(first.core.entries('sidebar.right.pane.tab')).toBe(live)
  await last.dispose()
  expect(first.core.entries('sidebar.right.pane.tab')).toHaveLength(0)
})
