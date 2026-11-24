/** 模拟：issue #18、#19（REQ-0142）回归；无真实 CLI、无网络、无 Windows 安装。 */
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ActiveCliId } from '../src/shared/types.ts'
import type { CliUpdateEntry } from '../src/shared/cli-management.ts'
import {
  WindowsCliInstallationError,
  WindowsCliNotFoundError,
  confirmedAbsent,
} from '../src/host/windows-cli-installation.ts'
import { classifyInstallation } from '../src/host/cli-management/identity.ts'
import { updateProblem } from '../src/host/cli-management/planner.ts'
import { CliManagementCache } from '../src/host/cli-management/cache.ts'
import { manualKind } from '../src/host/cli-management/service.ts'
import { serviceFixture, syntheticIdentity, checked } from './cli-management-phase-b-fixture.ts'

const fixtures: ReturnType<typeof serviceFixture>[] = [],
  roots: string[] = []
afterEach(async () => {
  for (const f of fixtures.splice(0)) await f.close()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})
const fixture = (cli: ActiveCliId = 'codex') => {
  const f = serviceFixture([cli])
  fixtures.push(f)
  return f
}
const row = (snapshot: { entries: CliUpdateEntry[] }, cli: ActiveCliId) =>
  snapshot.entries.find((e) => e.cli === cli)!

describe('#18 Windows 确认找不到入口归入未安装', () => {
  it.each(['opencode', 'qoder', 'qodercn', 'traecn'] as const)(
    '模拟：%s 探测确认缺失 → 未安装，不进检查失败',
    async (cli) => {
      const f = fixture(cli)
      f.identify.mockRejectedValue(new WindowsCliNotFoundError(cli))
      const entry = row(await checked(f.service), cli)
      expect(entry).toMatchObject({ installed: false, group: 'notInstalled', reason: 'NOT_INSTALLED' })
    },
  )
  it('模拟：TRAE CN 缺失消息保持原文，并带稳定的未安装标记', () => {
    const error = new WindowsCliNotFoundError('traecn')
    expect(error.message).toBe('TRAE CN 未找到，请配置 traecnExecutable')
    expect(error.reason).toBe('not-installed')
    expect(error.code).toBe('CLI_INSTALLATION_UNAVAILABLE')
    expect(new WindowsCliNotFoundError('opencode').message).toBe(
      'OpenCode CLI 未找到，请配置 opencodeExecutable',
    )
    expect(new WindowsCliNotFoundError('qodercn').message).toBe('Qoder CN 未找到，请配置 qodercnExecutable')
  })
  it.each([
    ['跨变体', new WindowsCliInstallationError('Qoder 执行路径指向另一版本，请配置 qoderExecutable', true)],
    ['入口无法确认', new WindowsCliInstallationError('OpenCode Windows 安装入口无法确认，请检查安装', true)],
    [
      'Hermes 目录存在无入口',
      new WindowsCliInstallationError(
        '检测到 Hermes 安装目录，但未找到可用 CLI 入口，请完成安装或配置已有入口',
      ),
    ],
  ])('模拟：%s 仍是检查失败', async (_name, error) => {
    expect(confirmedAbsent(error)).toBe(false)
    const f = fixture('qoder')
    f.identify.mockRejectedValue(error)
    expect(row(await checked(f.service), 'qoder')).toMatchObject({
      installed: true,
      group: 'failed',
      reason: 'UNKNOWN_VERSION',
    })
  })
  it('模拟：未安装判定覆盖既有错误码与标记', () => {
    for (const code of ['ENOENT', 'ENOTDIR', 'SUBPROCESS_EXECUTABLE_NOT_FOUND'])
      expect(confirmedAbsent(Object.assign(new Error('模拟'), { code }))).toBe(true)
    expect(confirmedAbsent({ reason: 'not-installed' })).toBe(true)
    expect(confirmedAbsent(new Error('模拟其他错误'))).toBe(false)
    expect(confirmedAbsent(undefined)).toBe(false)
  })
})

describe('#19 不比较版本就不宣称需要更新', () => {
  it('模拟：WindowsApps 下的入口是应用内置 CLI，WinGet 目录才是 WinGet', () => {
    const msix =
      'C:/Program Files/WindowsApps/OpenAI.Codex_26.1117.4957.0_x64__2p2nqsd0c76g0/app/resources/codex.exe'
    expect(classifyInstallation('codex', msix, undefined, 'C:/Users/a').source).toBe('desktop-app')
    expect(
      classifyInstallation(
        'grok',
        'C:/Users/a/AppData/Local/Microsoft/WinGet/Links/grok.exe',
        undefined,
        'C:/Users/a',
      ).source,
    ).toBe('winget')
  })
  it('模拟：应用包内的 Codex 归入由原渠道管理，原因 APP_MANAGED，不查询发布源', async () => {
    const f = fixture('codex')
    f.identities.set('codex', {
      ...syntheticIdentity('codex', '0.171.0-alpha.13'),
      source: 'desktop-app',
      prefix: undefined,
      packageRoot: undefined,
    })
    const entry = row(await checked(f.service), 'codex')
    expect(entry).toMatchObject({
      group: 'channel',
      reason: 'APP_MANAGED',
      currentVersion: '0.171.0-alpha.13',
    })
    expect(entry.manual?.note).toBe('此 CLI 随 Codex 应用更新，请在应用内或应用商店更新。')
    expect(entry.latestVersion).toBeUndefined()
    expect(entry.planToken).toBeUndefined()
    expect(f.metadataFetch).not.toHaveBeenCalled()
  })
  it('模拟：npm 安装换成应用包内 CLI 后，不保留上次比较得到的目标版本', async () => {
    const f = fixture('codex')
    f.identities.set('codex', syntheticIdentity('codex', '1.0.0'))
    expect(row(await checked(f.service), 'codex')).toMatchObject({
      group: 'updatable',
      latestVersion: '1.2.3',
    })
    f.identities.set('codex', {
      ...syntheticIdentity('codex', '0.171.0-alpha.13'),
      source: 'desktop-app',
      prefix: undefined,
      packageRoot: undefined,
    })
    const entry = row(await checked(f.service), 'codex')
    expect(entry).toMatchObject({ group: 'channel', reason: 'APP_MANAGED' })
    expect(entry.latestVersion).toBeUndefined()
    expect(entry.latestCompatibleVersion).toBeUndefined()
    expect(entry.latestCheckedAt).toBeUndefined()
  })
  it('模拟：ZCode 桌面应用仍按桌面更新器处理，不被当作应用内置 CLI', () => {
    expect(
      updateProblem('zcode', {
        ...syntheticIdentity('zcode'),
        source: 'desktop-app',
        appPath: '/模拟/ZCode.app',
      }) ?? '',
    ).not.toContain('随')
  })
  it('模拟：pnpm 全局安装查 npm 发布源，有新版本 → 需要手动更新，无更新计划', async () => {
    const f = fixture('codex')
    f.identities.set('codex', { ...syntheticIdentity('codex', '1.0.0'), source: 'pnpm' })
    const entry = row(await checked(f.service), 'codex')
    expect(entry).toMatchObject({
      group: 'manual',
      reason: 'UNSUPPORTED_MANAGER',
      currentVersion: '1.0.0',
      latestVersion: '1.2.3',
      latestCompatibleVersion: '1.2.3',
    })
    expect(entry.manual?.note).toContain('pnpm')
    expect(entry.planToken).toBeUndefined()
    expect(f.metadataFetch.mock.calls.some(([url]) => String(url).endsWith('/dist-tags'))).toBe(true)
    expect(f.metadataFetch.mock.calls.some(([url]) => String(url).includes('github'))).toBe(false)
  })
  it('模拟：bun 全局安装已是 npm 最新 → 已是最新', async () => {
    const f = fixture('codex')
    f.identities.set('codex', { ...syntheticIdentity('codex', '1.2.3'), source: 'bun' })
    const entry = row(await checked(f.service), 'codex')
    expect(entry).toMatchObject({ group: 'latest', currentVersion: '1.2.3', latestVersion: '1.2.3' })
    expect(entry.manual).toBeUndefined()
  })
  it('模拟：需要修复的安装归需要手动更新；pnpm/bun 有 npm 源才比较；其余归由原渠道管理', () => {
    expect(manualKind('pi', { ...syntheticIdentity('pi'), source: 'self-update', repairNeeded: true })).toBe(
      'repair',
    )
    expect(manualKind('codex', { ...syntheticIdentity('codex'), source: 'pnpm' })).toBe('compare')
    expect(manualKind('codex', { ...syntheticIdentity('codex'), source: 'bun' })).toBe('compare')
    expect(manualKind('grok', { ...syntheticIdentity('grok'), source: 'pnpm' })).toBe('channel')
    for (const source of ['winget', 'scoop', 'nix', 'unknown', 'desktop-app', 'plugin-runtime'] as const)
      expect(manualKind('codex', { ...syntheticIdentity('codex'), source })).toBe('channel')
  })
})

describe('0.9.3 旧缓存迁移', () => {
  it('模拟：没有已核实新版本的外部渠道与未识别行迁到由原渠道管理，修复行与有新版本的行不动', () => {
    const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'cli-update-migrate-')))
    roots.push(root)
    const cache = new CliManagementCache(root)
    const base = { installed: true, currentVersion: '0.171.0', checkedAt: 1 } as const
    cache.rememberEntry({
      ...base,
      cli: 'codex',
      group: 'manual',
      source: 'winget',
      reason: 'UNSUPPORTED_MANAGER',
    } as CliUpdateEntry)
    cache.rememberEntry({
      ...base,
      cli: 'grok',
      group: 'manual',
      source: 'unknown',
      reason: 'UNKNOWN_INSTALLATION',
    } as CliUpdateEntry)
    cache.rememberEntry({
      ...base,
      cli: 'workbuddy',
      group: 'manual',
      source: 'desktop-app',
      reason: 'NO_RELEASE_SOURCE',
      appVersion: '1.0.0',
    } as CliUpdateEntry)
    cache.rememberEntry({
      ...base,
      cli: 'omp',
      group: 'manual',
      source: 'pnpm',
      reason: 'UNSUPPORTED_MANAGER',
      latestVersion: '0.172.0',
      latestCompatibleVersion: '0.172.0',
    } as CliUpdateEntry)
    cache.rememberEntry({
      ...base,
      cli: 'pi',
      group: 'manual',
      source: 'self-update',
      reason: 'UNSUPPORTED_MANAGER',
    } as CliUpdateEntry)
    const groups = Object.fromEntries(new CliManagementCache(root).entries().map((e) => [e.cli, e.group]))
    expect(groups).toEqual({
      codex: 'channel',
      grok: 'channel',
      workbuddy: 'channel',
      omp: 'manual',
      pi: 'manual',
    })
  })
})
