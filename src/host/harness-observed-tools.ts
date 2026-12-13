import type { Agent } from '@deepseek-ai/dsh-agent'
import { ToolCallId, type ContentBlock } from '@deepseek-ai/dsh-llm'
import type { ToolDefinition, ToolRunContext, ToolExecutionToken } from '@deepseek-ai/dsh-tools'
import { truncationNote, type TimelineItem } from '../shared/types.ts'
import { toolErrorText, toolReceiptError } from './tool-error-text.ts'
import type {
  HarnessConversationDependencies,
  HarnessConversationRecord,
} from './harness-conversation-types.ts'

const json = (value: unknown) => JSON.stringify(value) ?? 'null'
const terminal = (state?: string) =>
  /^(?:COMPLETED|COMPLETE|DONE|SUCCESS|FAILED|ERROR|CANCELLED|CANCELED)$/u.test(state ?? '')
const failed = (state?: string) => /^(?:FAILED|ERROR|CANCELLED|CANCELED)$/u.test(state ?? '')

// AgentLoop snapshots the exact definitions before pre-step, while the CLI
// supplies its operation names later. Only this fixed entry reads receipts.
export const RECEIPT_TOOL = 'cliworker_receipt'
type ReceiptReader = (exec: ToolRunContext) => Promise<unknown>
const readers = new WeakMap<Agent, { definition: ToolDefinition; calls: Map<string, ReceiptReader> }>()

export const receiptToolName = (agent: Agent, name: string) => readers.has(agent) ? RECEIPT_TOOL : name

// Resolve before emitting even a preview. PTC exposes registered tools only
// inside programs and must never receive an executable stream block here.
export function needsPassiveReceipts(agent: Agent) {
  if (!agent.ctx.tools?.setRoot) return false // Legacy per-name receipt adapters.
  const reader = readers.get(agent)
  if (!reader) return true
  try {
    // Host registries may derive an entry from the scoped registration.
    for (let entry = agent.ctx.tools.get(RECEIPT_TOOL, agent); entry; entry = entry.origin)
      if (entry === reader.definition) return false
  } catch {
    // An unavailable or ambiguous root also cannot safely dispatch a receipt.
  }
  return true
}

export function installReceiptTool(agent: Agent) {
  if (readers.has(agent) || !agent.ctx.tools?.setRoot) return
  const calls = new Map<string, ReceiptReader>()
  const definition: ToolDefinition = {
    name: RECEIPT_TOOL,
    description: '读取已由 CLI 执行的这次调用回执，不执行工具',
    parameters: {},
    output: {
      schema: {},
      render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : json(value) }],
    },
    execute: async (_args, exec) => {
      const reader = calls.get(exec.callId)
      if (exec.agent !== agent || !reader) throw new Error('CLI 工具回执已关闭或不属于当前子会话')
      return reader(exec)
    },
    isConcurrencySafe: () => true,
  }
  const dispose = agent.ctx.tools.register(definition)
  readers.set(agent, { definition, calls })
  agent.ctx.effect(() => () => {
    readers.delete(agent)
    calls.clear()
    dispose()
  }, 'cliworker:tool-receipts')
}

/** Call arguments of an observed CLI tool; a command-only entry (Codex commandExecution) shows its command. */
export function observedToolInput(toolCall: NonNullable<TimelineItem['toolCall']>): unknown {
  if (toolCall.input !== undefined) return toolCall.input
  return typeof toolCall.command === 'string' ? { command: toolCall.command } : undefined
}

export function passiveToolArguments(row: TimelineItem) {
  const input = row.toolCall && observedToolInput(row.toolCall)
  return input === undefined ? '' : json(input)
}

/** AgentLoop receives an existing CLI receipt; this registry cannot execute a tool. */
export class HarnessObservedTools {
  private readonly receipts = new Map<string, { rowId: string; name: string; arguments: string }>()
  private readonly names = new Set<string>()
  private readonly disposers: Array<() => void> = []
  private disposed = false
  private readonly finalized = new Set<string>()
  private readonly accepted = new Set<ToolExecutionToken>()

  constructor(
    private readonly agent: Agent,
    private readonly record: HarnessConversationRecord,
    private readonly runId: string,
    private readonly deps: HarnessConversationDependencies,
    private readonly source: {
      rows(): TimelineItem[]
      changed(signal: AbortSignal): Promise<void>
      settled(): boolean
      completed(): boolean
      hasFollowing(): boolean
      close(): void
      inputsSettled(): Promise<void>
      stop(): Promise<void>
    },
  ) {
    // Release definitions only after ToolRuntime has materialized every receipt.
    this.disposers.push(
      agent.ctx.on('tools/result', (exec, result) => {
        if (exec.agent !== this.agent || !this.accepted.delete(exec.token)) return
        this.finalized.add(exec.callId)
        if (
          !result.isError &&
          result.concludesTurn &&
          this.source.completed() &&
          !this.source.hasFollowing() &&
          this.finalized.size === this.receipts.size
        )
          this.source.close()
      }),
    )
  }

  private async receipt(exec: ToolRunContext): Promise<unknown> {
    try {
      return await this.readReceipt(exec)
    } catch (error) {
      if (exec.signal.aborted) await this.source.stop()
      throw toolReceiptError(error, exec.signal)
    }
  }

  private assertOwner() {
    const worker = this.deps.getWorker(this.record.parentSessionId, this.record.workerId)
    if (
      this.disposed ||
      this.agent.id !== this.record.sessionId ||
      worker.parentSessionId !== this.record.parentSessionId ||
      worker.runId !== this.runId ||
      (worker.harnessConversation && worker.harnessConversation.sessionId !== this.record.sessionId)
    )
      throw new Error('CLI 工具回执不属于当前子会话、运行或调用')
  }

  private async readReceipt(exec: ToolRunContext): Promise<unknown> {
    const receipt = this.receipts.get(exec.callId)
    const assertOwner = () => {
      this.assertOwner()
      if (
        exec.agent !== this.agent ||
        !receipt ||
        receipt.name !== exec.name ||
        receipt.arguments !== json(exec.arguments)
      )
        throw new Error('CLI 工具回执不属于当前子会话、运行或调用')
    }
    assertOwner()
    this.accepted.add(exec.token)
    let row: TimelineItem | undefined
    while (true) {
      exec.signal.throwIfAborted()
      assertOwner()
      row = this.source.rows().find((item) => item.id === receipt!.rowId)
      if (!row) throw new Error('CLI 工具回执缺失')
      if (terminal(row.state) && (this.source.hasFollowing() || this.source.settled())) break
      if (this.source.settled()) break
      await this.source.changed(exec.signal)
    }
    const output = row.toolCall?.output ?? row.detail ?? row.text
    if (!terminal(row.state) || failed(row.state)) {
      const error = new Error(terminal(row.state) ? toolErrorText(output) : 'CLI 工具结果未确认，未重新执行。')
      Object.assign(error, { code: terminal(row.state) ? 'CLI_TOOL_FAILED' : 'TOOL_OUTCOME_UNKNOWN' })
      throw error
    }
    const text = typeof output === 'string' ? output : json(output)
    if (this.source.completed() && !this.source.hasFollowing()) {
      await this.source.inputsSettled()
      exec.signal.throwIfAborted()
      assertOwner()
      if (this.source.completed() && !this.source.hasFollowing()) exec.concludeTurn()
    }
    if (row.truncated) return `${text}\n\n[${truncationNote(row)}]`
    return JSON.parse(json(output))
  }

  private observe(row: TimelineItem, passive: boolean) {
    if (this.disposed || !row.response || !row.toolCall?.callId || !row.toolCall.name)
      throw new Error('CLI 工具声明缺少响应或调用身份')
    const name = row.toolCall.name
    if (!passive && (name === 'run_code' || !/^[a-zA-Z0-9_.:-]{1,128}$/u.test(name)))
      throw new Error('CLI 工具名称不能安全注册为回执适配')
    const callId = ToolCallId(`cliworker:${this.runId}:${row.toolCall.callId}`)
    const calls = passive ? undefined : readers.get(this.agent)?.calls
    const operation = calls ? RECEIPT_TOOL : name
    const input = observedToolInput(row.toolCall) ?? {}
    const args = passive ? passiveToolArguments(row) : json(calls ? { name, input } : input)
    const previous = this.receipts.get(callId)
    if (previous && (previous.rowId !== row.id || previous.name !== operation || previous.arguments !== args))
      throw new Error('CLI 工具调用身份或参数发生变化')
    this.receipts.set(callId, { rowId: row.id, name: operation, arguments: args })
    return { callId, name, calls, previous, operation, args }
  }

  // Check both declaration and settlement without installing an executable reader.
  observePassive(row: TimelineItem) {
    this.assertOwner()
    this.observe(row, true)
  }

  async declare(row: TimelineItem): Promise<Extract<ContentBlock, { type: 'tool-call' }>> {
    const { callId, name, calls, previous, operation, args } = this.observe(row, false)
    if (calls && !previous) {
      calls.set(callId, exec => this.receipt(exec))
      this.disposers.push(() => calls.delete(callId))
    }
    if (name !== RECEIPT_TOOL && !this.names.has(name)) {
      const definition: ToolDefinition = {
        name,
        description: '读取已由 CLI 执行的这次调用回执，不执行工具',
        parameters: {},
        output: {
          schema: {},
          render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : json(value) }],
        },
        execute: (_args, exec) => this.receipt(exec),
        isConcurrencySafe: () => true,
      }
      const dispose = this.agent.ctx.tools.register(definition)
      this.names.add(name)
      this.disposers.push(dispose)
    }
    return { type: 'tool-call', id: callId, name: operation, arguments: args }
  }

  close() {
    if (this.disposed) return
    this.disposed = true
    for (const dispose of this.disposers.splice(0).reverse()) dispose()
  }
}
