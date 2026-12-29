/**
 * Per-group DSH analysis sessions used by the inline conversation tab.
 * The session is created/reused without sending a prompt; the panel inserts
 * quoted chat messages into its native composer.
 */
import fs from 'node:fs/promises'
import os from 'node:os'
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
