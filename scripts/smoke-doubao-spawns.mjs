// Smoke-only preload for the Node bridge. Observe successful native process launches,
// including short-lived ones, without recording prompts, command lines or environment.
import { subscribe } from 'node:diagnostics_channel'
import { appendFileSync } from 'node:fs'

const audit = new URL(import.meta.url).searchParams.get('audit')
subscribe('child_process', ({ process: child }) => {
  child.once('spawn', () => {
    const args = child.spawnargs
    if (args[1] !== '-C' || !args.includes('--output-format')) return
    const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null)
    appendFileSync(
      audit,
      JSON.stringify({ permission: flag('--permission-mode'), resume: flag('--resume') }) + '\n',
      {
        mode: 0o600,
      },
    )
  })
})
