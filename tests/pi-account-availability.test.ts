import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { accountSupportedChoices, snapshotNativeCandidates } from '../src/host/pi-native-catalog.mjs'
// Explicitly simulated account metadata; no global home, OAuth, network or model call.
const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})
const rows = [
  { provider: 'openai-codex', id: 'common', name: 'Common', reasoning: false },
  { provider: 'openai-codex', id: 'wide-only', name: 'Wide', reasoning: false },
]
const credential = (access: string, expires = Date.now() + 3600000) => ({ type: 'oauth', access, expires })
async function fixture(
  cli: 'pi' | 'omp',
  auth: any[],
  settings: { provider?: string; configKey?: string; baseUrl?: string } = {},
) {
  const provider = settings.provider ?? 'openai-codex'
  const root = await mkdtemp(join(tmpdir(), 'cwn-account-scope-fixture-'))
  roots.push(root)
  const path = join(root, 'agent')
  await mkdir(path, { mode: 0o700 })
  await writeFile(
    join(path, cli === 'pi' ? 'models.json' : 'models.yml'),
    JSON.stringify({
      providers: {
        [provider]: {
          ...(settings.configKey ? { apiKey: settings.configKey } : {}),
          baseUrl: settings.baseUrl ?? 'https://chatgpt.com/backend-api',
        },
      },
    }),
    { mode: 0o600 },
  )
  if (cli === 'pi')
    await writeFile(join(path, 'auth.json'), JSON.stringify(auth.length ? { [provider]: auth[0] } : {}), {
      mode: 0o600,
    })
  else {
    const db = new DatabaseSync(join(path, 'agent.db'))
    db.exec(
      'CREATE TABLE auth_credentials (provider TEXT, credential_type TEXT, data TEXT, disabled_cause TEXT)',
    )
    for (const entry of auth)
      db.prepare('INSERT INTO auth_credentials VALUES (?,?,?,NULL)').run(
        provider,
        entry.type,
        JSON.stringify(entry),
      )
    db.close()
  }
  return path
}
const response = (payload: unknown) =>
  new Response(JSON.stringify(payload), { headers: { 'content-type': 'application/json' } })

// Simulated DeepSeek account/listing; IDs and capability shapes mirror native metadata.
const deepseekRows = [
  { provider: 'deepseek', id: 'deepseek-flash', thinking: ['low', 'high', 'max'] },
  { provider: 'deepseek', id: 'deepseek-v4-pro', thinking: ['low', 'high', 'max'] },
]
async function deepseekFixture(cli: 'pi' | 'omp', authenticated = true) {
  const path = await fixture(
    cli,
    authenticated ? [{ type: 'api_key', source: 'login', key: 'SYNTHETIC_DEEPSEEK_LOGIN' }] : [],
    { provider: 'deepseek' },
  )
  // Reproduce API login alone: no custom provider URL/model list to hide a missing default.
  await writeFile(join(path, cli === 'pi' ? 'models.json' : 'models.yml'), '{"providers":{}}', {
    mode: 0o600,
  })
  return path
}
it('simulated OMP DeepSeek login queries its native default route and intersects IDs with native efforts', async () => {
  const path = await deepseekFixture('omp')
  const fetcher = vi.fn(async (url: unknown, options: any) => {
    expect(String(url)).toBe('https://api.deepseek.com/models')
    expect(options.method).toBe('GET')
    expect(options.headers.Authorization).toBe('Bearer SYNTHETIC_DEEPSEEK_LOGIN')
    return response({ data: [{ id: 'deepseek-flash' }, { id: 'SIMULATED_REMOTE_ONLY' }] })
  })
  const choices = await accountSupportedChoices(
    'omp',
    path,
    snapshotNativeCandidates(deepseekRows),
    { DEEPSEEK_API_KEY: 'SYNTHETIC_OTHER_ENV_IDENTITY' },
    { fetch: fetcher },
  )
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(choices).toEqual([
    {
      id: 'deepseek/deepseek-flash',
      label: 'deepseek-flash',
      efforts: ['low', 'high', 'max'],
      cost: 'unknown',
    },
  ])
  expect(JSON.stringify(choices)).not.toContain('SYNTHETIC_')
})
it.each(['pi', 'omp'] as const)(
  'simulated %s DeepSeek respects native model route and capability evidence',
  async (cli) => {
    const path = await deepseekFixture(cli)
    const fetcher = vi.fn(async (url: unknown) => {
      expect(String(url)).toBe('https://native-route.test/v1/models')
      return response({ data: [{ id: 'deepseek-v4-pro' }] })
    })
    const choices = await accountSupportedChoices(
      cli,
      path,
      snapshotNativeCandidates([
        {
          provider: 'deepseek',
          id: 'deepseek-v4-pro',
          baseUrl: 'https://native-route.test/v1',
          api: 'openai-completions',
          thinkingLevelMap: { high: 'high', max: 'max' },
          thinking: ['low', 'high', 'max'],
        },
      ]),
      {},
      { fetch: fetcher },
    )
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(choices[0]?.efforts).toEqual(cli === 'pi' ? ['high', 'max'] : ['low', 'high', 'max'])
  },
)
it('simulated OMP DeepSeek custom provider route takes precedence over the builtin default', async () => {
  const path = await fixture('omp', [{ type: 'api_key', source: 'login', key: 'SYNTHETIC_DEEPSEEK_LOGIN' }], {
    provider: 'deepseek',
    baseUrl: 'https://custom-route.test/v1',
  })
  const fetcher = vi.fn(async (url: unknown) => {
    expect(String(url)).toBe('https://custom-route.test/v1/models')
    return response({ data: [{ id: 'deepseek-flash' }] })
  })
  expect(await accountSupportedChoices('omp', path, deepseekRows, {}, { fetch: fetcher })).toHaveLength(1)
})
it.each(['denied', 'network', 'invalid'] as const)(
  'simulated OMP DeepSeek %s listing never falls back to public candidates',
  async (failure) => {
    const path = await deepseekFixture('omp')
    const report = { authenticationDenied: 0 }
    const fetcher = vi.fn(async () => {
      if (failure === 'network') throw new Error('SIMULATED_NETWORK_ERROR')
      return failure === 'denied' ? new Response('{}', { status: 401 }) : response({ unexpected: [] })
    })
    expect(await accountSupportedChoices('omp', path, deepseekRows, {}, { fetch: fetcher, sleep: async () => {}, report })).toEqual(
      [],
    )
    expect(fetcher).toHaveBeenCalledTimes(failure === 'network' ? 2 : 1)
    expect(report.authenticationDenied).toBe(failure === 'denied' ? 1 : 0)
  },
)
it.each(['pi', 'omp'] as const)(
  'simulated %s DeepSeek default env key requires an actual credential',
  async (cli) => {
    const path = await deepseekFixture(cli, false)
    const candidates =
      cli === 'pi'
        ? deepseekRows.map((model) => ({
            ...model,
            baseUrl: 'https://api.deepseek.com',
            api: 'openai-completions',
          }))
        : deepseekRows
    const fetcher = vi.fn(async (_url: unknown, options: any) => {
      expect(options.headers.Authorization).toBe('Bearer SYNTHETIC_DEEPSEEK_ENV')
      return response({ data: [{ id: 'deepseek-flash' }] })
    })
    expect(await accountSupportedChoices(cli, path, candidates, {}, { fetch: fetcher })).toEqual([])
    expect(fetcher).not.toHaveBeenCalled()
    expect(
      await accountSupportedChoices(
        cli,
        path,
        candidates,
        { DEEPSEEK_API_KEY: 'SYNTHETIC_DEEPSEEK_ENV' },
        { fetch: fetcher },
      ),
    ).toHaveLength(1)
    expect(fetcher).toHaveBeenCalledTimes(1)
  },
)
const metadata = (scopes: Record<string, { ids: string[]; plan: string }>) =>
  vi.fn(async (url: unknown, options: any) => {
    const token = options.headers.Authorization.replace('Bearer ', '')
    const scope = scopes[token]
    expect(scope).toBeDefined()
    return String(url).includes('/usage')
      ? response({ plan_type: scope.plan, rate_limit: { allowed: true, limit_reached: false } })
      : response({ models: scope.ids.map((slug) => ({ slug, supported_in_api: true })) })
  })
it.each(['pi', 'omp'] as const)(
  '%s respects native OAuth priority rather than a wider API env identity',
  async (cli) => {
    const token = 'SYNTHETIC_OAUTH_NARROW'
    const path = await fixture(cli, [credential(token)])
    const fetcher = metadata({ [token]: { ids: ['common'], plan: 'plus' } })
    const choices = await accountSupportedChoices(
      cli,
      path,
      rows,
      { TEST_API_KEY: 'SYNTHETIC_API_WIDE' },
      { fetch: fetcher },
    )
    expect(choices.map((model: any) => [model.id, model.cost])).toEqual([['openai-codex/common', 'paid']])
    expect(JSON.stringify(choices)).not.toContain(token)
  },
)
it('OMP intersects every possible active account and does not mark an any-free pool free', async () => {
  const one = 'SYNTHETIC_FREE_ACCOUNT',
    two = 'SYNTHETIC_PAID_ACCOUNT'
  const path = await fixture('omp', [credential(one), credential(two)])
  const fetcher = metadata({
    [one]: { ids: ['common', 'wide-only'], plan: 'free' },
    [two]: { ids: ['common'], plan: 'plus' },
  })
  const choices = await accountSupportedChoices('omp', path, rows, {}, { fetch: fetcher })
  expect(choices.map((model: any) => [model.id, model.cost])).toEqual([['openai-codex/common', 'paid']])
})
it('OMP declares free only when every possible account supports the model with free quota', async () => {
  const one = 'SYNTHETIC_FREE_ONE',
    two = 'SYNTHETIC_FREE_TWO'
  const path = await fixture('omp', [credential(one), credential(two)])
  const fetcher = metadata({
    [one]: { ids: ['common'], plan: 'free' },
    [two]: { ids: ['common'], plan: 'free' },
  })
  const choices = await accountSupportedChoices('omp', path, rows, {}, { fetch: fetcher })
  expect(choices[0]?.cost).toBe('free')
})
it('does not replace an expired native login with a wider env account or refresh the token', async () => {
  const path = await fixture('pi', [credential('SYNTHETIC_EXPIRED_ACCOUNT', 1)])
  const fetcher = vi.fn()
  const choices = await accountSupportedChoices(
    'pi',
    path,
    rows,
    { TEST_API_KEY: 'SYNTHETIC_API_WIDE' },
    { fetch: fetcher },
  )
  expect(choices).toEqual([])
  expect(fetcher).not.toHaveBeenCalled()
})

it('OMP explicit config API key wins over an OAuth broker identity', async () => {
  const path = await fixture('omp', [credential('SYNTHETIC_OAUTH_NARROW')], {
    configKey: 'TEST_API_KEY',
    baseUrl: 'https://proxy.test/v1',
  })
  const fetcher = metadata({ SYNTHETIC_API_WIDE: { ids: ['common', 'wide-only'], plan: 'unknown' } })
  const choices = await accountSupportedChoices(
    'omp',
    path,
    rows,
    { TEST_API_KEY: 'SYNTHETIC_API_WIDE' },
    { fetch: fetcher },
  )
  expect(choices.map((model: any) => model.id)).toEqual(['openai-codex/common', 'openai-codex/wide-only'])
})
it('Pi stored API wins over configured API and default env', async () => {
  const path = await fixture('pi', [{ type: 'api', key: 'SYNTHETIC_STORED_NARROW' }], {
    provider: 'openai',
    configKey: 'TEST_API_KEY',
    baseUrl: 'https://proxy.test/v1',
  })
  const fetcher = metadata({ SYNTHETIC_STORED_NARROW: { ids: ['common'], plan: 'unknown' } })
  const candidates = rows.map((model) => ({ ...model, provider: 'openai' }))
  const choices = await accountSupportedChoices(
    'pi',
    path,
    candidates,
    { TEST_API_KEY: 'SYNTHETIC_CONFIG_WIDE', OPENAI_API_KEY: 'SYNTHETIC_ENV_WIDE' },
    { fetch: fetcher },
  )
  expect(choices.map((model: any) => model.id)).toEqual(['openai/common'])
})
it('OMP login API wins over default env rather than a stale static credential', async () => {
  const path = await fixture('omp', [{ type: 'api_key', source: 'login', key: 'SYNTHETIC_LOGIN_NARROW' }], {
    provider: 'openai',
    baseUrl: 'https://proxy.test/v1',
  })
  const fetcher = metadata({ SYNTHETIC_LOGIN_NARROW: { ids: ['common'], plan: 'unknown' } })
  const candidates = rows.map((model) => ({ ...model, provider: 'openai' }))
  const choices = await accountSupportedChoices(
    'omp',
    path,
    candidates,
    { OPENAI_API_KEY: 'SYNTHETIC_ENV_WIDE' },
    { fetch: fetcher },
  )
  expect(choices.map((model: any) => model.id)).toEqual(['openai/common'])
})
it('does not redirect a model-specific proxy key to the default provider origin or echo it in a label', async () => {
  const key = 'SYNTHETIC_PROXY_ONLY_KEY'
  const path = await fixture('pi', [{ type: 'api', key }], {
    provider: 'openai',
    baseUrl: 'https://unused-provider.test/v1',
  })
  const seen: string[] = []
  const choices = await accountSupportedChoices(
    'pi',
    path,
    [
      {
        provider: 'openai',
        id: 'custom',
        name: key,
        baseUrl: 'https://specific-model.test/v1',
        api: 'openai-completions',
      },
    ],
    {},
    {
      fetch: async (url: unknown) => {
        seen.push(String(url))
        return response({ data: [{ id: 'custom' }] })
      },
    },
  )
  expect(seen).toEqual(['https://specific-model.test/v1/models'])
  expect(choices[0]?.label).toBe('custom')
  expect(JSON.stringify(choices)).not.toContain(key)
})

it('conservatively hides models with unverified native credential/scope header overrides', async () => {
  const path = await fixture('pi', [{ type: 'api', key: 'SYNTHETIC_STORED_KEY' }], {
    provider: 'openai',
    baseUrl: 'https://proxy.test/v1',
  })
  const fetcher = vi.fn()
  const choices = await accountSupportedChoices(
    'pi',
    path,
    [
      {
        provider: 'openai',
        id: 'custom',
        name: 'Custom',
        baseUrl: 'https://proxy.test/v1',
        headers: { Authorization: 'Bearer SYNTHETIC_OTHER_IDENTITY' },
      },
    ],
    {},
    { fetch: fetcher },
  )
  expect(choices).toEqual([])
  expect(fetcher).not.toHaveBeenCalled()
})
// Synthetic: one credential rejected by the provider (401) must not veto the others.
const rejecting = (scopes: Record<string, { ids: string[]; plan: string } | 401 | 500>) =>
  vi.fn(async (url: unknown, options: any) => {
    const token = options.headers.Authorization.replace('Bearer ', '')
    const scope = scopes[token]
    expect(scope).toBeDefined()
    if (scope === 401 || scope === 500) return new Response('{}', { status: scope })
    return String(url).includes('/usage')
      ? response({ plan_type: scope.plan, rate_limit: { allowed: true, limit_reached: false } })
      : response({ models: scope.ids.map((slug) => ({ slug, supported_in_api: true })) })
  })
it('OMP skips a credential the provider rejects and keeps the models of the remaining login', async () => {
  const stale = 'SYNTHETIC_REJECTED_OLD',
    fresh = 'SYNTHETIC_ACCEPTED_NEW'
  const path = await fixture('omp', [credential(stale), credential(fresh)])
  const report = { authenticationDenied: 0 }
  const choices = await accountSupportedChoices(
    'omp',
    path,
    rows,
    {},
    { fetch: rejecting({ [stale]: 401, [fresh]: { ids: ['common'], plan: 'plus' } }), report },
  )
  expect(choices.map((model: any) => model.id)).toEqual(['openai-codex/common'])
  expect(report.authenticationDenied).toBe(1)
  expect(JSON.stringify({ choices, report })).not.toMatch(/SYNTHETIC_/)
})
it('OMP shows nothing when every credential is rejected and reports the count', async () => {
  const one = 'SYNTHETIC_REJECTED_ONE',
    two = 'SYNTHETIC_REJECTED_TWO'
  const path = await fixture('omp', [credential(one), credential(two)])
  const report = { authenticationDenied: 0 }
  const choices = await accountSupportedChoices(
    'omp',
    path,
    rows,
    {},
    { fetch: rejecting({ [one]: 401, [two]: 401 }), report },
  )
  expect(choices).toEqual([])
  expect(report.authenticationDenied).toBe(2)
})
it('OMP keeps the conservative rule when another credential scope is unknown', async () => {
  const stale = 'SYNTHETIC_REJECTED',
    broken = 'SYNTHETIC_SERVER_ERROR',
    fresh = 'SYNTHETIC_ACCEPTED'
  const path = await fixture('omp', [credential(stale), credential(broken), credential(fresh)])
  const report = { authenticationDenied: 0 }
  const choices = await accountSupportedChoices(
    'omp',
    path,
    rows,
    {},
    {
      fetch: rejecting({ [stale]: 401, [broken]: 500, [fresh]: { ids: ['common'], plan: 'plus' } }),
      report,
    },
  )
  expect(choices).toEqual([])
  expect(report.authenticationDenied).toBe(1)
})

it.each(['pi', 'omp'] as const)('simulated %s counts a failed route once across 31 candidates and recovers on rediscovery', async cli => {
  const path = await deepseekFixture(cli)
  const candidates = Array.from({ length: 31 }, (_, i) => ({
    provider: 'deepseek', id: `model-${i}`, baseUrl: i < 30 ? 'https://route-a.test' : 'https://route-b.test',
  }))
  let broken = true
  const fetch = vi.fn(async (url: string) => {
    if (broken && url.startsWith('https://route-a.test/')) throw new Error('SYNTHETIC_NETWORK_ERROR')
    return response({ data: candidates.map(({ id }) => ({ id })) })
  })
  const discover = async () => {
    const report = { transientUnconfirmedRoutes: 0 }
    const choices = await accountSupportedChoices(cli, path, candidates, {}, { fetch, report, sleep: async () => {} })
    return { ids: choices.map(model => model.id), transient: report.transientUnconfirmedRoutes }
  }
  expect(await discover()).toEqual({ ids: ['deepseek/model-30'], transient: 1 })
  expect(fetch).toHaveBeenCalledTimes(3)
  broken = false
  expect(await discover()).toEqual({ ids: candidates.map(({ id }) => `deepseek/${id}`), transient: 0 })
  expect(fetch).toHaveBeenCalledTimes(5)
})
