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
