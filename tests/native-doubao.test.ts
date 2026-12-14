import { expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { prepareNativeWorker } from '../src/host/native-worker.ts'
import { BridgeProtocol } from '../src/host/bridge-protocol.ts'
import { DEFAULT_CONFIG } from '../src/host/process.ts'
import type { Preference, WorkerEvent } from '../src/shared/types.ts'
import type { NativeAccess, NativeApprovalDecision } from '../src/host/native-approval-policy.ts'
import { workerArguments } from '../src/host/adapters.ts'
import { doubaoPrompt } from '../src/host/native-doubao.mjs'
import { foldEvents } from '../src/shared/types.ts'

// 模拟 stream-json 夹具，使用虚构的 ID、工具输出、模型和路径。
const pref = { cli: 'doubao', model: 'sim-model', effort: 'high' } as const
const config = {
  prompt: 'one argument\n"$(sim)"',
  mode: 'accept-edits' as const,
  preference: pref,
  defaultEffort: 'high' as const,
  maxLineBytes: 8192,
  maxRunBytes: 32768,
  maxNativeLineBytes: 16384,
  maxToolPreviewBytes: 1024,
}
const init = { type: 'system', subtype: 'init', session_id: 'sim-session' }
const success = {
  type: 'result',
  subtype: 'success',
  is_error: false,
  session_id: 'sim-session',
  result: { type: 'text', content: '模拟正文' },
  log_id: 'sim-log',
  message_id: 'sim-message',
  tool_calls_truncated: false,
}
const error = (code: string, message: string) => ({
  type: 'result',
  subtype: 'error_during_execution',
  is_error: true,
  errors: [message],
  error: { code },
})
const delta = (text: string, index?: number) => ({
  type: 'stream_event',
  event: {
    type: 'content_block_delta',
    index,
    delta: { type: 'text_delta', text },
  },
})
const assistant = (...content: unknown[]) => ({ type: 'assistant', message: { content } })
const tool = (id: string, name: string) =>
  assistant({ type: 'tool_use', name, id, input: { path: 'sim.txt' } })
const output = (tool_use_id: string, text: string, is_error = false) => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id, is_error, content: [{ type: 'text', text }] }] },
})

const fixture = `#!/usr/bin/env node
import { appendFileSync, existsSync, fstatSync, readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { once } from 'node:events'
appendFileSync('sim-argv', JSON.stringify(process.argv.slice(2)) + '\\n')
// Simulated: real Doubao 2.37.2 refuses a socket stdin (Node's POSIX stdio pipes are socket pairs).
if (fstatSync(0).isSocket()) {
  process.stderr.write('internal_error: 无法连接标准输入，任务未启动。请重试\\n详细原因：stdin must be a terminal, pipe or regular file\\n')
  process.exit(1)
}
const { stdout, stderr, exitCode } = JSON.parse(readFileSync(process.argv.includes('--resume') && process.argv.includes('always_allow') && existsSync('sim-retry') ? 'sim-retry' : 'sim-wire', 'utf8'))
for (const [text, pipe] of [[stdout, process.stdout], [stderr, process.stderr]]) {
  const bytes = Buffer.from(text)
  // Distinct writes can cut through a UTF-8 character or diagnostic prefix.
  const width = text.length > 1000 ? 83 : 5
  for (let i = 0; i < bytes.length; i += width) {
    if (!pipe.write(bytes.subarray(i, i + width))) await once(pipe, 'drain')
    await setImmediate()
  }
}
process.exitCode = exitCode
`

async function simulate(
  records: unknown[],
  exitCode = 0,
  options: {
    stderr?: string
    conversationId?: string
    effort?: Preference['effort']
    retry?: unknown[]
    approvalDeadlineMs?: number
    answer?: NativeApprovalDecision
    access?: NativeAccess
    maxLineBytes?: number
  } = {},
) {
  const root = resolve('.test-data')
  mkdirSync(root, { recursive: true })
  const project = mkdtempSync(join(root, 'sim-doubao-stream-'))
  const program = join(project, 'sim-cli.mjs')
  let launch: Awaited<ReturnType<typeof prepareNativeWorker>> | undefined
  try {
    writeFileSync(program, fixture)
    writeFileSync(
      join(project, 'sim-wire'),
      JSON.stringify({
        stdout: records.map((row) => (typeof row === 'string' ? row : JSON.stringify(row))).join('\n') + '\n',
        stderr: options.stderr ?? '',
        exitCode,
      }),
    )
    if (options.retry)
      writeFileSync(
        join(project, 'sim-retry'),
        JSON.stringify({
          stdout: options.retry.map((row) => JSON.stringify(row)).join('\n'),
          stderr: '',
          exitCode: 0,
        }),
      )
    const preference = { ...pref, effort: options.effort ?? pref.effort }
    const argv = workerArguments(
      program,
      project,
      preference,
      config.mode,
      config.prompt,
      10000,
      options.conversationId,
      true,
      options.access,
    )
    launch = await prepareNativeWorker(
      { argv },
      {
        mode: config.mode,
        prompt: config.prompt,
        defaultEffort: config.defaultEffort,
        preference,
        cli: 'doubao',
        project,
        stateDirectory: project,
        conversationId: options.conversationId,
        access: options.access,
      },
      {
        ...DEFAULT_CONFIG,
        ...config,
        maxLineBytes: options.maxLineBytes ?? config.maxLineBytes,
        ...(options.approvalDeadlineMs ? { timeoutMs: options.approvalDeadlineMs } : {}),
      },
    )
    const bridge = spawn(launch.argv[0]!, launch.argv.slice(1), {
      cwd: project,
      env: { ...process.env, ...launch.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 10000,
    })
    const closed = once(bridge, 'close')
    let stderr = ''
    bridge.stderr.on('data', (chunk) => {
      stderr += chunk
    })
    const frames = []
    for await (const line of createInterface({ input: bridge.stdout })) {
      const frame = JSON.parse(line)
      frames.push(frame)
      if (frame.type === 'approval' && !options.approvalDeadlineMs)
        await launch.answerApproval!(frame.id, options.answer ?? { decision: 'deny', source: 'unavailable' })
    }
    expect(await closed).toEqual([0, null])
    expect(stderr).toBe('')
    const audit = join(project, 'sim-argv')
    const calls: string[][] = existsSync(audit)
      ? readFileSync(audit, 'utf8')
          .trimEnd()
          .split('\n')
          .map((row) => JSON.parse(row))
      : []
    return {
      project,
      calls,
      args: calls[0],
      approvals: frames.filter((frame) => frame.type === 'approval').map((frame) => frame.request),
      frames,
      events: frames.filter((f) => f.type === 'event').map((f) => f.event),
      result: frames.at(-1),
    }
  } finally {
    await launch?.cleanup()
    rmSync(project, { recursive: true, force: true })
  }
}

it('keeps the selected model out of observed telemetry when the native stream only confirms the session', async () => {
  const { args, frames } = await simulate([init, success])
  expect(args).toContain('--model')
  expect(args[args.indexOf('--model') + 1]).toBe(pref.model)
  const observed: string[] = []
  const protocol = new BridgeProtocol(
    (event) => {
      if (event.observedModel !== undefined) observed.push(event.observedModel)
    },
    () => {},
    config.maxLineBytes,
  )
  for (const frame of frames) protocol.feed(JSON.stringify(frame) + '\n')
  protocol.end()
  expect(protocol.conversationId).toBe(init.session_id)
  expect(protocol.result?.response).toBe(success.result.content)
  expect(observed).toEqual([])
})

it.each([
  ['read-only', ['--permission-mode', process.platform === 'win32' ? 'ask_risky' : 'ask_always']],
  ['workspace-write', ['--permission-mode', 'always_allow']],
  ['danger-full-access', ['--dangerously-bypass-approvals-and-sandbox']],
] as const)(
  'uses the Host permission mapping for %s and omits the advertised default',
  async (access, permission) => {
    for (const effort of ['default', 'high', 'low'] as const) {
      const { project, args, result } = await simulate([init, success], 0, {
        access,
        effort,
        conversationId: init.session_id,
      })
      expect(result.status).toBe('SUCCESS')
      expect(args).toEqual([
        '-C',
        project,
        '--resume',
        init.session_id,
        '-p',
        doubaoPrompt({ ...config, project }),
        '--model',
        'sim-model',
        ...(effort === 'low' ? ['--effort', 'low'] : []),
        ...permission,
        '--output-format',
        'stream-json',
      ])
    }
  },
)
it.each(['', 'a'.repeat(129), '../sim', 'sim\n', 'sim space', '!'])(
  'rejects invalid resume ID %j before spawn',
  async (conversationId) => {
    const { result, args } = await simulate([], 0, { conversationId })
    expect(result.error).toContain('续聊会话 ID')
    expect(args).toBeUndefined()
  },
)
it('streams tool pairs, deltas and completed text without publishing private telemetry or cloud steps', async () => {
  const simulatedTools = ['Glob', 'Read', 'Write', 'Edit', 'Bash', 'TaskOutput']
  const { frames, events, result, args } = await simulate(
    [
      init,
      ...simulatedTools.flatMap((name, i) => [
        tool('sim-' + i, name),
        output('sim-' + i, name === 'Bash' ? "in Local File sandbox as task 'sim-task'" : '模拟结果'),
      ]),
      delta('模'),
      delta('拟'),
      assistant({ type: 'text', text: '模拟正文' }),
      success,
    ],
    0,
    { stderr: '[cli-chat] {"message_id":"sim-private"}\nignored-on-success' },
  )
  expect(args).not.toContain('--resume')
  expect(frames[0]).toEqual({ type: 'session', id: 'sim-session' })
  const tools = events.filter((e) => e.kind === 'tool')
  expect(tools.map((e) => [e.toolCall.name, e.state])).toEqual(
    simulatedTools.flatMap((n) => [
      [n, 'RUNNING'],
      [n, 'COMPLETED'],
    ]),
  )
  for (let i = 0; i < tools.length; i += 2) expect(tools[i + 1].step).toBe(tools[i].step)
  expect(events.filter((e) => e.kind === 'assistant').map((e) => [e.state, e.text])).toEqual([
    ['RUNNING', '模'],
    ['RUNNING', '拟'],
    ['COMPLETED', '正文'],
  ])
  expect(result).toEqual({ type: 'result', status: 'SUCCESS', resultScope: 'response', response: '模拟正文' })
  expect(JSON.stringify(frames)).not.toMatch(
    /sim-log|sim-private|sim-message|ignored-on-success|usage|reasoning/i,
  )
})
it('splits a preamble from the post-tool segment whose completed text drops leading blank lines', async () => {
  // Simulated shape of the 2026-11-24 real run: preamble deltas, a tool, then "\n\nDone" deltas.
  const { events, result } = await simulate([
    init,
    delta('I'),
    delta("'ll write it."),
    tool('sim-w', 'Write'),
    output('sim-w', ''),
    delta('\n\nDone'),
    delta('.'),
    assistant({ type: 'text', text: 'Done.' }),
    { ...success, result: { type: 'text', content: 'Done.' } },
  ])
  const text = events.filter((e) => e.kind === 'assistant')
  expect(text.map((e) => [e.state, e.text])).toEqual([
    ['RUNNING', 'I'],
    ['RUNNING', "'ll write it."],
    ['COMPLETED', ''],
    ['RUNNING', 'Done'],
    ['RUNNING', '.'],
    ['COMPLETED', ''],
  ])
  expect(text[0].step).not.toBe(text[3].step)
  expect(result).toMatchObject({ status: 'SUCCESS', response: 'Done.' })
})

it('keeps a finished turn successful and shows the completed text when it disagrees with its deltas', async () => {
  const { events, result } = await simulate([
    init,
    delta('模拟甲'),
    assistant({ type: 'text', text: '模拟乙' }),
    success,
  ])
  expect(events.some((e) => e.kind === 'diagnostic')).toBe(true)
  const text = events.filter((e) => e.kind === 'assistant')
  expect(text.map((e) => [e.state, e.text])).toEqual([
    ['RUNNING', '模拟甲'],
    ['COMPLETED', ''],
    ['COMPLETED', '模拟乙'],
  ])
  expect(text[2].step).not.toBe(text[0].step)
  expect(result).toMatchObject({ status: 'SUCCESS', response: '模拟正文' })
})

it('keeps indentation that the completed text adds after a whitespace-only delta', async () => {
  const { events } = await simulate([
    init,
    delta('  '),
    assistant({ type: 'text', text: '    sim()' }),
    { ...success, result: { type: 'text', content: '    sim()' } },
  ])
  const text = events.filter((e) => e.kind === 'assistant')
  expect(text.map((e) => e.text).join('')).toBe('    sim()')
  expect(events.some((e) => e.kind === 'diagnostic')).toBe(false)
})

it('keeps a text block open when the same completed message carries a tool call before it', async () => {
  const { events } = await simulate([
    init,
    delta('模拟说明', 1),
    assistant(
      { type: 'tool_use', name: 'Read', id: 'sim-r', input: { path: 'sim.txt' } },
      { type: 'text', text: '模拟说明' },
    ),
    output('sim-r', ''),
    success,
  ])
  const text = events.filter((e) => e.kind === 'assistant')
  expect(text.map((e) => [e.state, e.text])).toEqual([
    ['RUNNING', '模拟说明'],
    ['COMPLETED', ''],
  ])
  expect(events.some((e) => e.kind === 'diagnostic')).toBe(false)
})

it('lets the timeline show the terminal reply and denials after a post-tool segment with blank lines', async () => {
  const { events, result } = await simulate([
    init,
    delta('模拟前言'),
    tool('sim-b', 'Bash'),
    output('sim-b', 'User rejected sandbox escalation for Bash command sim-command', true),
    delta('\n\n模拟结论'),
    assistant({ type: 'text', text: '模拟结论' }),
    {
      ...success,
      result: { type: 'text', content: '模拟结论' },
      permission_denials: [{ tool_name: 'Bash', prompt: 'sim-command' }],
    },
  ])
  const rows = foldEvents(
    [...events, { kind: 'result', state: 'SUCCESS', text: result.response }].map((event, seq) => ({
      ...event,
      seq,
      runId: 'sim-run',
      time: '2026-11-24T00:00:00.000Z',
    })),
    undefined,
    'doubao',
  ).filter((row) => row.kind === 'assistant')
  expect(rows.map((row) => row.text)).toEqual([
    '模拟前言',
    '模拟结论\n\n被豆包拒绝的操作\n- Bash sim-command',
  ])
})

it('skips the verbatim repeat of a completed message that follows a preamble', async () => {
  // Simulated shape of the 2026-11-24 raw capture: the final text message arrives twice with one ID.
  const final = { type: 'assistant', message: { id: 'sim-m', content: [{ type: 'text', text: '模拟结论' }] } }
  const { events } = await simulate([
    init,
    delta('模拟前言'),
    tool('sim-t', 'Bash'),
    output('sim-t', ''),
    delta('\n\n模拟结论'),
    final,
    final,
    { ...success, result: { type: 'text', content: '模拟结论' } },
  ])
  const text = events.filter((e) => e.kind === 'assistant')
  expect(text.map((e) => [e.state, e.text])).toEqual([
    ['RUNNING', '模拟前言'],
    ['COMPLETED', ''],
    ['RUNNING', '模拟结论'],
    ['COMPLETED', ''],
  ])
})

it('still shows a later message that reuses an ID with different content', async () => {
  const message = (text: string) => ({
    type: 'assistant',
    message: { id: 'sim-m', content: [{ type: 'text', text }] },
  })
  const { events } = await simulate([init, message('模拟甲'), message('模拟乙'), success])
  expect(events.filter((e) => e.kind === 'assistant').map((e) => e.text)).toEqual(['模拟甲', '模拟乙'])
})

it('names the project directory before the user prompt on every turn', () => {
  const prompt = doubaoPrompt({ project: '/tmp/sim-ws', prompt: 'sim task' })
  expect(prompt).toMatch(/^当前 Worker 项目工作目录："\/tmp\/sim-ws"。/)
  expect(prompt.endsWith('\n\nsim task')).toBe(true)
})

it('keeps a rejected tool failed, its native explanation and bounded denials on a successful turn', async () => {
  const rejection = 'User rejected sandbox escalation for Bash command sim-command'
  const { events, result } = await simulate([
    init,
    tool('sim-1', 'Bash'),
    output('sim-1', rejection, true),
    {
      ...success,
      permission_denials: [{ tool_name: 'Bash', prompt: 'sim-command' + '界'.repeat(900) }],
      tool_calls_truncated: true,
    },
  ])
  expect(events[1]).toMatchObject({ state: 'FAILED', toolCall: { callId: 'sim-1', output: rejection } })
  expect(result.status).toBe('SUCCESS')
  expect(result.response).toMatch(
    /模拟正文[\s\S]*被豆包拒绝的操作[\s\S]*Bash sim-command[\s\S]*豆包已截断本轮工具记录/,
  )
  expect(Buffer.byteLength(result.response)).toBeLessThan(512)
})
it('uses the shared preview budget and enforces the separate inbound frame limit', async () => {
  const text = '文'.repeat(4000)
  const { events, result } = await simulate([
    init,
    tool('sim-read', 'Read'),
    output('sim-read', text),
    success,
  ])
  expect(events[1]).toMatchObject({
    truncated: true,
    outputBytes: Buffer.byteLength(text),
    state: 'COMPLETED',
  })
  expect(Buffer.byteLength(events[1].toolCall.output)).toBeLessThanOrEqual(1024)
  expect(result.status).toBe('SUCCESS')
  expect((await simulate([init, 'x'.repeat(config.maxNativeLineBytes + 1)])).result.error).toContain(
    '协议帧超过上限',
  )
})
it('drops unknown types, non-JSON and thinking payloads into content-free diagnostics', async () => {
  const { events, result } = await simulate([
    'SIM-PRIVATE',
    init,
    assistant({ type: 'thinking', thinking: 'SIM-PRIVATE' }),
    {
      type: 'stream_event',
      event: { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'SIM-PRIVATE' } },
    },
    success,
    { type: 'future', payload: 'SIM-PRIVATE' },
  ])
  expect(events.length).toBeGreaterThan(0)
  expect(events.every((e) => e.kind === 'diagnostic')).toBe(true)
  expect(JSON.stringify(events)).not.toContain('SIM-PRIVATE')
  expect(result.status).toBe('SUCCESS')
})
it('rejects a mismatched resume before publishing the returned session', async () => {
  const { result, frames } = await simulate([init, success], 0, { conversationId: 'sim-other' })
  expect(result.error).toContain('续聊会话 ID 不一致')
  expect(frames.some((f) => f.type === 'session')).toBe(false)
})
it.each([
  ['missing init', [delta('early')], '缺少 system/init'],
  ['missing result', [init], '缺少 result'],
  ['output after terminal', [init, success, delta('late')], '终态后'],
  ['second terminal', [init, success, success], '终态后'],
  ['unknown terminal', [init, { ...success, subtype: 'future' }], '未识别'],
  ['tool without its result', [init, tool('sim-open', 'Bash'), success], '仍有未完成工具'],
] as const)('fails on %s', async (_name, records, message) => {
  expect((await simulate([...records])).result).toMatchObject({
    status: 'ERROR',
    error: expect.stringContaining(message),
  })
})
it('removes entire cli-chat lines even across chunks and when longer than the stderr tail', async () => {
  const { result } = await simulate([], 17, {
    stderr: '[cli-chat] ' + '1'.repeat(9500) + '\n模拟失败\n[cli-chat] sim-private',
  })
  expect(result.error).toContain('17')
  expect(result.error).toContain('模拟失败')
  expect(result.error).not.toMatch(/cli-chat|1111|sim-private/)
})
it.each([
  ['invalid_arguments', 2, '此模型不支持所选的推理强度。可用强度：low, high, xhigh。'],
  ['internal_error', 1, '数据不存在（模拟错误码）'],
  ['future_code', 1, '模拟未知原因'],
])('preserves the native %s message, including pre-init failures', async (code, exit, message) => {
  for (const prefix of [[init], []]) {
    const { result } = await simulate([...prefix, error(code, message)], Number(exit))
    expect(result).toMatchObject({ status: 'ERROR', error: expect.stringContaining(message) })
    if (!prefix.length && code === 'invalid_arguments') {
      expect(result.error).toContain('此平台的豆包 CLI 不支持所选权限档')
      expect(result.error).not.toContain('缺少 system/init')
    } else if (!prefix.length) expect(result.error).toContain('缺少 system/init')
  }
})

// A sandbox refusal has a tool pair. A dangerous operation can appear only as a
// Chinese question in permission_denials (no tool_use or tool_use_id).
const refused = [
  init,
  assistant({ type: 'tool_use', name: 'Bash', id: 'sim-write', input: { command: 'sim-outside-write' } }),
  output('sim-write', 'User rejected sandbox escalation for Bash command', true),
  {
    ...success,
    permission_denials: [
      { tool_use_id: 'sim-write', tool_name: 'Bash', prompt: '是否允许写入？' },
      { tool_name: 'Bash', prompt: '是否允许删除 junk 目录？' },
      { tool_name: 'Bash', prompt: '是否允许删除 junk 目录？' },
    ],
  },
]

it('shows a terminal-only retry reply in its own segment after a streamed first turn', async () => {
  const first = '模拟首轮正文'
  const retry = '模拟重做正文'
  const { frames } = await simulate(
    [...refused.slice(0, -1), delta(first), { ...refused.at(-1), result: { type: 'text', content: first } }],
    0,
    {
      access: 'read-only',
      answer: { decision: 'allow-once', source: 'user' },
      retry: [init, { ...success, result: { type: 'text', content: retry } }],
    },
  )
  const events: WorkerEvent[] = []
  const protocol = new BridgeProtocol(
    (event) =>
      events.push({ ...event, seq: events.length, runId: 'sim-run', time: '2026-11-24T00:00:00.000Z' }),
    () => {},
    config.maxLineBytes,
  )
  for (const frame of frames) protocol.feed(JSON.stringify(frame) + '\n')
  protocol.end()
  const rows = foldEvents(events, undefined, 'doubao').filter((row) => row.kind === 'assistant')
  expect(protocol.result?.response).toBe(retry)
  expect(rows.map((row) => row.text)).toEqual([first, retry])
})

it('asks once after both kinds of denial, resumes the observed ID, and finishes with the retry result', async () => {
  const { calls, approvals, result, project, events } = await simulate(refused, 0, {
    access: 'read-only',
    effort: 'low',
    answer: { decision: 'allow-once', source: 'user' },
    retry: [
      init,
      assistant({ type: 'text', text: '模拟重做' }),
      {
        ...success,
        result: { type: 'text', content: '模拟重做' },
        permission_denials: [{ tool_name: 'Bash', prompt: '模拟重做被拒' }],
      },
    ],
  })
  expect(approvals).toHaveLength(1)
  expect(approvals[0]).toMatchObject({
    kind: 'permission',
    allowSession: false,
    summary: expect.stringContaining('2 项'),
  })
  for (const text of [
    '本轮已经结束',
    '绕开或放弃',
    '整轮都会自动放行',
    'Windows',
    'sim-outside-write',
    '是否允许删除 junk 目录？',
  ])
    expect(approvals[0].detail).toContain(text)
  expect(calls).toHaveLength(2)
  const list = '被拒命令\n- Bash sim-outside-write\n豆包的拒绝说明\n- Bash 是否允许删除 junk 目录？'
  expect(calls[1]).toEqual([
    '-C',
    project,
    '--resume',
    init.session_id,
    '-p',
    doubaoPrompt({
      project,
      prompt:
        '用户已批准你上一轮被拒绝的以下操作，请只重做这些操作，不要做其他改动，完成后报告结果。\n' + list,
    }),
    '--model',
    pref.model,
    '--effort',
    'low',
    '--permission-mode',
    'always_allow',
    '--output-format',
    'stream-json',
  ])
  expect(events.filter((e) => e.kind === 'assistant')[0].step).toBeGreaterThan(
    events.find((e) => e.kind === 'tool').step,
  )
  expect(result).toMatchObject({
    status: 'SUCCESS',
    response: '模拟重做\n\n被豆包拒绝的操作\n- Bash 模拟重做被拒',
  })
})

it.each(['user', 'unavailable', 'invalid'] as const)(
  'keeps the first result without retry for denial from %s',
  async (source) => {
    const { calls, approvals, result } = await simulate(refused, 0, {
      access: 'read-only',
      answer: { decision: 'deny', source },
    })
    expect(approvals).toHaveLength(1)
    expect(calls).toHaveLength(1)
    expect(result).toMatchObject({
      status: 'SUCCESS',
      response:
        '模拟正文\n\n被豆包拒绝的操作\n被拒命令\n- Bash sim-outside-write\n豆包的拒绝说明\n- Bash 是否允许删除 junk 目录？',
    })
  },
)

it.each(['workspace-write', 'danger-full-access'] as const)(
  'never asks at %s even with native denials',
  async (access) => {
    const { approvals, calls } = await simulate(refused, 0, { access })
    expect(approvals).toEqual([])
    expect(calls).toHaveLength(1)
  },
)

it('asks only after an otherwise successful ask turn with a native denial', async () => {
  for (const [records, code] of [
    [[init, tool('sim-1', 'Bash'), output('sim-1', 'ordinary tool failure', true), success], 0],
    [refused, 1],
    [[...refused.slice(0, -1), error('internal_error', '模拟错误')], 1],
  ] as const) {
    const { approvals, calls } = await simulate([...records], code, { access: 'read-only' })
    expect(approvals).toEqual([])
    expect(calls).toHaveLength(1)
  }
})

it('checks the retry init against the approved session', async () => {
  const { approvals, calls, result } = await simulate(refused, 0, {
    access: 'read-only',
    answer: { decision: 'allow-once', source: 'user' },
    retry: [{ ...init, session_id: 'sim-other' }],
  })
  expect(approvals).toHaveLength(1)
  expect(calls).toHaveLength(2)
  expect(result.error).toContain('续聊会话 ID 不一致')
})

it('counts a rejected command and its ID-less explanation as one operation', async () => {
  // Shape observed from doubao 2.37.2: the escalation denial repeats the command as a prompt without tool_use_id.
  const { approvals } = await simulate(
    [
      init,
      assistant({ type: 'tool_use', name: 'Bash', id: 'sim-write', input: { command: 'sim-outside-write' } }),
      output('sim-write', 'User rejected sandbox escalation for Bash command', true),
      {
        ...success,
        permission_denials: [{ tool_name: 'Bash', prompt: '模拟：需要写入工作区外文件，是否允许？' }],
      },
    ],
    0,
    { access: 'read-only' },
  )
  expect(approvals).toHaveLength(1)
  expect(approvals[0].summary).toContain('有 1 项操作被拒')
  expect(approvals[0].detail).toContain(
    '被拒命令\n- Bash sim-outside-write\n豆包的拒绝说明\n- Bash 模拟：需要写入工作区外文件',
  )
})

it('uses every call ID for the same rejected command when deduplicating terminal denials', async () => {
  const command = 'sim-outside-write'
  const { approvals, calls } = await simulate(
    [
      init,
      ...['sim-first', 'sim-alias'].flatMap((id) => [
        assistant({ type: 'tool_use', name: 'Bash', id, input: { command } }),
        output(id, 'User rejected sandbox escalation for Bash command', true),
      ]),
      {
        ...success,
        permission_denials: [
          { tool_use_id: 'sim-first', tool_name: 'Bash', prompt: '模拟：允许写入吗？' },
          { tool_use_id: 'sim-alias', tool_name: 'Bash', prompt: '模拟：允许再次写入吗？' },
        ],
      },
    ],
    0,
    { access: 'read-only', answer: { decision: 'allow-once', source: 'user' }, retry: [init, success] },
  )
  expect(approvals).toHaveLength(1)
  expect(approvals[0].summary).toContain('有 1 项操作被拒')
  expect(approvals[0].detail.split('\n\n').at(-1)).toBe(`- Bash ${command}`)
  expect(calls).toHaveLength(2)
  expect(calls[1]?.[calls[1].indexOf('-p') + 1]?.split('\n').slice(3)).toEqual([`- Bash ${command}`])
})

it.each(['x', '"', '界'])(
  'bounds serialized approval and result frames with %s in rejected commands',
  async (char) => {
    const records = Array.from({ length: 4 }, (_, i) => {
      const id = `sim-${i}`
      const prefix = `sim-command-${i} `
      const command = prefix + char.repeat(Math.floor((240 - prefix.length) / Buffer.byteLength(char)))
      return [
        assistant({ type: 'tool_use', name: 'Bash', id, input: { command } }),
        output(id, 'User rejected sandbox escalation for Bash command', true),
      ]
    }).flat()
    const { frames, approvals, calls, result } = await simulate([init, ...records, success], 0, {
      access: 'read-only',
      maxLineBytes: 1024,
    })
    expect(approvals).toHaveLength(1)
    expect(approvals[0].summary).toContain('有 4 项操作被拒')
    expect(approvals[0].detail).toMatch(/整轮都会自动放行[\s\S]*sim-command-0[\s\S]*仅列出前 \d 项/)
    expect(calls).toHaveLength(1)
    expect(result.status).toBe('SUCCESS')
    expect(result.response).toMatch(
      /^模拟正文\n\n被豆包拒绝的操作\n- Bash sim-command-0[\s\S]*仅列出前 \d 项/,
    )
    for (const frame of frames)
      expect(Buffer.byteLength(JSON.stringify(frame) + '\n')).toBeLessThanOrEqual(1024)
  },
)

it('keeps the complete reply when the result frame only has room to mark omitted denials', async () => {
  const reply = '模拟首轮\n' + '"'.repeat(400)
  const operation = '模拟被拒操作' + 'x'.repeat(200)
  const { approvals, result } = await simulate(
    [
      init,
      {
        ...success,
        result: { type: 'text', content: reply },
        permission_denials: [{ tool_name: 'Bash', prompt: operation }],
      },
    ],
    0,
    { access: 'read-only', maxLineBytes: 1024 },
  )
  expect(approvals[0].detail).toContain(operation)
  expect(result).toMatchObject({
    status: 'SUCCESS',
    response: `${reply}\n\n被豆包拒绝的操作\n…（清单已截断）`,
  })
})

it('bounds the approval list and distinguishes operations with the same clipped prefix', async () => {
  const prompts = Array.from({ length: 10 }, (_, i) => '模拟'.repeat(70) + i)
  const { approvals, calls } = await simulate(
    [init, { ...success, permission_denials: prompts.map((prompt) => ({ tool_name: 'Bash', prompt })) }],
    0,
    { access: 'read-only' },
  )
  expect(approvals).toHaveLength(1)
  expect(approvals[0].summary).toContain('10 项')
  expect(approvals[0].detail.match(/^- Bash /gm)).toHaveLength(8)
  expect(approvals[0].detail).toContain('仅列出前 8 项')
  expect(approvals[0].detail.length).toBeLessThan(4000)
  expect(calls).toHaveLength(1)
})

it('reports a bridge deadline while awaiting an answer as a timeout', async () => {
  const { approvals, calls, result } = await simulate(refused, 0, {
    access: 'read-only',
    approvalDeadlineMs: 1500,
  })
  expect(approvals).toHaveLength(1)
  expect(calls).toHaveLength(1)
  expect(result).toMatchObject({ status: 'ERROR', error: 'Native task timed out' })
})
