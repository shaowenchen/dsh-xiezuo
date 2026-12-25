/**
 * Resolve the single "open platform domain" setting into the two concrete
 * endpoints the bridge uses:
 *   - HTTP API base:    https://<host>  (or http:// when the user asks for it)
 *   - Event WebSocket:  ws://<host>/v7/event/ws (or wss:// for https:// inputs)
 *
 * Input may be a bare host ("open-platform.example.com", "10.25.77.15:80")
 * or include a scheme ("http://10.25.77.15:80", "https://example.com"). Paths
 * are rejected: the event path and API routes are fixed defaults. There is no
 * built-in platform domain; it must come from the configuration.
 */

export const DEFAULT_EVENT_PATH = '/v7/event/ws'

export function resolveOpenPlatform(input) {
  let raw = String(input ?? '').trim()
  if (!raw) return null
  raw = raw.replace(/\/+$/, '')
  let scheme = ''
  const match = /^([A-Za-z][A-Za-z0-9+.-]*):\/\//.exec(raw)
  if (match) {
    scheme = match[1].toLowerCase()
    raw = raw.slice(match[0].length)
  }
  if (scheme && !['http', 'https', 'ws', 'wss'].includes(scheme)) return null
  if (!raw || /[/?#@\s]/.test(raw)) return null

  let host
  try {
    const probe = new URL(`${scheme === 'https' || scheme === 'wss' ? 'https' : 'http'}://${raw}`)
    if (probe.pathname !== '/' || probe.search || probe.hash) return null
    host = probe.host
  } catch {
    return null
  }
  if (!host) return null

  let apiScheme = 'https'
  let wsScheme = 'ws'
  if (scheme === 'http') {
    apiScheme = 'http'
  } else if (scheme === 'https') {
    apiScheme = 'https'
    wsScheme = 'wss'
  } else if (scheme === 'wss') {
    wsScheme = 'wss'
  }
  return {
    // Keep an explicit scheme so re-saving the same value derives the same
    // endpoints; a bare domain keeps the official defaults (https + ws).
    domain: scheme ? `${scheme}://${host}` : host,
    apiBase: `${apiScheme}://${host}`,
    wsEndpoint: `${wsScheme}://${host}${DEFAULT_EVENT_PATH}`,
  }
}
