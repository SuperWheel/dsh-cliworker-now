import { expect, it } from 'vitest'
import { workerJobOutcome } from '../src/host/worker-job-result.ts'
import type { Worker } from '../src/shared/types.ts'

it.each([
  [0, 510],
  [20_000, 510],
  [20, 4_000],
])('preserves the reason and copy path for response size %i and reason size %i', (size, reasonSize) => {
  const error = 'x'.repeat(reasonSize) + '具体原因'
  const path = '/模拟路径'.repeat(30)
  const task = 't'.repeat(350)
  const worker = {
    id: 'synthetic-worker',
    runId: 'synthetic-run',
    title: 'synthetic',
    status: 'failed',
    preference: { cli: 'pi' },
    isolation: { state: 'ready', path },
    error,
    lastResult: 'r'.repeat(size),
  } as Worker
  const receipt = {
    permission: { level: 'ask', name: '询问', source: 'worker' },
    permissionSummary: '询问',
  } as const
  const outcome = workerJobOutcome(worker, task, receipt)
  const result = JSON.parse(outcome.result)
  expect(result.error).toBe(error)
  expect(outcome.detail).toBe(error)
  expect(result.guidance).toContain(path)
  expect(result.task).toBe(task)
  expect(Buffer.byteLength(outcome.result + '\n[status: failed, ' + error + ']')).toBeLessThanOrEqual(12_000)
})

it('fits the response marker even when a preserved copy path takes the remaining budget', () => {
  const worker = {
    id: 'w',
    runId: 'r',
    title: 'synthetic',
    preference: { cli: 'pi' },
    status: 'completed',
    isolation: { state: 'ready', path: '/copy/' },
    lastResult: '',
  } as Worker
  const receipt = {
    permission: { level: 'ask', name: '询问', source: 'worker' },
    permissionSummary: '询问',
  } as const
  const suffix = '\n[status: completed]'
  const empty = workerJobOutcome(worker, '', receipt)
  worker.isolation!.path += 'a'.repeat(12_000 - Buffer.byteLength(empty.result + suffix) - 8)
  worker.lastResult = 'r'.repeat(100)
  const outcome = workerJobOutcome(worker, '', receipt)
  expect(JSON.parse(outcome.result).guidance).toContain(worker.isolation!.path)
  expect(Buffer.byteLength(outcome.result + suffix)).toBeLessThanOrEqual(12_000)
})
