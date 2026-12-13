// DSH 0.3.0 owns the project references, Typert generation and /client mappings.
import { readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { inventory } from './generate-dependency-links.mjs'

export function prepare(source = '.cache/dsh-host-source-030rc1') {
  source = realpathSync(source)
  const expected = JSON.parse(readFileSync(new URL('./dependency-links.json', import.meta.url)))
  if (JSON.stringify(inventory(source)) !== JSON.stringify(expected)) throw Error('Frozen DSH dependency inventory mismatch')
  const ts = createRequire(join(source, 'package.json'))('typescript')
  const paths = ts.readConfigFile(join(source, 'tsconfig.base.json'), ts.sys.readFile).config.compilerOptions.paths
  for (const short of ['ui-slots', 'ui-primitives']) {
    const name = '@deepseek-ai/dsh-client-' + short + '/client'
    if (paths[name]?.[0] !== './packages/client/' + short + '/src/client/index.ts') throw Error('Unexpected type entry: ' + name)
  }
  return source
}
