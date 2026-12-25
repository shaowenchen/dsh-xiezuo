import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveOpenPlatform } from '../lib/endpoints.js'
import { normalizeConfig } from '../lib/bridge.js'

test('one domain resolves the API base and event WebSocket defaults', () => {
  assert.deepEqual(resolveOpenPlatform('openapi.wps.cn'), {
    domain: 'openapi.wps.cn',
    apiBase: 'https://openapi.wps.cn',
    wsEndpoint: 'ws://openapi.wps.cn/v7/event/ws',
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

test('normalizeConfig derives endpoints from domain and keeps legacy fields working', () => {
  const derived = normalizeConfig({ appId: 'a', appSecret: 'b', domain: 'openapi.wps.cn' })
  assert.equal(derived.domain, 'openapi.wps.cn')
  assert.equal(derived.apiBase, 'https://openapi.wps.cn')
  assert.equal(derived.wsEndpoint, 'ws://openapi.wps.cn/v7/event/ws')
  const secure = normalizeConfig({ appId: 'a', appSecret: 'b', domain: 'https://example.com' })
  assert.equal(secure.apiBase, 'https://example.com')
  assert.equal(secure.wsEndpoint, 'wss://example.com/v7/event/ws')
  const legacy = normalizeConfig({
    appId: 'a',
    appSecret: 'b',
    apiBase: 'http://10.0.0.1:8080',
    wsEndpoint: 'ws://10.0.0.1:8080/ws/custom',
  })
  assert.equal(legacy.apiBase, 'http://10.0.0.1:8080')
  assert.equal(legacy.wsEndpoint, 'ws://10.0.0.1:8080/ws/custom')
})
