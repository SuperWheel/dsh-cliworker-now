import { expect, it, vi } from 'vitest'
import {
  HarnessTokenTotals,
  headerListOwners,
  installHarnessTokenTotals,
} from '../src/client/harness-token-totals.ts'

it('replaces one parent at a time and notifies only on a change', () => {
  const totals = new HarnessTokenTotals()
  const changed = vi.fn()
  const release = totals.subscribe(changed)
  totals.publish('a', { first: 10, second: null })
  const snapshot = totals.getSnapshot()
  totals.publish('a', { first: 10, second: null })
  totals.publish('b', undefined)
  expect(totals.getSnapshot()).toBe(snapshot)
  expect(changed).toHaveBeenCalledOnce()
  totals.publish('b', { other: 20 })
  // A repaired binding moves the Worker to another child Session.
  totals.publish('a', { replaced: 10, second: null })
  expect(Object.fromEntries(totals.getSnapshot())).toEqual({ replaced: 10, second: null, other: 20 })
  release()
  totals.publish('a', {})
  expect(changed).toHaveBeenCalledTimes(3)
})

it('names every breadcrumb Session whose list needs its own totals', () => {
  const byId = {
    root: { origin: 'user', parentId: 'elsewhere' },
    child: { origin: 'subagent', parentId: 'root' },
    grandchild: { origin: 'subagent', parentId: 'child' },
    loop: { origin: 'subagent', parentId: 'loop' },
  }
  expect(headerListOwners(byId, 'grandchild', 'child')).toEqual(['grandchild', 'root'])
  expect(headerListOwners(byId, 'root', 'root')).toEqual([])
  expect(headerListOwners(byId, 'loop', 'missing')).toEqual(['loop'])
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
