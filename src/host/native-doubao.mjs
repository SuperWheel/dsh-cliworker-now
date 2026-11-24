import { cutBytes } from './native-transport.mjs'

const fail = (message) => new Error(`豆包 CLI：${message}`)
const sessionId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id)
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0
const maxDiagnosticBytes = 4096

function nativeDoubaoArgv(config) {
  const [program, ...permission] = config.argv
  if (config.mode === 'plan') throw fail('不支持规划模式')
  // The Host has mapped its permission tier. Only the two probed switch forms may follow the model.
  if (
    !(permission.length === 1 && permission[0] === '--dangerously-bypass-approvals-and-sandbox') &&
    !(
      permission.length === 2 &&
      permission[0] === '--permission-mode' &&
      ['ask_always', 'always_allow'].includes(permission[1])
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

function finalMessage(value) {
  if (value.result?.type !== 'text' || typeof value.result.content !== 'string') throw fail('终态缺少正文')
  // Same segment-start rule as the streamed text, so the timeline can extend its last segment.
  const parts = [value.result.content.replace(/^[\r\n]+/, '')]
  const denials = value.permission_denials
  if (Array.isArray(denials) && denials.length) {
    const preview = (value, limit) => {
      const original = typeof value === 'string' ? value : ''
      const kept = cutBytes(original, limit)
      return kept.length < original.length ? kept + '…' : kept
    }
    const rows = denials
      .slice(0, 8)
      .map((entry) => `- ${preview(entry?.tool_name, 80)} ${preview(entry?.prompt, 240)}`.trimEnd())
    if (denials.length > rows.length) rows.push(`…（共 ${denials.length} 项）`)
    parts.push('被豆包拒绝的操作\n' + rows.join('\n'))
  }
  if (value.tool_calls_truncated === true) parts.push('豆包已截断本轮工具记录。')
  return parts.filter(Boolean).join('\n\n')
}

function doubaoStream(config, io, diagnosticLimit) {
  let id,
    terminal,
    nextStep = 0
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
    const block = text.get(index) ?? { step: nextStep++, emitted: '' }
    let rest = block.emitted ? value : segmentStart(value)
    if (complete) {
      const completed = segmentStart(value)
      if (completed.startsWith(block.emitted)) rest = completed.slice(block.emitted.length)
      else {
        // The completed text is authoritative. Close the streamed segment and show the completed
        // text as its own segment; a display mismatch does not fail a finished turn.
        diagnostic('豆包完成消息与正文增量不一致，以完成消息为准')
        io.event({ kind: 'assistant', step: block.step, text: '', state: 'COMPLETED' })
        block.step = nextStep++
        rest = completed
      }
    }
    if (rest || complete)
      io.event({
        kind: 'assistant',
        step: block.step,
        text: rest,
        state: complete ? 'COMPLETED' : 'RUNNING',
      })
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
        const tool = { step: nextStep++, name: block.name }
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
    get terminal() {
      return terminal
    },
  }
}

export async function runNativeDoubao(config, io) {
  // The ERROR envelope must also fit when every diagnostic character needs JSON escaping.
  const diagnosticLimit = Math.min(maxDiagnosticBytes, Math.floor((config.maxLineBytes - 256) / 6))
  const stream = doubaoStream(config, io, diagnosticLimit)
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
      if (exit.exitCode !== 130 || exit.signal) throw fail('停止未经豆包确认')
      // The Host still has to prove its owned process range is empty.
      throw new Error('豆包 CLI 已确认取消')
    }
    if (io.signal.aborted) throw fail('停止未经豆包确认')
    if (!result)
      throw fail(
        `进程退出（${exit.exitCode ?? exit.signal}），缺少 result 终态${stderr ? '：' + stderr : ''}`,
      )
    if (result.subtype === 'error_during_execution' && result.is_error === true)
      throw fail(errorDetail(result, diagnosticLimit))
    if (result.subtype !== 'success' || result.is_error !== false) throw fail('未识别的 result 终态')
    if (exit.exitCode !== 0) throw fail(`进程非零退出（${exit.exitCode ?? exit.signal}）`)
    io.result('SUCCESS', finalMessage(result), undefined, 'response')
  } finally {
    io.signal.removeEventListener('abort', abort)
  }
}
