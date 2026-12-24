import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {
  decryptEvent,
  encryptEvent,
  kso1Sign,
  kso1WebSocketHeaders,
  signEventEnvelope,
  verifyEventSignature,
} from '../lib/kso.js'

test('KSO-1 HTTP signature matches the copilot fixed vector', () => {
  const date = 'Tue, 12 Nov 2026 08:00:00 GMT'
  const { authorization } = kso1Sign({
    appId: 'AK',
    appSecret: 'sk',
    method: 'GET',
    requestURI: '/v7/event/ws',
    date,
  })
  const want = `KSO-1 AK:${crypto
    .createHmac('sha256', 'sk')
    .update(`KSO-1GET/v7/event/ws${date}`)
    .digest('hex')}`
  assert.equal(authorization, want)
})

test('KSO-1 HTTP signature covers content type and body hash', () => {
  const date = 'Tue, 12 Nov 2026 08:00:00 GMT'
  const body = '{"a":1}'
  const { authorization } = kso1Sign({
    appId: 'AK',
    appSecret: 'sk',
    method: 'POST',
    requestURI: '/v7/messages/create',
    contentType: 'application/json',
    body,
    date,
  })
  const bodyHash = crypto.createHash('sha256').update(body).digest('hex')
  const want = `KSO-1 AK:${crypto
    .createHmac('sha256', 'sk')
    .update(`KSO-1POST/v7/messages/createapplication/json${date}${bodyHash}`)
    .digest('hex')}`
  assert.equal(authorization, want)
})

test('WebSocket handshake headers include ACK mode', () => {
  const headers = kso1WebSocketHeaders({
    appId: 'AK',
    appSecret: 'sk',
    uri: '/v7/event/ws',
    ackMode: true,
    date: 'Tue, 12 Nov 2026 08:00:00 GMT',
  })
  assert.equal(headers['X-Ack-Mode'], 'required')
  assert.match(headers['X-Kso-Authorization'], /^KSO-1 AK:[0-9a-f]{64}$/)
})

test('event payload round trip with AES-256-CBC + md5 key', () => {
  const nonce = '1234567890abcdef'
  const payload = JSON.stringify({ chat: { id: 'c1' }, text: '你好' })
  const encryptedData = encryptEvent({ appSecret: 'secret', payload, nonce })
  assert.equal(decryptEvent({ appSecret: 'secret', encryptedData, nonce }), payload)
})

test('event signature verifies only the matching envelope', () => {
  const base = {
    appId: 'AK',
    appSecret: 'sk',
    topic: 'kso.app_chat_all_message',
    nonce: '1234567890abcdef',
    time: 1794559259,
    encryptedData: 'Zm9v',
  }
  const signature = signEventEnvelope(base)
  assert.equal(verifyEventSignature({ ...base, signature }), true)
  assert.equal(verifyEventSignature({ ...base, signature, topic: 'other' }), false)
  assert.equal(verifyEventSignature({ ...base, signature: 'bad' }), false)
  assert.equal(verifyEventSignature({ ...base, signature, appId: 'OTHER' }), false)
})

test('decrypt rejects a short nonce or malformed ciphertext', () => {
  assert.throws(() => decryptEvent({ appSecret: 's', encryptedData: 'Zm9v', nonce: 'short' }))
  assert.throws(() =>
    decryptEvent({ appSecret: 's', encryptedData: '!!!', nonce: '1234567890abcdef' }),
  )
})
