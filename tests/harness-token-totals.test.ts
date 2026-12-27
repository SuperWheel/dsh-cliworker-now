import { expect, it, vi } from 'vitest'
import { HarnessTokenTotals, installHarnessTokenTotals } from '../src/client/harness-token-totals.ts'

it('merges totals from each parent and notifies only on a change', () => {
  const totals = new HarnessTokenTotals()
  const changed = vi.fn()
  const release = totals.subscribe(changed)
  totals.publish({ first: 10, second: null })
  const snapshot = totals.getSnapshot()
  totals.publish({ first: 10 })
  totals.publish(undefined)
  expect(totals.getSnapshot()).toBe(snapshot)
  expect(changed).toHaveBeenCalledOnce()
  totals.publish({ second: 20 })
  expect([...totals.getSnapshot()]).toEqual([
    ['first', 10],
    ['second', 20],
  ])
  release()
  totals.publish({ first: 11 })
  expect(changed).toHaveBeenCalledTimes(2)
})

it('registers with the bundled ui-session and tolerates one without the list contract', () => {
  const totals = new HarnessTokenTotals()
  const release = vi.fn()
  const provideTokenTotals = vi.fn(() => release)
  installHarnessTokenTotals({ provideTokenTotals }, totals)()
  expect(provideTokenTotals).toHaveBeenCalledExactlyOnceWith(totals)
  expect(release).toHaveBeenCalledOnce()
  expect(() => installHarnessTokenTotals({}, totals)()).not.toThrow()
})
