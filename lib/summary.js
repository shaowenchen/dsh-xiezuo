/**
 * Create/reuse a DSH session and send it the chat-summary prompt, following
 * the dsh-tasks summarize implementation. The prompt itself is built from the
 * local SQLite cache by the bridge.
 */
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'

export const SUMMARY_SESSION_TITLE = 'xiezuo-summary'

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

async function summaryWorkspace(ctx, sessionId) {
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

function workspaceDirectory(registry, workspace) {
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
 * Summarize the selected cache slice in a DSH session.
 * @param {object} input
 * @param {object} input.ctx plugin context (for sessionController/workspaceRegistry)
 * @param {object} input.bridge XiezuoBridge with buildSummaryPrompt/getSummarySessionId/setSummarySessionId
 * @param {object} input.options period/groupId/senderId
 */
export async function summarizeStatsInSession({ ctx, bridge, options = {} }) {
  const sessionController = service(ctx, 'sessionController')
  if (
    !sessionController ||
    typeof sessionController.create !== 'function' ||
    typeof sessionController.prompt !== 'function'
  ) {
    throw new Error('DSH session controller is unavailable')
  }
  const built = bridge.buildSummaryPrompt({
    period: options.period,
    groupId: options.groupId,
    senderId: options.senderId,
  })
  if (!built || !built.prompt) throw new Error('summary prompt is empty')
  if (!built.messages) throw new Error('no messages in the selected range')

  const content = [{ type: 'text', text: built.prompt }]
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
  let sessionId = bridge.getSummarySessionId()
  let created = false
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
        await sessionController.rename({ sessionId, title: SUMMARY_SESSION_TITLE })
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
    bridge.setSummarySessionId(sessionId)
    created = true
    await prompt(sessionId)
  }
  return {
    ok: true,
    sessionId,
    title: SUMMARY_SESSION_TITLE,
    created,
    period: built.period,
    messages: built.messages,
    included: built.included,
    truncated: built.truncated,
    filters: built.filters,
  }
}
