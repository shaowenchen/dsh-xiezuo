import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { summarizeStatsInSession, SUMMARY_SESSION_TITLE } from '../lib/summary.js'

function fakeSetup({ notFoundOnce = false } = {}) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-xiezuo-summary-'))
  const initialId = notFoundOnce ? 'session-old' : ''
  const state = {
    sessionId: '',
    created: 0,
    prompts: [],
    renamed: [],
    attached: [],
    cwd,
  }
  const workspace = {
    path: cwd,
    sessionIds: initialId ? [initialId] : [],
    async attachSession(id) {
      state.attached.push(id)
      workspace.sessionIds.push(id)
    },
  }
  let promptCalls = 0
  const sessionController = {
    async create() {
      state.created += 1
      state.sessionId = `session-${state.created}`
      return { sessionId: state.sessionId }
    },
    async prompt(payload) {
      promptCalls += 1
      if (notFoundOnce && promptCalls === 1) {
        const error = new Error('session/not-found')
        error.code = 'session/not-found'
        throw error
      }
      state.prompts.push(payload)
      return { ok: true }
    },
    async rename(payload) {
      state.renamed.push(payload)
    },
  }
  const ctx = {
    get(name) {
      if (name === 'sessionController') return sessionController
      if (name === 'workspaceRegistry') {
        return {
          list: () => [workspace],
          environments: { mainDirectory: () => cwd },
        }
      }
      return undefined
    },
  }
  let storedId = initialId
  const bridge = {
    getSummarySessionId: () => storedId,
    setSummarySessionId: (id) => {
      storedId = String(id)
    },
    buildSummaryPrompt: () => ({
      prompt: 'summarize this chat',
      period: 'today',
      messages: 3,
      included: 3,
      truncated: false,
      filters: { groupName: '群一', senderName: '' },
    }),
  }
  return { ctx, bridge, state, cwd, cleanup: () => fs.rmSync(cwd, { recursive: true, force: true }) }
}

test('summary creates a titled session, attaches it, and reuses it next time', async () => {
  const setup = fakeSetup()
  try {
    const first = await summarizeStatsInSession({
      ctx: setup.ctx,
      bridge: setup.bridge,
      options: { period: 'today' },
    })
    assert.equal(first.ok, true)
    assert.equal(first.sessionId, 'session-1')
    assert.equal(first.created, true)
    assert.equal(first.title, SUMMARY_SESSION_TITLE)
    assert.equal(setup.state.created, 1)
    assert.equal(setup.state.prompts.length, 1)
    assert.equal(setup.state.prompts[0].content[0].text, 'summarize this chat')
    assert.equal(setup.state.renamed[0].title, SUMMARY_SESSION_TITLE)
    assert.deepEqual(setup.state.attached, ['session-1'])
    assert.equal(setup.bridge.getSummarySessionId(), 'session-1')

    const second = await summarizeStatsInSession({
      ctx: setup.ctx,
      bridge: setup.bridge,
      options: { period: 'week' },
    })
    assert.equal(second.created, false)
    assert.equal(second.sessionId, 'session-1')
    assert.equal(setup.state.created, 1)
    assert.equal(setup.state.prompts.length, 2)
  } finally {
    setup.cleanup()
  }
})

test('a not-found session is recreated and a missing session controller errors', async () => {
  const setup = fakeSetup({ notFoundOnce: true })
  try {
    const result = await summarizeStatsInSession({ ctx: setup.ctx, bridge: setup.bridge, options: {} })
    assert.equal(result.created, true)
    assert.equal(result.sessionId, 'session-1')
    assert.equal(setup.state.created, 1)
    assert.equal(setup.state.prompts.length, 1)
  } finally {
    setup.cleanup()
  }
  const badCtx = { get: () => undefined }
  const bridge = {
    buildSummaryPrompt: () => ({ prompt: 'x', messages: 1, included: 1, period: 'today' }),
    getSummarySessionId: () => '',
    setSummarySessionId: () => {},
  }
  await assert.rejects(
    () => summarizeStatsInSession({ ctx: badCtx, bridge, options: {} }),
    /session controller is unavailable/,
  )
})
