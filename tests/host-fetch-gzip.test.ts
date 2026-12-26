import { Readable } from 'node:stream'
import { gzipSync } from 'node:zlib'
import { request } from 'node:https'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hostFetch, setHostProxy } from '../src/host/host-fetch.mjs'

// 模拟：代理与响应均为内存数据，不连接网络。
vi.mock('node:https', () => ({ Agent: class {}, request: vi.fn() }))
afterEach(() => {
  vi.resetAllMocks()
  setHostProxy(undefined)
})

const text = JSON.stringify({ models: ['模型'.repeat(200)] })
function respond(body: Buffer) {
  setHostProxy(async () => 'http://127.0.0.1:7897')
  vi.mocked(request).mockImplementation(((
    _url: URL,
    _options: unknown,
    callback: (value: unknown) => void,
  ) => {
    queueMicrotask(() =>
      callback(
        Object.assign(Readable.from([body]), {
          statusCode: 200,
          statusMessage: 'OK',
          headers: { 'content-encoding': 'gzip', 'content-length': String(body.length) },
        }),
      ),
    )
    return { once: vi.fn(), end: vi.fn() }
  }) as unknown as typeof request)
}

describe('模拟：经系统代理的压缩响应', () => {
  it('decodes gzip the caller asked for and drops the encoded length', async () => {
    respond(gzipSync(text))
    const response = await hostFetch('https://example.com/models', { headers: { 'accept-encoding': 'gzip' } })
    expect(await response.text()).toBe(text)
    expect(response.headers.get('content-length')).toBeNull()
  })
  it('rejects a truncated body instead of returning part of it', async () => {
    respond(gzipSync(text).subarray(0, -10))
    const response = await hostFetch('https://example.com/models', { headers: { 'accept-encoding': 'gzip' } })
    await expect(response.text()).rejects.toThrow()
  })
  it('stops decoding when the request is cancelled after the compressed bytes arrived', async () => {
    respond(gzipSync(text))
    const control = new AbortController()
    const response = await hostFetch('https://example.com/models', {
      headers: { 'accept-encoding': 'gzip' },
      signal: control.signal,
    })
    control.abort()
    await expect(response.text()).rejects.toThrow()
  })
  it.each([undefined, 'identity', 'gzip;q=0', 'br, gzip; q=0.0'])(
    'passes the bytes through unchanged for Accept-Encoding %s, so downloads keep their length',
    async (accepted) => {
      const body = gzipSync(text)
      respond(body)
      const response = await hostFetch('https://example.com/cli.tgz', {
        headers: accepted ? { 'accept-encoding': accepted } : {},
      })
      expect(Buffer.from(await response.arrayBuffer()).equals(body)).toBe(true)
      expect(response.headers.get('content-length')).toBe(String(body.length))
    },
  )
})
