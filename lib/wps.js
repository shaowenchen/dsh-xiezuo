/**
 * Minimal WPS 365 open API client for the features the chat panel needs:
 *   POST /oauth2/token                                  access token
 *   GET  /v7/chats?page_size=50&status=active           chats the app is in
 *   GET  /v7/chats/{chat_id}                            chat details
 *   GET  /v7/chats/{chat_id}/messages                   history (second timestamps)
 *   GET  /v7/chats/{chat_id}/messages/{message_id}      one message
 *   POST /v7/messages/create                            send text
 *   GET  /v7/users/{user_id}?status=active              user display name
 *   GET  /v7/developer/apps?...                         app display names
 *
 * Every call uses the app identity: Bearer access_token plus KSO-1 request
 * signatures. Calls are throttled to ~10 req/s, matching the copilot bot.
 */
import { kso1Sign } from './kso.js'
import { normalizeSendTime } from './format.js'

const DEFAULT_PAGE_SIZE = 50
const MAX_PAGES = 10
const THROTTLE_MS = 150
const MAX_THROTTLE_MS = 2000
const MAX_RATE_LIMIT_RETRIES = 3
const MAX_RETRY_AFTER_MS = 30000

export class WpsApiError extends Error {
  constructor(message, { status = 0, code = 0, body = '' } = {}) {
    super(message)
    this.name = 'WpsApiError'
    this.status = status
    this.code = code
    this.body = body
  }
}

function pathSegment(value) {
  return encodeURIComponent(String(value ?? ''))
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function parseRetryAfter(response) {
  const headers = response?.headers
  const raw = typeof headers?.get === 'function' ? headers.get('retry-after') : undefined
  if (raw === undefined || raw === null || raw === '') return null
  const seconds = Number(raw)
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS)
  }
  const at = Date.parse(raw)
  if (Number.isFinite(at)) return Math.max(0, Math.min(at - Date.now(), MAX_RETRY_AFTER_MS))
  return null
}

export class WpsApi {
  constructor({ appId, appSecret, apiBase, fetchImpl = globalThis.fetch, logger = null, throttleMs = THROTTLE_MS }) {
    this.appId = String(appId ?? '')
    this.appSecret = String(appSecret ?? '')
    this.apiBase = String(apiBase ?? '').replace(/\/+$/, '')
    this.fetchImpl = fetchImpl
    this.logger = logger
    this._baseThrottleMs = Math.max(0, Number(throttleMs) || 0)
    this.throttleMs = this._baseThrottleMs
    this._nextRequestAt = 0
    this._cooldownUntil = 0
    this._successStreak = 0
    this._throttleChain = Promise.resolve()
    this._token = ''
    this._tokenExpiresAt = 0
    this._tokenPromise = null
  }

  async _throttle() {
    // Serialize the scheduler itself: many concurrent callers (e.g. name
    // lookups after a history sync) must not all observe the same slot and
    // fire a burst at the platform.
    const previous = this._throttleChain
    let release
    this._throttleChain = new Promise((resolve) => {
      release = resolve
    })
    await previous
    try {
      const wait = Math.max(this._nextRequestAt, this._cooldownUntil) - Date.now()
      if (wait > 0) await sleep(wait)
      this._nextRequestAt = Date.now() + this.throttleMs
    } finally {
      release()
    }
  }

  _applyRateLimit(retryAfterMs) {
    const delay =
      retryAfterMs !== null
        ? retryAfterMs
        : Math.min(MAX_RETRY_AFTER_MS, Math.max(1000, this.throttleMs * 2))
    this._cooldownUntil = Math.max(this._cooldownUntil, Date.now() + delay)
    this._successStreak = 0
    // Slow down every caller after a 429, not just the failed endpoint.
    this.throttleMs = Math.min(
      MAX_THROTTLE_MS,
      Math.max(this.throttleMs + 50, Math.ceil(this.throttleMs * 1.5)),
    )
  }

  _noteSuccess() {
    this._successStreak += 1
    if (this._successStreak < 20 || this.throttleMs <= this._baseThrottleMs) return
    this._successStreak = 0
    this.throttleMs = Math.max(this._baseThrottleMs, Math.floor(this.throttleMs * 0.9))
  }

  invalidateToken() {
    this._token = ''
    this._tokenExpiresAt = 0
  }

  async getToken({ force = false } = {}) {
    if (!force && this._token && Date.now() < this._tokenExpiresAt) return this._token
    if (this._tokenPromise) return this._tokenPromise
    this._tokenPromise = this._fetchToken().finally(() => {
      this._tokenPromise = null
    })
    return this._tokenPromise
  }

  async _fetchToken() {
    await this._throttle()
    const form = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: this.appId,
      client_secret: this.appSecret,
    })
    let response
    try {
      response = await this.fetchImpl(`${this.apiBase}/oauth2/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: form.toString(),
        signal: AbortSignal.timeout(20000),
      })
    } catch (error) {
      throw new WpsApiError(`oauth2 token request failed: ${error.message}`, { status: 0 })
    }
    const text = await response.text()
    let payload
    try {
      payload = JSON.parse(text)
    } catch {
      throw new WpsApiError(`oauth2 token: invalid JSON (HTTP ${response.status})`, {
        status: response.status,
        body: text.slice(0, 200),
      })
    }
    if (!response.ok || (payload.code !== undefined && Number(payload.code) !== 0)) {
      throw new WpsApiError(
        `oauth2 token: HTTP ${response.status} code=${payload.code ?? ''} msg=${payload.msg ?? ''}`.trim(),
        { status: response.status, code: Number(payload.code) || 0, body: text.slice(0, 200) },
      )
    }
    if (!payload.access_token) {
      throw new WpsApiError('oauth2 token: access_token is empty', { status: response.status })
    }
    let ttl = Number(payload.expires_in) * 1000
    if (!Number.isFinite(ttl) || ttl <= 0) ttl = 2 * 60 * 60 * 1000
    if (ttl > 5 * 60 * 1000) ttl -= 5 * 60 * 1000
    this._token = String(payload.access_token)
    this._tokenExpiresAt = Date.now() + ttl
    this.logger?.info?.(`xiezuo: access token refreshed, valid for ${Math.round(ttl / 1000)}s`)
    return this._token
  }

  /**
   * Signed JSON request. Retries once with a fresh token when the platform
   * answers 401 (an expired token may still be cached from a long sleep), and
   * backs off adaptively when the platform answers 429 tooManyRequest.
   */
  async request(method, pathWithQuery, body) {
    const upper = String(method).toUpperCase()
    const bodyText = body === undefined ? '' : JSON.stringify(body)
    const contentType = bodyText ? 'application/json' : ''
    let forceToken = false
    let unauthorizedRetried = false
    let rateLimitRetries = 0
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const token = await this.getToken({ force: forceToken })
      forceToken = false
      await this._throttle()
      const { date, authorization } = kso1Sign({
        appId: this.appId,
        appSecret: this.appSecret,
        method: upper,
        requestURI: pathWithQuery,
        contentType,
        body: bodyText,
      })
      const headers = {
        Authorization: `Bearer ${token}`,
        'X-Kso-Date': date,
        'X-Kso-Authorization': authorization,
        accept: 'application/json',
      }
      if (contentType) headers['content-type'] = contentType
      let response
      try {
        response = await this.fetchImpl(`${this.apiBase}${pathWithQuery}`, {
          method: upper,
          headers,
          body: bodyText || undefined,
          signal: AbortSignal.timeout(20000),
        })
      } catch (error) {
        throw new WpsApiError(`${upper} ${pathWithQuery}: ${error.message}`, { status: 0 })
      }
      const text = await response.text()
      if (response.status === 401 && !unauthorizedRetried) {
        unauthorizedRetried = true
        forceToken = true
        this.invalidateToken()
        continue
      }
      if (response.status === 429 && rateLimitRetries < MAX_RATE_LIMIT_RETRIES) {
        rateLimitRetries += 1
        this._applyRateLimit(parseRetryAfter(response))
        continue
      }
      let payload
      try {
        payload = text ? JSON.parse(text) : {}
      } catch {
        throw new WpsApiError(`${upper} ${pathWithQuery}: invalid JSON (HTTP ${response.status})`, {
          status: response.status,
          body: text.slice(0, 200),
        })
      }
      if (!response.ok || (payload.code !== undefined && Number(payload.code) !== 0)) {
        throw new WpsApiError(
          `${upper} ${pathWithQuery}: HTTP ${response.status} code=${payload.code ?? ''} msg=${String(payload.msg ?? '').slice(0, 160)}`.trim(),
          { status: response.status, code: Number(payload.code) || 0, body: text.slice(0, 300) },
        )
      }
      this._noteSuccess()
      return payload.data ?? {}
    }
    throw new WpsApiError(`${upper} ${pathWithQuery}: request failed after retries`, { status: 429 })
  }

  async listChats({ pageSize = DEFAULT_PAGE_SIZE, maxPages = MAX_PAGES, status = 'active' } = {}) {
    const items = []
    let pageToken = ''
    for (let page = 0; page < maxPages; page += 1) {
      const query = new URLSearchParams({ page_size: String(pageSize) })
      if (status) query.set('status', status)
      if (pageToken) query.set('page_token', pageToken)
      const data = await this.request('GET', `/v7/chats?${query.toString()}`)
      const batch = Array.isArray(data.items) ? data.items : []
      items.push(...batch)
      pageToken = String(data.next_page_token ?? '')
      if (!pageToken || batch.length === 0) break
    }
    return items
  }

  async getChat(chatId) {
    const data = await this.request('GET', `/v7/chats/${pathSegment(chatId)}`)
    return { id: String(data.id ?? chatId), name: String(data.name ?? ''), type: String(data.type ?? '') }
  }

  /**
   * Members of a chat. For a direct chat the platform returns the user on the
   * other side (and maybe the app); callers use the single user identity to
   * label a chat whose own `name` is empty.
   */
  async getChatMembers(chatId, { pageSize = 100, maxPages = 3 } = {}) {
    const members = []
    let pageToken = ''
    for (let page = 0; page < maxPages; page += 1) {
      const query = new URLSearchParams({ page_size: String(pageSize) })
      if (pageToken) query.set('page_token', pageToken)
      const data = await this.request(
        'GET',
        `/v7/chats/${pathSegment(chatId)}/members?${query.toString()}`,
      )
      const batch = Array.isArray(data.items)
        ? data.items
        : Array.isArray(data.members)
          ? data.members
          : Array.isArray(data)
            ? data
            : []
      for (const item of batch) {
        const identity = item?.identity && typeof item.identity === 'object' ? item.identity : item
        if (!identity || typeof identity !== 'object') continue
        const id = String(identity.id ?? '')
        if (!id) continue
        members.push({
          id,
          type: String(identity.type ?? ''),
          appId: String(identity.app_id ?? identity.appId ?? ''),
        })
      }
      pageToken = String(data.next_page_token ?? '')
      if (!pageToken || batch.length === 0) break
    }
    return members
  }

  /**
   * Fetch messages in [startMs, endMs], oldest first.
   * The platform takes second timestamps; we round outward so boundaries are
   * never lost, then let the store deduplicate the overlap.
   */
  async listMessages(chatId, { startMs, endMs = Date.now(), pageSize = DEFAULT_PAGE_SIZE, maxPages = 4 } = {}) {
    const items = []
    let pageToken = ''
    let truncated = false
    for (let page = 0; page < maxPages; page += 1) {
      const query = new URLSearchParams({
        start_time: String(Math.floor(startMs / 1000)),
        end_time: String(Math.ceil(endMs / 1000)),
        page_size: String(pageSize),
      })
      if (pageToken) query.set('page_token', pageToken)
      const data = await this.request(
        'GET',
        `/v7/chats/${pathSegment(chatId)}/messages?${query.toString()}`,
      )
      const batch = Array.isArray(data.items) && data.items.length > 0
        ? data.items
        : Array.isArray(data.messages)
          ? data.messages
          : []
      items.push(...batch)
      pageToken = String(data.next_page_token ?? '')
      if (!pageToken || batch.length === 0) break
    }
    if (pageToken && items.length > 0) truncated = true
    items.sort((a, b) => {
      // History items carry `ctime`; event-style payloads carry `send_time`.
      const at = normalizeSendTime(a.send_time ?? a.ctime ?? 0)
      const bt = normalizeSendTime(b.send_time ?? b.ctime ?? 0)
      if (at !== bt) return at - bt
      return String(a.id ?? '').localeCompare(String(b.id ?? ''))
    })
    Object.defineProperty(items, 'truncated', { value: truncated, enumerable: false })
    return items
  }

  async getMessage(chatId, messageId) {
    const data = await this.request(
      'GET',
      `/v7/chats/${pathSegment(chatId)}/messages/${pathSegment(messageId)}`,
    )
    return data
  }

  /**
   * Temporary download URL for a message resource (image/file) identified by
   * its platform storage key.
   * GET /v7/chats/{chat_id}/messages/{message_id}/resources/{key}/download
   */
  async getMediaDownloadUrl(chatId, messageId, storageKey, name = '') {
    let path =
      `/v7/chats/${pathSegment(chatId)}/messages/${pathSegment(messageId)}` +
      `/resources/${pathSegment(storageKey)}/download`
    const fileName = String(name ?? '').slice(0, 100)
    if (fileName) path += `?file_name=${encodeURIComponent(fileName)}`
    const data = await this.request('GET', path)
    return String(data?.url ?? '')
  }

  async sendText(chatId, text, { markdown = false } = {}) {
    const body = {
      type: 'text',
      content: {
        text: markdown ? { content: text, type: 'markdown' } : { content: text },
      },
      receiver: { receiver_id: String(chatId), type: 'chat' },
    }
    return this.request('POST', '/v7/messages/create', body)
  }

  async getUserName(userId) {
    const data = await this.request('GET', `/v7/users/${pathSegment(userId)}?status=active`)
    return String(data.user_name ?? data.name ?? '')
  }

  async listApps() {
    const items = []
    let pageToken = ''
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const query = new URLSearchParams({
        type: 'company_internal',
        page_size: '100',
        status: 'enable',
      })
      if (pageToken) query.set('page_token', pageToken)
      const data = await this.request('GET', `/v7/developer/apps?${query.toString()}`)
      const batch = Array.isArray(data.items) ? data.items : []
      items.push(...batch)
      pageToken = String(data.next_page_token ?? '')
      if (!pageToken || batch.length === 0) break
    }
    return items
  }
}

/** Split a long text into chunks while preferring newline boundaries. */
export function splitRunes(text, limit = 4500) {
  const value = String(text ?? '')
  if (!limit || value.length <= limit) return [value]
  const chunks = []
  let rest = value
  while (rest.length > limit) {
    let cut = limit
    const window = rest.slice(0, limit)
    const newline = window.lastIndexOf('\n')
    if (newline > Math.floor((limit * 4) / 5)) cut = newline + 1
    chunks.push(rest.slice(0, cut))
    rest = rest.slice(cut)
  }
  if (rest.length > 0) chunks.push(rest)
  return chunks
}
