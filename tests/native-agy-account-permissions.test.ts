import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, realpath, mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { agyArguments } from '../src/host/process.ts'
import { createAgyAutoWarnings, runNativeAgy } from '../src/host/native-agy.mjs'
import { createNativeIO } from '../src/host/native-transport.mjs'

// 模拟 CLI 和会话；只运行本地 Node 夹具，不登录或调用真实模型。
const roots: string[] = []
afterEach(async () => { for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true }) })
const fixture = `import { createInterface } from 'node:readline';
import { appendFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
if (process.argv.includes('--help')) { console.log('  --mode Set mode (accept-edits, auto, plan)'); process.exit(0); }
const mode = process.argv[process.argv.indexOf('--mode') + 1], scenario = process.env.SCENARIO;
const id = mode === 'auto' ? 'simulated-auto-session' : 'simulated-final-session';
const audit = value => appendFileSync(process.env.AUDIT, JSON.stringify({ mode, pid: process.pid, ...value }) + '\\n');
const out = value => process.stdout.write(JSON.stringify(value) + '\\n');
const init = () => out({ event: 'init', conversation_id: id, init: { model: 'simulated-flash' } });
const warning = process.env.WARNING === 'host'
  ? 'warning: --mode auto is not available because the terminal sandbox is not available on this host; continuing in the default mode.\\n'
  : process.env.WARNING === 'host-16'
  ? 'warning: --mode auto is not available: sandboxing on Windows requires Windows 11 24H2 or later: process security environments are not supported.; continuing in the default mode.\\n'
  : process.env.WARNING === 'unknown'
  ? 'warning: --mode auto is not available: simulated new reason; continuing in the default mode.\\n'
  : 'warning: --mode auto is not available for this account; continuing in the default mode.\\n';
audit({ event: 'start', argv: process.argv.slice(2) });
process.on('SIGTERM', () => { audit({ event: 'stopped' }); process.exit(143); });
if (!['no-init', 'early-no-init', 'cancel'].includes(scenario)) init();
if (scenario === 'readonly') process.stderr.write(warning);
if (scenario === 'unfinished' && mode === 'auto') process.stderr.write(warning.slice(0, 35));
// Written right after init: a timer here can miss the 50 ms the runner waits on a busy machine.
if (scenario === 'early') { process.stderr.write(warning.slice(0, 35)); process.stderr.write(warning.slice(35)); }
if (scenario === 'early-no-init') {
  setTimeout(() => {
    process.stderr.write(warning.slice(0, 35));
    setTimeout(() => process.stderr.write(warning.slice(35)), 10);
  }, 10);
}
const lines = createInterface({ input: process.stdin });
lines.on('line', async line => {
  audit({ event: 'input', value: JSON.parse(line) });
  if (scenario.startsWith('late') && mode === 'auto') {
    process.stderr.write(warning);
    if (scenario === 'late-success') out({ event: 'result', result: { conversation_id: id, status: 'SUCCESS', response: '模拟汇总成功但权限失效' } });
    return;
  }
  if (scenario === 'no-init') init();
  if (scenario.startsWith('partial-') || scenario === 'policy-denied') {
    out({ event: 'result', result: { conversation_id: id, status: 'SUCCESS', response: '模拟部分回复', ...(scenario === 'policy-denied' ? { denied_actions: [{ action: 'command', display_name: 'RunCommand' }] } : { finished_reason: scenario.slice(8) }) } }); return;
  }

  out({ event: 'result', result: { conversation_id: id, status: 'SUCCESS', response: '模拟完成' } });
});
lines.on('close', () => {
  audit({ event: 'stdin-closed' });
  if (mode === 'auto' && ['early', 'early-no-init', 'late', 'late-success', 'cancel'].includes(scenario)) setInterval(() => {}, 1000);
  else process.exit(0);
});
`

async function setup(scenario = 'early', warning = 'account') {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'agy-account-SIMULATED-')))
  roots.push(root)
  const entry = join(root, 'cli.mjs'), audit = join(root, 'audit.jsonl')
  await writeFile(entry, fixture)
  const preference = { cli: 'antigravity' as const, model: 'simulated-flash', effort: 'default' as const }
  async function task(mode: 'plan' | 'accept-edits' = 'accept-edits', access = 'workspace-write') {
    const stateDirectory = join(root, 'native', randomUUID())
    await mkdir(stateDirectory, { recursive: true, mode: 0o700 })
    return { cli: 'antigravity', project: root, stateDirectory, preference, mode, access, prompt: '模拟任务',
      argv: [process.execPath, entry, ...agyArguments('simulated-agy', root, preference, mode, '模拟任务', 3000, undefined, access as any).slice(1)],
      env: { AUDIT: audit, SCENARIO: scenario, WARNING: warning, HOOK_ENTRY: fileURLToPath(new URL('../src/host/native-agy-harness.mjs', import.meta.url)) }, approvalNonce: 'simulated-approval-nonce', timeoutMs: 3000, maxLineBytes: 65536, maxRunBytes: 1048576 }
  }
  const rows = async () => (await readFile(audit, 'utf8')).trim().split('\n').map(line => JSON.parse(line))
  return { root, task, rows }
}
async function run(task: any, controller = new AbortController(), observe?: (frame: any, io: any) => void) {
  const frames: any[] = []
  let stderr = ''
  const io = createNativeIO(task, (line: string) => { const frame = JSON.parse(line); frames.push(frame); observe?.(frame, io) }, controller.signal,
    (chunk: Buffer) => { stderr += chunk.toString('utf8') })
  let error
  try { await runNativeAgy(task, io) } catch (caught) { error = caught }
  await io.close(error)
  return { frames, error, stderr }
}

it.each(['early', 'early-no-init'])('模拟：%s 输入前分块警告先清理旧进程再回退，只发布最终会话且只发送一次任务', async scenario => {
  const f = await setup(scenario), task = await f.task(), { frames, error, stderr } = await run(task)
  expect(error).toBeUndefined()
  // The run's own native warning still reaches the Worker diagnostics; only pre-run probes are quiet.
  expect(stderr).toContain('--mode auto is not available for this account')
  const rows = await f.rows(), starts = rows.filter(row => row.event === 'start')
  expect(starts.map(row => row.mode)).toEqual(['auto', 'accept-edits'])
  expect(rows.findIndex(row => row.event === 'stopped')).toBeLessThan(rows.indexOf(starts[1]))
  expect(rows.filter(row => row.event === 'input')).toMatchObject([{ mode: 'accept-edits' }])
  expect(starts[1].argv).toContain('--sandbox')
  expect(starts[1].argv).toContain('--dangerously-skip-permissions')
  expect(starts[1].argv).not.toContain('--sandbox=false')
  expect(frames.filter(frame => frame.type === 'session')).toMatchObject([{ id: 'simulated-final-session' }])
  expect(JSON.stringify(frames)).not.toContain('simulated-auto-session')
  expect(frames.some(frame => frame.event?.text === 'Antigravity 原生自动审批不可用，本轮按仅工作区编辑运行')).toBe(true)
  expect(frames.at(-1)).toMatchObject({ status: 'SUCCESS' })
})

// The two 1.6.x lines were read from agy 1.6.3 (Windows 23H2 run and its binary's templates).
it.each([
  ['warning: --mode auto is not available for this account; continuing in the default mode.', 'account'],
  ['warning: --mode auto is not available because the terminal sandbox is not available on this host; continuing in the default mode.', 'sandbox'],
  ['warning: --mode auto is not available: sandboxing on Windows requires Windows 11 24H2 or later with the August 2026 or later update: process security environments are not supported: The specified module could not be found.; continuing in the default mode.', 'sandbox'],
  ['warning: --mode auto is not available because the terminal sandbox is unavailable (AppArmor); continuing in the default mode.', 'sandbox'],
  ['warning: --mode auto is not available: admin controls disallow Auto mode without sandbox or could not be verified; continuing in the default mode.', 'unknown'],
  ['warning: --mode auto is not available for this account or this host; continuing in the default mode.', 'unknown'],
  ['warning: --mode auto was changed in some later version\r\n', 'unknown'],
  ['warning: --mode auto is not available for this account\r\n', 'unknown'],
  ['WARN: --mode auto disabled: sandboxing on Windows requires Windows 11 24H2 or later\r\n', 'sandbox'],
  ['debug: args --mode auto --sandbox\r\n', undefined],
  ['warning: config file not found\n', undefined],
  ['unrelated startup log\n', undefined],
])('自动审批警告「%s」判为 %s', (line, reason) => {
  const whole = createAgyAutoWarnings()
  whole.push(Buffer.from(line))
  expect(whole.refusal).toBe(reason)
  // One byte at a time, and with a burst of other diagnostics in the same chunk.
  const split = createAgyAutoWarnings(), burst = createAgyAutoWarnings()
  for (const byte of Buffer.from(line)) split.push(Buffer.from([byte]))
  burst.push(Buffer.from(`startup log\n${line}\n${'x'.repeat(9000)}\n`))
  expect([split.refusal, burst.refusal]).toEqual([reason, reason])
})

it('自动审批警告：明确的无沙箱原因优先于账号原因，未写完的警告保持待定', () => {
  const account = 'warning: --mode auto is not available for this account; continuing in the default mode.\n'
  const host = 'warning: --mode auto is not available because the terminal sandbox is not available on this host; continuing in the default mode.\n'
  for (const text of [account + host, host + account]) {
    const warnings = createAgyAutoWarnings()
    warnings.push(Buffer.from(text))
    expect(warnings.refusal).toBe('sandbox')
  }
  for (const [text, pending] of [['', false], ['log\n', false], ['loading', false], ['warn', true], ['log\nwarning: --mode ', true],
    ['warning: --mode auto is not available: sandboxing on Win', true], [host, false],
    ['warning: config file not found', false]] as const) {
    const warnings = createAgyAutoWarnings()
    warnings.push(Buffer.from(text))
    expect([text, warnings.pending]).toEqual([text, pending])
  }
})

it('自动审批警告：错误输出结束时没换行的内容也计入，超长行不丢警告开头', () => {
  const account = 'warning: --mode auto is not available for this account; continuing in the default mode.'
  for (const [chunks, reason] of [
    [[`${account}\n`, `${'x'.repeat(9000)}\n`, 'warning: --mode auto is not available: sandboxing on Windows requires Windows 11 24H2'], 'sandbox'],
    [[`${account}\n`, 'warning: --mode au'], 'unknown'],
    [['warning: --mode auto is n'], 'unknown'],
    [[account], 'account'],
    [[account.slice(0, -1)], 'account'],
    [['warning: config file not found'], undefined],
    [['x'.repeat(65530), 'warning: --mode ', 'auto is not available: sandboxing on Windows requires Windows 11 24H2; continuing in the default mode.\r\n'], 'sandbox'],
  ] as const) {
    const warnings = createAgyAutoWarnings()
    for (const chunk of chunks) warnings.push(Buffer.from(chunk))
    expect(warnings.finish()).toBe(reason)
  }
})

it('模拟：输入前警告没写完时先降级再发送，不在自动审批下发送任务', async () => {
  const f = await setup('unfinished', 'host-16'), { error } = await run(await f.task())
  expect(error).toBeUndefined()
  const rows = await f.rows(), starts = rows.filter(row => row.event === 'start')
  expect(starts.map(row => row.mode)).toEqual(['auto', 'accept-edits'])
  expect(starts[1].argv).not.toContain('--dangerously-skip-permissions')
  expect(rows.filter(row => row.event === 'input')).toMatchObject([{ mode: 'accept-edits' }])
})

it.each([
  ['host', '没有终端沙箱'], ['host-16', '没有终端沙箱'], ['unknown', '原因未能识别'],
])('模拟：主机没有终端沙箱（Windows）时按仅工作区编辑重启，不跳过确认（%s）', async (warning, reason) => {
  const f = await setup('early', warning), { frames, error } = await run(await f.task())
  expect(error).toBeUndefined()
  const rows = await f.rows(), starts = rows.filter(row => row.event === 'start')
  expect(starts.map(row => row.mode)).toEqual(['auto', 'accept-edits'])
  expect(rows.filter(row => row.event === 'input')).toMatchObject([{ mode: 'accept-edits' }])
  // Without a terminal sandbox, skipping confirmations would run commands unconfined.
  expect(starts[1].argv).toContain('--sandbox')
  expect(starts[1].argv).not.toContain('--dangerously-skip-permissions')
  expect(frames.some(frame => frame.event?.text === `Antigravity 原生自动审批在此主机不可用（${reason}），本轮仅工作区编辑，旧版 stream 没有命令审批通道，命令可能被原生拒绝；升级至支持 ACP 的 agy 后重试`)).toBe(true)
  expect(frames.at(-1)).toMatchObject({ status: 'SUCCESS' })
})

it('模拟：主机没有终端沙箱的警告在输入后才出现时停止本轮并说明原因', async () => {
  const f = await setup('late', 'host'), { frames } = await run(await f.task())
  expect(frames.at(-1)).toMatchObject({ status: 'ERROR', error: expect.stringContaining('此主机没有终端沙箱，Antigravity 不能自动审批，本轮已停止且未自动重试') })
  const rows = await f.rows()
  expect(rows.filter(row => row.event === 'start').map(row => row.mode)).toEqual(['auto'])
  expect(rows.filter(row => row.event === 'input')).toHaveLength(1)
})

it.each(['late', 'late-success'])('模拟：%s 输入后才警告时停止本轮，不重发也不重启', async scenario => {
  const f = await setup(scenario), { frames } = await run(await f.task())
  expect(frames.at(-1)).toMatchObject({ status: 'ERROR', error: expect.stringContaining('本轮已停止且未自动重试，请重新派遣') })
  const rows = await f.rows()
  expect(rows.filter(row => row.event === 'start').map(row => row.mode)).toEqual(['auto'])
  expect(rows.filter(row => row.event === 'input')).toHaveLength(1)
  expect(rows.some(row => row.event === 'stopped')).toBe(true)
})

it.each([
  ['plan', 'workspace-write'], ['accept-edits', 'read-only'],
] as const)('模拟：%s / %s 不受账号警告影响', async (mode, access) => {
  const f = await setup('readonly'), task = await f.task(mode, access)
  const { error, frames } = await run(task)
  expect(error).toBeUndefined()
  const start = (await f.rows()).filter(row => row.event === 'start').at(-1)
  expect(start.mode).toBe('plan')
  expect(start.argv).toContain('--sandbox')
  expect(start.argv).not.toContain('--dangerously-skip-permissions')
  expect(frames.some(frame => frame.event?.text?.includes('本轮按'))).toBe(false)
  expect(frames.at(-1)).toMatchObject({ status: 'SUCCESS' })
})

it('模拟：旧版在输入后才发 init 时仍能完成，不将观察超时视为账号不支持', async () => {
  const f = await setup('no-init'), { error, frames } = await run(await f.task())
  expect(error).toBeUndefined()
  expect((await f.rows()).filter(row => row.event === 'start').map(row => row.mode)).toEqual(['auto'])
  expect(frames.at(-1)).toMatchObject({ status: 'SUCCESS' })
})

it('模拟：输入前取消会清理进程，不发布会话、不发送输入或重启', async () => {
  const f = await setup('cancel'), controller = new AbortController()
  const pending = run(await f.task(), controller)
  await vi.waitFor(async () => expect((await f.rows()).some(row => row.event === 'start')).toBe(true), { interval: 5 })
  controller.abort(new Error('模拟取消'))
  const { frames } = await pending
  const rows = await f.rows()
  expect(rows.filter(row => row.event === 'start')).toHaveLength(1)
  expect(rows.filter(row => row.event === 'input')).toHaveLength(0)
  expect(rows.some(row => row.event === 'stopped')).toBe(true)
  expect(frames.filter(frame => frame.type === 'session')).toHaveLength(0)
  expect(frames.at(-1)).toMatchObject({ status: 'ERROR', error: expect.stringContaining('模拟取消') })
})


it.each(['print_timeout', 'timeout', 'interrupted', 'error', 'future_partial'])('模拟：finished_reason=%s 的 SUCCESS/0 仍非完整成功', async reason => {
  const f = await setup(`partial-${reason}`)
  const { frames } = await run(await f.task())
  expect(frames.at(-1)).toMatchObject({ status: 'ERROR', response: '模拟部分回复', error: expect.stringContaining(reason) })
})
it('模拟：denied_actions 的 SUCCESS/0 假成功变为待核实', async () => {
  const f = await setup('policy-denied')
  const { frames } = await run(await f.task())
  expect(frames.at(-1)).toMatchObject({ status: 'UNCERTAIN', error: expect.stringContaining('命令未执行') })
})
