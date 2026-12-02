import { cliOf, isUserInterrupted, workerName, type Worker } from '../shared/types.ts'
import type { WorkerPermissionReceipt } from '../shared/worker-permissions.ts'
import { isolationGuidance } from './isolated-merge-decisions.ts'

export const JOB_OUTPUT_BYTES = 12_000

export const STOPPED_BY_USER_GUIDANCE =
  '此 Worker 已被手动停止（面板停止按钮或 cliworker_stop），这是用户的决定，不是故障。除非用户在此之后明确要求继续，否则不要调用 cliworker_followup 续聊，也不要重新派遣同一任务。向用户说明进度前，先只读核查实际产物（相关文件、目录或状态），以核查结果为准，不要凭 response 推测已完成或未完成的部分；说明后等待用户指示。'

const jsonTextBytes = (text: string) => Buffer.byteLength(JSON.stringify(text)) - 2

/** Bound descriptions when generating the receipt. The Worker keeps the original text. */
function summary(text: string, budget: number): string {
  if (text.length <= budget && jsonTextBytes(text) <= budget) return text
  let head = ''
  let remaining = budget - Buffer.byteLength('…')
  for (const char of text) {
    remaining -= jsonTextBytes(char)
    if (remaining < 0) break
    head += char
  }
  return head + '…'
}

function responseTail(text: string, budget: number): string {
  if (text.length <= budget && jsonTextBytes(text) <= budget) return text
  const marker = (bytes: number) => `（前 ${bytes} 字节已省略，完整回复见 Worker 记录）`
  let omitted = Buffer.byteLength(text)
  let start = text.length
  let used = 0
  while (start > 0) {
    let next = start - 1
    const low = text.charCodeAt(next)
    const high = text.charCodeAt(next - 1)
    if (low >= 0xdc00 && low <= 0xdfff && high >= 0xd800 && high <= 0xdbff) next--
    const char = text.slice(next, start)
    const bytes = Buffer.byteLength(char)
    used += jsonTextBytes(char)
    if (used + Buffer.byteLength(marker(omitted - bytes)) > budget) break
    omitted -= bytes
    start = next
  }
  return marker(omitted) + text.slice(start)
}

export function workerJobOutcome(
  worker: Worker,
  prompt: string,
  receipt: {
    permission: Pick<WorkerPermissionReceipt, 'level' | 'name' | 'source'>
    permissionSummary: string
  },
) {
  const status =
    worker.status === 'completed' ? 'completed' : worker.status === 'interrupted' ? 'killed' : 'failed'
  const stopped = isUserInterrupted(worker)
  const notice =
    worker.status === 'completed' && worker.resultNotice ? summary(worker.resultNotice, 300) : undefined
  const error = worker.error === undefined ? undefined : summary(worker.error, 480)
  // Keep the merge instruction intact even for a very long private copy path.
  const isolation = worker.isolation
    ? isolationGuidance({
        ...worker,
        isolation: { ...worker.isolation, path: summary(worker.isolation.path, 180) },
      })
    : undefined
  const metadata = {
    cli: cliOf(worker.preference),
    workerId: worker.id,
    agentName: workerName(worker),
    runId: worker.runId,
    task: summary(prompt.slice(0, 300), 800),
    status: worker.status,
    error,
    notice,
    ...(stopped ? { stoppedBy: 'user' } : {}),
    ...receipt,
    guidance:
      [
        worker.status === 'uncertain' ? '结果待核实；请先核查本轮输出和实际产物，不要自动重试。' : undefined,
        stopped ? STOPPED_BY_USER_GUIDANCE : undefined,
        notice,
        isolation,
      ]
        .filter(Boolean)
        .join(' ') || undefined,
  }
  // dsh-tool-jobs adds this line inside the producer's byte cap after serializing the result.
  const suffix = '\n[status: ' + status + (error === undefined ? '' : ', ' + error) + ']'
  const overhead = Buffer.byteLength(JSON.stringify({ ...metadata, response: '' }) + suffix)
  const response =
    worker.lastResult === undefined ? undefined : responseTail(worker.lastResult, JOB_OUTPUT_BYTES - overhead)
  return {
    status,
    detail: error,
    result: JSON.stringify({ ...metadata, response }),
  } as const
}
