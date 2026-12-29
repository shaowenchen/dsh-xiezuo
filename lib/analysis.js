/**
 * Per-group DSH analysis sessions used by the inline conversation tab.
 * The session is created/reused without sending a prompt; the panel inserts
 * quoted chat messages into its native composer.
 */
import fs from 'node:fs/promises'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import {
  GROUP_SUMMARY_PREFIX,
  isArchivedSession,
  summaryWorkspace,
  workspaceDirectory,
} from './summary.js'

export const GROUP_ANALYSIS_SUFFIX = '-分析'
export const GROUP_ANALYSIS_MAX_NAME = 10

function service(ctx, name) {
  try {
    return typeof ctx?.get === 'function' ? ctx.get(name) : undefined
  } catch {
    return undefined
  }
}

export function groupAnalysisTitle(name) {
  const clean = String(name ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const characters = Array.from(clean || '群聊')
  const shortName =
    characters.length > GROUP_ANALYSIS_MAX_NAME
      ? `${characters.slice(0, GROUP_ANALYSIS_MAX_NAME - 1).join('')}…`
      : characters.join('')
  return `${GROUP_SUMMARY_PREFIX}${shortName}${GROUP_ANALYSIS_SUFFIX}`
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.freeze(value)
  for (const child of Object.values(value)) deepFreeze(child)
  return value
}

export function createAnalysisContextMessage(text) {
  const content = String(text ?? '')
  return deepFreeze({
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text: `<system-reminder>\n${content}\n</system-reminder>` }],
    source: {
      kind: 'xiezuo-analysis-chat',
      form: 'snapshot',
      sections: [{ name: 'xiezuo-analysis-chat', text: content }],
    },
  })
}

/**
 * Inject the current group chat snapshot into each analysis-session turn when
 * the cached chat content changed, so the embedded analysis can answer from
 * the live chat without requiring a manual quote.
 */
export function registerAnalysisContext(ctx, bridge) {
  if (typeof ctx?.on !== 'function') return () => {}
  const injected = new Map()
  const listener = async (payload, next) => {
    const step = Number(payload?.step ?? 1)
    const agent = payload?.agent
    const sessionId = String(agent?.session?.id ?? agent?.session?.header?.id ?? '')
    if (!sessionId || step !== 1) return next()
    let chatId = ''
    try {
      chatId = bridge.getAnalysisChatIdForSession?.(sessionId) || ''
    } catch {
      chatId = ''
    }
    if (!chatId) return next()
    const decision = await next()
    if (!decision || decision.kind === 'reject' || payload?.signal?.aborted) return decision
    let context
    try {
      context = bridge.buildAnalysisChatContext?.(chatId)
    } catch (error) {
      ctx.logger?.debug?.(`xiezuo: analysis context unavailable: ${error?.message ?? error}`)
      return decision
    }
    if (!context || !context.text) return decision
    if (injected.get(sessionId) === context.signature) return decision
    injected.set(sessionId, context.signature)
    return {
      ...decision,
      messages: [...(Array.isArray(decision.messages) ? decision.messages : []), createAnalysisContextMessage(context.text)],
    }
  }
  const off = ctx.on('agent/pre-step', listener)
  return () => {
    if (typeof off === 'function') off()
    injected.clear()
  }
}

/**
 * Ensure one reusable analysis session for a group chat in the first workspace.
 * @param {object} input
 * @param {object} input.ctx plugin context (sessionController/workspaceRegistry)
 * @param {object} input.bridge XiezuoBridge with getChat and group analysis session storage
 * @param {object} input.options chatId/fresh
 */
export async function ensureGroupAnalysisSession({ ctx, bridge, options = {} }) {
  const chatId = String(options.chatId ?? '').trim()
  if (!chatId) throw new Error('chat id is required')
  const chat = typeof bridge.getChat === 'function' ? bridge.getChat(chatId) : null
  if (chat && chat.type && chat.type !== 'group') throw new Error('chat is not a group')
  const chatName = chat?.name || chatId
  const title = groupAnalysisTitle(chatName)
  const registry = service(ctx, 'workspaceRegistry')
  let sessionId =
    options.fresh || typeof bridge.getGroupAnalysisSessionId !== 'function'
      ? ''
      : bridge.getGroupAnalysisSessionId(chatId)
  if (sessionId && isArchivedSession(ctx, sessionId)) sessionId = ''
  if (sessionId) {
    if (registry && typeof registry.list === 'function') {
      let grouped = false
      try {
        grouped = registry
          .list()
          .some(
            (workspace) =>
              workspace && Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(sessionId),
          )
      } catch {
        grouped = true
      }
      if (!grouped) sessionId = ''
    }
  }
  if (sessionId) {
    return {
      ok: true,
      sessionId,
      title,
      created: false,
      chatId,
      chatName,
    }
  }
  const sessionController = service(ctx, 'sessionController')
  if (!sessionController || typeof sessionController.create !== 'function') {
    throw new Error('DSH session controller is unavailable')
  }
  const workspace = await summaryWorkspace(ctx)
  const cwd = workspaceDirectory(registry, workspace) || process.env.DSH_HOME || os.homedir()
  try {
    await fs.mkdir(cwd, { recursive: true })
  } catch {
    /* existing directory or no permission; session create will report it */
  }
  const createdSession = await sessionController.create({ cwd })
  sessionId = createdSession && createdSession.sessionId
  if (!sessionId) throw new Error('failed to create analysis session')
  if (typeof sessionController.rename === 'function') {
    try {
      await sessionController.rename({ sessionId, title })
    } catch {
      /* title rename is optional */
    }
  }
  if (workspace && typeof workspace.attachSession === 'function') {
    try {
      await workspace.attachSession(sessionId)
    } catch {
      /* attaching is optional */
    }
  }
  if (typeof bridge.setGroupAnalysisSessionId === 'function') {
    bridge.setGroupAnalysisSessionId(chatId, sessionId)
  }
  return {
    ok: true,
    sessionId,
    title,
    created: true,
    chatId,
    chatName,
  }
}
