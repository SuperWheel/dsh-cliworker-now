import { describe, expect, it, vi } from 'vitest'
import { probeAccountModels } from '../src/host/account-models.mjs'
const key = 'SYNTHETIC_PRIVATE_KEY_NEVER_DISPLAYED'
const api = (extra = {}) => ({
  provider: 'custom',
  baseUrl: 'https://metadata.test/v1',
  credential: { type: 'api' as const, key },
  ...extra,
})
const oauth = () => ({
  provider: 'openai-codex',
  credential: { type: 'oauth' as const, access: key, expires: Date.now() + 3600000 },
})
const reply = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })

describe('read-only account-supported metadata (all credentials and responses simulated)', () => {
  it.each([[undefined, 500], ['2', 2000]] as const)(
    'retries a 429 once using Retry-After %s and returns live models',
    async (retryAfter, delay) => {
      const fetch = vi.fn()
        .mockResolvedValueOnce(new Response(null, { status: 429, headers: retryAfter ? { 'Retry-After': retryAfter } : {} }))
        .mockResolvedValueOnce(reply({ data: [{ id: 'confirmed' }] }))
      const sleep = vi.fn(async (_ms: number) => {})
      const scope = await probeAccountModels(api(), { fetch, sleep })
      expect(scope).toMatchObject({ state: 'supported', models: [{ id: 'confirmed' }] })
      expect(fetch).toHaveBeenCalledTimes(2)
      expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([delay])
    },
  )
  it.each([
    [503, undefined, 2],
    [429, '5', 1],
  ] as const)('returns a sanitized transient scope after HTTP %s with Retry-After %s', async (status, retryAfter, calls) => {
    const fetch = vi.fn(async () => new Response(key, { status, headers: retryAfter ? { 'Retry-After': retryAfter } : {} }))
    const sleep = vi.fn(async () => {})
    expect(await probeAccountModels(api(), { fetch, sleep })).toEqual({ state: 'unknown', reason: 'transient', source: 'unknown', models: [] })
    expect(fetch).toHaveBeenCalledTimes(calls)
    expect(sleep).toHaveBeenCalledTimes(calls - 1)
  })
  it('skips the retry when the wait and a 1s request no longer fit the original deadline', async () => {
    let clock = 0
    const fetch = vi.fn(async () => {
      clock += 7_000
      return new Response(null, { status: 503 })
    })
    const sleep = vi.fn(async () => {})
    const scope = await probeAccountModels(api(), { fetch, sleep, now: () => clock })
    expect(scope).toEqual({ state: 'unknown', reason: 'transient', source: 'unknown', models: [] })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })
  it('cancels the pending retry wait without issuing a second request', async () => {
    vi.useFakeTimers()
    try {
      const parent = new AbortController()
      const fetch = vi.fn(async () => new Response(null, { status: 503 }))
      let settled = false
      const probe = probeAccountModels(api(), { fetch, signal: parent.signal }).then(scope => {
        settled = true
        return scope
      })
      await vi.advanceTimersByTimeAsync(0)
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(settled).toBe(false)
      parent.abort()
      await vi.advanceTimersByTimeAsync(0)
      expect(settled).toBe(true)
      expect(await probe).toEqual({ state: 'unknown', source: 'unknown', models: [] })
      await vi.advanceTimersByTimeAsync(2000)
      expect(fetch).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
  it.each([
    [200, { state: 'supported', catalogEmpty: true }],
    [401, { state: 'denied', denialReason: 'authentication' }],
  ] as const)('does not retry a definitive HTTP %s result', async (status, result) => {
    const fetch = vi.fn(async () => reply({ data: [] }, status))
    const sleep = vi.fn(async () => {})
    expect(await probeAccountModels(api(), { fetch, sleep })).toMatchObject({ ...result, models: [] })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })
  it('queries current Codex models with its native client version and safe reasoning metadata', async () => {
    const fetcher = vi.fn(async (url: unknown, init: any) => {
      expect(init.headers.version).toBe('0.162.1')
      if (String(url).includes('/wham/usage')) return reply({ rate_limit: { allowed: true, limit_reached: false }, plan_type: 'plus' })
      expect(String(url)).toContain('?client_version=0.162.1')
      return reply({ models: [
        { slug: 'gpt-6.1-sol', display_name: 'GPT-6.1 Sol', supported_in_api: true, visibility: 'list', availability_nux: { message: 'Informational model announcement' }, supported_reasoning_levels: [{ effort: 'low' }, { effort: 'max' }] },
        { slug: 'internal-hidden', supported_in_api: true, visibility: 'hide' },
        { slug: 'explicitly-denied', supported_in_api: true, allowed: false, availability_nux: { message: 'Informational announcement' } },
      ] })
    })
    expect(await probeAccountModels({ ...oauth(), codexClientVersion: '0.162.1' }, { fetch: fetcher as typeof fetch }))
      .toMatchObject({ state: 'supported', models: [{ id: 'gpt-6.1-sol', reasoningEfforts: ['low', 'max'], cost: 'paid' }] })
  })
  it.each(['', '0.162.1&unsafe=1', 'guessed-latest', `${'1'.repeat(65)}.0.0`])( 'rejects an invalid Codex version %s before a request', async (version) => {
    const fetcher = vi.fn()
    expect(await probeAccountModels({ ...oauth(), codexClientVersion: version }, { fetch: fetcher })).toMatchObject({ state: 'unknown', models: [] })
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('keeps ordinary Anthropic metadata authentication unchanged without native dual-header opt-in', async () => {
    const fetcher = vi.fn(async (_url: any, options: any) => {
      expect(options.headers['x-api-key']).toBe(key)
      expect(options.headers['anthropic-version']).toBe('2023-06-01')
      expect(options.headers.Authorization).toBeUndefined()
      return reply({ data: [{ id: 'supported' }] })
    })
    expect(
      (await probeAccountModels(api({ apiType: 'anthropic-messages' }), { fetch: fetcher })).models,
    ).toEqual([{ id: 'supported', cost: 'unknown' }])
  })
  it('uses exact current model scope and never includes denied/hidden or token echo entries', async () => {
    const fetch = vi.fn(async (_url: unknown, init: any) => {
      expect(init.method).toBe('GET')
      expect(init.redirect).toBe('error')
      return reply({
        data: [
          { id: 'supported', pricing: { input: '0', output: '0' } },
          { id: 'paid', pricing: { input: 1, output: 2 } },
          { id: 'unknown', cost: { input: 0, output: 0 } },
          { id: 'hidden', visibility: 'hidden' },
          { id: 'blocked', available: false },
          { id: key },
          { id: `echo-${key}` },
          { id: 'safe-id', name: key },
        ],
      })
    })
    const scope = await probeAccountModels(api(), { fetch: fetch as typeof globalThis.fetch })
    expect(scope.models.map((model) => [model.id, model.cost])).toEqual([
      ['supported', 'free'],
      ['paid', 'paid'],
      ['unknown', 'unknown'],
      ['safe-id', 'unknown'],
    ])
    expect(JSON.stringify(scope)).not.toContain(key)
    expect(scope.source).toBe('account-models')
  })
  it.each([401, 403])('does not let old verified IDs bypass a current %s rejection', async (status) => {
    const scope = await probeAccountModels(api({ verifiedModelIds: ['old-model'] }), {
      fetch: (async () => reply({}, status)) as typeof fetch,
    })
    expect(scope).toMatchObject({ state: 'denied', models: [] })
  })
  it('only preserves a caller-bound verified route when the model-list route is unsupported', async () => {
    const scope = await probeAccountModels(
      api({ customModelIds: ['declared', key], verifiedModelIds: ['verified'] }),
      { fetch: (async () => reply({}, 404)) as typeof fetch },
    )
    expect(scope.models).toEqual([{ id: 'verified', cost: 'unknown' }])
    expect(JSON.stringify(scope)).not.toContain(key)
  })
  it('does not restore declared models after an unknown network failure', async () => {
    const scope = await probeAccountModels(api({ customModelIds: ['declared'] }), {
      fetch: (async () => {
        throw new Error(key)
      }) as typeof fetch,
    })
    expect(scope).toMatchObject({ state: 'unknown', models: [] })
    expect(JSON.stringify(scope)).not.toContain(key)
  })
  it.each([null, false, ''])('does not convert invalid native pricing %s into zero', async (input) => {
    const scope = await probeAccountModels(api(), {
      fetch: (async () => reply({ data: [{ id: 'model', pricing: { input, output: 0 } }] })) as typeof fetch,
    })
    expect(scope.models[0]?.cost).toBe('unknown')
  })
  it('uses OpenRouter user scope and native prompt/completion rates, retaining additional fees', async () => {
    const fetcher = vi.fn(async (url: unknown) => {
      expect(String(url)).toBe('https://openrouter.ai/api/v1/models/user')
      return reply({
        data: [
          { id: 'free', pricing: { prompt: '0', completion: '0', request: '0' } },
          { id: 'request-fee', pricing: { prompt: '0', completion: '0', request: '0.1' } },
        ],
      })
    })
    const scope = await probeAccountModels(
      api({ provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1' }),
      { fetch: fetcher as typeof fetch },
    )
    expect(scope.models.map((model) => model.cost)).toEqual(['free', 'paid'])
  })
  it('does not label API coding subscriptions free from per-token zero/default metadata', async () => {
    const scope = await probeAccountModels(api({ provider: 'zhipu-coding-plan' }), {
      fetch: (async () =>
        reply({ data: [{ id: 'model', free: true, pricing: { input: 0, output: 0 } }] })) as typeof fetch,
    })
    expect(scope.models[0]?.cost).toBe('unknown')
  })
  it.each(['free', 'plus', 'unknown'])(
    'uses current Codex scope and available usage plan %s',
    async (plan) => {
      const calls: string[] = []
      const fetcher = async (url: unknown, init: any) => {
        calls.push(String(url))
        expect(init.method).toBe('GET')
        return String(url).includes('/wham/usage')
          ? reply({ plan_type: plan, rate_limit: { allowed: true, limit_reached: false } })
          : reply({
              models: [
                { slug: 'allowed', supported_in_api: true },
                { slug: 'legacy', supported_in_api: false },
                { slug: 'unconfirmed' },
                { slug: 'not-entitled', supported_in_api: true, entitled: false },
              ],
            })
      }
      const scope = await probeAccountModels(oauth(), { fetch: fetcher as typeof fetch })
      expect(scope.models).toEqual([
        { id: 'allowed', cost: plan === 'free' ? 'free' : plan === 'plus' ? 'paid' : 'unknown' },
      ])
      expect(calls).toHaveLength(2)
      expect(scope.models.some((model) => model.id === 'legacy')).toBe(false)
    },
  )
  describe('Codex list and usage under a slow or failing service', () => {
    const list = () => reply({ models: [{ slug: 'model', supported_in_api: true }] })
    const usable = () => reply({ plan_type: 'plus', rate_limit: { allowed: true, limit_reached: false } })
    const isUsage = (url: unknown) => String(url).includes('/wham/usage')
    // Headers arrive, then the body never does: the request ends only with its signal.
    const stalledBody = (signal: AbortSignal) =>
      new Response(new ReadableStream({
        start: (controller) => signal.addEventListener('abort', () => controller.error(signal.reason), { once: true }),
      }))

    it('requests usage without waiting for the model list', async () => {
      let sendList!: (response: Response) => void
      const urls: string[] = []
      const probe = probeAccountModels(oauth(), {
        fetch: ((url: unknown) => {
          urls.push(String(url))
          return isUsage(url) ? Promise.resolve(usable()) : new Promise((resolve) => { sendList = resolve })
        }) as typeof fetch,
      })
      expect(urls.some(isUsage)).toBe(true)
      sendList(list())
      expect(await probe).toMatchObject({ state: 'supported', models: [{ id: 'model', cost: 'paid' }] })
    })
    it.each(['model list', 'usage'])('retries a stalled %s within the deadline when attempts are limited', async (stalled) => {
      vi.useFakeTimers()
      try {
        let attempts = 0
        const probe = probeAccountModels(oauth(), {
          timeoutMs: 10_000,
          attemptTimeoutMs: 5_000,
          fetch: (async (url: unknown, init: any) => {
            if (isUsage(url) !== (stalled === 'usage')) return isUsage(url) ? usable() : list()
            return ++attempts === 1 ? stalledBody(init.signal) : isUsage(url) ? usable() : list()
          }) as typeof fetch,
        })
        await vi.advanceTimersByTimeAsync(5_500)
        expect(await probe).toMatchObject({ state: 'supported', models: [{ id: 'model' }] })
        expect(attempts).toBe(2)
      } finally {
        vi.useRealTimers()
      }
    })
    it('reports a usage check that keeps failing as transient, not as an account without models', async () => {
      const fetcher = vi.fn(async (url: unknown) => (isUsage(url) ? reply({}, 503) : list()))
      expect(await probeAccountModels(oauth(), { fetch: fetcher as typeof fetch, sleep: async () => {} }))
        .toEqual({ state: 'unknown', reason: 'transient', source: 'unknown', models: [] })
      expect(fetcher.mock.calls.filter(([url]) => isUsage(url))).toHaveLength(2)
    })
    it.each([
      [200, { rate_limit: { allowed: false, limit_reached: true } }, 'quota'],
      [401, {}, 'authentication'],
    ] as const)('keeps a usage HTTP %s denial when the model list stays unavailable', async (status, body, denialReason) => {
      expect(await probeAccountModels(oauth(), {
        fetch: (async (url: unknown) => (isUsage(url) ? reply(body, status) : reply({}, 503))) as typeof fetch,
        sleep: async () => {},
      })).toMatchObject({ state: 'denied', denialReason, models: [] })
    })
    it('stays transient when usage denies without a reason and the model list is unavailable', async () => {
      expect(await probeAccountModels(oauth(), {
        fetch: (async (url: unknown) =>
          isUsage(url) ? reply({ rate_limit: { allowed: false, limit_reached: false } }) : reply({}, 503)) as typeof fetch,
        sleep: async () => {},
      })).toMatchObject({ state: 'unknown', reason: 'transient' })
    })
    it('keeps the 2s retry window across the fallback path when attempts are not limited', async () => {
      vi.useFakeTimers()
      try {
        const paths: string[] = []
        const probe = probeAccountModels(oauth(), {
          fetch: (async (url: unknown, init: any) => {
            if (isUsage(url)) return usable()
            const path = new URL(String(url)).pathname
            paths.push(path)
            if (path === '/backend-api/models') return stalledBody(init.signal)
            return reply({}, paths.length === 1 ? 503 : 404)
          }) as typeof fetch,
          sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        })
        let settled = false
        void probe.then(() => { settled = true })
        await vi.advanceTimersByTimeAsync(2_600)
        expect(settled).toBe(true)
        expect(await probe).toMatchObject({ state: 'unknown', reason: 'transient' })
        expect(paths).toEqual(['/backend-api/codex/models', '/backend-api/codex/models', '/backend-api/models'])
      } finally {
        vi.useRealTimers()
      }
    })
    it('ends the usage request once the model list is denied', async () => {
      let usageSignal!: AbortSignal
      const scope = await probeAccountModels(oauth(), {
        fetch: ((url: unknown, init: any) => {
          if (!isUsage(url)) return Promise.resolve(reply({}, 401))
          usageSignal = init.signal
          return new Promise((_, reject) => usageSignal.addEventListener('abort', () => reject(usageSignal.reason), { once: true }))
        }) as typeof fetch,
      })
      expect(scope).toMatchObject({ state: 'denied', denialReason: 'authentication' })
      expect(usageSignal.aborted).toBe(true)
    })
  })
  it('hides Codex models when account quota explicitly denies execution', async () => {
    const scope = await probeAccountModels(oauth(), {
      fetch: (async (url) =>
        String(url).includes('/usage')
          ? reply({ rate_limit: { allowed: false, limit_reached: true } })
          : reply({ models: [{ slug: 'model', supported_in_api: true }] })) as typeof fetch,
    })
    expect(scope).toMatchObject({ state: 'denied', denialReason: 'quota', models: [] })
  })
  it.each([
    [401, { allowed: false, limit_reached: true }, 'authentication'],
    [403, { allowed: false, limit_reached: true }, 'authentication'],
    [200, { allowed: false }, undefined],
    [500, { allowed: false, limit_reached: true }, undefined],
  ] as const)(
    'does not mislabel usage HTTP %s as exhausted quota without authoritative evidence',
    async (status, rate, reason) => {
      const scope = await probeAccountModels(oauth(), {
        fetch: (async (url) =>
          String(url).includes('/usage')
            ? reply({ rate_limit: rate, message: key }, status)
            : reply({ models: [{ slug: 'model', supported_in_api: true }] })) as typeof fetch,
      })
      expect(scope.state).toBe(status === 500 ? 'unknown' : 'denied')
      expect(scope.models).toEqual([])
      expect(scope.denialReason).toBe(reason)
      expect(JSON.stringify(scope)).not.toContain(key)
    },
  )
  it('does not refresh expired OAuth or run command credential resolvers', async () => {
    const fetcher = vi.fn()
    expect(
      (
        await probeAccountModels(
          { ...oauth(), credential: { ...oauth().credential, expires: 1 } },
          { fetch: fetcher },
        )
      ).models,
    ).toEqual([])
    expect(
      (
        await probeAccountModels(api({ credential: { type: 'api', key: '!touch SYNTHETIC_MARKER' } }), {
          fetch: fetcher,
        })
      ).models,
    ).toEqual([])
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('aborts metadata requests within the explicit deadline without exposing the error', async () => {
    let aborts = 0
    const fetcher = async (_url: unknown, init: any) =>
      new Promise<Response>((_resolve, reject) =>
        init.signal.addEventListener(
          'abort',
          () => {
            aborts++
            reject(new Error(key))
          },
          { once: true },
        ),
      )
    const sleep = vi.fn(async () => {})
    const scope = await probeAccountModels(api(), { fetch: fetcher as typeof fetch, timeoutMs: 50, sleep })
    // A timed-out attempt used the whole deadline, so no retry may extend the
    // Pi/OMP metadata process past the Host's capture limit.
    expect(aborts).toBe(1)
    expect(sleep).not.toHaveBeenCalled()
    expect(scope.reason).toBe('transient')
    expect(scope).toMatchObject({ state: 'unknown', models: [] })
    expect(JSON.stringify(scope)).not.toContain(key)
  })
})

it('rejects failed 200 envelopes instead of displaying their cached model array', async () => {
  for (const envelope of [{ success: false }, { allowed: false }, { error: { code: 'invalid_api_key' } }]) {
    const result = await probeAccountModels(api(), {
      fetch: (async () => reply({ ...envelope, data: [{ id: 'stale-free', free: true }] })) as typeof fetch,
    })
    expect(result.models).toEqual([])
    expect(result.state).not.toBe('supported')
  }
})

it('does not manufacture account scope from a custom model declaration when /models is unavailable', async () => {
  const result = await probeAccountModels(api({ customModelIds: ['declared-only'] }), {
    fetch: (async () => reply({}, 404)) as typeof fetch,
  })
  expect(result).toMatchObject({ state: 'unknown', models: [] })
})
