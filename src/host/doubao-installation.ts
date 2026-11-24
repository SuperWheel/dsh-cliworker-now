import { accessSync, constants, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative } from 'node:path'
import { resolveNativeEntry } from './native-launch.mjs'

export const DOUBAO_PACKAGE = '@bytedance/doubao-cli'
export const DOUBAO_MINIMUM = '2.37.2'
export const doubaoEnvironment = () => ({ DOUBAO_CLI_NO_UPDATE_CHECK: '1' })
export const DOUBAO_NOT_FOUND = '豆包 CLI 未找到，请安装官方版本或配置 doubaoExecutable'
export const DOUBAO_WRONG_ENTRY = '不是官方豆包 CLI，请检查 doubaoExecutable'
export const DOUBAO_OLD_VERSION = `豆包 CLI 版本过旧，请更新到 ${DOUBAO_MINIMUM} 或以上`

export class DoubaoInstallationError extends Error {
  constructor(
    message: string,
    readonly installed: boolean,
    readonly reason?: 'not-installed',
  ) {
    super(message)
    this.name = 'DoubaoInstallationError'
  }
}

export function doubaoAppRoot(env = process.env, home = homedir(), platform = process.platform): string {
  const parent =
    platform === 'darwin'
      ? join(home, 'Library', 'Application Support')
      : platform === 'win32'
        ? env.LOCALAPPDATA || join(home, 'AppData', 'Local')
        : env.XDG_DATA_HOME || join(env.HOME || home, '.local', 'share')
  if (!isAbsolute(parent)) throw new DoubaoInstallationError(DOUBAO_WRONG_ENTRY, false)
  return join(parent, 'doubao_cli', 'app')
}

export function doubaoCurrentEntry(appRoot = doubaoAppRoot(), platform = process.platform): string {
  return join(appRoot, 'current', platform === 'win32' ? 'doubao.exe' : 'doubao')
}

export function parseDoubaoVersion(stdout: string): string | undefined {
  const match = /^doubao (\d+\.\d+\.\d+)(?:\r?\n)?$/.exec(stdout)
  return match?.[0] === stdout ? match[1] : undefined
}

export function supportedDoubaoVersion(version: string): boolean {
  const [major, minor, patch] = version.split('.').map(Number)
  const [minMajor, minMinor, minPatch] = DOUBAO_MINIMUM.split('.').map(Number)
  return (
    major! > minMajor! ||
    (major === minMajor && (minor! > minMinor! || (minor === minMinor && patch! >= minPatch!)))
  )
}

function packageManifest(root: string): { name?: string; version?: string } | undefined {
  const path = join(root, 'package.json')
  try {
    const info = statSync(path)
    if (!info.isFile() || info.size > 128 * 1024) return
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) return
    throw new DoubaoInstallationError(DOUBAO_WRONG_ENTRY, false)
  }
}

export function inspectDoubaoEntry(path: string, appRoot = doubaoAppRoot(), platform = process.platform) {
  const target = realpathSync(resolveNativeEntry(path, platform))
  const info = statSync(target)
  if (!info.isFile()) throw new DoubaoInstallationError(DOUBAO_WRONG_ENTRY, false)
  // Inspect package metadata only. Scripts in another package never reach --version.
  let launcher: { target: string; root: string; version?: string } | undefined
  for (let root = dirname(target), depth = 0; depth < 7; root = dirname(root), depth++) {
    const pkg = packageManifest(root)
    if (!pkg) continue
    const entry = relative(root, target).replace(/\\/g, '/')
    if (pkg.name === DOUBAO_PACKAGE && entry === 'scripts/run.cjs')
      launcher = { target, root, version: typeof pkg.version === 'string' ? pkg.version : undefined }
    else if (pkg.name === 'doubao-cli' || /(?:^|[\\/])node_modules(?:[\\/]|$)/.test(root))
      throw new DoubaoInstallationError(DOUBAO_WRONG_ENTRY, false, 'not-installed')
    break
  }
  if (!launcher && /\.[cm]?js$/i.test(target))
    throw new DoubaoInstallationError(DOUBAO_WRONG_ENTRY, false, 'not-installed')
  const current = doubaoCurrentEntry(appRoot, platform)
  const executable = launcher ? current : /\.(?:cmd|bat)$/i.test(path) ? target : path
  try {
    if (launcher && !lstatSync(dirname(current)).isDirectory()) throw new Error()
    if (!statSync(executable).isFile()) throw new Error()
    accessSync(executable, platform === 'win32' ? constants.R_OK : constants.R_OK | constants.X_OK)
  } catch {
    throw new DoubaoInstallationError(DOUBAO_NOT_FOUND, false, 'not-installed')
  }
  return { executable, launcher, appRoot }
}
