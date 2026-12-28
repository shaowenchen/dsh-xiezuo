import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../lib/index.js'

function ref(value) {
  return {
    get() {
      return value
    },
    set(next) {
      value = next
    },
  }
}

function createHost() {
  const values = {
    domain: '',
    appId: '',
    appSecret: '',
    wsEndpoint: 'ws://127.0.0.1:9/v7/event/ws',
    apiBase: 'http://127.0.0.1:9',
    pollSec: 300,
    lookbackHours: 24,
    cacheEnabled: true,
  }
  const config = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, ref(value)]))
  const disposers = []
  const routes = new Map()
  const ctx = {
    logger: { info() {}, warn() {}, debug() {}, error() {} },
    fiber: { entry: { id: 'dsh-xiezuo' } },
    get(name) {
      if (name === 'configEditor') {
        return {
          async edit(_entry, updater) {
            const next = updater({ ...values })
            for (const key of Object.keys(values)) {
              if (key in next) {
                values[key] = next[key]
                config[key].set(next[key])
              }
            }
            return next
          },
        }
      }
      return undefined
    },
    effect(callback) {
      const dispose = callback()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    inject(_services, callback) {
      callback({
        effect(cb) {
          const dispose = cb()
          if (typeof dispose === 'function') disposers.push(dispose)
          return dispose
        },
        connection: {
          fetch: {
            register(options) {
              routes.set(options.path, options)
              return () => {
                routes.delete(options.path)
              }
            },
          },
        },
      })
    },
  }
  return {
    ctx,
    config,
    values,
    getRoute: (routePath = '/api/dsh.xiezuo') => routes.get(routePath),
    dispose() {
      while (disposers.length > 0) disposers.pop()()
    },
  }
}

async function call(host, method, body) {
  const init = { method, headers: { 'content-type': 'application/json' } }
  if (body !== undefined) init.body = JSON.stringify(body)
  const response = await host.getRoute().fetch(new Request('http://127.0.0.1/api/dsh.xiezuo', init))
  return { status: response.status, body: await response.json() }
}

test('host route registers, reports unconfigured state, validates and saves settings', async (t) => {
  const previousHome = process.env.DSH_HOME
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-xiezuo-home-'))
  process.env.DSH_HOME = tmpHome
  t.after(() => {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    fs.rmSync(tmpHome, { recursive: true, force: true })
  })
  const host = createHost()
  t.after(() => host.dispose())
  apply(host.ctx, host.config)
  assert.ok(host.getRoute(), 'the fetch route is registered')
  assert.equal(host.getRoute().path, '/api/dsh.xiezuo')
  assert.ok(host.getRoute('/api/dsh.xiezuo/media'), 'the media route is registered')

  const initial = await call(host, 'GET')
  assert.equal(initial.status, 200)
  assert.equal(initial.body.ok, true)
  assert.equal(initial.body.configured, false)
  assert.equal(initial.body.status, 'unconfigured')

  const missingDomain = await call(host, 'POST', { op: 'save', appId: 'app1', appSecret: 'secret-1' })
  assert.equal(missingDomain.status, 400)
  assert.match(missingDomain.body.error, /domain/i)

  const noSecret = await call(host, 'POST', {
    op: 'save',
    domain: 'http://127.0.0.1:9',
    appId: 'app1',
  })
  assert.equal(noSecret.status, 400)
  assert.match(noSecret.body.error, /secret/i)

  const badDomain = await call(host, 'POST', {
    op: 'save',
    appId: 'app1',
    appSecret: 'secret-1',
    domain: 'http://not valid/path',
  })
  assert.equal(badDomain.status, 400)
  assert.match(badDomain.body.error, /domain/i)

  const saved = await call(host, 'POST', {
    op: 'save',
    appId: 'app1',
    appSecret: 'secret-1',
    domain: 'http://127.0.0.1:9',
    pollSec: 120,
    lookbackHours: 12,
  })
  assert.equal(saved.status, 200)
  assert.equal(saved.body.ok, true)
  assert.equal(saved.body.configured, true)
  assert.equal(saved.body.domain, 'http://127.0.0.1:9')
  assert.equal(saved.body.apiBase, 'http://127.0.0.1:9')
  assert.equal(saved.body.wsEndpoint, 'ws://127.0.0.1:9/v7/event/ws')
  assert.equal(saved.body.appId, 'app1')
  assert.equal(host.values.appSecret, 'secret-1')
  assert.equal(host.values.pollSec, 120)
  assert.equal(host.values.lookbackHours, 12)
  assert.equal('appSecret' in saved.body, false, 'the secret is never returned to the browser')
  const byDomain = await call(host, 'POST', {
    op: 'save',
    appId: 'app1',
    appSecret: 'secret-1',
    domain: 'https://127.0.0.1:9',
    pollSec: 120,
    lookbackHours: 12,
  })
  assert.equal(byDomain.status, 200)
  assert.equal(byDomain.body.domain, 'https://127.0.0.1:9')
  assert.equal(byDomain.body.apiBase, 'https://127.0.0.1:9')
  assert.equal(byDomain.body.wsEndpoint, 'wss://127.0.0.1:9/v7/event/ws')
  const badDomain2 = await call(host, 'POST', { op: 'save', domain: 'https://example.com/path' })
  assert.equal(badDomain2.status, 400)
  assert.match(saved.body.dbPath, /plugin-data\/dsh-xiezuo\/xiezuo\.db$/)

  const poll = await call(host, 'POST', { op: 'poll' })
  assert.equal(poll.status, 200)
  assert.equal(poll.body.ok, true)
  assert.deepEqual(poll.body.messages, [])

  const stats = await call(host, 'POST', { op: 'stats', period: 'week' })
  assert.equal(stats.status, 200)
  assert.equal(stats.body.ok, true)
  assert.equal(stats.body.stats.period, 'week')
  assert.equal(stats.body.cache?.enabled, true)
  assert.equal(typeof stats.body.cache?.totalBytes, 'number')

  const chatSummary = await call(host, 'POST', { op: 'summarizeChat', period: 'today' })
  assert.equal(chatSummary.status, 400)
  assert.match(chatSummary.body.error, /chat id is required/)

  const analysis = await call(host, 'POST', { op: 'ensureAnalysis' })
  assert.equal(analysis.status, 400)
  assert.match(analysis.body.error, /chat id is required/)

  const quote = await call(host, 'POST', { op: 'quoteChat', period: 'today' })
  assert.equal(quote.status, 400)
  assert.match(quote.body.error, /chat id is required/)

  const unknown = await call(host, 'POST', { op: 'nope' })
  assert.equal(unknown.status, 400)
  assert.match(unknown.body.error, /unknown op/)

  const mediaResponse = await host
    .getRoute('/api/dsh.xiezuo/media')
    .fetch(new Request('http://127.0.0.1/api/dsh.xiezuo/media?key=missing'))
  assert.equal(mediaResponse.status, 404)

  const noCache = await call(host, 'POST', {
    op: 'save',
    appId: 'app1',
    appSecret: 'secret-1',
    domain: 'http://127.0.0.1:9',
    cacheEnabled: false,
  })
  assert.equal(noCache.status, 200)
  assert.equal(noCache.body.cacheEnabled, false)
  assert.equal(noCache.body.dbPath, '')

  const cleared = await call(host, 'POST', { op: 'clearCache' })
  assert.equal(cleared.status, 200)
  assert.equal(cleared.body.ok, true)
})
