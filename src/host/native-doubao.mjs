import { createHash } from 'node:crypto'
import { cutBytes, nativeApprovalRequest } from './native-transport.mjs'
import { doubaoProcessGate } from './doubao-process-gate.mjs'

const fail = (message) => new Error(`豆包 CLI：${message}`)
const sessionId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id)
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0
const maxDiagnosticBytes = 4096
const maxDenialRows = 8
const cancelled = '豆包 CLI 已确认取消'
const stopUnconfirmed = '停止未经豆包确认'
const userStopped = '任务已停止'

function nativeDoubaoArgv(config) {
  const [program, ...permission] = config.argv
  if (config.mode === 'plan') throw fail('不支持规划模式')
  // The Host has mapped its permission tier. Only the two probed switch forms may follow the model.
  if (
    !(permission.length === 1 && permission[0] === '--dangerously-bypass-approvals-and-sandbox') &&
    !(
      permission.length === 2 &&
      permission[0] === '--permission-mode' &&
      [process.platform === 'win32' ? 'ask_risky' : 'ask_always', 'always_allow'].includes(permission[1])
    )
  )
    throw fail('无效的原生权限参数')
  if (config.conversationId !== undefined && !sessionId(config.conversationId))
    throw fail('无效的续聊会话 ID')
  const { model, effort } = config.preference
  return [
    program,
    '-C',
    config.project,
    ...(config.conversationId ? ['--resume', config.conversationId] : []),
    '-p',
    doubaoPrompt(config),
    '--model',
    model,
    ...(effort !== 'default' && effort !== config.defaultEffort ? ['--effort', effort] : []),
    ...permission,
    '--output-format',
    'stream-json',
  ]
}

// Doubao keeps its own per-session workspace and may read "this workspace" as that
// directory (2026-11-24 real run wrote out.txt there). Name the project every turn.
export function doubaoPrompt(config) {
  return `当前 Worker 项目工作目录：${JSON.stringify(config.project)}。本任务所说的工作区、当前目录和相对路径都指这个目录，读写文件与运行命令都在这里进行。\n\n${config.prompt}`
}

// Split bytes before decoding so a chunk boundary never breaks a UTF-8 character.
// On stderr retain the beginning of each line, including its identifying prefix.
function lines(limit, consume, clip = false) {
  let parts = [],
    size = 0,
    failed = false
  const finish = () => {
    if (!size || failed) return
    const line = Buffer.concat(parts, size).toString('utf8').trimEnd()
    parts = []
    size = 0
    try {
      consume(line)
    } catch (error) {
      failed = true
      throw error
    }
  }
  return {
    feed(chunk) {
      if (failed) return
      for (let start = 0; start < chunk.length; ) {
        const newline = chunk.indexOf(10, start)
        const end = newline === -1 ? chunk.length : newline
        if (!clip && end - start > limit - size) {
          failed = true
          throw fail(`单个入站协议帧超过上限（${limit} 字节）`)
        }
        const keep = Math.min(end - start, limit - size)
        if (keep) {
          parts.push(chunk.subarray(start, start + keep))
          size += keep
        }
        if (newline === -1) break
        finish()
        start = newline + 1
      }
    },
    finish,
  }
}

function errorDetail(value, limit) {
  const errors = Array.isArray(value.errors) ? value.errors.filter(nonempty).join('\n') : ''
  return cutBytes([errors, value.error?.message, value.error?.code].find(nonempty) ?? '未提供错误详情', limit)
}

function preview(value, limit) {
  const original = typeof value === 'string' ? value : ''
  const kept = cutBytes(original, limit)
  return kept.length < original.length ? kept + '…' : kept
}

function denialRow(tool, operation) {
  return [preview(tool, 80), preview(operation, 240)].filter(Boolean).join(' ').replaceAll('\0', '�')
}

function boundedDenialList(rows, overflow, fits) {
  for (let count = rows.length; count >= 0; count--) {
    const kept = rows.slice(0, count)
    const lines = (kind) => kept.filter((item) => item.kind === kind).map(({ row }) => '- ' + row)
    const commands = lines('command')
    const denials = lines('denial')
    const body =
      commands.length && denials.length
        ? ['被拒命令', ...commands, '豆包的拒绝说明', ...denials]
        : [...commands, ...denials]
    if (overflow || count < rows.length) body.push(count ? `…（仅列出前 ${count} 项）` : '…（清单已截断）')
    const list = body.join('\n')
    if (fits(list)) return { list, shown: count }
  }
  return { list: '', shown: 0 }
}

// The bridge limit includes JSON escaping, the envelope and its line terminator.
const fitsFrame = (frame, limit) => Buffer.byteLength(JSON.stringify(frame)) + 1 <= limit

// Keep only what the approval panel can display. Native denials can lack a call ID;
// those are standalone descriptions, including dangerous calls that never emitted tool_use.
// An escalation-rejected command usually has its own denial entry too (without an ID on
// 2.37.2), so the count is the larger of the two kinds rather than their sum.
function deniedOperations() {
  const rows = []
  const seen = { command: new Set(), denial: new Set() }
  const commandIds = new Map()
  const denialIds = new Set()
  let overflow = false
  return {
    add(id, name, description, kind = 'denial') {
      if (!nonempty(description)) return
      const tool = typeof name === 'string' ? name : ''
      const operation = description.trim()
      // Two commands can share the entire visible prefix; only deduplicate full matches.
      const key = createHash('sha256')
        .update(JSON.stringify([tool, operation]))
        .digest('hex')
      const commandKey = commandIds.get(id)
      if (kind === 'command') {
        if (commandKey) return
        // Keep call-ID aliases even if this command already has a visible row.
        if (nonempty(id)) commandIds.set(id, key)
        if (seen.command.has(key)) return
      } else {
        const denialId = commandKey ? `command:${commandKey}` : nonempty(id) ? `call:${id}` : undefined
        if (seen.denial.has(key) || denialIds.has(denialId)) return
        if (denialId) denialIds.add(denialId)
      }
      seen[kind].add(key)
      // A denial that names a command's call ID is that command; it needs no second row.
      if (kind === 'denial' && commandKey) return
      if (rows.length < maxDenialRows) rows.push({ kind, row: denialRow(tool, operation) })
      else overflow = true
    },
    get count() {
      return Math.max(seen.command.size, seen.denial.size)
    },
    list(fits) {
      return boundedDenialList(rows, overflow, fits)
    },
  }
}

function finalMessage(turn, limit, status = 'SUCCESS', error) {
  const withDenials = (list) => [turn.text, list && '被豆包拒绝的操作\n' + list].filter(Boolean).join('\n\n')
  const fits = (response) =>
    fitsFrame({ type: 'result', status, response, resultScope: 'response', error }, limit)
  const listFits = (list) => fits(withDenials(list))
  let listing = turn.denied?.list(listFits)
  if (!listing?.list && turn.nativeDenials.length) {
    const rows = turn.nativeDenials.slice(0, maxDenialRows).map((entry) => ({
      kind: 'denial',
      row: denialRow(entry?.tool_name, entry?.prompt),
    }))
    listing = boundedDenialList(rows, turn.nativeDenials.length > rows.length, listFits)
  }
  const message = withDenials(listing?.list)
  const withNotice = [message, '豆包已截断本轮工具记录。'].filter(Boolean).join('\n\n')
  return turn.toolsTruncated && fits(withNotice) ? withNotice : message
}

function askRequest(denied, limit) {
  const request = (list) => ({
    kind: 'permission',
    summary: `豆包本轮有 ${denied.count} 项操作被拒，允许后在同一会话以自动审批重做`,
    detail: `本轮已经结束，豆包可能已绕开或放弃这些操作。允许后，重做的整轮都会自动放行。Windows 版不会拦截工作区外写入。\n\n${list}`,
    allowSession: false,
  })
  // Doubao makes one approval request per bridge run.
  const { list, shown } = denied.list((list) =>
    fitsFrame(
      {
        type: 'approval',
        id: 'approval-1',
        request: nativeApprovalRequest(request(list)),
      },
      limit,
    ),
  )
  return { request: request(list), list, shown }
}

function doubaoStream(config, io, diagnosticLimit, nextStep, denied) {
  let id, terminal, lastAssistant
  const tools = new Map(),
    text = new Map(),
    messages = new Map(),
    diagnostics = new Set()
  const diagnostic = (message) => {
    if (!diagnostics.has(message)) io.event({ kind: 'diagnostic', text: message })
    diagnostics.add(message)
  }
  const unknown = () => diagnostic('豆包返回了未识别的事件')
  const beforeTerminal = () => {
    if (terminal) throw fail('终态后仍有对话输出')
  }
  // A segment after a tool call can stream leading line breaks that its completed text and
  // `result.content` omit. Drop them from every segment start so the timeline text, the completed
  // text and the terminal reply share one prefix. Indentation is kept.
  const segmentStart = (value) => value.replace(/^[\r\n]+/, '')
  function assistantText(index, value, complete) {
    beforeTerminal()
    if (typeof value !== 'string') throw fail('正文格式无效')
    let block = text.get(index) ?? { step: nextStep++, emitted: '' }
    let rest = block.emitted ? value : segmentStart(value)
    if (complete) {
      const completed = segmentStart(value)
      if (completed.startsWith(block.emitted)) rest = completed.slice(block.emitted.length)
      else {
        // The completed text is authoritative. Close the streamed segment and show the completed
        // text as its own segment; a display mismatch does not fail a finished turn.
        diagnostic('豆包完成消息与正文增量不一致，以完成消息为准')
        io.event({ kind: 'assistant', step: block.step, text: '', state: 'COMPLETED' })
        block = { step: nextStep++, emitted: '' }
        rest = completed
      }
    }
    if (rest || complete) {
      io.event({
        kind: 'assistant',
        step: block.step,
        text: rest,
        state: complete ? 'COMPLETED' : 'RUNNING',
      })
      if (!lastAssistant || block.step >= lastAssistant.step)
        lastAssistant = { step: block.step, text: block.emitted + rest }
    }
    if (complete) text.delete(index)
    else {
      block.emitted += rest
      text.set(index, block)
    }
  }
  function content(value) {
    const blocks = value.message?.content
    if (!Array.isArray(blocks)) throw fail('消息缺少内容块')
    // After a preamble, Doubao 2.37.2 repeats the final assistant message verbatim (same message
    // ID and content). Showing it again would duplicate the reply, so skip exact repeats only.
    if (value.type === 'assistant' && nonempty(value.message.id)) {
      const body = JSON.stringify(blocks)
      if (messages.get(value.message.id) === body) return
      messages.set(value.message.id, body)
    }
    for (const [index, block] of blocks.entries()) {
      if (value.type === 'assistant' && block?.type === 'text') {
        // Some completed messages carry just the current block, without its original stream index.
        const key = blocks.length === 1 && text.size === 1 ? text.keys().next().value : index
        assistantText(key, block.text, true)
      } else if (value.type === 'assistant' && block?.type === 'tool_use') {
        beforeTerminal()
        // Doubao streams a preamble before a tool call without completing it; close it so the
        // next text segment starts its own block instead of extending this one. Blocks that this
        // message completes later stay open for their completed text.
        for (const [open, segment] of text) {
          if (blocks[open]?.type === 'text') continue
          io.event({ kind: 'assistant', step: segment.step, text: '', state: 'COMPLETED' })
          text.delete(open)
        }
        if (!nonempty(block.id) || !nonempty(block.name) || tools.has(block.id))
          throw fail('工具调用标识无效')
        const tool = { step: nextStep++, name: block.name, command: denied && block.input?.command }
        tools.set(block.id, tool)
        io.event({
          kind: 'tool',
          step: tool.step,
          text: tool.name,
          state: 'RUNNING',
          toolCall: { name: tool.name, callId: block.id, input: block.input },
        })
      } else if (value.type === 'user' && block?.type === 'tool_result') {
        beforeTerminal()
        const tool = tools.get(block.tool_use_id)
        if (!tool || !Array.isArray(block.content) || typeof block.is_error !== 'boolean')
          throw fail('工具结果无法与调用对应')
        const output = block.content
          .filter((part) => part?.type === 'text' && typeof part.text === 'string')
          .map((part) => part.text)
        if (block.is_error && output[0]?.startsWith('User rejected sandbox escalation'))
          denied?.add(block.tool_use_id, tool.name, tool.command, 'command')
        io.event({
          kind: 'tool',
          step: tool.step,
          text: tool.name,
          state: block.is_error ? 'FAILED' : 'COMPLETED',
          toolCall: { name: tool.name, callId: block.tool_use_id, output: output.join('\n') },
        })
        tools.delete(block.tool_use_id)
      } else unknown()
    }
  }
  return {
    line(line) {
      let value
      try {
        value = JSON.parse(line)
      } catch {
        diagnostic('豆包返回了非 JSON 诊断行')
        return
      }
      if (value?.type === 'system' && value.subtype === 'init') {
        if (id || !sessionId(value.session_id)) throw fail('重复或无效的 init 会话')
        if (config.conversationId && value.session_id !== config.conversationId)
          throw fail('续聊会话 ID 不一致')
        id = value.session_id
        io.session(id)
        return
      }
      if (!['assistant', 'user', 'stream_event', 'result'].includes(value?.type)) {
        unknown()
        return
      }
      if (!id && value.type === 'result' && value.error?.code === 'invalid_arguments')
        throw fail(`此平台的豆包 CLI 不支持所选权限档：${errorDetail(value, diagnosticLimit)}`)
      if (!id)
        throw fail(
          '缺少 system/init' +
            (value.type === 'result' && value.is_error ? `：${errorDetail(value, diagnosticLimit)}` : ''),
        )
      if (value.type === 'result') {
        beforeTerminal()
        if (value.session_id !== undefined && value.session_id !== id) throw fail('终态会话 ID 不一致')
        terminal = value
      } else if (value.type === 'stream_event') {
        const event = value.event
        if (event?.type === 'content_block_delta' && event.delta?.type === 'text_delta')
          assistantText(event.index ?? 0, event.delta.text, false)
        else unknown()
      } else content(value)
    },
    get session() {
      return id
    },
    get nextStep() {
      return nextStep
    },
    get lastAssistant() {
      return lastAssistant?.text
    },
    get terminal() {
      return terminal
    },
    get openTools() {
      return tools.size
    },
  }
}

async function runTurn(config, io, firstStep, denied) {
  // The ERROR envelope must also fit when every diagnostic character needs JSON escaping.
  const diagnosticLimit = Math.min(maxDiagnosticBytes, Math.floor((config.maxLineBytes - 256) / 6))
  const stream = doubaoStream(config, io, diagnosticLimit, firstStep, denied)
  const stdout = lines(config.maxNativeLineBytes ?? config.maxLineBytes, stream.line)
  let stderr = ''
  const diagnostics = lines(
    diagnosticLimit,
    (line) => {
      if (line.trim() && !line.trimStart().startsWith('[cli-chat]'))
        stderr = cutBytes([stderr, line].filter(Boolean).join('\n'), diagnosticLimit)
    },
    true,
  )
  // firstPartyEnvironment passes doubaoEnvironment() to the bridge. io.spawn inherits that environment.
  const child = io.spawn(nativeDoubaoArgv(config), {
    cwd: config.project,
    stopSignal: 'SIGINT',
    // Doubao 2.37.2 refuses a socket stdin ("stdin must be a terminal, pipe or regular file").
    stdin: 'ignore',
    reportStderr: false,
    onStdout: stdout.feed,
    onStderr: diagnostics.feed,
  })
  let stopping
  const abort = () => {
    stopping = child.stop()
    void stopping.catch(() => {})
  }
  io.signal.addEventListener('abort', abort, { once: true })
  try {
    child.end()
    const exit = await child.done
    await stopping
    stdout.finish()
    diagnostics.finish()
    const result = stream.terminal
    if (
      result?.subtype === 'error_during_execution' &&
      result.is_error === true &&
      result.error?.code === 'cancelled'
    ) {
      if (exit.exitCode !== 130 || exit.signal) throw fail(stopUnconfirmed)
      // The Host still has to prove its owned process range is empty.
      throw new Error(cancelled)
    }
    if (io.signal.aborted) throw fail(stopUnconfirmed)
    if (!result)
      throw fail(
        `进程退出（${exit.exitCode ?? exit.signal}），缺少 result 终态${stderr ? '：' + stderr : ''}`,
      )
    if (result.subtype === 'error_during_execution' && result.is_error === true)
      throw fail(errorDetail(result, diagnosticLimit))
    if (result.subtype !== 'success' || result.is_error !== false) throw fail('未识别的 result 终态')
    if (exit.exitCode !== 0) throw fail(`进程非零退出（${exit.exitCode ?? exit.signal}）`)
    // A tool call without its own result cannot be reported as a finished step.
    if (stream.openTools) throw fail('原生任务结束时仍有未完成工具')
    if (result.result?.type !== 'text' || typeof result.result.content !== 'string')
      throw fail('终态缺少正文')
    const nativeDenials = Array.isArray(result.permission_denials) ? result.permission_denials : []
    if (denied)
      for (const entry of nativeDenials) denied.add(entry?.tool_use_id, entry?.tool_name, entry?.prompt)
    return {
      // Match the streamed segment's leading-line-break normalization.
      text: result.result.content.replace(/^[\r\n]+/, ''),
      nativeDenials,
      denied,
      toolsTruncated: result.tool_calls_truncated === true,
      session: stream.session,
      nextStep: stream.nextStep,
      lastAssistant: stream.lastAssistant,
    }
  } finally {
    io.signal.removeEventListener('abort', abort)
  }
}

async function runSettledTurn(config, io, firstStep, denied) {
  const lease = await doubaoProcessGate.acquire(config.argv[0], io.signal)
  try {
    return await runTurn(config, io, firstStep, denied)
  } finally {
    await lease.finish()
  }
}

export async function runNativeDoubao(config, io) {
  // argv is the Host's resolved native tier, including on resumed runs.
  const ask = config.argv[1] === '--permission-mode' && ['ask_always', 'ask_risky'].includes(config.argv[2])
  const denied = ask ? deniedOperations() : undefined
  const first = await runSettledTurn(config, io, 0, denied)
  const limit = config.maxLineBytes
  const stopWithFirstResult = (error) =>
    io.result('ERROR', finalMessage(first, limit, 'ERROR', error), error, 'response')
  if (denied?.count) {
    const { request, list, shown } = askRequest(denied, limit)
    const decision = await io.approval(request)
    const deadlineExceeded = () => io.signal.aborted && io.signal.reason?.message !== userStopped
    if (io.signal.aborted || decision.source === 'stopped') {
      // The bridge deadline takes precedence over a pending approval. User stop can
      // arrive by either mailbox after child.done, before a retry has been spawned.
      if (deadlineExceeded()) throw io.signal.reason
      stopWithFirstResult('豆包 CLI 已退出，等待审批时停止')
      return
    }
    if (shown > 0 && decision.decision === 'allow-once' && decision.source === 'user') {
      io.event({ kind: 'status', text: '正在同一会话以自动审批重做被拒操作' })
      let redo
      try {
        redo = await runSettledTurn(
          {
            ...config,
            conversationId: first.session,
            argv: [config.argv[0], '--permission-mode', 'always_allow'],
            prompt: `用户已批准你上一轮被拒绝的以下操作，请只重做这些操作，不要做其他改动，完成后报告结果。\n${list}`,
          },
          io,
          first.nextStep,
        )
      } catch (error) {
        if (deadlineExceeded()) throw io.signal.reason
        if (error?.message === cancelled) stopWithFirstResult(cancelled)
        else if (io.signal.aborted) stopWithFirstResult(stopUnconfirmed)
        else throw error
        return
      }
      const message = finalMessage(redo, limit)
      // A terminal-only or divergent redo needs a fresh segment for the result text.
      if (message && (redo.lastAssistant === undefined || !message.startsWith(redo.lastAssistant)))
        io.event({ kind: 'assistant', step: redo.nextStep, text: '', state: 'COMPLETED' })
      io.result('SUCCESS', message, undefined, 'response')
      return
    }
  }
  io.result('SUCCESS', finalMessage(first, limit), undefined, 'response')
}
