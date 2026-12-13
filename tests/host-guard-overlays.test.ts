import { createRequire } from 'node:module'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { readGuardPatches } from '../scripts/host-extension-guard.mjs'

it('reads ordered CLI overlays after profile and home, and rejects a missing explicit file', () => {
  const require = createRequire(import.meta.url)
  const boot = createRequire(require.resolve('@deepseek-ai/dsh/package.json'))('@deepseek-ai/dsh-app-boot')
  const home = mkdtempSync(join(tmpdir(), 'cwn-guard-'))
  try {
    const files = ['profile.yml', 'cordis.patch.yml', 'first.yml', 'last.yml'].map((name, index) => {
      const path = join(home, name)
      writeFileSync(path, JSON.stringify([{ id: 'fixture-' + index }]))
      return path
    })
    const profile = { home, patchPath: files[0], overlayPaths: files.slice(2) }
    expect(readGuardPatches(profile, boot).map((row: { id: string }) => row.id)).toEqual([
      'fixture-0',
      'fixture-1',
      'fixture-2',
      'fixture-3',
    ])
    profile.overlayPaths.push(join(home, 'missing.yml'))
    expect(() => readGuardPatches(profile, boot)).toThrow()
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
