import { expect, it, vi } from 'vitest'
import { CompletedRuns } from '../src/host/completed-runs.ts'
import type { Worker } from '../src/shared/types.ts'

it('retains four immutable terminal snapshots per worker until consumed, expired, or disposed', () => {
  vi.useFakeTimers()
  const cache = new CompletedRuns()
  const worker: Worker = {
    id: 'synthetic-a',
    parentSessionId: 'parent',
    project: '/synthetic',
    title: 'fixture',
    mode: 'plan',
    preference: { model: 'fixture', effort: 'low' },
    runId: '1',
    status: 'completed',
    createdAt: '',
    updatedAt: '',
  }
  try {
    for (let i = 1; i <= 5; i++) {
      worker.runId = String(i)
      cache.retain(worker)
    }
    cache.retain({ ...worker, id: 'synthetic-b', runId: '1' })
    expect(cache.read(worker.id, '1')).toBeUndefined()
    expect(cache.read(worker.id, '2')?.runId).toBe('2')
    expect(cache.read(worker.id, '2')).toBeUndefined()
    expect(cache.read('synthetic-b', '1', false)?.runId).toBe('1')
    // A resumed event loop can receive a projection before servicing its overdue timer.
    vi.setSystemTime(Date.now() + 600_000)
    expect(cache.read(worker.id, '4', false)).toBeUndefined()
    vi.advanceTimersByTime(600_000)
    expect(cache.read(worker.id, '5')).toBeUndefined()
    expect(cache.read('synthetic-b', '1')).toBeUndefined()
    cache.retain(worker)
    cache.clear()
    expect(cache.read(worker.id, '5')).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    cache.clear()
    vi.useRealTimers()
  }
})
