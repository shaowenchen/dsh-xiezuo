/**
 * Create/reuse a DSH session and send it the chat-summary prompt, following
 * the dsh-tasks summarize implementation. The prompt itself is built from the
 * local SQLite cache by the bridge.
 */
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'

export const SUMMARY_SESSION_TITLE = 'xiezuo-summary'
export const GROUP_SUMMARY_PREFIX = 'xiezuo-'
export const GROUP_SUMMARY_MAX_NAME = 12
export const GROUP_SUMMARY_PERIODS = Object.freeze(['today', 'week', 'month', 'all'])

function isSessionNotFound(error) {
  const code = error && typeof error === 'object' ? (error.code ?? error.name ?? '') : ''
  const message = error instanceof Error ? error.message : String(error ?? '')
  return String(code).includes('not-found') || /session\/not-found|not found/i.test(message)
}

function service(ctx, name) {
  try {
    return typeof ctx?.get === 'function' ? ctx.get(name) : undefined
  } catch {
    return undefined
  }
}

/**
 * DSH treats archived sessions as read-only: an agent turn started on one is
 * rejected with `turn/end reason: blocked`. Reusing such a session id for a
 * summary or analysis would swallow the prompt without any reply, so callers
 * must recreate a live session instead.
 */
export function isArchivedSession(ctx, sessionId) {
  if (!sessionId) return false
  const registry = service(ctx, 'workspaceRegistry')
  if (!registry) return false
  try {
    const archived = registry.archivedSessionIds
    return Array.isArray(archived) && archived.includes(sessionId)
  } catch {
    return false
  }
}

export async function summaryWorkspace(ctx, sessionId) {
  const registry = service(ctx, 'workspaceRegistry')
  if (!registry || typeof registry.list !== 'function') return undefined
  try {
    const workspaces = registry.list()
    if (sessionId) {
      const member = workspaces.find(
        (workspace) =>
          workspace && Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(sessionId),
      )
      if (member) return member
    }
    return workspaces[0]
  } catch {
    return undefined
  }
}

export function workspaceDirectory(registry, workspace) {
  if (!workspace) return undefined
  if (
    workspace.defaultEnvironmentId !== undefined &&
    registry &&
    registry.environments &&
    typeof registry.environments.mainDirectory === 'function'
  ) {
    try {
      const directory = registry.environments.mainDirectory(workspace.defaultEnvironmentId)
      if (typeof directory === 'string' && directory) return directory
    } catch {
      /* fall back to workspace.path (pre-0.4 layout) */
    }
  }
  return typeof workspace.path === 'string' && workspace.path ? workspace.path : undefined
}

/**
 * Short session title for a group summary: `xiezuo-<group name>`, capped so
 * long group names do not create unwieldy session titles.
 */
export function groupSummaryTitle(name) {
  const clean = String(name ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const characters = Array.from(clean || '群聊')
  const shortName =
    characters.length > GROUP_SUMMARY_MAX_NAME
      ? `${characters.slice(0, GROUP_SUMMARY_MAX_NAME - 1).join('')}…`
      : characters.join('')
  return `${GROUP_SUMMARY_PREFIX}${shortName}`
}

async function deliverSummary({ ctx, getSessionId, setSessionId, content, title }) {
  const sessionController = service(ctx, 'sessionController')
  if (
    !sessionController ||
    typeof sessionController.create !== 'function' ||
    typeof sessionController.prompt !== 'function'
  ) {
    throw new Error('DSH session controller is unavailable')
  }
  const signal = new AbortController().signal
  const prompt = (sessionId) =>
    sessionController.prompt(
      {
        requestId: randomUUID(),
        sessionId,
        mode: 'queue',
        content,
      },
      signal,
    )

  const registry = service(ctx, 'workspaceRegistry')
  let sessionId = getSessionId()
  let created = false
  if (sessionId && isArchivedSession(ctx, sessionId)) {
    sessionId = null
  }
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
      if (!grouped) sessionId = null
    }
    if (sessionId) {
      try {
        await prompt(sessionId)
      } catch (error) {
        if (!isSessionNotFound(error)) throw error
        sessionId = null
      }
    }
  }
  if (!sessionId) {
    const workspace = await summaryWorkspace(ctx)
    const cwd = workspaceDirectory(registry, workspace) || process.env.DSH_HOME || os.homedir()
    try {
      await fs.mkdir(cwd, { recursive: true })
    } catch {
      /* existing directory or no permission; session create will report it */
    }
    const createdSession = await sessionController.create({ cwd })
    sessionId = createdSession && createdSession.sessionId
    if (!sessionId) throw new Error('failed to create summary session')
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
    setSessionId(sessionId)
    created = true
    await prompt(sessionId)
  }
  return { sessionId, created }
}

/**
 * Summarize the selected cache slice in a DSH session.
 * @param {object} input
 * @param {object} input.ctx plugin context (for sessionController/workspaceRegistry)
 * @param {object} input.bridge XiezuoBridge with buildSummaryPrompt/getSummarySessionId/setSummarySessionId
 * @param {object} input.options period/groupId/senderId
 */
export async function summarizeStatsInSession({ ctx, bridge, options = {} }) {
  const built = bridge.buildSummaryPrompt({
    period: options.period,
    groupId: options.groupId,
    senderId: options.senderId,
  })
  if (!built || !built.prompt) throw new Error('summary prompt is empty')
  if (!built.messages) throw new Error('no messages in the selected range')

  const content = [{ type: 'text', text: built.prompt }]
  const result = await deliverSummary({
    ctx,
    getSessionId: () => bridge.getSummarySessionId(),
    setSessionId: (sessionId) => bridge.setSummarySessionId(sessionId),
    content,
    title: SUMMARY_SESSION_TITLE,
  })
  return {
    ok: true,
    ...result,
    title: SUMMARY_SESSION_TITLE,
    period: built.period,
    messages: built.messages,
    included: built.included,
    truncated: built.truncated,
    filters: built.filters,
  }
}

/**
 * Summarize one group chat for today / this week / this month in a session
 * dedicated to that group. Each group keeps its own reusable session title
 * (`xiezuo-<short group name>`) in the first workspace.
 * @param {object} input
 * @param {object} input.ctx plugin context
 * @param {object} input.bridge XiezuoBridge
 * @param {object} input.options chatId/period
 */
export async function summarizeChatInSession({ ctx, bridge, options = {} }) {
  const chatId = String(options.chatId ?? '').trim()
  if (!chatId) throw new Error('chat id is required')
  const period = String(options.period ?? 'today')
  if (!GROUP_SUMMARY_PERIODS.includes(period)) {
    throw new Error('summary period must be today, week, month or all')
  }
  const chat = typeof bridge.getChat === 'function' ? bridge.getChat(chatId) : null
  if (chat && chat.type && chat.type !== 'group') throw new Error('chat is not a group')
  const built = bridge.buildSummaryPrompt({ period, groupId: chatId, senderId: '' })
  if (!built || !built.prompt) throw new Error('summary prompt is empty')
  if (!built.messages) throw new Error('no messages in the selected range')

  const chatName = built.filters?.groupName || chat?.name || chatId
  const title = groupSummaryTitle(chatName)
  const content = [{ type: 'text', text: built.prompt }]
  const result = await deliverSummary({
    ctx,
    getSessionId: () => bridge.getGroupSummarySessionId(chatId),
    setSessionId: (sessionId) => bridge.setGroupSummarySessionId(chatId, sessionId),
    content,
    title,
  })
  return {
    ok: true,
    ...result,
    chatId,
    chatName,
    title,
    period: built.period,
    messages: built.messages,
    included: built.included,
    truncated: built.truncated,
    filters: built.filters,
  }
}
