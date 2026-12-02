import { createElement, type ComponentType } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, expect, it, vi } from 'vitest'
import { SlotCore } from '@deepseek-ai/dsh-client-ui-slots'
import { CLI_IDS, type ActiveCliId, type HarnessConversationBinding } from '../src/shared/types.ts'
import { HarnessBindingRegistry } from '../src/client/harness-binding-registry.ts'
import {
  installHarnessReasoningRecords,
  reasoningRecordsStyles,
} from '../src/client/harness-reasoning-records.tsx'

const nodeSlot = 'conversation.chat.node'
const bodySlot = 'conversation.chat.reasoning.body'
const imageSlot = 'conversation.chat.message.images'

function slotLifecycle() {
  // Drive the real SlotCore notifications one batch at a time, even on a regression.
  const pending: VoidFunction[] = []
  vi.stubGlobal('queueMicrotask', (fn: VoidFunction) => pending.push(fn))
  const core = new SlotCore()
  const Native = () => null
  const DefaultBody = () => null
  const Third = () => null
  core.register(
    { name: 'root', children: { [nodeSlot]: { kind: 'keyed', scope: 'session' } } } as any,
    Native,
  )
  core.registerFactory(
    { name: 'conversation.chat.reasoning.content', scope: 'root', registrant: 'simulated-chat' } as any,
    DefaultBody,
  )
  const declare = (withDefault = true) => {
    const release = core.register(
      {
        name: nodeSlot,
        key: 'assistant-step',
        registrant: 'simulated-chat',
        children: {
          [bodySlot]: { kind: 'single', scope: 'session' },
          [imageSlot]: { kind: 'single', scope: 'session' },
        },
      } as any,
      Native,
    )
    if (withDefault)
      core.register({ name: bodySlot, registrant: 'simulated-chat', priority: 100 } as any, DefaultBody)
    return release
  }
  const register = vi.fn(core.register.bind(core))
  const slots = {
    register,
    entries: core.entries.bind(core),
    snapshot: core.snapshot.bind(core),
    subscribe: core.subscribe.bind(core),
    inject(name: string, run: () => VoidFunction) {
      let active: VoidFunction | undefined
      const update = () => {
        active?.()
        active = core.specDynamic(name) ? run() : undefined
      }
      const off = core.subscribeDeclaration(name, update)
      update()
      return () => {
        off()
        active?.()
      }
    },
  }
  const install = (bindings = new HarnessBindingRegistry()) =>
    installHarnessReasoningRecords({ slots } as any, bindings)
  const drain = () => {
    for (let round = 0; round < 8 && pending.length; round++) {
      for (const fn of pending.splice(0)) fn()
    }
    expect(
      pending,
      `pending callbacks after 8 rounds (${register.mock.calls.length} plugin registrations)`,
    ).toHaveLength(0)
  }
  return { core, Native, Third, DefaultBody, declare, register, install, drain }
}

afterEach(() => vi.unstubAllGlobals())

it.each(['older-first', 'newer-first'])(
  'two reasoning installations converge and preserve native children: %s',
  (order) => {
    const f = slotLifecycle()
    const drop = f.declare()
    const first = f.install()
    const second = f.install()
    f.drain()
    expect(f.register).toHaveBeenCalledTimes(1)
    expect(f.core.entries(nodeSlot).map((entry) => entry.component)).toEqual([f.Native])
    expect(f.core.entries(bodySlot).map((entry) => entry.component)).toEqual([
      expect.any(Function),
      f.DefaultBody,
    ])
    const releases = order === 'older-first' ? [first, second] : [second, first]
    for (const release of releases) {
      release()
      f.drain()
      expect(f.core.entries(nodeSlot).map((entry) => entry.component)).toEqual([f.Native])
      for (const name of [bodySlot, imageSlot])
        expect(f.core.specDynamic(name)).toEqual({ kind: 'single', scope: 'session' })
    }
    expect(f.core.entries(bodySlot).map((entry) => entry.component)).toEqual([f.DefaultBody])
    drop()
    f.declare()
    f.drain()
    expect(f.core.entries(bodySlot).map((entry) => entry.component)).toEqual([f.DefaultBody])
    expect(f.register).toHaveBeenCalledTimes(order === 'older-first' ? 2 : 1)
  },
)

it('leaves a third-party assistant-step intact across declaration replacement', () => {
  const f = slotLifecycle()
  const drop = f.declare()
  const third = f.core.register({ name: nodeSlot, key: 'assistant-step', priority: -5 } as any, f.Third)
  const release = f.install()
  f.drain()
  expect(f.core.entries(nodeSlot).map((entry) => entry.component)).toEqual([f.Third, f.Native])
  drop()
  f.drain()
  expect(f.core.specDynamic(bodySlot)).toBeUndefined()
  f.declare()
  f.drain()
  expect(f.core.entries(bodySlot)).toHaveLength(2)
  expect(f.core.specDynamic(imageSlot)).toBeDefined()
  expect(f.register).toHaveBeenCalledTimes(2)
  third()
  release()
  f.drain()
  expect(f.core.entries(nodeSlot).map((entry) => entry.component)).toEqual([f.Native])
  expect(f.core.entries(bodySlot).map((entry) => entry.component)).toEqual([f.DefaultBody])
  expect(f.core.specDynamic(imageSlot)).toBeDefined()
})

it.each([0, 100])('yields to an existing third-party reasoning body at priority %i', (priority) => {
  const f = slotLifecycle()
  f.declare(priority !== 100)
  f.core.register({ name: bodySlot, priority, registrant: 'simulated-third-party' } as any, f.Third)
  const before = f.core.entries(bodySlot)
  const release = f.install()
  f.drain()
  expect(f.register).not.toHaveBeenCalled()
  expect(f.core.entries(bodySlot)).toBe(before)
  release()
  f.drain()
  expect(f.core.entries(bodySlot)).toBe(before)
})

it('restores one reasoning body when a third party leaves with two clients installed', () => {
  const f = slotLifecycle()
  f.declare()
  const registerThird = () =>
    f.core.register({ name: bodySlot, priority: 10, registrant: 'third' } as any, f.Third)
  const third = registerThird()
  const first = f.install()
  const second = f.install()
  f.drain()
  expect(f.register).not.toHaveBeenCalled()
  third()
  f.drain()
  expect(f.core.entries(bodySlot)).toHaveLength(2)
  const again = registerThird()
  f.drain()
  expect(f.core.entries(bodySlot).map((entry) => entry.component)).toEqual([f.Third, f.DefaultBody])
  again()
  f.drain()
  expect(f.register).toHaveBeenCalledTimes(2)
  first()
  second()
  f.drain()
  expect(f.core.entries(bodySlot).map((entry) => entry.component)).toEqual([f.DefaultBody])
})

function renderBody(cli: ActiveCliId = 'codex') {
  const f = slotLifecycle()
  f.declare()
  const bindings = new HarnessBindingRegistry()
  const binding: HarnessConversationBinding = {
    sessionId: 'child',
    parentSessionId: 'parent',
    mode: 'continuable',
    capabilities: {
      send: true,
      queue: false,
      steer: false,
      stop: false,
      model: false,
      permission: false,
      plan: false,
      attachments: false,
      fork: false,
      forkEarlier: false,
      goal: false,
      feedback: false,
      skills: false,
      tools: false,
    },
  }
  const worker = { id: 'worker', preference: { cli, model: 'SIMULATED-model', effort: 'default' as const } }
  bindings.publish(binding, worker)
  const release = f.install(bindings)
  const Body = f.core.entries(bodySlot)[0]!.component as ComponentType<typeof props>
  const address = { childSessionId: 'child', parentSessionId: 'parent' }
  const props = {
    sessionId: 'child',
    rawText: '模拟原文',
    text: '模拟公开摘要',
    running: true,
    useSession: (select: (state: unknown) => unknown) => select({ subagent: { address } }),
    renderFactorySlot: vi.fn((_name: string, owner: { text: string; running: boolean }) => (
      <pre>{owner.text}</pre>
    )),
  }
  let root!: ReactTestRenderer
  act(() => {
    root = create(createElement(Body, props))
  })
  return {
    root,
    binding,
    bindings,
    worker,
    props,
    address,
    update: (next: Partial<typeof props>) =>
      act(() => root.update(createElement(Body, { ...props, ...next }))),
    dispose: () => {
      act(() => root.unmount())
      release()
    },
  }
}

it.each(CLI_IDS)('%s scrolls only the delegated native body, for streaming and history', (cli) => {
  const f = renderBody(cli)
  for (const [text, running] of [
    ['流式摘要', true],
    ['历史公开文本', false],
  ] as const) {
    f.update({ text, running })
    expect(f.props.renderFactorySlot).toHaveBeenLastCalledWith('conversation.chat.reasoning.content', {
      text,
      running,
    })
    expect(f.root.toJSON()).toEqual({
      type: 'div',
      props: { className: 'cwn-reasoning-records-body' },
      children: [{ type: 'pre', props: {}, children: [text] }],
    })
  }
  expect(reasoningRecordsStyles).toContain('max-height:min(400px,50vh);overflow:auto')
  f.dispose()
})

it('returns the native content unchanged outside the exact continuable CLI binding', () => {
  const f = renderBody()
  const native = { type: 'pre', props: {}, children: [f.props.text] }
  for (const address of [
    undefined,
    { ...f.address, childSessionId: 'other' },
    { ...f.address, parentSessionId: 'other' },
  ]) {
    f.update({ useSession: (select) => select({ subagent: { address } }) })
    expect(f.root.toJSON()).toEqual(native)
  }
  f.update({ sessionId: 'parent' })
  expect(f.root.toJSON()).toEqual(native)
  f.update({})
  // Simulate a malformed Host binding arriving at runtime.
  act(() =>
    f.bindings.publish({ ...f.binding, mode: 'one-shot' } as unknown as HarnessConversationBinding, f.worker),
  )
  expect(f.root.toJSON()).toEqual(native)
  act(() =>
    f.bindings.publish(f.binding, { ...f.worker, preference: { ...f.worker.preference, cli: 'harness' } }),
  )
  expect(f.root.toJSON()).toEqual(native)
  act(() => f.bindings.clear())
  expect(f.root.toJSON()).toEqual(native)
  act(() => f.bindings.publish(f.binding))
  expect(f.root.toJSON()).toEqual(native)
  f.dispose()
})
