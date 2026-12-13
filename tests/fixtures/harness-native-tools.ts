import { mountSessions } from './harness-sessions.ts'
import type { Context } from '@deepseek-ai/cordis'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import { ToolRuntime } from '@deepseek-ai/dsh-tools'
import { createRequire } from 'node:module'
import { realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/** Real registry and native root from the installed host; no model or CLI. */
export async function mountNativeTools(ctx: Context) {
  const runtimeRequire = createRequire(process.env.CWN_TEST_HARNESS_PACKAGE
    ?? realpathSync(new URL('../../node_modules/@deepseek-ai/dsh/package.json', import.meta.url)))
  // SystemPrompt now depends on session projections even in tool-only tests.
  if (!ctx.get('sessionProjections')) {
    if (!ctx.get('sessionData')) await mountSessions(ctx)
    const projections = await import(pathToFileURL(runtimeRequire.resolve('@deepseek-ai/dsh-session-projection')).href)
    await ctx.plugin(projections.default)
  }
  if (!ctx.get('systemPrompt')) await ctx.plugin(SystemPrompt, { includeHarnessIdentity: false })
  await ctx.plugin(ToolRuntime)
  if ('presentAs' in ctx.tools) return
  const native = await import(pathToFileURL(runtimeRequire.resolve('@deepseek-ai/dsh-tool-registry-native')).href)
  await ctx.plugin(native)
}
