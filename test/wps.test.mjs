import test from 'node:test'
import assert from 'node:assert/strict'
import { WpsApi } from '../lib/wps.js'

test('concurrent throttled calls are spaced instead of fired as a burst', async () => {
  const api = new WpsApi({
    appId: 'a',
    appSecret: 's',
    apiBase: 'http://127.0.0.1',
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => '{}' }),
    throttleMs: 30,
  })
  const times = []
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      await api._throttle()
      times.push(Date.now())
    }),
  )
  times.sort((a, b) => a - b)
  for (let index = 1; index < times.length; index += 1) {
    assert.ok(times[index] - times[index - 1] >= 20, `gap ${times[index] - times[index - 1]}ms`)
  }
})

test('listMessages sorts history items by ctime and reports truncation', async () => {
  let page = 0
  const fetchImpl = async (url) => {
    if (String(url).endsWith('/oauth2/token')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ access_token: 'token', expires_in: 7200 }),
      }
    }
    page += 1
    const payload = page === 1
      ? {
          code: 0,
          data: {
            items: [
              { id: 'b', ctime: 3000, type: 'text', content: { text: { content: 'b' } } },
              { id: 'a', ctime: 1000, type: 'text', content: { text: { content: 'a' } } },
            ],
            next_page_token: 'next',
          },
        }
      : {
          code: 0,
          data: {
            items: [{ id: 'c', ctime: 2000, type: 'text', content: { text: { content: 'c' } } }],
            next_page_token: '',
          },
        }
    return { ok: true, status: 200, text: async () => JSON.stringify(payload) }
  }
  const api = new WpsApi({
    appId: 'a',
    appSecret: 's',
    apiBase: 'http://127.0.0.1',
    fetchImpl,
    throttleMs: 0,
  })
  const items = await api.listMessages('c1', { startMs: 0, endMs: 5000, maxPages: 1 })
  assert.deepEqual(items.map((item) => item.id), ['a', 'b'])
  assert.equal(items.truncated, true)
})

test('rate limited requests retry, slow down subsequent calls and then succeed', async () => {
  let apiCalls = 0
  const fetchImpl = async (url) => {
    if (String(url).endsWith('/oauth2/token')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ access_token: 'token', expires_in: 7200 }),
      }
    }
    apiCalls += 1
    if (apiCalls === 1) {
      return {
        ok: false,
        status: 429,
        headers: { get: (name) => (String(name).toLowerCase() === 'retry-after' ? '0' : null) },
        text: async () => JSON.stringify({ code: 429, msg: 'tooManyRequest' }),
      }
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      text: async () => JSON.stringify({ code: 0, data: { items: [{ id: 'm1' }] } }),
    }
  }
  const api = new WpsApi({
    appId: 'a',
    appSecret: 's',
    apiBase: 'http://127.0.0.1',
    fetchImpl,
    throttleMs: 0,
  })
  const data = await api.request('GET', '/v7/chats/c1/messages?page_size=50')
  assert.equal(apiCalls, 2)
  assert.deepEqual(data.items.map((item) => item.id), ['m1'])
  assert.ok(api.throttleMs > 0, 'a 429 increases the global request spacing')
})

test('rate limit retries are bounded and surface the 429 error', async () => {
  let apiCalls = 0
  const fetchImpl = async (url) => {
    if (String(url).endsWith('/oauth2/token')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ access_token: 'token', expires_in: 7200 }),
      }
    }
    apiCalls += 1
    return {
      ok: false,
      status: 429,
      headers: { get: (name) => (String(name).toLowerCase() === 'retry-after' ? '0' : null) },
      text: async () => JSON.stringify({ code: 429, msg: 'tooManyRequest' }),
    }
  }
  const api = new WpsApi({
    appId: 'a',
    appSecret: 's',
    apiBase: 'http://127.0.0.1',
    fetchImpl,
    throttleMs: 0,
  })
  await assert.rejects(
    () => api.request('GET', '/v7/chats/c1/messages?page_size=50'),
    (error) => error.status === 429 && /tooManyRequest/.test(error.message),
  )
  assert.equal(apiCalls, 4, 'one initial call plus three rate-limit retries')
})
