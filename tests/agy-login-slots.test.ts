import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { nativeAgyAccountIdentity } from '../src/host/agy-windows-account.ts'
import { authorizedCatalog } from '../src/host/authorized-catalog.ts'
import { AGY_SIGNED_OUT, readCliAccountBinding } from '../src/host/cli-account-binding.ts'
import { DEFAULT_CONFIG, type ProcessBackend } from '../src/host/process.ts'

// Synthetic homes, credential stores and model lists only.
const os = vi.hoisted(() => ({ home: '' }))
vi.mock('node:os', async (actual) => ({
  ...(await actual<typeof import('node:os')>()),
  homedir: () => os.home,
}))
const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
const own = 'own@example.test'
const stale = 'stale@example.test'
const login = (email: string) =>
  JSON.stringify({ auth_method: 'consumer', id_token_email: email, token: { refresh_token: 'synthetic' } })

function fixture() {
  const root = join(os.home, '.gemini')
  const marker = join(root, 'antigravity-unified-session')
  const legacy = join(root, 'jetski-standalone-oauth-token')
  const cli = join(root, 'antigravity-cli', 'antigravity-oauth-token')
  const unified = cli + '-unified'
  const fileMarker = unified + '-session'
  const store = { legacy: '', unified: '', unavailable: false }
  const reads: string[] = []
  const hooks: { onRead?: () => void } = {}
  const backend: ProcessBackend = {
    resolveExecutable: async () => 'synthetic-agy',
    spawn: vi.fn<ProcessBackend['spawn']>(({ argv }) => {
      let output = 'synthetic-high\tSynthetic (High)'
      let exitCode = 0
      if (argv[1] !== 'models') {
        const mac = argv[0] === '/usr/bin/security'
        const slot = mac ? (argv[5] === 'antigravity-unified' ? 'unified' : 'legacy') : argv.at(-1)!
        if (mac) {
          const account = slot === 'unified' ? 'antigravity-unified' : 'antigravity'
          expect(argv.slice(2)).toEqual(['-s', 'gemini', '-a', account, '-w'])
        } else expect(argv.slice(-2)).toEqual(['-Slot', slot])
        reads.push(slot)
        hooks.onRead?.()
        const email = slot === 'unified' ? store.unified : store.legacy
        if (mac) {
          output = email ? login(email) : ''
          exitCode = store.unavailable ? 51 : email ? 0 : 44
        } else {
          output = JSON.stringify({
            state: store.unavailable ? 'unavailable' : email ? 'authenticated' : 'unconfigured',
            email,
          })
        }
      }
      return {
        stdout: Readable.from([output]),
        stderr: Readable.from([]),
        done: Promise.resolve({ exitCode }),
        terminate: vi.fn(),
        waitForExit: async () => true,
      } as unknown as ReturnType<ProcessBackend['spawn']>
    }),
  }
  const signal = new AbortController().signal
  const identity = () => nativeAgyAccountIdentity(backend, DEFAULT_CONFIG)('antigravity', signal)
  const bind = () => readCliAccountBinding('antigravity', backend, DEFAULT_CONFIG, os.home, signal)
  const models = (expected?: string) =>
    authorizedCatalog('antigravity', backend, DEFAULT_CONFIG, os.home, signal, expected)
  return { marker, legacy, cli, unified, fileMarker, store, reads, hooks, backend, identity, bind, models }
}

describe.each(['win32', 'darwin', 'linux'] as const)('agy 1.6 slots on %s', (system) => {
  beforeEach(() => {
    os.home = mkdtempSync(join(tmpdir(), 'cwn-agy-slots-synthetic-'))
    mkdirSync(join(os.home, '.gemini/antigravity-cli'), { recursive: true })
    vi.stubEnv('AGY_UNIFIED_LOGIN', undefined)
    Object.defineProperty(process, 'platform', { ...platform, value: system })
  })
  afterEach(() => {
    Object.defineProperty(process, 'platform', platform)
    vi.unstubAllEnvs()
    rmSync(os.home, { recursive: true, force: true })
  })

  it('keeps the binding and model efforts when the same login moves to unified', async () => {
    const f = fixture()
    f.store.legacy = own
    writeFileSync(f.legacy, login(own))
    const expected = await f.bind()
    f.store.legacy = ''
    rmSync(f.legacy)
    f.store.unified = own
    if (system === 'linux') writeFileSync(f.unified, login(own))
    writeFileSync(f.marker, '')
    expect(await f.identity()).toMatchObject({ state: 'authenticated', accountLabel: own })
    f.reads.length = 0
    const { catalog, binding } = await f.models(expected)
    expect(binding).toBe(expected)
    expect(catalog.models).toMatchObject([{ id: 'synthetic', efforts: ['high'] }])
    const count = system === 'win32' ? 2 : system === 'darwin' ? 3 : 0
    expect(f.reads).toEqual(Array(count).fill('unified'))
  })

  it.skipIf(system === 'linux')(
    'never binds the old account when agy switches slots during the read',
    async () => {
      const f = fixture()
      f.store.legacy = stale
      f.store.unified = own
      f.hooks.onRead = () => writeFileSync(f.marker, '')
      await expect(f.bind()).rejects.toThrow('登录状态读取失败，请重试')
      expect(f.reads).toEqual(['legacy'])
      await expect(f.bind()).resolves.toBeTruthy()
      expect(f.reads.at(-1)).toBe('unified')
    },
  )

  it('ignores stale legacy credentials after unified logout', async () => {
    const f = fixture()
    f.store.legacy = stale
    writeFileSync(f.legacy, login(stale))
    writeFileSync(f.cli, login(stale))
    writeFileSync(f.marker, '')
    expect(await f.identity()).toMatchObject({ state: 'unconfigured' })
    await expect(f.bind()).rejects.toThrow(AGY_SIGNED_OUT)
    if (system === 'darwin') {
      writeFileSync(f.unified, login(stale))
      expect(await f.identity()).toMatchObject({ state: 'unconfigured' })
    }
  })

  it('uses only legacy without a marker or with an explicit opt-out', async () => {
    const f = fixture()
    f.store.unified = stale
    writeFileSync(f.unified, login(stale))
    expect(await f.identity()).toMatchObject({ state: 'unconfigured' })
    f.store.legacy = own
    writeFileSync(f.legacy, login(own))
    const expected = await f.bind()
    writeFileSync(f.marker, '')
    writeFileSync(f.fileMarker, '')
    for (const value of [' 0 ', ' False ', 'OFF', 'nO', 'yes', 'other']) {
      vi.stubEnv('AGY_UNIFIED_LOGIN', value)
      expect(await f.identity()).toMatchObject({ accountLabel: own })
      expect(await f.bind()).toBe(expected)
    }
    for (const value of ['', '  ', '1', ' TrUe ', 'on']) {
      vi.stubEnv('AGY_UNIFIED_LOGIN', value)
      expect(await f.identity()).toMatchObject({ accountLabel: stale })
      expect(await f.bind()).not.toBe(expected)
    }
  })

  it('follows a marker link and treats a dangling target as absent', async () => {
    const f = fixture()
    f.store.unified = own
    writeFileSync(f.unified, login(own))
    const target = join(os.home, 'marker')
    symlinkSync(target, f.marker)
    expect(await f.identity()).toMatchObject({ state: 'unconfigured' })
    writeFileSync(target, '')
    expect(await f.identity()).toMatchObject({ accountLabel: own })
  })

  it.each(['marker', 'fileMarker'] as const)('selects only the unified file with %s', async (key) => {
    const f = fixture()
    f.store.unavailable = system === 'darwin'
    writeFileSync(f.legacy, login(own))
    const expected = await f.bind()
    writeFileSync(f.legacy, login(stale))
    writeFileSync(f.cli, login(stale))
    writeFileSync(f.unified, login(own))
    writeFileSync(f[key], '')
    f.reads.length = 0
    expect(await f.identity()).toMatchObject({ accountLabel: own })
    expect(await f.bind()).toBe(expected)
    if (system !== 'linux') {
      const slot = key === 'marker' ? 'unified' : 'legacy'
      expect(f.reads).toEqual([slot, slot])
      f.store.unavailable = true
      expect(await f.identity()).toMatchObject({ accountLabel: own })
    }
    rmSync(f.unified)
    await expect(f.bind()).rejects.toMatchObject({ code: 'CLI_OWN_ACCOUNT_REQUIRED' })
  })

  it.each(['marker', 'fileMarker'] as const)('fails closed on an unreadable %s', async (key) => {
    const f = fixture()
    f.store.unavailable = system === 'darwin'
    writeFileSync(f.legacy, login(stale))
    symlinkSync(f[key], f[key])
    expect(await f.identity()).toMatchObject({ state: 'unavailable', summary: '登录状态读取失败，请重试' })
    await expect(f.models()).rejects.toMatchObject({
      code: 'CLI_OWN_ACCOUNT_REQUIRED',
      message: '登录状态读取失败，请重试',
    })
    if (key === 'marker') expect(f.backend.spawn).not.toHaveBeenCalled()
    expect(vi.mocked(f.backend.spawn).mock.calls.some(([spec]) => spec.argv[1] === 'models')).toBe(false)
    if (key === 'fileMarker' && system !== 'linux') {
      f.store.unavailable = false
      f.store.legacy = own
      expect(await f.identity()).toMatchObject({ accountLabel: own })
    }
    vi.stubEnv('AGY_UNIFIED_LOGIN', 'yes')
    expect(await f.identity()).toMatchObject({ state: 'authenticated' })
  })
})
