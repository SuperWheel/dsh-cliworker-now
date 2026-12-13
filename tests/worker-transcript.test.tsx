import { createRequire } from 'node:module'
import * as zod from 'zod'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as Cordis from '@deepseek-ai/cordis'
import * as stores from '@deepseek-ai/dsh-client-store'
import type {
  SessionEventLikeEntry,
  SessionRetainOptions,
} from '@deepseek-ai/dsh-api-session-controller/client'
import * as React from 'react'
import * as jsx from 'react/jsx-runtime'
import * as dom from 'react-dom'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { expect, it, vi } from 'vitest'
import { DshConversation } from '../src/client/dsh-subagents.tsx'
import { HarnessConversation } from '../src/client/harness-conversation.tsx'
import { HarnessBindingRegistry } from '../src/client/harness-binding-registry.ts'
import type { Worker } from '../src/shared/types.ts'

// SIMULATION: in-memory Session, scripted events and a minimal text renderer.
// Use the distributed Conversation and Chat implementations, including the
// retention gate, event matching and the actual ordered Chat snapshot.
vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({ Button: () => null, Tooltip: () => null }))

// Resolve the SDK's compiled helpers directly. Its public /client bundle
// requires a browser module loader and its TS sources augment Cordis again.
const sdk = createRequire(
  createRequire(import.meta.url).resolve('@deepseek-ai/dsh-api-session-controller/package.json'),
)
const { MutableSessionEventSource } = sdk('./lib/types/client/contract/events.js')
const { EMPTY_RETAIN_INFO, heldFacets, shiftRetention } = sdk('./lib/types/client/sessions/facets.js')

type ChatSnapshot = {
  order: readonly string[]
  nodes: {
    get(key: string): { kind: string; data: { content: { text: string }[]; blocks: { text: string }[] } }
  }
}

function nativeUi(name: 'conversation' | 'chat') {
  const dependencies: Record<string, unknown> = {
    react: React,
    zod,
    'react/jsx-runtime': jsx,
    'react-dom': dom,
    '@deepseek-ai/cordis': Cordis,
    '@deepseek-ai/dsh-client-store': stores,
    '@deepseek-ai/dsh-client-ui-primitives/client': new Proxy({}, { get: () => () => null }),
  }
  let plugin: any
  const source = readFileSync(`runtime-host/dsh-client-ui-${name}/lib/client.js`, 'utf8')
  runInNewContext(source, {
    window: {
      __ModuleLoader__: {
        load: ({ factory }: any) => {
          plugin = factory((id: string) => dependencies[id])
        },
      },
    },
    AbortController,
    AbortSignal,
    queueMicrotask,
  })
  return plugin
}

function simulatedTurn(turn: number, input: string, output: string) {
  let seq = (turn - 1) * 6
  const row = (type: string, data: unknown) =>
    ({
      type: 'event',
      event: {
        type,
        seq: ++seq,
        time: seq * 1000,
        data,
        ...(type.endsWith('/message') && { surfaceOp: 'append' }),
      },
    }) as SessionEventLikeEntry
  const step = { turn, step: 1 }
  return [
    row('turn/start', { turn }),
    row('step/start', step),
    row('user/message', {
      id: 'u' + turn,
      source: { kind: 'user' },
      content: [{ type: 'text', text: input }],
    }),
    row('assistant/message', {
      ...step,
      message: {
        id: 'a' + turn,
        source: { provider: 'simulated', model: 'simulated' },
        content: [{ type: 'text', text: output }],
      },
      stream: [],
    }),
    row('step/end', step),
    row('turn/end', { turn, reason: { kind: 'completed' } }),
  ]
}

function fixture(ctx: Cordis.Context) {
  const sessionId = 'simulated-child'
  const eventSource = new MutableSessionEventSource()
  eventSource.replace(simulatedTurn(1, '模拟提问', '模拟回答'), false)
  const binding = { sessionId, ctx, eventSource, session: stores.createSnapshotStore({ openState: 'open' }) }
  const info = stores.createSnapshotStore(EMPTY_RETAIN_INFO)
  const sessions = {
    binding: () => binding,
    retainInfo: () => info,
    retain: (_address: unknown, options: SessionRetainOptions) => {
      const use = {
        source: options.source,
        facets: heldFacets(options.facets),
        connected: options.connection !== false,
      }
      info.set(shiftRetention(info.getSnapshot(), use, 1))
      return {
        sessionId,
        binding,
        ready: Promise.resolve(binding),
        release: () => info.set(shiftRetention(info.getSnapshot(), use, -1)),
      }
    },
  }
  const uiConversation = new (nativeUi('conversation').UiConversation)(ctx, sessions)
  // Stop after the real Chat definitions and session source have registered.
  let chat!: stores.ObservableSnapshot<ChatSnapshot>
  const captured = new Error('Chat registered')
  try {
    nativeUi('chat').apply({
      sessions,
      uiConversation,
      effect: () => () => {},
      uiSession: {
        provide(source: any) {
          chat = source.resolve(binding).hooks.chat
          throw captured
        },
      },
    })
  } catch (error) {
    if (error !== captured) throw error
  }
  function Transcript() {
    const snapshot = React.useSyncExternalStore(chat.subscribe, chat.getSnapshot)
    return snapshot.order.map((key: string) => {
      const node = snapshot.nodes.get(key)
      if (node.kind === 'user') return <p key={key}>{node.data.content[0].text}</p>
      if (node.kind === 'assistant-step') return <p key={key}>{node.data.blocks[0].text}</p>
      return null
    })
  }
  return {
    sessionId,
    eventSource,
    info,
    props: {
      services: { sessions } as any,
      api: { cliworker: {} } as any,
      renderConversation: () => <Transcript />,
    },
  }
}

it.each(['CLI Worker', 'DSH child'])(
  'SIMULATION: %s renders completed history, live input and the settled continuation',
  async (kind) => {
    const ctx = new Cordis.Context()
    let tree!: ReactTestRenderer
    try {
      const { sessionId, eventSource, props, info } = fixture(ctx)
      const parentSessionId = 'simulated-parent'
      const worker = {
        id: 'pi',
        status: 'completed',
        harnessConversation: {
          sessionId,
          parentSessionId,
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
            tools: false,
            skills: false,
          },
        },
      } as Worker
      await act(async () => {
        tree = create(
          kind === 'CLI Worker' ? (
            <HarnessConversation
              {...props}
              parentSessionId={parentSessionId}
              bindings={new HarnessBindingRegistry()}
              worker={worker}
            />
          ) : (
            <DshConversation
              {...props}
              child={{
                id: sessionId,
                parentSessionId,
                name: '模拟 DSH',
                agentName: '模拟 DSH',
                mode: 'continuable',
                status: 'completed',
                createdAt: 1,
              }}
            />
          ),
        )
      })
      const messages = () => tree.root.findAllByType('p').map((row) => row.children.join(''))
      const history = ['模拟提问', '模拟回答']
      expect.soft(messages()).toEqual(history)
      const next = simulatedTurn(2, '模拟追问', '模拟续答')
      await act(async () => {
        for (const entry of next.slice(0, 3)) eventSource.append(entry)
      })
      expect.soft(messages()).toEqual([...history, '模拟追问'])
      await act(async () => {
        for (const entry of next.slice(3)) eventSource.append(entry)
      })
      expect.soft(messages()).toEqual([...history, '模拟追问', '模拟续答'])
      await act(async () => tree.unmount())
      expect(info.getSnapshot()).toEqual(EMPTY_RETAIN_INFO)
    } finally {
      await ctx.fiber.dispose()
    }
  },
)
