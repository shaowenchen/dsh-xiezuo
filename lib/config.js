/**
 * Plugin configuration schema for dsh-xiezuo.
 *
 * Everything is `.volatile()`: the panel saves app credentials and endpoints
 * through the profile's config editor and the running bridge re-reads them
 * without a process restart.
 */
import Schema from '@deepseek-ai/schemastery'

export const Config = Schema.object({
  domain: Schema.string().default('').volatile().description(
    'Required open platform domain of your WPS 365 deployment (hostname, host:port, or http(s)://host:port). There is no built-in default. The API base and event WebSocket endpoints are derived from it: https://<domain> and ws://<domain>/v7/event/ws (wss:// for https:// input).',
  ),
  appId: Schema.string().default('').volatile().description(
    'WPS 365 app id (APPID / AK) of the app whose event subscription and chat messages this panel uses.',
  ),
  appSecret: Schema.string().default('').volatile().description(
    'WPS 365 app secret (APPKEY / SK). Used for the OAuth token, KSO-1 request signatures, and event decryption.',
  ),
  wsEndpoint: Schema.string().default('').volatile().description(
    'Legacy field; not configured directly. The event WebSocket endpoint is derived from the open platform domain.',
  ),
  apiBase: Schema.string().default('').volatile().description(
    'Legacy field; not configured directly. The open API base is derived from the open platform domain.',
  ),
  pollSec: Schema.number().step(1).min(30).max(3600).default(300).volatile().description(
    'How often (seconds) to refresh the chat list and incrementally cache all chats in the background.',
  ),
  lookbackHours: Schema.number().step(1).min(1).max(168).default(24).volatile().description(
    'How many hours of history to load the first time a chat is opened.',
  ),
  cacheEnabled: Schema.boolean().default(true).volatile().description(
    'Persist messages, names and images locally. When false the cache is wiped and everything stays in process memory only.',
  ),
})

/** Read a Cordis config field that may be a plain value or a volatile ref. */
export function readConfigValue(value, fallback) {
  let resolved = value
  if (resolved && typeof resolved === 'object' && typeof resolved.get === 'function') {
    try {
      resolved = resolved.get()
    } catch {
      return fallback
    }
  }
  return resolved === undefined || resolved === null ? fallback : resolved
}
