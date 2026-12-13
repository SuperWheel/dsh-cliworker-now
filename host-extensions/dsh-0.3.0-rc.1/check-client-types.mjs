import { execFileSync } from 'node:child_process'
import { prepare } from './prepare-client-types.mjs'
const cwd = prepare(process.argv[2])
execFileSync('corepack', ['pnpm', 'run', 'typecheck'], { cwd, stdio: 'inherit' })
