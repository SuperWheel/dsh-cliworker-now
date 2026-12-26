import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyFile, readdir, statfs } from 'node:fs/promises'
import {
  appendFileSync,
  chmodSync,
  constants,
  createReadStream,
  createWriteStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  promises as fs,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  truncateSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  assertIsolatedCopy,
  createIsolatedWorkspace,
  insideTarget,
  ISOLATION_LIMITS,
  IsolationUnavailableError,
  UNLIMITED_MAX_ENTRIES,
  isolationRoot,
  mergeIsolatedWorkspace,
  removeIsolatedWorkspace,
  workspacePaths,
} from '../src/host/isolated-workspace.ts'
import { projectDirectory } from '../src/host/process.ts'

// Synthetic project trees only; no CLI or Git command is run.
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>()
  return { ...real, copyFile: vi.fn(real.copyFile), readdir: vi.fn(real.readdir), statfs: vi.fn(real.statfs) }
})
vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>()
  return {
    ...real,
    createReadStream: vi.fn(real.createReadStream),
    createWriteStream: vi.fn(real.createWriteStream),
  }
})

const cleanup: (() => void)[] = []
afterEach(() => {
  vi.resetAllMocks()
  for (const close of cleanup.splice(0).reverse()) close()
})
function fixture() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'cwn-isolated-')))
  cleanup.push(() => rmSync(top, { recursive: true, force: true }))
  const project = join(top, 'app')
  mkdirSync(join(project, 'src'), { recursive: true })
  writeFileSync(join(project, 'src', 'a.ts'), 'one\ntwo\nthree\nfour\nfive\n')
  writeFileSync(join(project, 'src', 'b.ts'), 'keep\n')
  writeFileSync(join(project, 'README.md'), '# app\n')
  writeFileSync(join(project, 'image.bin'), Buffer.from([0, 1, 2, 3]))
  mkdirSync(join(project, '.git'))
  writeFileSync(join(project, '.git', 'HEAD'), 'ref: refs/heads/main\n')
  mkdirSync(join(project, 'node_modules', 'pkg'), { recursive: true })
  writeFileSync(join(project, 'node_modules', 'pkg', 'index.js'), 'module.exports = 1\n')
  const root = isolationRoot(join(top, 'state'))
  return { top, project, root, workerId: randomUUID() }
}
async function create(context: ReturnType<typeof fixture>) {
  const result = await createIsolatedWorkspace(context)
  return { ...result, copy: result.path }
}
const posix = process.platform !== 'win32'

describe('isolated workspace copy', () => {
  it('copies the project privately, excluding .git and dependency directories', async () => {
    const context = fixture()
    const { copy } = await create(context)
    expect(copy).toBe(join(realpathSync(context.root), context.workerId, 'copy', 'app'))
    expect(readFileSync(join(copy, 'src', 'a.ts'), 'utf8')).toBe('one\ntwo\nthree\nfour\nfive\n')
    expect(readFileSync(join(copy, 'image.bin'))).toEqual(Buffer.from([0, 1, 2, 3]))
    expect(existsSync(join(copy, '.git'))).toBe(false)
    expect(existsSync(join(copy, 'node_modules'))).toBe(false)
    const paths = workspacePaths(realpathSync(context.root), context.workerId, context.project)
    expect(readFileSync(join(paths.base, 'src', 'a.ts'), 'utf8')).toBe('one\ntwo\nthree\nfour\nfive\n')
    // Binary content keeps only its hash; no baseline blob.
    expect(existsSync(join(paths.base, 'image.bin'))).toBe(false)
    if (posix) {
      expect(statSync(context.root).mode & 0o777).toBe(0o700)
      expect(statSync(paths.directory).mode & 0o777).toBe(0o700)
      expect(statSync(paths.manifest).mode & 0o777).toBe(0o600)
    }
  })

  it('accepts only the exact scheduler-owned copy and keeps the project check strict', async () => {
    const context = fixture()
    const { copy } = await create(context)
    expect(assertIsolatedCopy(context.root, context.workerId, context.project)).toBe(copy)
    expect(() => assertIsolatedCopy(context.root, randomUUID(), context.project)).toThrow('不存在')
    expect(() => assertIsolatedCopy(context.root, '../escape', context.project)).toThrow()
    if (posix) {
      // A planted link in place of the copy directory is rejected.
      const other = { ...context, workerId: randomUUID() }
      const paths = workspacePaths(realpathSync(context.root), other.workerId, context.project)
      mkdirSync(join(paths.directory, 'copy'), { recursive: true })
      symlinkSync(context.project, paths.copy)
      expect(() => assertIsolatedCopy(context.root, other.workerId, context.project)).toThrow('无效')
    }
    // projectDirectory() is unchanged; it still validates the user's project only.
    expect(projectDirectory(context.project)).toBe(context.project)
  })

  it('refuses over-limit projects before copying anything', async () => {
    const context = fixture()
    await expect(createIsolatedWorkspace({ ...context, limits: { maxEntries: 2 } })).rejects.toBeInstanceOf(
      IsolationUnavailableError,
    )
    await expect(createIsolatedWorkspace({ ...context, limits: { maxBytes: 3 } })).rejects.toThrow('总大小')
    expect(existsSync(join(context.root, context.workerId))).toBe(false)
  })

  it('removes a partial copy when cancelled', async () => {
    const context = fixture()
    const controller = new AbortController()
    controller.abort(new Error('synthetic stop'))
    await expect(createIsolatedWorkspace({ ...context, signal: controller.signal })).rejects.toThrow(
      'synthetic stop',
    )
    expect(existsSync(join(context.root, context.workerId))).toBe(false)
  })

  it.skipIf(!posix)('never follows links and skips links that leave the project', async () => {
    const context = fixture()
    const outside = join(context.top, 'secret')
    mkdirSync(outside)
    writeFileSync(join(outside, 'token'), 'do-not-copy')
    symlinkSync(outside, join(context.project, 'escape-dir'))
    symlinkSync('../../secret/token', join(context.project, 'src', 'escape-file'))
    symlinkSync('b.ts', join(context.project, 'src', 'alias.ts'))
    const { copy, skippedLinks } = await create(context)
    expect(skippedLinks).toBe(2)
    expect(existsSync(join(copy, 'escape-dir'))).toBe(false)
    expect(lstatSync(join(copy, 'src', 'escape-file'), { throwIfNoEntry: false })).toBeUndefined()
    expect(readlinkSync(join(copy, 'src', 'alias.ts'))).toBe('b.ts')
  })

  it('confirms removal', async () => {
    const context = fixture()
    await create(context)
    await removeIsolatedWorkspace(context.root, context.workerId)
    expect(existsSync(join(context.root, context.workerId))).toBe(false)
  })
})

// Scale the exported defaults down for these fixtures. Explicit per-call overrides still win.
function scaleLimits(limits: Partial<typeof ISOLATION_LIMITS>) {
  const saved = { ...ISOLATION_LIMITS }
  cleanup.push(() => Object.assign(ISOLATION_LIMITS, saved))
  Object.assign(ISOLATION_LIMITS, limits)
}
function freeMiB(mib: number) {
  vi.mocked(statfs).mockResolvedValue({ bavail: mib, bsize: 1024 ** 2 } as Awaited<ReturnType<typeof statfs>>)
}
const failure = (code: string) => Object.assign(new Error(code), { code })
function afterCopy(source: string, change: () => void) {
  vi.mocked(copyFile).mockImplementation(async (from, to, flags) => {
    await fs.copyFile(from, to, flags)
    if (from === source) change()
  })
}

describe('isolated copy limits and space', () => {
  it('lifts both default limits together but respects explicit bounds', async () => {
    const context = fixture()
    expect(ISOLATION_LIMITS).toMatchObject({ maxEntries: 20_000, maxBytes: 1024 ** 3 })
    expect(UNLIMITED_MAX_ENTRIES).toBe(300_000)
    scaleLimits({ maxEntries: 2, maxBytes: 3 })
    await expect(createIsolatedWorkspace(context)).rejects.toThrow('项目文件总大小超过隔离副本上限（0 MiB）')
    await expect(createIsolatedWorkspace({ ...context, limits: { maxBytes: 1024 } })).rejects.toThrow(
      '项目文件数超过隔离副本上限（2 个）',
    )
    expect(statfs).not.toHaveBeenCalled()
    const input = { ...context, unlimited: true }
    await expect(createIsolatedWorkspace({ ...input, limits: { maxEntries: 2 } })).rejects.toThrow('文件数')
    await expect(createIsolatedWorkspace({ ...input, limits: { maxBytes: 3 } })).rejects.toThrow('总大小')
    freeMiB(2048)
    const { path } = await createIsolatedWorkspace(input)
    expect(readFileSync(join(path, 'src/a.ts'), 'utf8')).toBe(
      readFileSync(join(context.project, 'src/a.ts'), 'utf8'),
    )
    expect(readdirSync(join(context.root, context.workerId)).sort()).toEqual([
      'base',
      'copy',
      'workspace.json',
    ])
  })

  it.each([true, false])('refuses insufficient space with clone support = %s', async (clone) => {
    const context = fixture()
    writeFileSync(join(context.project, 'data'), Buffer.alloc(1024 ** 2))
    vi.mocked(copyFile).mockImplementationOnce(async (from, to) => {
      if (!clone) throw failure('ENOTSUP')
      await fs.copyFile(from, to)
    })
    freeMiB(1023)
    await expect(createIsolatedWorkspace({ ...context, unlimited: true })).rejects.toMatchObject({
      name: 'IsolationUnavailableError',
      message: `磁盘剩余空间不足，无法创建隔离副本（需要约 ${clone ? 1024 : 1027} MiB，剩余 1023 MiB）`,
    })
    expect(readdirSync(context.root)).toEqual([])
  })

  it.each(['ENOSPC', 'EDQUOT'])('cleans partial copies on %s even if statfs failed', async (code) => {
    const context = fixture()
    vi.mocked(statfs).mockRejectedValue(failure('ENOSYS'))
    vi.mocked(copyFile).mockImplementation(async (from, to, flags) => {
      if (from === join(context.project, 'src/b.ts')) throw failure(code)
      await fs.copyFile(from, to, flags)
    })
    await expect(createIsolatedWorkspace({ ...context, unlimited: true })).rejects.toMatchObject({
      name: 'IsolationUnavailableError',
      message: '磁盘剩余空间不足，无法创建隔离副本',
    })
    expect(readdirSync(context.root)).toEqual([])
  })

  it.each([false, true])('rechecks growth during copying (unlimited = %s)', async (unlimited) => {
    const context = fixture()
    freeMiB(1025)
    afterCopy(join(context.project, 'src/b.ts'), () =>
      writeFileSync(join(context.project, 'data'), Buffer.alloc(1024 ** 2)),
    )
    if (unlimited) vi.mocked(copyFile).mockRejectedValueOnce(failure('ENOTSUP'))
    await expect(
      createIsolatedWorkspace({ ...context, unlimited, limits: unlimited ? undefined : { maxBytes: 1024 } }),
    ).rejects.toThrow(unlimited ? '磁盘剩余空间不足' : '项目文件总大小超过')
    expect(readdirSync(context.root)).toEqual([])
  })
})

describe('large files in a merge', () => {
  const size = 65 * 1024 ** 2
  it('writes back a file above the streaming threshold with its mode', async () => {
    const context = fixture()
    const { copy } = await create(context)
    const made = join(copy, 'large.bin')
    writeFileSync(made, 'head')
    truncateSync(made, size)
    if (posix) chmodSync(made, 0o755)
    expect(await mergeIsolatedWorkspace(context)).toMatchObject({ status: 'merged', written: ['large.bin'] })
    const written = join(context.project, 'large.bin')
    expect(statSync(written).size).toBe(size)
    if (posix) expect(statSync(written).mode & 0o777).toBe(0o755)
  })

  it('removes the unfinished file when the disk fills up while writing back', async () => {
    const context = fixture()
    const { copy } = await create(context)
    const made = join(copy, 'large.bin')
    writeFileSync(made, 'head')
    truncateSync(made, size)
    const before = readdirSync(context.project)
    vi.mocked(copyFile).mockImplementationOnce(async (_from, to) => {
      writeFileSync(to, 'partial')
      throw failure('ENOSPC')
    })
    await expect(mergeIsolatedWorkspace(context)).rejects.toThrow()
    expect(readdirSync(context.project)).toEqual(before)
    expect(existsSync(made)).toBe(true)
  })

  it('keeps the project file when the copy changes while it is being staged', async () => {
    const context = fixture()
    const project = join(context.project, 'large.bin')
    writeFileSync(project, 'original')
    const { copy } = await create(context)
    const made = join(copy, 'large.bin')
    truncateSync(made, size)
    // No clone support, and a background process truncates the file before it is streamed.
    vi.mocked(copyFile).mockImplementationOnce(async () => {
      truncateSync(made, 1024)
      throw failure('ENOTSUP')
    })
    await expect(mergeIsolatedWorkspace(context)).rejects.toThrow('请重新合并')
    expect(readFileSync(project, 'utf8')).toBe('original')
    expect(readdirSync(context.project).filter((name) => name.includes('cwn-merge'))).toEqual([])
  })

  it('does not lose content appended to a large file during the merge', async () => {
    const context = fixture()
    const { copy } = await create(context)
    const made = join(copy, 'large.bin')
    writeFileSync(made, 'head')
    truncateSync(made, size)
    vi.mocked(copyFile).mockImplementationOnce(async () => {
      appendFileSync(made, 'late result')
      throw failure('ENOTSUP')
    })
    await expect(mergeIsolatedWorkspace(context)).rejects.toThrow('请重新合并')
    expect(existsSync(join(context.project, 'large.bin'))).toBe(false)
    expect(await mergeIsolatedWorkspace(context)).toMatchObject({ status: 'merged', written: ['large.bin'] })
    expect(statSync(join(context.project, 'large.bin')).size).toBe(size + 'late result'.length)
  })

  it('finishes writing back once the project has started to change', async () => {
    const context = fixture()
    const { copy } = await create(context)
    unlinkSync(join(copy, 'README.md'))
    writeFileSync(join(copy, 'src/a.ts'), 'edited')
    const stop = new AbortController()
    const timer = setInterval(() => {
      if (!existsSync(join(context.project, 'README.md'))) stop.abort(new Error('stopped'))
    }, 0)
    const result = await mergeIsolatedWorkspace({ ...context, signal: stop.signal }).finally(() =>
      clearInterval(timer),
    )
    expect(result).toMatchObject({ status: 'merged', deleted: ['README.md'], written: ['src/a.ts'] })
    expect(readFileSync(join(context.project, 'src/a.ts'), 'utf8')).toBe('edited')
  })
})

describe('copy verification under concurrent writes', () => {
  it('converges after several updates, removing children before replacing parents', async () => {
    const context = fixture()
    const { project } = context
    const file = join(project, 'README.md')
    const src = join(project, 'src')
    const image = join(project, 'image.bin')
    const keep = join(project, 'stable')
    writeFileSync(keep, 'untouched')
    mkdirSync(join(project, 'gone'))
    writeFileSync(join(project, 'gone/child'), 'gone')
    let changes = 0
    afterCopy(file, () => {
      if (++changes === 1) {
        rmSync(src, { recursive: true })
        writeFileSync(src, 'now a file')
        unlinkSync(image)
        mkdirSync(image)
        writeFileSync(join(image, 'child'), 'now a directory')
      }
      if (changes === 2) rmSync(join(project, 'gone'), { recursive: true })
      if (changes <= 4) appendFileSync(file, 'changed\n')
    })
    const { copy } = await create(context)
    expect(readFileSync(join(copy, 'README.md'), 'utf8')).toBe('# app\n' + 'changed\n'.repeat(4))
    expect(readFileSync(join(copy, 'src'), 'utf8')).toBe('now a file')
    expect(readFileSync(join(copy, 'image.bin/child'), 'utf8')).toBe('now a directory')
    expect(existsSync(join(copy, 'gone'))).toBe(false)
    expect(vi.mocked(copyFile).mock.calls.filter(([from]) => from === keep)).toHaveLength(1)
    const { base } = workspacePaths(context.root, context.workerId, project)
    expect(readFileSync(join(base, 'README.md'), 'utf8')).toBe(readFileSync(file, 'utf8'))
    expect(await mergeIsolatedWorkspace(context)).toMatchObject({
      status: 'merged',
      written: [],
      deleted: [],
    })
  })

  it.skipIf(!posix)('reconciles links, skipped paths and mode changes without traversing links', async () => {
    const context = fixture()
    const { project } = context
    const src = join(project, 'src')
    const alias = join(project, 'alias')
    const skip = join(project, 'skip')
    const target = join(project, 'target')
    const file = join(project, 'README.md')
    symlinkSync('src', alias)
    symlinkSync('../outside', skip)
    symlinkSync('src', target)
    chmodSync(file, 0o644)
    let round = 0
    afterCopy(file, () => {
      if (round++ !== 0) return
      rmSync(src, { recursive: true })
      symlinkSync('alias', src)
      unlinkSync(alias)
      mkdirSync(alias)
      writeFileSync(join(alias, 'a.ts'), 'new child')
      unlinkSync(skip)
      symlinkSync('README.md', skip)
      unlinkSync(target)
      symlinkSync('../outside', target)
      chmodSync(file, 0o755)
    })
    const { copy, skippedLinks } = await create(context)
    expect(skippedLinks).toBe(1)
    expect(readlinkSync(join(copy, 'src'))).toBe('alias')
    expect(readlinkSync(join(copy, 'skip'))).toBe('README.md')
    expect(readFileSync(join(copy, 'alias/a.ts'), 'utf8')).toBe('new child')
    expect(lstatSync(join(copy, 'target'), { throwIfNoEntry: false })).toBeUndefined()
    expect(statSync(join(copy, 'README.md')).mode & 0o777).toBe(0o755)
    const { manifest } = workspacePaths(context.root, context.workerId, project)
    expect(JSON.parse(readFileSync(manifest, 'utf8')).skippedLinks).toEqual(['target'])
  })

  it.skipIf(!posix)('copies again from a directory that was swapped out and restored', async () => {
    const context = fixture()
    const src = join(context.project, 'src')
    const wrong = join(context.project, '..', `wrong-${randomUUID()}`)
    mkdirSync(wrong)
    cleanup.push(() => rmSync(wrong, { recursive: true, force: true }))
    const file = join(src, 'a.ts')
    const right = readFileSync(file, 'utf8')
    writeFileSync(join(wrong, 'a.ts'), 'x'.repeat(right.length))
    let swapped = false
    vi.mocked(copyFile).mockImplementation(async (from, to, flags) => {
      if (from !== file || swapped) return fs.copyFile(from, to, flags)
      swapped = true
      renameSync(src, `${wrong}-away`)
      symlinkSync(wrong, src)
      await fs.copyFile(from, to, flags)
      unlinkSync(src)
      renameSync(`${wrong}-away`, src)
    })
    const { copy } = await create(context)
    expect(swapped).toBe(true)
    expect(readFileSync(join(copy, 'src/a.ts'), 'utf8')).toBe(right)
  })

  it('stops streaming a growing file at its scanned size and copies the rest next round', async () => {
    const context = fixture()
    const log = join(context.project, 'train.log')
    writeFileSync(log, 'start')
    truncateSync(log, 65 * 1024 ** 2)
    let streams = 0
    vi.mocked(copyFile).mockImplementation(async (from, to, flags) => {
      if (from !== log) return fs.copyFile(from, to, flags)
      if (++streams === 1) appendFileSync(log, 'later')
      throw failure('ENOTSUP')
    })
    const { copy } = await create({ ...context, unlimited: true })
    expect(streams).toBe(2)
    expect(statSync(join(copy, 'train.log')).size).toBe(65 * 1024 ** 2 + 5)
  })

  it.each(['ENOENT', 'ENOTDIR', 'EISDIR'])(
    'repairs a transient %s even when both scans match',
    async (code) => {
      const context = fixture()
      vi.mocked(copyFile).mockRejectedValueOnce(failure(code))
      const { copy } = await create(context)
      expect(readFileSync(join(copy, 'README.md'), 'utf8')).toBe('# app\n')
    },
  )

  it('requires consecutive complete scans after a directory disappears mid-walk', async () => {
    const context = fixture()
    const src = join(context.project, 'src')
    let scans = 0
    vi.mocked(readdir).mockImplementation(async (path, options) => {
      if (path === src && ++scans === 2) throw failure('ENOENT')
      return fs.readdir(path, options)
    })
    const { copy } = await create(context)
    expect(scans).toBe(4)
    expect(readFileSync(join(copy, 'src/b.ts'), 'utf8')).toBe('keep\n')
  })

  it('keeps the verified copy and baseline when the project changes during baseline creation', async () => {
    const context = fixture()
    const paths = workspacePaths(context.root, context.workerId, context.project)
    afterCopy(join(paths.copy, 'README.md'), () => writeFileSync(join(context.project, 'src/b.ts'), 'later'))
    const { copy } = await create(context)
    expect(readFileSync(join(context.project, 'src/b.ts'), 'utf8')).toBe('later')
    expect(readFileSync(join(copy, 'src/b.ts'), 'utf8')).toBe('keep\n')
    expect(readFileSync(join(paths.base, 'src/b.ts'), 'utf8')).toBe('keep\n')
  })

  it('refuses and cleans a source still changing on verification five', async () => {
    const context = fixture()
    const file = join(context.project, 'README.md')
    afterCopy(file, () => appendFileSync(file, 'updated\n'))
    await expect(create(context)).rejects.toThrow('创建隔离副本期间主目录发生变化')
    expect(readFileSync(file, 'utf8')).toBe('# app\n' + 'updated\n'.repeat(5))
    expect(readdirSync(context.root)).toEqual([])
  })

  it.each(['copy', 'hash'])('interrupts a large %s and returns the original abort reason', async (stage) => {
    const context = fixture()
    const file = join(context.project, 'large')
    const size = 65 * 1024 ** 2
    writeFileSync(file, '')
    truncateSync(file, size)
    const controller = new AbortController()
    const reason = new Error('synthetic stream stop')
    vi.mocked(copyFile).mockImplementation(async (from, to, flags) => {
      if (from !== file || !(flags! & constants.COPYFILE_FICLONE_FORCE)) return fs.copyFile(from, to, flags)
      if (stage === 'copy') throw failure('ENOTSUP')
      // Simulate a successful clone without allocating the sparse file's contents.
      writeFileSync(to, '')
      truncateSync(to, size)
    })
    let bytes = 0
    const stop = (chunk: Buffer | string) => {
      bytes += chunk.length
      controller.abort(reason)
    }
    const real = await vi.importActual<typeof import('node:fs')>('node:fs')
    if (stage === 'copy') {
      vi.mocked(createWriteStream).mockImplementationOnce((...args) => {
        const stream = real.createWriteStream(...args)
        stream.once('pipe', (source) => source.on('data', stop))
        return stream
      })
    } else {
      vi.mocked(createReadStream).mockImplementationOnce((...args) =>
        real.createReadStream(...args).on('data', stop),
      )
    }
    await expect(createIsolatedWorkspace({ ...context, signal: controller.signal })).rejects.toBe(reason)
    expect(bytes).toBeGreaterThan(0)
    expect(bytes).toBeLessThan(size)
    expect(readdirSync(context.root)).toEqual([])
  })
})

describe('three-way merge back into the project', () => {
  it('allows the original manifest plus bounded new files during merge', async () => {
    const context = fixture()
    scaleLimits({ maxScanEntries: 1 })
    const { copy } = await create(context)
    writeFileSync(join(copy, 'result'), 'created')
    expect(await mergeIsolatedWorkspace(context)).toMatchObject({ status: 'merged', written: ['result'] })
    expect(readFileSync(join(context.project, 'result'), 'utf8')).toBe('created')
    writeFileSync(join(copy, 'extra'), '1')
    writeFileSync(join(copy, 'more'), '2')
    await expect(mergeIsolatedWorkspace(context)).rejects.toThrow('副本中的文件过多，无法合并')
  })

  it('merges the requested file without creating a MiMo runtime directory for its lock', async () => {
    const context = fixture()
    const { copy } = await create(context)
    mkdirSync(join(copy, '.mimocode'))
    writeFileSync(join(copy, '.mimocode', '.cron-lock'), 'worker')
    mkdirSync(join(copy, 'rc030'))
    writeFileSync(join(copy, 'rc030', 'result.txt'), 'done')
    expect(await mergeIsolatedWorkspace(context)).toEqual({
      status: 'merged',
      written: ['rc030/result.txt'],
      deleted: [],
      kept: [],
    })
    expect(readFileSync(join(context.project, 'rc030', 'result.txt'), 'utf8')).toBe('done')
    expect(existsSync(join(context.project, '.mimocode'))).toBe(false)
  })

  it('preserves a pre-existing project lock when only the copy refreshes it', async () => {
    const context = fixture()
    const lock = '.mimocode/.cron-lock'
    mkdirSync(join(context.project, '.mimocode'))
    writeFileSync(join(context.project, lock), 'original')
    const { copy } = await create(context)
    writeFileSync(join(copy, lock), 'worker')
    writeFileSync(join(copy, 'src', 'result.txt'), 'done')
    expect(await mergeIsolatedWorkspace(context)).toMatchObject({
      status: 'merged',
      written: ['src/result.txt'],
      deleted: [],
    })
    expect(readFileSync(join(context.project, lock), 'utf8')).toBe('original')
  })

  it('isolates MiMo locks at any depth while keeping project settings, skills and unrelated names', async () => {
    const context = fixture()
    const dir = 'src/.mimocode'
    const lock = join(dir, '.cron-lock')
    const config = join(dir, 'mimocode.jsonc')
    const skill = join(dir, 'skills', 'example', 'SKILL.md')
    mkdirSync(join(context.project, dir, 'skills', 'example'), { recursive: true })
    writeFileSync(join(context.project, lock), 'original')
    writeFileSync(join(context.project, config), '{}')
    writeFileSync(join(context.project, skill), 'project skill')
    writeFileSync(join(context.project, 'src', '.cron-lock'), 'ordinary')
    const { copy } = await create(context)
    expect(existsSync(join(copy, lock))).toBe(false)
    expect(readFileSync(join(copy, config), 'utf8')).toBe('{}')
    expect(readFileSync(join(copy, skill), 'utf8')).toBe('project skill')
    expect(readFileSync(join(copy, 'src', '.cron-lock'), 'utf8')).toBe('ordinary')
    writeFileSync(join(copy, lock), 'worker')
    writeFileSync(join(context.project, lock), 'active')
    writeFileSync(join(copy, config), '// updated\n{}')
    writeFileSync(join(copy, 'src', '.cron-lock'), 'updated')
    expect(await mergeIsolatedWorkspace(context)).toMatchObject({
      status: 'merged',
      written: ['src/.cron-lock', 'src/.mimocode/mimocode.jsonc'],
    })
    expect(readFileSync(join(context.project, lock), 'utf8')).toBe('active')
    expect(readFileSync(join(context.project, config), 'utf8')).toBe('// updated\n{}')
  })

  it('never deletes a project lock present in an older isolated workspace baseline', async () => {
    const context = fixture()
    const lock = '.mimocode/.cron-lock'
    mkdirSync(join(context.project, '.mimocode'))
    // Model a pre-upgrade manifest by moving a normal file entry to the old lock path.
    writeFileSync(join(context.project, 'old-lock'), 'original')
    const { copy } = await create(context)
    const { manifest } = workspacePaths(context.root, context.workerId, context.project)
    const baseline = JSON.parse(readFileSync(manifest, 'utf8'))
    baseline.entries[lock] = baseline.entries['old-lock']
    writeFileSync(manifest, JSON.stringify(baseline))
    writeFileSync(join(context.project, lock), 'original')
    writeFileSync(join(copy, 'README.md'), 'updated')
    expect(await mergeIsolatedWorkspace(context)).toMatchObject({
      status: 'merged',
      written: ['README.md'],
      deleted: [],
    })
    expect(readFileSync(join(context.project, lock), 'utf8')).toBe('original')
  })

  it('writes one-sided additions, edits and deletions as plain working-tree changes', async () => {
    const context = fixture()
    const { copy } = await create(context)
    writeFileSync(join(copy, 'src', 'a.ts'), 'one\ntwo\nTHREE\nfour\nfive\n')
    writeFileSync(join(copy, 'src', 'new.ts'), 'created\n')
    mkdirSync(join(copy, 'docs', 'deep'), { recursive: true })
    writeFileSync(join(copy, 'docs', 'deep', 'guide.md'), 'guide\n')
    mkdirSync(join(copy, 'empty'))
    unlinkSync(join(copy, 'src', 'b.ts'))
    // Dependency output in the copy is never merged.
    mkdirSync(join(copy, 'node_modules', 'left-pad'), { recursive: true })
    writeFileSync(join(copy, 'node_modules', 'left-pad', 'index.js'), 'x\n')
    const result = await mergeIsolatedWorkspace(context)
    expect(result).toEqual({
      status: 'merged',
      written: ['docs/deep/guide.md', 'src/a.ts', 'src/new.ts'],
      deleted: ['src/b.ts'],
      kept: [],
    })
    expect(readFileSync(join(context.project, 'src', 'a.ts'), 'utf8')).toBe('one\ntwo\nTHREE\nfour\nfive\n')
    expect(readFileSync(join(context.project, 'docs', 'deep', 'guide.md'), 'utf8')).toBe('guide\n')
    expect(existsSync(join(context.project, 'empty'))).toBe(true)
    expect(existsSync(join(context.project, 'src', 'b.ts'))).toBe(false)
    expect(readdirSync(join(context.project, 'node_modules'))).toEqual(['pkg'])
    // The project's own Git metadata is untouched; nothing is committed.
    expect(readdirSync(join(context.project, '.git'))).toEqual(['HEAD'])
    expect(readdirSync(join(context.project, 'src')).some((name) => name.includes('cwn-merge'))).toBe(false)
  })

  it('combines non-overlapping edits made on both sides', async () => {
    const context = fixture()
    const { copy } = await create(context)
    writeFileSync(join(copy, 'src', 'a.ts'), 'one\ntwo\nthree\nfour\nFIVE\n')
    writeFileSync(join(context.project, 'src', 'a.ts'), 'ONE\ntwo\nthree\nfour\nfive\n')
    expect((await mergeIsolatedWorkspace(context)).status).toBe('merged')
    expect(readFileSync(join(context.project, 'src', 'a.ts'), 'utf8')).toBe('ONE\ntwo\nthree\nfour\nFIVE\n')
  })

  it('writes nothing when any path conflicts and lists every conflict', async () => {
    const context = fixture()
    const { copy } = await create(context)
    writeFileSync(join(copy, 'src', 'a.ts'), 'one\nCOPY\nthree\nfour\nfive\n')
    writeFileSync(join(context.project, 'src', 'a.ts'), 'one\nMAIN\nthree\nfour\nfive\n')
    writeFileSync(join(copy, 'image.bin'), Buffer.from([9, 9]))
    writeFileSync(join(context.project, 'image.bin'), Buffer.from([8, 8]))
    writeFileSync(join(copy, 'clean.txt'), 'would be added\n')
    unlinkSync(join(copy, 'README.md'))
    writeFileSync(join(context.project, 'README.md'), '# changed in main\n')
    writeFileSync(join(copy, 'both-new.txt'), 'copy\n')
    writeFileSync(join(context.project, 'both-new.txt'), 'main\n')
    const result = await mergeIsolatedWorkspace(context)
    expect(result.status).toBe('conflict')
    if (result.status !== 'conflict') return
    expect(result.copy).toBe(copy)
    expect(result.conflicts.map((item) => item.path)).toEqual([
      'README.md',
      'both-new.txt',
      'image.bin',
      'src/a.ts',
    ])
    // Main is unchanged and has no conflict markers or staged files.
    expect(existsSync(join(context.project, 'clean.txt'))).toBe(false)
    expect(readFileSync(join(context.project, 'src', 'a.ts'), 'utf8')).toBe('one\nMAIN\nthree\nfour\nfive\n')
    expect(readFileSync(join(copy, 'src', 'a.ts'), 'utf8')).toBe('one\nCOPY\nthree\nfour\nfive\n')
  })

  it('writes content the main agent integrated from both sides, with the versions it needs to read', async () => {
    const context = fixture()
    const { copy } = await create(context)
    writeFileSync(join(copy, 'src', 'a.ts'), 'one\nCOPY\nthree\nfour\nfive\n')
    writeFileSync(join(context.project, 'src', 'a.ts'), 'one\nMAIN\nthree\nfour\nfive\n')
    const first = await mergeIsolatedWorkspace(context)
    expect(first.status).toBe('conflict')
    if (first.status !== 'conflict') return
    const versions = first.conflicts[0]!.versions!
    expect(readFileSync(versions.base!, 'utf8')).toBe('one\ntwo\nthree\nfour\nfive\n')
    expect(readFileSync(versions.project!, 'utf8')).toBe('one\nMAIN\nthree\nfour\nfive\n')
    expect(readFileSync(versions.copy!, 'utf8')).toBe('one\nCOPY\nthree\nfour\nfive\n')
    const merged = 'one\nMAIN and COPY\nthree\nfour\nfive\n'
    expect(
      await mergeIsolatedWorkspace({ ...context, resolutions: { 'src/a.ts': { content: merged } } }),
    ).toEqual({
      status: 'merged',
      written: ['src/a.ts'],
      deleted: [],
      kept: [],
    })
    expect(readFileSync(join(context.project, 'src', 'a.ts'), 'utf8')).toBe(merged)
  })

  it('applies the decision for each overlapping file and writes nothing while one is undecided', async () => {
    const context = fixture()
    const { copy } = await create(context)
    writeFileSync(join(copy, 'src', 'a.ts'), 'one\nCOPY\nthree\nfour\nfive\n')
    writeFileSync(join(context.project, 'src', 'a.ts'), 'one\nMAIN\nthree\nfour\nfive\n')
    unlinkSync(join(copy, 'README.md'))
    writeFileSync(join(context.project, 'README.md'), '# changed in main\n')
    writeFileSync(join(copy, 'clean.txt'), 'added\n')
    const first = await mergeIsolatedWorkspace(context)
    expect(first).toMatchObject({
      status: 'conflict',
      conflicts: [
        { path: 'README.md', choices: ['project', 'copy', 'content'] },
        { path: 'src/a.ts', choices: ['project', 'copy', 'content'] },
      ],
    })
    // One decision is not enough: the project stays untouched.
    const partial = await mergeIsolatedWorkspace({ ...context, resolutions: { 'src/a.ts': 'copy' } })
    expect(partial).toMatchObject({ status: 'conflict', conflicts: [{ path: 'README.md' }] })
    expect(existsSync(join(context.project, 'clean.txt'))).toBe(false)
    expect(readFileSync(join(context.project, 'src', 'a.ts'), 'utf8')).toBe('one\nMAIN\nthree\nfour\nfive\n')
    const result = await mergeIsolatedWorkspace({
      ...context,
      resolutions: { 'src/a.ts': 'copy', 'README.md': 'project' },
    })
    expect(result).toEqual({
      status: 'merged',
      written: ['clean.txt', 'src/a.ts'],
      deleted: [],
      kept: ['README.md'],
    })
    expect(readFileSync(join(context.project, 'src', 'a.ts'), 'utf8')).toBe('one\nCOPY\nthree\nfour\nfive\n')
    expect(readFileSync(join(context.project, 'README.md'), 'utf8')).toBe('# changed in main\n')
  })

  it('takes the copy deletion when the user chooses the copy version', async () => {
    const context = fixture()
    const { copy } = await create(context)
    unlinkSync(join(copy, 'README.md'))
    writeFileSync(join(context.project, 'README.md'), '# changed in main\n')
    expect(await mergeIsolatedWorkspace({ ...context, resolutions: { 'README.md': 'copy' } })).toEqual({
      status: 'merged',
      written: [],
      deleted: ['README.md'],
      kept: [],
    })
    expect(existsSync(join(context.project, 'README.md'))).toBe(false)
  })

  it('never takes the copy for a structural conflict, only keeps the project version', async () => {
    const context = fixture()
    const { copy } = await create(context)
    unlinkSync(join(copy, 'README.md'))
    mkdirSync(join(copy, 'README.md'))
    expect(await mergeIsolatedWorkspace(context)).toMatchObject({
      status: 'conflict',
      conflicts: [{ path: 'README.md', choices: ['project'] }],
    })
    expect(await mergeIsolatedWorkspace({ ...context, resolutions: { 'README.md': 'copy' } })).toMatchObject({
      status: 'conflict',
    })
    expect(await mergeIsolatedWorkspace({ ...context, resolutions: { 'README.md': 'project' } })).toEqual({
      status: 'merged',
      written: [],
      deleted: [],
      kept: ['README.md'],
    })
    expect(readFileSync(join(context.project, 'README.md'), 'utf8')).toBe('# app\n')
  })

  it('skips identical results and is safe to merge again after a partial write-back', async () => {
    const context = fixture()
    const { copy } = await create(context)
    writeFileSync(join(copy, 'src', 'a.ts'), 'same\n')
    writeFileSync(join(context.project, 'src', 'a.ts'), 'same\n')
    writeFileSync(join(copy, 'README.md'), '# merged\n')
    expect(await mergeIsolatedWorkspace(context)).toMatchObject({ status: 'merged', written: ['README.md'] })
    expect(await mergeIsolatedWorkspace(context)).toEqual({
      status: 'merged',
      written: [],
      deleted: [],
      kept: [],
    })
  })

  it('treats a case-only rename as a conflict', async () => {
    const context = fixture()
    const { copy } = await create(context)
    const content = readFileSync(join(copy, 'README.md'))
    unlinkSync(join(copy, 'README.md'))
    writeFileSync(join(copy, 'readme.md'), content)
    const result = await mergeIsolatedWorkspace(context)
    expect(result.status).toBe('conflict')
    expect(readFileSync(join(context.project, 'README.md'), 'utf8')).toBe('# app\n')
  })

  it.skipIf(!posix)('applies an executable-bit change made only in the copy', async () => {
    const context = fixture()
    const { copy } = await create(context)
    chmodSync(join(copy, 'src', 'b.ts'), 0o755)
    expect((await mergeIsolatedWorkspace(context)).status).toBe('merged')
    expect(statSync(join(context.project, 'src', 'b.ts')).mode & 0o111).not.toBe(0)
  })

  it.skipIf(!posix)('refuses links that leave the project and paths routed through links', async () => {
    const context = fixture()
    const { copy } = await create(context)
    symlinkSync('/etc/hosts', join(copy, 'hosts'))
    let result = await mergeIsolatedWorkspace(context)
    expect(result).toMatchObject({ status: 'conflict', conflicts: [{ path: 'hosts' }] })
    unlinkSync(join(copy, 'hosts'))
    // Main replaced a directory with a link to elsewhere; writing through it must not happen.
    const outside = join(context.top, 'outside')
    mkdirSync(outside)
    writeFileSync(join(copy, 'src', 'c.ts'), 'new\n')
    rmSync(join(context.project, 'src'), { recursive: true })
    symlinkSync(outside, join(context.project, 'src'))
    result = await mergeIsolatedWorkspace(context)
    expect(result.status).toBe('conflict')
    expect(readdirSync(outside)).toEqual([])
  })

  it('reports a type change as a conflict', async () => {
    const context = fixture()
    const { copy } = await create(context)
    unlinkSync(join(copy, 'README.md'))
    mkdirSync(join(copy, 'README.md'))
    expect((await mergeIsolatedWorkspace(context)).status).toBe('conflict')
    expect(readFileSync(join(context.project, 'README.md'), 'utf8')).toBe('# app\n')
  })
})

it('classifies link targets with POSIX and Windows separators without touching the filesystem', () => {
  // Windows forms are checked as strings only; not verified on a Windows machine.
  expect(insideTarget('src/alias.ts', 'b.ts')).toBe('src/b.ts')
  expect(insideTarget('src/alias.ts', '..\\README.md')).toBe('README.md')
  expect(insideTarget('src/alias.ts', '..\\..\\secret')).toBeUndefined()
  expect(insideTarget('a', 'C:\\Users\\x')).toBeUndefined()
  expect(insideTarget('a', 'c:/Users/x')).toBeUndefined()
  expect(insideTarget('a', '/etc/hosts')).toBeUndefined()
  expect(insideTarget('a/b/c', '../../../x')).toBeUndefined()
})
