/**
 * WPS 365 event WebSocket client.
 *
 * Protocol (same as the official `open-event-sdk-go` used by the copilot SRE
 * bot):
 *   - connect to ws(s)://openapi.wps.cn/v7/event/ws with KSO-1 handshake
 *     headers (`X-Kso-Date`, `X-Kso-Authorization`, optional `X-Ack-Mode`);
 *   - server pushes JSON envelopes {topic, operation, time, nonce, signature,
 *     encrypted_data}; verify + decrypt; call the handler; answer with
 *     {"type":"ack","nonce":...,"code":200|500};
 *   - server pings are answered with pong automatically (`ws` does that);
 *   - a `goaway` message with reason `connection_replaced` means another
 *     client took over: stop reconnecting. Other goaways reconnect.
 */
import WebSocket from 'ws'
import { decryptEvent, kso1WebSocketHeaders, verifyEventSignature } from './kso.js'

const DEFAULTS = {
  ackMode: true,
  autoReconnect: true,
  reconnectBaseMs: 1000,
  reconnectMaxMs: 60000,
  pongWaitMs: 120000,
  handshakeTimeoutMs: 15000,
}

export class WpsEventSocket {
  constructor(options = {}) {
    const opts = { ...DEFAULTS, ...options }
    this.appId = String(opts.appId ?? '')
    this.appSecret = String(opts.appSecret ?? '')
    this.endpoint = String(opts.endpoint || 'ws://openapi.wps.cn/v7/event/ws')
    this.ackMode = opts.ackMode !== false
    this.autoReconnect = opts.autoReconnect !== false
    this.reconnectBaseMs = Number(opts.reconnectBaseMs) || DEFAULTS.reconnectBaseMs
    this.reconnectMaxMs = Number(opts.reconnectMaxMs) || DEFAULTS.reconnectMaxMs
    this.pongWaitMs = Number(opts.pongWaitMs) || DEFAULTS.pongWaitMs
    this.handshakeTimeoutMs = Number(opts.handshakeTimeoutMs) || DEFAULTS.handshakeTimeoutMs
    this.onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : null
    this.onStatus = typeof opts.onStatus === 'function' ? opts.onStatus : null
    this.logger = opts.logger ?? null
    this.WebSocketImpl = opts.WebSocketImpl ?? WebSocket

    this.ws = null
    this.started = false
    this.stopped = false
    this.connected = false
    this.connectedSince = 0
    this.everConnected = false
    this.replaced = false
    this.fatal = false
    this.reconnectAttempt = 0
    this.reconnectTimer = null
    this.livenessTimer = null
    this.lastError = ''
    this.lastEventAt = 0
    this.eventsReceived = 0
    this.eventsFailed = 0
    this.reconnects = 0
  }

  start() {
    if (this.started) return
    this.started = true
    this.stopped = false
    this.replaced = false
    this.fatal = false
    this._connect()
  }

  stop() {
    this.stopped = true
    this.started = false
    this.connected = false
    this._clearConnectTimers()
    const socket = this.ws
    this.ws = null
    if (socket) {
      try {
        socket.close()
      } catch {
        /* already closed */
      }
      try {
        socket.terminate?.()
      } catch {
        /* already closed */
      }
    }
    this._emitStatus()
  }

  isConnected() {
    return this.connected
  }

  status() {
    return {
      connected: this.connected,
      connectedSince: this.connectedSince,
      endpoint: this.endpoint,
      eventsReceived: this.eventsReceived,
      eventsFailed: this.eventsFailed,
      lastEventAt: this.lastEventAt,
      lastError: this.lastError,
      reconnects: this.reconnects,
      fatal: this.fatal,
      replaced: this.replaced,
      reconnectDisabled: this.fatal || this.replaced || !this.autoReconnect,
    }
  }

  _emitStatus() {
    try {
      this.onStatus?.(this.status())
    } catch (error) {
      this.logger?.warn?.(`xiezuo ws: status callback failed: ${error?.message ?? error}`)
    }
  }

  _clearLiveness() {
    if (this.livenessTimer) {
      clearTimeout(this.livenessTimer)
      this.livenessTimer = null
    }
  }

  _clearConnectTimers() {
    this._clearLiveness()
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  _touch() {
    this._clearLiveness()
    if (!this.connected) return
    this.livenessTimer = setTimeout(() => {
      this.livenessTimer = null
      if (!this.connected) return
      this.lastError = 'heartbeat timeout'
      this.logger?.warn?.('xiezuo ws: no data for pong wait window, reconnecting')
      try {
        this.ws?.terminate()
      } catch {
        /* ignore */
      }
    }, this.pongWaitMs)
    this.livenessTimer.unref?.()
  }

  _connect() {
    if (this.stopped || this.replaced) return
    let url
    try {
      url = new URL(this.endpoint)
    } catch (error) {
      this.lastError = `invalid endpoint: ${error.message}`
      this.logger?.error?.(`xiezuo ws: ${this.lastError}`)
      this._emitStatus()
      return
    }
    const signedURI = `${url.pathname || '/'}${url.search || ''}`
    let headers
    try {
      headers = kso1WebSocketHeaders({
        appId: this.appId,
        appSecret: this.appSecret,
        uri: signedURI,
        ackMode: this.ackMode,
      })
    } catch (error) {
      this.lastError = `sign failed: ${error.message}`
      this.logger?.error?.(`xiezuo ws: ${this.lastError}`)
      this._emitStatus()
      return
    }

    let socket
    try {
      socket = new this.WebSocketImpl(this.endpoint, {
        headers,
        handshakeTimeout: this.handshakeTimeoutMs,
      })
    } catch (error) {
      this.lastError = `dial failed: ${error.message}`
      this.logger?.warn?.(`xiezuo ws: ${this.lastError}`)
      this._scheduleReconnect()
      return
    }
    this.ws = socket

    socket.on('open', () => {
      if (this.ws !== socket) return
      this.connected = true
      this.connectedSince = Date.now()
      this.lastError = ''
      this.reconnectAttempt = 0
      if (this.everConnected) this.reconnects += 1
      this.everConnected = true
      this._touch()
      this.logger?.info?.(`xiezuo ws: connected to ${this.endpoint}`)
      this._emitStatus()
    })

    socket.on('ping', () => {
      if (this.ws === socket) this._touch()
    })

    socket.on('message', (data, isBinary) => {
      if (this.ws !== socket) return
      this._touch()
      if (isBinary) return
      this._handleMessage(Buffer.isBuffer(data) ? data.toString('utf8') : String(data))
    })

    socket.on('close', () => {
      if (this.ws === socket) this.ws = null
      const wasConnected = this.connected
      this.connected = false
      this.connectedSince = 0
      this._clearLiveness()
      if (wasConnected) this.logger?.info?.('xiezuo ws: connection closed')
      this._emitStatus()
      if (!this.stopped && !this.replaced && !this.fatal && this.autoReconnect) this._scheduleReconnect()
    })

    socket.on('error', (error) => {
      const message = String(error?.message ?? error)
      this.lastError = message
      const status = /Unexpected server response: (\d+)/.exec(message)
      if (status && (status[1] === '401' || status[1] === '403')) {
        // Bad credentials or a forbidden app: retrying the same handshake
        // forever only hides the problem. Stop until the user reconnects.
        this.fatal = true
        this.autoReconnect = false
        this.lastError = `handshake failed: HTTP ${status[1]}`
      }
      this.logger?.warn?.(`xiezuo ws: ${this.lastError}`)
    })
  }

  _scheduleReconnect() {
    if (this.stopped || this.replaced || !this.autoReconnect || this.reconnectTimer) return
    const base = Math.min(
      this.reconnectMaxMs,
      this.reconnectBaseMs * 2 ** Math.min(this.reconnectAttempt, 10),
    )
    const jitter = 0.2
    const delay = Math.max(100, Math.round(base * (1 - jitter + Math.random() * jitter * 2)))
    this.reconnectAttempt += 1
    this.logger?.info?.(`xiezuo ws: reconnecting in ${delay}ms (attempt ${this.reconnectAttempt})`)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this._connect()
    }, delay)
    this.reconnectTimer.unref?.()
  }

  _handleMessage(raw) {
    let envelope
    try {
      envelope = JSON.parse(raw)
    } catch {
      this.logger?.warn?.('xiezuo ws: dropped malformed message (not JSON)')
      return
    }
    if (!envelope || typeof envelope !== 'object') return

    if (envelope.type === 'goaway') {
      this.logger?.info?.(
        `xiezuo ws: goaway reason=${envelope.reason ?? ''} reconnect_ms=${envelope.reconnect_ms ?? 0}`,
      )
      if (envelope.reason === 'connection_replaced') {
        this.replaced = true
        this.lastError = 'connection replaced by another client'
        this.autoReconnect = false
      } else if (Number(envelope.reconnect_ms) > 0) {
        this.reconnectBaseMs = Number(envelope.reconnect_ms)
      }
      return
    }

    const { topic, operation, time, nonce, signature, encrypted_data: encryptedData } = envelope
    if (!topic || !operation) {
      this.eventsFailed += 1
      this.logger?.warn?.('xiezuo ws: dropped envelope with empty topic or operation')
      return
    }
    if (!verifyEventSignature({
      appId: this.appId,
      appSecret: this.appSecret,
      topic,
      nonce,
      time,
      encryptedData,
      signature,
    })) {
      this.eventsFailed += 1
      this.lastError = 'event signature mismatch'
      this.logger?.warn?.(`xiezuo ws: signature mismatch for ${topic}.${operation}, not acked`)
      return
    }

    let data
    try {
      data = decryptEvent({ appSecret: this.appSecret, encryptedData, nonce })
    } catch (error) {
      this.eventsFailed += 1
      this.lastError = `event decrypt failed: ${error.message}`
      this.logger?.warn?.(`xiezuo ws: decrypt failed for ${topic}.${operation}: ${error.message}`)
      return
    }

    this.eventsReceived += 1
    this.lastEventAt = Date.now()
    const event = { topic, operation, time: Number(time) || 0, data }
    let handlerError = null
    try {
      const result = this.onEvent?.(event)
      if (result && typeof result.then === 'function') {
        result.catch((error) => {
          this.eventsFailed += 1
          this.lastError = `event handler failed: ${error?.message ?? error}`
          this.logger?.warn?.(`xiezuo ws: handler failed for ${topic}.${operation}: ${error?.message ?? error}`)
        })
      }
    } catch (error) {
      handlerError = error
      this.eventsFailed += 1
      this.lastError = `event handler failed: ${error?.message ?? error}`
      this.logger?.warn?.(`xiezuo ws: handler failed for ${topic}.${operation}: ${error?.message ?? error}`)
    }

    if (this.ackMode && nonce) {
      const ack = { type: 'ack', nonce, code: handlerError ? 500 : 200 }
      if (handlerError) ack.msg = String(handlerError.message ?? handlerError).slice(0, 256)
      try {
        this.ws?.send(JSON.stringify(ack))
      } catch (error) {
        this.logger?.warn?.(`xiezuo ws: failed to send ack: ${error?.message ?? error}`)
      }
    }
    this._emitStatus()
  }
}
