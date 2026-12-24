/**
 * KSO-1 signing and WPS event encryption helpers, ported from the official
 * `open-event-sdk-go` and the copilot SRE bot (`pkg/gatewaysre/kso.go`).
 *
 * Two different algorithms share the "KSO-1" name:
 *   - HTTP requests (`kso1Sign`): HMAC-SHA256 over
 *     `KSO-1` + method + requestURI + contentType + date + sha256hex(body),
 *     sent in `X-Kso-Date` / `X-Kso-Authorization`.
 *   - WebSocket events (`verifyEventSignature` / `decryptEvent`): the event
 *     envelope carries `topic / operation / time / nonce / signature /
 *     encrypted_data`; the signature is base64url(HMAC-SHA256(
 *     `appId:topic:nonce:time:encrypted_data`, appSecret)) and the payload is
 *     AES-256-CBC with key = md5Hex(appSecret) as 32 ASCII bytes and
 *     iv = nonce[:16], PKCS#7 padded, base64 encoded.
 */
import crypto from 'node:crypto'

export function md5Hex(value) {
  return crypto.createHash('md5').update(String(value), 'utf8').digest('hex')
}

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

function hmac(algorithm, key, value, encoding) {
  return crypto.createHmac(algorithm, key).update(value).digest(encoding)
}

/**
 * Build the KSO-1 HTTP headers for one request.
 * `body` may be a string, Buffer, or empty.
 */
export function kso1Sign({ appId, appSecret, method, requestURI, contentType = '', body = '', date }) {
  const bodyBuffer = body === undefined || body === null || body === '' ? null : Buffer.from(body)
  const bodyHash = bodyBuffer && bodyBuffer.length > 0 ? sha256Hex(bodyBuffer) : ''
  const value = date || new Date().toUTCString()
  const stringToSign = `KSO-1${String(method).toUpperCase()}${requestURI}${contentType}${value}${bodyHash}`
  const signature = hmac('sha256', appSecret, stringToSign, 'hex')
  return {
    date: value,
    authorization: `KSO-1 ${appId}:${signature}`,
  }
}

/** Headers used by the WebSocket upgrade (GET, no body, no content type). */
export function kso1WebSocketHeaders({ appId, appSecret, uri, ackMode = true, date }) {
  const { date: dateHeader, authorization } = kso1Sign({
    appId,
    appSecret,
    method: 'GET',
    requestURI: uri,
    date,
  })
  const headers = {
    'X-Kso-Date': dateHeader,
    'X-Kso-Authorization': authorization,
  }
  if (ackMode) headers['X-Ack-Mode'] = 'required'
  return headers
}

/**
 * Verify the signature of a decrypted event envelope.
 * Returns true when `signature` matches, false otherwise.
 */
export function verifyEventSignature({ appId, appSecret, topic, nonce, time, encryptedData, signature }) {
  if (!signature || !appId || !appSecret) return false
  const content = `${appId}:${topic}:${nonce}:${time}:${encryptedData}`
  const expected = hmac('sha256', appSecret, content, 'base64url')
  const left = Buffer.from(expected, 'utf8')
  const right = Buffer.from(String(signature), 'utf8')
  if (left.length !== right.length) return false
  return crypto.timingSafeEqual(left, right)
}

/** Sign the same envelope the platform sends, for tests and local fixtures. */
export function signEventEnvelope({ appId, appSecret, topic, nonce, time, encryptedData }) {
  const content = `${appId}:${topic}:${nonce}:${time}:${encryptedData}`
  return hmac('sha256', appSecret, content, 'base64url')
}

/**
 * Decrypt `encrypted_data` from a WebSocket event. Returns the UTF-8 payload.
 */
export function decryptEvent({ appSecret, encryptedData, nonce }) {
  if (!appSecret) throw new Error('app secret is required')
  if (!encryptedData) throw new Error('encrypted_data is empty')
  const iv = Buffer.from(String(nonce ?? ''), 'utf8')
  if (iv.length < 16) throw new Error('nonce is shorter than 16 bytes')
  const ciphertext = Buffer.from(String(encryptedData), 'base64')
  if (ciphertext.length === 0 || ciphertext.length % 16 !== 0) {
    throw new Error('encrypted_data is not a valid AES block sequence')
  }
  const key = Buffer.from(md5Hex(appSecret), 'utf8')
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv.subarray(0, 16))
  decipher.setAutoPadding(true)
  const raw = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  return raw.toString('utf8')
}

/** Encrypt a payload the way the platform does. Used by tests. */
export function encryptEvent({ appSecret, payload, nonce }) {
  const iv = Buffer.from(String(nonce ?? ''), 'utf8')
  if (iv.length < 16) throw new Error('nonce is shorter than 16 bytes')
  const key = Buffer.from(md5Hex(appSecret), 'utf8')
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv.subarray(0, 16))
  cipher.setAutoPadding(true)
  const raw = Buffer.concat([cipher.update(String(payload), 'utf8'), cipher.final()])
  return raw.toString('base64')
}
