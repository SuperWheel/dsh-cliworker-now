import { expect, it } from 'vitest'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { prepareNativeWorker } from '../src/host/native-worker.ts'
import { DEFAULT_CONFIG } from '../src/host/process.ts'
import type { Preference } from '../src/shared/types.ts'
import type { NativeAccess } from '../src/host/native-approval-policy.ts'
import { workerArguments } from '../src/host/adapters.ts'
import { doubaoPrompt } from '../src/host/native-doubao.mjs'
import { foldEvents } from '../src/shared/types.ts'

// SIMULATED stream-json fixtures only. IDs, tool output, model choices and paths are invented.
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

const exec = promisify(execFile)
const fixture = `#!/usr/bin/env node
import { fstatSync, readFileSync, writeFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { once } from 'node:events'
writeFileSync('sim-argv', JSON.stringify(process.argv.slice(2)))
// Simulated: real Doubao 2.37.2 refuses a socket stdin (Node's POSIX stdio pipes are socket pairs).
if (fstatSync(0).isSocket()) {
  process.stderr.write('internal_error: 无法连接标准输入，任务未启动。请重试\\n详细原因：stdin must be a terminal, pipe or regular file\\n')
  process.exit(1)
}
const { stdout, stderr, exitCode } = JSON.parse(readFileSync('sim-wire', 'utf8'))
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
    access?: NativeAccess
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
      { ...DEFAULT_CONFIG, ...config },
    )
    const { stdout, stderr } = await exec(launch.argv[0]!, launch.argv.slice(1), {
      cwd: project,
      env: { ...process.env, ...launch.env },
      timeout: 10000,
    })
    expect(stderr).toBe('')
    const frames = stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    const audit = join(project, 'sim-argv')
    return {
      project,
      args: existsSync(audit) ? JSON.parse(readFileSync(audit, 'utf8')) : undefined,
      frames,
      events: frames.filter((f) => f.type === 'event').map((f) => f.event),
      result: frames.at(-1),
    }
  } finally {
    await launch?.cleanup()
    rmSync(project, { recursive: true, force: true })
  }
}

it.each([
  ['read-only', ['--permission-mode', 'ask_always']],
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
    if (!prefix.length) expect(result.error).toContain('缺少 system/init')
  }
})
