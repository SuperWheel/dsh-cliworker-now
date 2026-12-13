import { createRequire } from 'node:module'
import { expect, it } from 'vitest'
import { cliUpdateSettingsStyles } from '../src/client/cli-download-source.tsx'
import { workerManagementStyles } from '../src/client/management-styles.ts'
import { renameCopyStyles } from '../src/client/rename-copy-styles.ts'
import { modelPickerStyles, rolePresetStyles, settingsStyles, styles } from '../src/client/styles.ts'

// jsdom is a DSH source-tree dev dependency, not a plugin dependency.
// Run with NODE_PATH=<DSH source>/node_modules when using the frozen plugin install.
const require = createRequire(import.meta.url)
const jsdom = (() => {
  try {
    return require.resolve('jsdom')
  } catch {
    return undefined
  }
})()

// Simulated 0.3.0-rc.1 ui-primitives modules and portal DOM. Use a 1000px square
// viewport because jsdom has no layout engine. Expand the Modal padding shorthand
// to compare longhands (jsdom 29 cascades them separately). Simulate keyboard
// :active with a class of equal specificity and supply a concrete error token
// because jsdom cannot resolve var() inside color-mix().
const primitives = `
.dialog{width:380px;gap:20px;padding-bottom:24px}
.header+.body{margin-top:8px}
.root{display:inline-flex}
.list{min-width:144px;max-width:360px}
.portal{width:max-content}
.scrollable{max-height:976px}
.wrap{height:32px;padding:0 8px;border-radius:8px}
.button{padding:0 14px;color:black}
.sm{padding:0 10px}
.ghost.active:not(:disabled){background:black}
`
const plugin = (
  styles +
  modelPickerStyles +
  settingsStyles +
  cliUpdateSettingsStyles +
  rolePresetStyles +
  workerManagementStyles +
  renameCopyStyles
)
  .replaceAll('var(--dsw-alias-state-error-primary)', 'red')
  .replace(/(\d+)v[wh]\b/g, (_, size) => `${Number(size) * 10}px`)

it.skipIf(!jsdom).each(['host last', 'host first'])('simulated DSH cascade, %s', (order) => {
  const { JSDOM } = require(jsdom!)
  const { window } = new JSDOM(`
    <div class="cwn">
      <button class="ghost cwn-archive-toggle" aria-pressed="true"></button>
      <button class="ghost active cwn-archive-toggle" aria-pressed="true"></button>
    </div>
    <div class="dialog"></div>
    <div class="dialog cwn-settings-dialog" role="dialog">
      <div class="cwn-settings-layout">
        <span class="wrap cwn-control-input"></span>
        <span class="wrap cwn-control-input cwn-download-source-input"></span>
        <span class="root cwn-settings-choice"></span>
      </div>
    </div>
    <div class="dialog cwn-account-dialog" role="dialog">
      <div class="cwn-account-dialog-content">
        <div class="header"></div><div class="body">
          <span class="cwn-provider-control"><button class="button sm cwn-provider-reveal"></button></span>
        </div>
      </div>
    </div>
    <div class="dialog cwn-account-dialog" id="terminal" role="dialog">
      <div class="cwn-account-terminal-view"></div>
    </div>
    <div class="dialog cwn-rename-dialog" role="dialog">
      <div class="cwn-rename-content"><div class="header"></div><div class="body"></div></div>
    </div>
    <div class="dialog cwn-legacy-history-dialog" role="dialog"></div>
    <div class="list portal scrollable cwn-settings-choice-menu"></div>
    <div class="list portal scrollable cwn-model-popover"></div>
  `)
  try {
    const document: Document = window.document
    for (const css of order === 'host last' ? [plugin, primitives] : [primitives, plugin]) {
      const sheet = document.createElement('style')
      sheet.textContent = css
      document.head.append(sheet)
    }
    const computed = (selector: string): CSSStyleDeclaration =>
      window.getComputedStyle(document.querySelector(selector))
    // jsdom 29 returns calc(Npx) for a min() evaluated with absolute units.
    const pixels = (value: string) => value.replace(/^calc\((\d+px)\)$/, '$1')
    expect(computed('.cwn-archive-toggle.active').backgroundColor).toBe(
      computed('.cwn-archive-toggle').backgroundColor,
    )
    expect(computed('.dialog').width).toBe('380px')
    for (const [name, width] of Object.entries({
      settings: 800,
      account: 480,
      rename: 420,
      'legacy-history': 760,
    })) {
      expect.soft(pixels(computed(`.cwn-${name}-dialog`).width), name).toBe(`${width}px`)
    }
    expect(pixels(computed('#terminal').width)).toBe('720px')
    const layout = computed('.cwn-settings-layout')
    expect(layout.display).toBe('grid')
    expect(layout.gridTemplateColumns).toBe('212px minmax(0,1fr)')
    expect.soft(computed('.cwn-account-dialog .body').marginTop).toBe('4px')
    expect.soft(computed('.cwn-rename-dialog .body').marginTop).toBe('12px')
    expect.soft(computed('.cwn-rename-dialog').paddingBottom).toBe('16px')
    expect.soft(computed('.cwn-rename-dialog').gap).toBe('12px')
    expect.soft(computed('.cwn-control-input').height).toBe('var(--cwn-control-height,36px)')
    expect.soft(computed('.cwn-download-source-input').paddingRight).toBe('12px')
    expect.soft(computed('.cwn-download-source-input').borderRadius).toBe('12px')
    expect.soft(computed('.cwn-provider-reveal').color).toBe('var(--dsw-alias-label-secondary)')
    expect.soft(computed('.cwn-provider-reveal').paddingRight).toBe('0px')
    expect.soft(computed('.cwn-settings-choice').display).toBe('block')
    const menu = computed('.cwn-settings-choice-menu')
    expect.soft(menu.width).toBe('var(--cwn-settings-choice-width,auto)')
    expect.soft(menu.minWidth).toBe('0px')
    expect.soft(menu.maxWidth).toBe('none')
    expect.soft(menu.maxHeight).toBe('300px')
    const model = computed('.cwn-model-popover')
    expect.soft(pixels(model.minWidth)).toBe('240px')
    expect.soft(pixels(model.maxWidth)).toBe('420px')
    expect.soft(pixels(model.maxHeight)).toBe('360px')
  } finally {
    window.close()
  }
})

// Always-on guard (no DOM needed): every plugin override that lands on an element
// also carrying an official ui-primitives CSS Module class must outrank that
// module's single-class rule, so the result no longer depends on which stylesheet
// DSH 0.3 loads last. A bare single-class rule for these roots would regress.
const OVERRIDE_ROOTS = [
  'cwn-settings-dialog',
  'cwn-account-dialog',
  'cwn-rename-dialog',
  'cwn-legacy-history-dialog',
  'cwn-control-input',
  'cwn-settings-choice',
  'cwn-settings-choice-menu',
  'cwn-model-popover',
]

it.each(OVERRIDE_ROOTS)('plugin override for .%s outranks a single official class', (root) => {
  // Rules that only declare plugin custom properties cannot collide with a module rule.
  const rules = [...plugin.matchAll(/(?<=^|})\s*([^{}@]+)\{([^{}]*)\}/g)]
    .filter(([, , body]) => body.split(';').some((line) => line.trim() && !line.trim().startsWith('--')))
    .flatMap(([, selectors]) => selectors.split(',').map((selector) => selector.trim()))
  const bare = new RegExp(`^\\.${root}(?![\\w-])(?![.\\[:])`)
  const owning = rules.filter((selector) => new RegExp(`^\\.${root}(?![\\w-])`).test(selector))
  expect(owning.length).toBeGreaterThan(0)
  expect(owning.filter((selector) => bare.test(selector) && !/[\s>+~]/.test(selector))).toEqual([])
})
