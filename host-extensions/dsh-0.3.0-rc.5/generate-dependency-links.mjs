// Record package-local links installed by the official workspace lock. Never replace pnpm's links.
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex')
const read = file => JSON.parse(readFileSync(file, 'utf8'))
export function inventory(source) {
  const dependencies = []
  const roots = ['', ...['session', 'conversation', 'subagent', 'chat'].map(id => 'packages/client/ui-' + id)]
  for (const owner of roots) {
    const pkg = read(join(source, owner, 'package.json'))
    const names = owner
      ? Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).sort()
      : ['@types/react', '@types/react-dom', 'lightningcss', 'tsdown', 'tsx', 'typescript']
    for (const name of names) {
      const file = realpathSync(join(source, owner, 'node_modules', name, 'package.json'))
      const local = relative(source, file).split(sep).join('/')
      const actual = read(file)
      if (!/^(packages|vendor|node_modules\/\.pnpm)\//.test(local) || actual.name !== name)
        throw Error('Unexpected dependency identity or path: ' + name)
      dependencies.push({ owner, name, version: actual.version, packageJsonSha256: sha(file) })
    }
  }
  return { schema: 2, lockSha256: sha(join(source, 'pnpm-lock.yaml')), dependencies }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const source = realpathSync(process.argv[2] ?? '.cache/dsh-host-source-030rc5')
  writeFileSync(new URL('./dependency-links.json', import.meta.url), JSON.stringify(inventory(source), null, 2) + '\n')
}
