/**
 * dsh-xiezuo — host half.
 *
 * Keeps one bridge per plugin instance: it opens the WPS 365 event WebSocket
 * with the configured app, lists the chats the app belongs to, loads history
 * for chats the panel opens, and sends messages from the same identity. The
 * authenticated `/api/dsh.xiezuo` route serves the sidebar panel and saves
 * app settings through the profile config editor.
 */
import { Config, readConfigValue } from './config.js'
import { XiezuoBridge } from './bridge.js'
import { resolveOpenPlatform } from './endpoints.js'
import { summarizeStatsInSession, summarizeChatInSession } from './summary.js'
import { ensureGroupAnalysisSession, registerAnalysisContext } from './analysis.js'
import fs from 'node:fs/promises'

export const name = 'dsh-xiezuo'

/** No hard service requirements: the route registers when `connection` exists. */
export const inject = []

export { Config }

const ROUTE = '/api/dsh.xiezuo'

function jsonResponse(payload, status = 200) {
  return Response.json(payload, { status, headers: { 'cache-control': 'no-store' } })
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function getService(ctx, name) {
  try {
    return typeof ctx.get === 'function' ? ctx.get(name) : undefined
  } catch {
    return undefined
  }
}

async function readJsonBody(request) {
  const text = await request.text()
  if (!text) return {}
  const parsed = JSON.parse(text)
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
}


export function apply(ctx, config) {
  const getRawConfig = () => ({
    domain: readConfigValue(config?.domain, ''),
    appId: readConfigValue(config?.appId, ''),
    appSecret: readConfigValue(config?.appSecret, ''),
    pollSec: readConfigValue(config?.pollSec, undefined),
    lookbackHours: readConfigValue(config?.lookbackHours, undefined),
    cacheEnabled: readConfigValue(config?.cacheEnabled, true),
  })

  const bridge = new XiezuoBridge({
    getConfig: getRawConfig,
    logger: ctx.logger,
  })

  ctx.effect(() => {
    bridge.configure()
    return () => bridge.dispose()
  }, 'dsh-xiezuo: bridge')

  ctx.effect(() => registerAnalysisContext(ctx, bridge), 'dsh-xiezuo: analysis context')

  async function saveSettings(body) {
    const current = getRawConfig()
    const currentSecret = String(current.appSecret ?? '').trim()
    const domainRaw =
      typeof body.domain === 'string' ? body.domain.trim() : String(current.domain ?? '').trim()
    if (!domainRaw) {
      return jsonResponse({ ok: false, error: 'open platform domain is required' }, 400)
    }
    const resolved = resolveOpenPlatform(domainRaw)
    if (!resolved) {
      return jsonResponse(
        { ok: false, error: 'domain must be a hostname or http(s) URL without a path or query' },
        400,
      )
    }
    const next = {
      appId: typeof body.appId === 'string' ? body.appId.trim() : String(current.appId ?? '').trim(),
      appSecret:
        typeof body.appSecret === 'string' && body.appSecret.trim() !== ''
          ? body.appSecret.trim()
          : currentSecret,
      domain: resolved.domain,
      wsEndpoint: resolved.wsEndpoint,
      apiBase: resolved.apiBase,
      pollSec: 'pollSec' in body ? Number(body.pollSec) : Number(current.pollSec),
      lookbackHours: 'lookbackHours' in body ? Number(body.lookbackHours) : Number(current.lookbackHours),
      cacheEnabled:
        'cacheEnabled' in body ? Boolean(body.cacheEnabled) : current.cacheEnabled !== false,
    }
    if (next.appId && !next.appSecret) {
      return jsonResponse({ ok: false, error: 'app secret is required when an app id is set' }, 400)
    }
    if (!Number.isFinite(next.pollSec) || next.pollSec < 30 || next.pollSec > 3600) {
      return jsonResponse({ ok: false, error: 'pollSec must be between 30 and 3600' }, 400)
    }
    if (!Number.isFinite(next.lookbackHours) || next.lookbackHours < 1 || next.lookbackHours > 168) {
      return jsonResponse({ ok: false, error: 'lookbackHours must be between 1 and 168' }, 400)
    }
    const editor = getService(ctx, 'configEditor')
    const entry = ctx.fiber?.entry
    if (!editor || typeof editor.edit !== 'function' || !entry) {
      return jsonResponse(
        { ok: false, error: 'Configuration cannot be saved in this profile (config editor unavailable)' },
        503,
      )
    }
    try {
      await editor.edit(entry, (raw) => ({
        ...(raw && typeof raw === 'object' ? raw : {}),
        domain: next.domain,
        appId: next.appId,
        appSecret: next.appSecret,
        // Endpoints are derived from the domain at runtime; do not persist
        // duplicate URL values in the profile config.
        wsEndpoint: '',
        apiBase: '',
        pollSec: Math.floor(next.pollSec),
        lookbackHours: Math.floor(next.lookbackHours),
        cacheEnabled: next.cacheEnabled,
      }))
    } catch (error) {
      return jsonResponse({ ok: false, error: errorMessage(error) }, 400)
    }
    bridge.configure()
    // Probe the token + chat list before answering so bad credentials surface
    // in the settings form instead of an empty chat list.
    let timer
    await Promise.race([
      bridge.refreshChats().catch(() => {}),
      new Promise((resolve) => {
        timer = setTimeout(resolve, 6000)
        timer.unref?.()
      }),
    ])
    clearTimeout(timer)
    return jsonResponse(bridge.getState())
  }

  async function handlePost(body) {
    const op = String(body.op ?? '')
    switch (op) {
      case 'save':
        return await saveSettings(body)
      case 'messages':
        return jsonResponse(await bridge.getMessages(body.chatId))
      case 'poll': {
        if (!body.chatId) return jsonResponse({ ...bridge.getState(), messages: [] })
        const result = await bridge.getMessages(body.chatId)
        return jsonResponse({
          ...bridge.getState(),
          ok: result.ok,
          ...(result.ok ? {} : { error: result.error }),
          chat: result.chat ?? null,
          messages: result.messages ?? [],
        })
      }
      case 'send': {
        if (!bridge.getState().configured) {
          return jsonResponse({ ok: false, error: 'app credentials are not configured' }, 400)
        }
        const result = await bridge.sendMessage(body.chatId, body.text)
        return jsonResponse({ ...result, state: bridge.getState() })
      }
      case 'read': {
        bridge.markRead(body.chatId)
        return jsonResponse(bridge.getState())
      }
      case 'active': {
        bridge.setActiveChat(body.chatId)
        return jsonResponse(bridge.getState())
      }
      case 'refresh': {
        await bridge.refreshChats()
        bridge.warmCacheNow()
        if (body.chatId && bridge.getState().configured) {
          await bridge.syncChat(body.chatId, { force: true })
        }
        return jsonResponse(bridge.getState())
      }
      case 'reconnect':
        return jsonResponse(bridge.reconnectSocket())
      case 'clearCache':
        return jsonResponse(bridge.clearLocalCache())
      case 'stats':
        return jsonResponse({
          ok: true,
          stats: bridge.getStats({
            period: body.period,
            groupId: body.groupId,
            senderId: body.senderId,
          }),
          cache: bridge.getCacheInfo(),
        })
      case 'summarizeStats':
        try {
          return jsonResponse(
            await summarizeStatsInSession({
              ctx,
              bridge,
              options: {
                period: body.period,
                groupId: body.groupId,
                senderId: body.senderId,
              },
            }),
          )
        } catch (error) {
          return jsonResponse({ ok: false, error: errorMessage(error) }, 400)
        }
      case 'summarizeChat':
        try {
          return jsonResponse(
            await summarizeChatInSession({
              ctx,
              bridge,
              options: {
                chatId: body.chatId,
                period: body.period,
              },
            }),
          )
        } catch (error) {
          return jsonResponse({ ok: false, error: errorMessage(error) }, 400)
        }
      case 'ensureAnalysis':
        try {
          return jsonResponse(
            await ensureGroupAnalysisSession({
              ctx,
              bridge,
              options: {
                chatId: body.chatId,
                fresh: body.fresh === true,
              },
            }),
          )
        } catch (error) {
          return jsonResponse({ ok: false, error: errorMessage(error) }, 400)
        }
      case 'quoteChat':
        try {
          return jsonResponse({
            ok: true,
            quote: bridge.buildChatQuote({
              chatId: body.chatId,
              period: body.period,
            }),
          })
        } catch (error) {
          return jsonResponse({ ok: false, error: errorMessage(error) }, 400)
        }
      default:
        return jsonResponse({ ok: false, error: `unknown op: ${op}` }, 400)
    }
  }

  ctx.inject(['connection'], (scope) => {
    scope.effect(
      () =>
        scope.connection.fetch.register({
          path: ROUTE,
          methods: ['GET', 'POST'],
          requestBody: 'buffered',
          async fetch(request) {
            try {
              if (request.method === 'GET') return jsonResponse(bridge.getState())
              let body
              try {
                body = await readJsonBody(request)
              } catch {
                return jsonResponse({ ok: false, error: 'invalid JSON body' }, 400)
              }
              return await handlePost(body)
            } catch (error) {
              ctx.logger?.warn?.(`dsh-xiezuo: route failed: ${errorMessage(error)}`)
              return jsonResponse({ ok: false, error: errorMessage(error) }, 500)
            }
          },
        }),
      'dsh-xiezuo: chat route',
    )
    scope.effect(
      () =>
        scope.connection.fetch.register({
          path: `${ROUTE}/media`,
          methods: ['GET'],
          requestBody: 'buffered',
          async fetch(request) {
            try {
              const url = new URL(request.url)
              const key = url.searchParams.get('key') || ''
              const file = bridge.getMediaFile(key)
              if (!file) {
                return new Response('not found', {
                  status: 404,
                  headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' },
                })
              }
              const bytes = await fs.readFile(file.path)
              return new Response(bytes, {
                status: 200,
                headers: {
                  'content-type': file.mime,
                  'content-length': String(bytes.length),
                  'cache-control': 'private, max-age=31536000, immutable',
                  'x-content-type-options': 'nosniff',
                },
              })
            } catch (error) {
              ctx.logger?.warn?.(`dsh-xiezuo: media route failed: ${errorMessage(error)}`)
              return new Response('media unavailable', {
                status: 404,
                headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' },
              })
            }
          },
        }),
      'dsh-xiezuo: media route',
    )
  })
}
