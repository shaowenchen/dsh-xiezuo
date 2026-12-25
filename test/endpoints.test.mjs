import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveOpenPlatform } from '../lib/endpoints.js'
import { normalizeConfig } from '../lib/bridge.js'

test('one domain resolves the API base and event WebSocket defaults', () => {
  assert.deepEqual(resolveOpenPlatform('open-platform.example.test'), {
    domain: 'open-platform.example.test',
    apiBase: 'https://open-platform.example.test',
    wsEndpoint: 'ws://open-platform.example.test/v7/event/ws',
  })
  assert.deepEqual(resolveOpenPlatform('http://10.25.77.15:80'), {
    domain: 'http://10.25.77.15',
    apiBase: 'http://10.25.77.15',
    wsEndpoint: 'ws://10.25.77.15/v7/event/ws',
  })
  assert.deepEqual(resolveOpenPlatform('https://example.com/'), {
    domain: 'https://example.com',
    apiBase: 'https://example.com',
    wsEndpoint: 'wss://example.com/v7/event/ws',
  })
})

test('invalid domains are rejected', () => {
  for (const value of ['', '   ', 'https://example.com/path', 'ftp://example.com', 'bad host']) {
    assert.equal(resolveOpenPlatform(value), null, JSON.stringify(value))
  }
})

test('normalizeConfig derives endpoints from the domain and has no built-in default', () => {
  const derived = normalizeConfig({ appId: 'a', appSecret: 'b', domain: 'open-platform.example.test' })
  assert.equal(derived.domain, 'open-platform.example.test')
  assert.equal(derived.apiBase, 'https://open-platform.example.test')
  assert.equal(derived.wsEndpoint, 'ws://open-platform.example.test/v7/event/ws')
  const secure = normalizeConfig({ appId: 'a', appSecret: 'b', domain: 'https://example.com' })
  assert.equal(secure.apiBase, 'https://example.com')
  assert.equal(secure.wsEndpoint, 'wss://example.com/v7/event/ws')
  const bare = normalizeConfig({ appId: 'a', appSecret: 'b' })
  assert.equal(bare.domain, '')
  assert.equal(bare.apiBase, '')
  assert.equal(bare.wsEndpoint, '')
  const legacy = normalizeConfig({
    appId: 'a',
    appSecret: 'b',
    apiBase: 'http://10.0.0.1:8080',
    wsEndpoint: 'ws://10.0.0.1:8080/ws/custom',
  })
  assert.equal(legacy.apiBase, '')
  assert.equal(legacy.wsEndpoint, '')
})
