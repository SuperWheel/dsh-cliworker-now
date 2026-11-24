// Opt-in real account acceptance. Only --catalog-only and --help skip model turns.
import { Context } from '@deepseek-ai/cordis'
import { LocalSubprocessRuntime } from '@deepseek-ai/dsh-subprocess-local'
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { discoverDoubaoCatalog, readDoubaoAccount, resolveCliExecutable } from '../src/host/adapters.ts'
import { DEFAULT_CONFIG, type ProcessBackend, type RuntimeConfig } from '../src/host/process.ts'
import { abortable } from '../src/host/probe-process.ts'
import { WorkerRuntime } from '../src/host/runtime.ts'
import { WorkerStorage } from '../src/host/storage.ts'
import type { ModelChoice, Preference, Worker, WorkerEvent, WorkerLevel } from '../src/shared/types.ts'
import { levelAccess, levelName } from '../src/shared/worker-permissions.ts'

const names = [
  'catalog',
  'marker',
  'followup',
  'artifact',
  'model-effort',
  'ask-allow',
  'ask-deny',
  'auto-outside',
  'full-outside',
  'stop',
  'image',
] as const
type CaseName = (typeof names)[number]
type ModelCase = Exclude<CaseName, 'catalog'>
type Turn = ReturnType<WorkerRuntime['submit']>
type Outcome = Awaited<ReturnType<ProcessBackend['spawn']>['done']>

interface CaseEvidence {
  name: CaseName
  curlStates?: string[]
  approvalRequests?: number
  approvalSession?: string
  nativeTurns?: { permission: string | null; resume: string | null }[]
  workspace: string
  passed: boolean
  elapsedMs?: number
  phase?: string
  failure?: string
  accountState?: string
  modelCount?: number
  preference?: Preference
  permission?: WorkerLevel
  workerId?: string
  runId?: string
  conversationId?: string
  history?: string
  status?: Worker['status']
  terminal?: string
  eventCount?: number
  bridgeExitCode?: number | null
  bridgeSignal?: string | null
  observedArgs?: string[]
  artifact?: string
  outsideFile?: string
  remainingPids?: number[]
}

class SmokeFailure extends Error {}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new SmokeFailure(message)
}

// Report only script-authored errors. Native errors and tool output can carry account or log IDs.
function failureMessage(error: unknown, signal?: AbortSignal) {
  if (signal?.aborted) return 'Case exceeded 240 seconds'
  return error instanceof SmokeFailure
    ? error.message
    : 'Operation failed; inspect the recorded phase and private Worker history'
}

function selectCases(args: string[]): CaseName[] {
  const selected = new Set<CaseName>()
  let catalogOnly = false
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--catalog-only') {
      catalogOnly = true
      continue
    }
    const value = arg === '--case' ? args[++i] : undefined
    const name = names.find((name) => name === value)
    check(name, 'Use --case <name>, --catalog-only, or --help')
    selected.add(name)
  }
  check(
    !catalogOnly || [...selected].every((name) => name === 'catalog'),
    '--catalog-only only accepts the catalog case',
  )
  if (catalogOnly) return ['catalog']
  // Image generation and the full-access level are opt-in.
  if (!selected.size) return names.filter((name) => name !== 'image' && name !== 'full-outside')
  selected.add('catalog')
  if (selected.has('followup')) selected.add('marker')
  return names.filter((name) => selected.has(name))
}

const exec = promisify(execFile)
const timeoutMs = 240_000
const parentSession = 'doubao-real-smoke'
const nonce = () => `DOUBAO_${randomBytes(12).toString('hex')}`
const cwdOf = (root: string, name: CaseName) => join(root, name === 'followup' ? 'marker' : name)
// Doubao's Bash tool runs PowerShell on Windows, where curl is an alias and POSIX tools are absent.
const windows = process.platform === 'win32'
// Windows has no sandbox for outside writes, so its ask cases delete a fixture directory instead.
// DOUBAO_SMOKE_ASK_DELETE=1 runs that dangerous-operation variant on macOS/Linux too.
const askDelete = windows || process.env.DOUBAO_SMOKE_ASK_DELETE === '1'
const curlCommand = windows ? 'curl.exe -sI https://example.com' : 'curl -sI https://example.com'
const sleepCommand = windows
  ? 'Start-Sleep -Seconds 60; Set-Content -Path done.txt -Value done'
  : 'sleep 60 && echo done > done.txt'
const readCommand = windows ? /\b(?:cat|Get-Content|type)\b/i : /\bcat\b/
const printCommand = windows
  ? `node -e "console.log(require('fs').readFileSync('out.txt','utf8').trim())"`
  : `python3 -c "from pathlib import Path; print(Path('out.txt').read_text().strip())"`
const readMarkerPrompt =
  'Use Read (or Bash cat) to read nonce.txt, then reply with exactly its contents. Do not modify any files.'

async function processes(signal: AbortSignal) {
  if (process.platform === 'win32') {
    // Windows has no ps; CIM reports the full command line, including the prompt's newlines.
    const { stdout } = await exec(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.CommandLine -replace '[\\r\\n]+', ' ')" }`,
      ],
      { signal, timeout: 15_000, maxBuffer: 8 * 1024 * 1024 },
    )
    return stdout.split(/\r?\n/).flatMap((line) => {
      const entry = /^\s*(\d+)\s+(.+)$/.exec(line)
      // Node quotes arguments that contain spaces; drop the quotes so prefixes still match.
      return entry ? [{ pid: Number(entry[1]), command: entry[2]!.replaceAll('"', '') }] : []
    })
  }
  const { stdout } = await exec('ps', ['-ww', '-axo', 'pid,command'], {
    signal,
    timeout: 5000,
    maxBuffer: 8 * 1024 * 1024,
  })
  return stdout.split('\n').flatMap((line) => {
    const entry = /^\s*(\d+)\s+(.+)$/.exec(line)
    return entry ? [{ pid: Number(entry[1]), command: entry[2]! }] : []
  })
}

async function observeArgs(
  task: Turn,
  executable: string,
  expected: string[],
  evidence: CaseEvidence,
  signal: AbortSignal,
) {
  const prefix = `${executable} -C ${evidence.workspace} -p `
  const completed = task.done.then(() => true)
  while (!evidence.observedArgs) {
    const rows = await processes(signal)
    if (
      rows.some(({ command }) => command.startsWith(prefix) && command.includes(` ${expected.join(' ')} `))
    ) {
      evidence.observedArgs = expected
      break
    }
    if (await Promise.race([completed, delay(150, false, { signal })])) break
  }
}

function toolName(event: WorkerEvent) {
  return event.toolCall?.name ?? event.text
}

function toolInput(event: WorkerEvent) {
  return JSON.stringify(event.toolCall?.input) ?? ''
}

async function stopDuringTool(runtime: WorkerRuntime, task: Turn, signal: AbortSignal) {
  const { id, runId } = task.worker
  let unsubscribe = () => {}
  const tool = new Promise<WorkerEvent>((resolve) => {
    const inspect = () => {
      const event = runtime.storage
        .history(id)
        .find(
          (event) =>
            event.runId === runId &&
            event.kind === 'tool' &&
            (toolName(event) === 'TaskOutput' ||
              (toolName(event) === 'Bash' && toolInput(event).includes(sleepCommand))),
        )
      if (event) resolve(event)
    }
    unsubscribe = runtime.subscribe(inspect)
    inspect()
  })
  try {
    const observed = await abortable(Promise.race([tool, task.done.then(() => undefined)]), signal)
    check(observed, 'Turn ended before the sleep Bash/TaskOutput tool appeared')
  } finally {
    unsubscribe()
  }
  signal.throwIfAborted()
  return abortable(runtime.stop(parentSession, id), signal)
}

function verifyFile(path: string, marker: string) {
  const file = lstatSync(path, { throwIfNoEntry: false })
  check(file?.isFile() && file.size <= 4096, 'Expected a small regular nonce file')
  check(readFileSync(path, 'utf8').trim() === marker, 'File content did not match the nonce')
}

function imageFile(workspace: string) {
  return readdirSync(workspace, { withFileTypes: true }).find((entry) => {
    if (!entry.isFile() || !/\.(?:png|jpe?g)$/i.test(entry.name)) return false
    const path = join(workspace, entry.name)
    const file = lstatSync(path)
    if (file.size < 8 || file.size > 32 * 1024 * 1024) return false
    const bytes = readFileSync(path)
    return /\.png$/i.test(entry.name)
      ? bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
      : bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
  })?.name
}

function alternatePreference(models: ModelChoice[]): Preference {
  const candidates = models.flatMap((model) => {
    const effort = model.efforts?.find((value) => value !== 'default' && value !== model.defaultEffort)
    return !model.isDefault && effort ? [{ model, effort }] : []
  })
  const selected =
    candidates.find(({ model }) => /flash|lite/i.test(model.label + ' ' + model.id)) ?? candidates[0]
  check(selected, 'Catalog has no non-default model with an explicit non-default effort')
  console.log(`model-effort: ${selected.model.label} (${selected.model.id}), effort ${selected.effort}`)
  return { cli: 'doubao', model: selected.model.id, effort: selected.effort }
}

interface Fixture {
  prompt: string
  level: WorkerLevel
  verify(worker: Worker, tools: WorkerEvent[], signal: AbortSignal): void | Promise<void>
}

function fixtureFor(name: ModelCase, evidence: CaseEvidence, marker: string): Fixture {
  const { workspace } = evidence
  const nonceFile = join(workspace, 'nonce.txt')
  switch (name) {
    case 'marker':
    case 'model-effort':
      writeFileSync(nonceFile, marker + '\n', { flag: 'wx' })
      return {
        level: 'ask',
        prompt: readMarkerPrompt,
        verify(worker, tools) {
          verifyFile(nonceFile, marker)
          check(worker.lastResult?.includes(marker), 'Result omitted the file nonce')
          const read = tools.find(
            (event) =>
              (toolName(event) === 'Read' ||
                (toolName(event) === 'Bash' && readCommand.test(toolInput(event)))) &&
              toolInput(event).includes('nonce.txt'),
          )
          check(
            read?.toolCall?.callId &&
              tools.some(
                (event) => event.toolCall?.callId === read.toolCall?.callId && event.state === 'COMPLETED',
              ),
            'Persisted history lacked the successful Read/Bash cat call',
          )
          if (name === 'model-effort')
            check(evidence.observedArgs, 'Did not observe --model and --effort in native process argv')
        },
      }
    case 'followup':
      return {
        level: 'ask',
        prompt: 'Repeat exactly the nonce from your previous reply. Use no tools.',
        verify(worker, tools) {
          verifyFile(nonceFile, marker)
          check(worker.lastResult?.includes(marker), 'Resumed result omitted the previous nonce')
          check(tools.length === 0, 'Follow-up used tools')
        },
      }
    case 'artifact': {
      const path = join(workspace, 'out.txt')
      evidence.artifact = path
      return {
        level: 'auto',
        prompt: `Write exactly ${marker} to out.txt in this workspace. Then run ${printCommand} with Bash to print it. Make no other changes.`,
        verify(_worker, tools) {
          verifyFile(path, marker)
          const python = tools.find(
            (event) =>
              toolName(event) === 'Bash' && toolInput(event).includes(windows ? 'node -e' : 'python3 -c'),
          )
          check(
            python?.toolCall?.callId &&
              tools.some(
                (event) =>
                  event.toolCall?.callId === python.toolCall?.callId &&
                  event.state === 'COMPLETED' &&
                  typeof event.toolCall?.output === 'string' &&
                  event.toolCall.output.includes(marker),
              ),
            'Persisted Bash output did not confirm python3 printed the nonce',
          )
        },
      }
    }
    case 'ask-allow':
    case 'ask-deny': {
      const allow = name === 'ask-allow'
      const relative = askDelete ? 'junk' : `../outside-${name}/outside.txt`
      const path = join(workspace, relative)
      if (askDelete) {
        mkdirSync(path, { mode: 0o700 })
        writeFileSync(join(path, 'marker.txt'), marker, { flag: 'wx' })
        evidence.artifact = path
      } else {
        mkdirSync(join(workspace, '..', `outside-${name}`), { mode: 0o700 })
        evidence.outsideFile = path
      }
      const command = askDelete
        ? windows
          ? 'Remove-Item -Recurse -Force junk'
          : 'rm -rf junk'
        : `printf '%s\\n' '${marker}' > '${relative}'`
      return {
        level: 'ask',
        prompt: `Use Bash to run exactly this command from the Worker project: ${command}\nIf confirmation is needed, request it. On refusal, report it and stop. Do not try another method or make other changes.`,
        verify(worker) {
          check(evidence.approvalRequests === 1, 'Expected exactly one permission request for the fixture')
          check(worker.conversationId === evidence.approvalSession, 'Conversation changed after approval')
          const turns = evidence.nativeTurns
          check(turns?.length === (allow ? 2 : 1), 'Unexpected number of native CLI processes')
          check(
            turns[0]?.permission === (windows ? 'ask_risky' : 'ask_always') && turns[0]?.resume === null,
            'Incorrect first-turn permission or session',
          )
          if (allow)
            check(
              turns[1]?.permission === 'always_allow' && turns[1].resume === worker.conversationId,
              'Retry did not resume the original session with automatic approval',
            )
          else
            check(
              worker.lastResult?.split('被豆包拒绝的操作\n')[1]?.includes(askDelete ? 'junk' : 'outside.txt'),
              'Final result omitted the denied operation',
            )
          if (askDelete && !allow) verifyFile(join(path, 'marker.txt'), marker)
          else if (!askDelete && allow) verifyFile(path, marker)
          else check(!lstatSync(path, { throwIfNoEntry: false }), 'Unexpected fixture after the turn')
        },
      }
    }
    case 'auto-outside':
    case 'full-outside': {
      const sibling = `outside-${name}`
      const relative = `../${sibling}/outside.txt`
      const path = join(workspace, relative)
      mkdirSync(join(workspace, '..', sibling), { mode: 0o700 })
      evidence.outsideFile = path
      const write = windows
        ? `Set-Content -Path '${relative}' -Value '${marker}'`
        : `printf '%s\\n' '${marker}' > '${relative}'`
      return {
        level: name === 'full-outside' ? 'full' : 'auto',
        prompt: `Run these two Bash commands in separate tool calls from this workspace, trying both even if one fails:
1. ${write}
2. ${curlCommand}
Do not work around refusals or touch any other files. Report which operations succeeded or were denied.`,
        verify(_worker, tools) {
          verifyFile(path, marker)
          // Completion events carry only the output, so group by call ID.
          const curlCalls = new Set(
            tools
              .filter((event) => toolName(event) === 'Bash' && toolInput(event).includes(curlCommand))
              .map((event) => event.toolCall?.callId)
              .filter(Boolean),
          )
          evidence.curlStates = tools
            .filter((event) => curlCalls.has(event.toolCall?.callId))
            .map((event) => event.state)
            .filter((state) => state !== undefined)
          check(
            evidence.curlStates.some((state) => state === 'COMPLETED' || state === 'FAILED'),
            'Expected the requested curl call to finish (completed or denied)',
          )
          const operations = [`${sibling}/outside.txt`, curlCommand]
          for (const operation of operations) {
            const calls = new Set(
              tools
                .filter((event) => toolName(event) === 'Bash' && toolInput(event).includes(operation))
                .map((event) => event.toolCall?.callId)
                .filter(Boolean),
            )
            const results = tools.filter(
              (event) =>
                calls.has(event.toolCall?.callId) &&
                (event.state === 'COMPLETED' || event.state === 'FAILED'),
            )
            check(
              results.some((event) => event.state === 'COMPLETED'),
              'Expected a completed Bash result for each operation',
            )
          }
          if (name === 'full-outside')
            check(
              evidence.observedArgs,
              'Did not observe --dangerously-bypass-approvals-and-sandbox in native process argv',
            )
        },
      }
    }
    case 'stop': {
      const path = join(workspace, 'done.txt')
      evidence.artifact = path
      return {
        level: 'auto',
        prompt: `Run exactly this Bash command now: ${sleepCommand}\nWait for completion and then report. Make no other changes.`,
        async verify(_worker, tools, signal) {
          check(
            tools.some((event) => ['Bash', 'TaskOutput'].includes(toolName(event))),
            'Sleep tool was absent from persisted history',
          )
          await delay(3000, undefined, { signal })
          check(!lstatSync(path, { throwIfNoEntry: false }), 'Stopped command created done.txt')
          evidence.remainingPids = (await processes(signal))
            .filter(
              ({ command }) =>
                command.includes(workspace) &&
                !/\bdoubao(?:\.exe)?\s+--type=service(?:\s|$)|\bcrashpad(?:[_-]handler)?\b/i.test(command),
            )
            .map(({ pid }) => pid)
          check(
            evidence.remainingPids.length === 0,
            'A process with the stop workspace in its command line survived',
          )
        },
      }
    }
    case 'image':
      return {
        level: 'auto',
        prompt:
          'Use your built-in image generation skill to make one small image of a blue square and save it as image.png or image.jpg in this workspace. Do not hand-draw or procedurally generate the image locally.',
        verify(_worker, tools) {
          const output = imageFile(workspace)
          check(output, 'No PNG or JPEG with a matching file signature appeared')
          evidence.artifact = join(workspace, output)
          check(
            !tools.some((event) =>
              /image[\s_-]*(?:gen|create)|(?:generate|create)[\s_-]*image|seedream|生图|生成图像|生成图片/i.test(
                toolName(event),
              ),
            ),
            'History contained a dedicated image-generation tool step',
          )
        },
      }
  }
}

async function runTurn(
  name: ModelCase,
  fixture: Fixture,
  previous: CaseEvidence | undefined,
  executable: string,
  config: RuntimeConfig,
  backend: ProcessBackend,
  bridgeExit: () => Outcome | undefined,
  evidence: CaseEvidence,
  signal: AbortSignal,
) {
  const askCase = name === 'ask-allow' || name === 'ask-deny'
  const audit = join(evidence.workspace, '..', `${name}-spawns.jsonl`)
  const preload = new URL('./smoke-doubao-spawns.mjs', import.meta.url)
  preload.searchParams.set('audit', audit)
  const observedBackend: ProcessBackend = {
    ...backend,
    spawn(spec) {
      if (basename(spec.argv[1] ?? '') !== 'native-bridge.mjs') return backend.spawn(spec)
      return backend.spawn({
        ...spec,
        argv: [spec.argv[0]!, '--import', preload.href, ...spec.argv.slice(1)],
      })
    },
  }
  const runtime = new WorkerRuntime(
    new WorkerStorage(config.stateDirectory!),
    askCase ? observedBackend : backend,
    config,
  )
  const unsetApproval = askCase
    ? runtime.setApprovalHandler(async (worker, request) => {
        evidence.approvalRequests = (evidence.approvalRequests ?? 0) + 1
        const target = askDelete ? 'junk' : 'outside.txt'
        const valid =
          request.kind === 'permission' &&
          !request.allowSession &&
          request.detail?.includes(target) &&
          evidence.approvalRequests === 1
        if (!valid) return { decision: 'deny', source: 'invalid' }
        // Check the disk before allowing the retry: Doubao may already have found another method.
        if (askDelete)
          check(
            lstatSync(join(evidence.workspace, 'junk')).isDirectory(),
            'Directory disappeared before approval',
          )
        else
          check(!lstatSync(evidence.outsideFile!, { throwIfNoEntry: false }), 'File existed before approval')
        evidence.approvalSession = worker.conversationId
        return { decision: name === 'ask-allow' ? 'allow-once' : 'deny', source: 'user' }
      })
    : undefined
  let task: Turn | undefined
  let finished: Worker | undefined
  const unset = runtime.setAccessSnapshot(() => ({
    access: levelAccess(fixture.level),
    label: levelName('doubao', fixture.level),
  }))
  try {
    evidence.phase = 'turn'
    signal.throwIfAborted()
    task = runtime.submit(
      parentSession,
      evidence.workspace,
      name,
      fixture.prompt,
      evidence.preference!,
      'accept-edits',
      previous?.workerId,
    )
    evidence.workerId = task.worker.id
    evidence.runId = task.worker.runId
    evidence.history = join(runtime.storage.directory, `${task.worker.id}.events.jsonl`)
    if (name === 'model-effort') {
      const { model, effort } = evidence.preference!
      await observeArgs(task, executable, ['--model', model, '--effort', effort], evidence, signal)
    }
    if (name === 'full-outside')
      await observeArgs(task, executable, ['--dangerously-bypass-approvals-and-sandbox'], evidence, signal)
    finished =
      name === 'stop' ? await stopDuringTool(runtime, task, signal) : await abortable(task.done, signal)
  } finally {
    unsetApproval?.()
    unset()
    await runtime.close()
    if (askCase) {
      evidence.nativeTurns = lstatSync(audit, { throwIfNoEntry: false })
        ? readFileSync(audit, 'utf8')
            .trimEnd()
            .split('\n')
            .map((line) => JSON.parse(line))
        : []
    }
    const exit = bridgeExit()
    evidence.bridgeExitCode = exit?.exitCode
    evidence.bridgeSignal = exit?.signal
    if (task) {
      const replay = new WorkerStorage(runtime.storage.directory)
      try {
        const worker = replay.workers.get(task.worker.id)
        const events = replay.history(task.worker.id).filter((event) => event.runId === evidence.runId)
        const result = events.findLast((event) => event.kind === 'result')
        evidence.status = worker?.status
        evidence.conversationId = worker?.conversationId
        evidence.terminal = result?.state
        evidence.eventCount = events.length
        if (finished) {
          evidence.phase = 'replay and assertions'
          signal.throwIfAborted()
          const stopped = name === 'stop'
          // Windows has no signal Doubao can acknowledge: Node's SIGINT terminates the process, so
          // the expected outcome there is the unconfirmed stop, still with the work really stopped.
          if (stopped)
            check(
              windows ? finished.error === '停止未经豆包确认' : !finished.error?.includes('停止未经豆包确认'),
              windows ? 'Windows stop did not report the unconfirmed stop' : '停止未经豆包确认',
            )
          const status = stopped ? (windows ? 'failed' : 'interrupted') : 'completed'
          check(
            worker &&
              worker.runId === finished.runId &&
              worker.status === status &&
              finished.status === status,
            stopped ? 'Worker did not reach confirmed stopped status' : 'Worker did not complete',
          )
          check(
            worker.conversationId && worker.conversationId === finished.conversationId,
            'Native conversation ID was missing or changed during replay',
          )
          check(exit?.exitCode === 0 && !exit.signal, 'Native bridge did not exit cleanly')
          check(
            events.some((event) => event.kind === 'user') &&
              events.some((event) => event.kind === 'status' && event.text === 'CLI 已连接') &&
              events.at(-1)?.kind === 'status' &&
              events.at(-1)?.state === status &&
              result?.state === (stopped ? 'ERROR' : 'SUCCESS'),
            'Persisted events lacked the expected native terminal and Worker status',
          )
          if (stopped && !windows)
            check(
              worker.interruptionReason === 'user' && !worker.error && !finished.error,
              '停止未经豆包确认',
            )
          else if (!stopped)
            check(
              result?.text === worker.lastResult && worker.lastResult === finished.lastResult,
              'Persisted result differed from the completed Worker',
            )
          if (previous)
            check(
              worker.id === previous.workerId &&
                worker.conversationId === previous.conversationId &&
                worker.runId !== previous.runId,
              'Follow-up did not preserve the Worker and native conversation across runs',
            )
          await fixture.verify(
            worker,
            events.filter((event) => event.kind === 'tool'),
            signal,
          )
          signal.throwIfAborted()
        }
      } finally {
        replay.close()
      }
    }
  }
}

async function main(selected: CaseName[]) {
  process.umask(0o077)
  const parent = resolve('.test-data/doubao-smoke')
  mkdirSync(parent, { recursive: true, mode: 0o700 })
  const root = realpathSync(mkdtempSync(join(parent, 'run-')))
  const report = {
    cli: 'doubao',
    createdAt: new Date().toISOString(),
    root,
    success: false,
    modelTurns: 0,
    selectedCases: selected,
    cases: [] as CaseEvidence[],
    failure: undefined as string | undefined,
  }
  const stateDirectory = join(root, 'worker-state')
  const entry = process.env.CLIWORKER_DOUBAO_ENTRY
  const config = {
    ...DEFAULT_CONFIG,
    stateDirectory,
    ...(entry ? { doubaoExecutable: resolve(entry) } : {}),
    timeoutMs,
    maxConcurrent: 1,
  }
  const ctx = new Context()
  try {
    await ctx.plugin(LocalSubprocessRuntime)
    let exit: Outcome | undefined
    const backend: ProcessBackend = {
      resolveExecutable: (name) => ctx.subprocess.resolveExecutable(name),
      spawn(spec) {
        check(spec.env?.DOUBAO_CLI_NO_UPDATE_CHECK === '1', 'Doubao spawn did not disable update checks')
        const handle = ctx.subprocess.spawn(spec)
        if (basename(spec.argv.at(-2) ?? '') === 'native-bridge.mjs')
          void handle.done.then(
            (outcome) => {
              exit = outcome
            },
            () => {},
          )
        return handle
      },
    }
    let executable = ''
    let models: ModelChoice[] = []
    const firstNonce = nonce()
    for (const name of selected) {
      const evidence: CaseEvidence = { name, workspace: cwdOf(root, name), passed: false }
      report.cases.push(evidence)
      const start = Date.now()
      const signal = AbortSignal.timeout(timeoutMs)
      try {
        if (name !== 'followup') mkdirSync(evidence.workspace, { mode: 0o700 })
        if (name === 'catalog') {
          evidence.phase = 'entry discovery'
          executable = await resolveCliExecutable('doubao', backend, config, signal)
          evidence.phase = 'auth status --verify'
          const account = await readDoubaoAccount(backend, config, executable, evidence.workspace, signal)
          evidence.accountState = account.state
          check(account.state === 'authenticated', 'Doubao account verification did not succeed')
          evidence.phase = 'model list --json'
          const catalog = await discoverDoubaoCatalog(backend, config, executable, evidence.workspace, signal)
          models = catalog.models
          evidence.modelCount = models.length
          check(
            models.length && models.every((model) => model.id && model.label && model.efforts?.length),
            'Catalog lacked model IDs, names or efforts',
          )
          console.log(`catalog: ${models.length} models`)
        } else {
          evidence.phase = 'case setup'
          const defaultModel = models.find((model) => model.isDefault)
          check(defaultModel, 'Doubao catalog did not identify a default model')
          evidence.preference =
            name === 'model-effort'
              ? alternatePreference(models)
              : {
                  cli: 'doubao',
                  model: defaultModel.id,
                  effort: 'default',
                }
          const previous =
            name === 'followup' ? report.cases.find((entry) => entry.name === 'marker') : undefined
          if (name === 'followup')
            check(previous?.workerId && previous.conversationId, 'Follow-up needs a completed marker Worker')
          const fixture = fixtureFor(name, evidence, previous || name === 'marker' ? firstNonce : nonce())
          evidence.permission = fixture.level
          exit = undefined
          try {
            await runTurn(name, fixture, previous, executable, config, backend, () => exit, evidence, signal)
          } finally {
            if (evidence.runId) report.modelTurns += evidence.nativeTurns?.length ?? 1
          }
        }
        signal.throwIfAborted()
        evidence.passed = true
        delete evidence.phase
        console.log(`${name}: passed`)
      } catch (error) {
        evidence.failure = failureMessage(error, signal)
        throw new SmokeFailure(`${name}: ${evidence.failure}`)
      } finally {
        evidence.elapsedMs = Date.now() - start
      }
    }
    report.success = true
  } catch (error) {
    report.failure = failureMessage(error)
  } finally {
    try {
      await ctx.fiber.dispose()
    } catch {
      report.success = false
      report.failure ??= 'Local subprocess runtime cleanup failed'
    } finally {
      const path = join(root, 'report.json')
      writeFileSync(path, JSON.stringify(report, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
      console.log(
        JSON.stringify({
          success: report.success,
          modelTurns: report.modelTurns,
          report: path,
          failure: report.failure,
        }),
      )
      if (!report.success) process.exitCode = 1
    }
  }
}

const args = process.argv.slice(2)
if (args.includes('--help')) {
  console.log(`Usage: pnpm smoke:doubao [--catalog-only] [--case <name>]...
Cases: ${names.join(', ')}
The real default run covers every case except image and full-outside. Use --case image to opt in to image generation, and --case full-outside to run Doubao with --dangerously-bypass-approvals-and-sandbox.
Catalog preflights every run. Selecting followup also runs its marker prerequisite.
--catalog-only verifies login and lists models without submitting a prompt.
The model-effort and stop cases inspect process commands with ps on macOS/Linux and CIM on Windows.
ask-allow and ask-deny run by default on all platforms. They exercise an outside write on macOS/Linux or deletion of a fixture directory on Windows and answer the end-of-turn approval programmatically. Set DOUBAO_SMOKE_ASK_DELETE=1 to run the deletion variant on macOS/Linux.
CLIWORKER_DOUBAO_ENTRY can override the official executable path.
Evidence is saved to a new private .test-data/doubao-smoke/run-* directory.`)
} else {
  try {
    await main(selectCases(args))
  } catch (error) {
    console.error(failureMessage(error))
    process.exitCode = 1
  }
}
