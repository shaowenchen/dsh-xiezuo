import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  summarizeStatsInSession,
  summarizeChatInSession,
  groupSummaryTitle,
  SUMMARY_SESSION_TITLE,
} from '../lib/summary.js'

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
  const secondWorkspace = {
    path: path.join(cwd, 'second'),
    sessionIds: [],
    attached: [],
    async attachSession(id) {
      secondWorkspace.attached.push(id)
      secondWorkspace.sessionIds.push(id)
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
  const archivedSessionIds = []
  const ctx = {
    get(name) {
      if (name === 'sessionController') return sessionController
      if (name === 'workspaceRegistry') {
        return {
          list: () => [workspace, secondWorkspace],
          environments: { mainDirectory: () => cwd },
          archivedSessionIds,
        }
      }
      return undefined
    },
  }
  let storedId = initialId
  const groupSessions = new Map()
  const groupNames = {
    c1: '群一',
    c2: '一个名字特别特别长的运维值班群聊',
  }
  const buildCalls = []
  const bridge = {
    getSummarySessionId: () => storedId,
    setSummarySessionId: (id) => {
      storedId = String(id)
    },
    getGroupSummarySessionId: (groupId) => groupSessions.get(String(groupId)) || '',
    setGroupSummarySessionId: (groupId, id) => {
      groupSessions.set(String(groupId), String(id))
    },
    getChat: (chatId) => ({ id: chatId, name: groupNames[chatId] || chatId, type: 'group' }),
    buildSummaryPrompt: (options = {}) => {
      buildCalls.push({ ...options })
      const groupName = options.groupId ? groupNames[options.groupId] || options.groupId : '群一'
      return {
        prompt: options.groupId ? `summarize group ${groupName}` : 'summarize this chat',
        period: options.period || 'today',
        messages: 3,
        included: 3,
        truncated: false,
        filters: { groupName, senderName: '' },
      }
    },
  }
  return {
    ctx,
    bridge,
    state,
    cwd,
    buildCalls,
    groupSessions,
    archivedSessionIds,
    secondWorkspace,
    cleanup: () => fs.rmSync(cwd, { recursive: true, force: true }),
  }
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

test('an archived summary session is recreated and replaced', async () => {
  const setup = fakeSetup()
  try {
    const first = await summarizeChatInSession({
      ctx: setup.ctx,
      bridge: setup.bridge,
      options: { chatId: 'c1', period: 'today' },
    })
    assert.equal(first.sessionId, 'session-1')
    setup.archivedSessionIds.push('session-1')

    const recreated = await summarizeChatInSession({
      ctx: setup.ctx,
      bridge: setup.bridge,
      options: { chatId: 'c1', period: 'today' },
    })
    assert.equal(recreated.created, true)
    assert.equal(recreated.sessionId, 'session-2')
    assert.equal(setup.bridge.getGroupSummarySessionId('c1'), 'session-2')
    assert.equal(setup.state.prompts.at(-1).sessionId, 'session-2')
  } finally {
    setup.cleanup()
  }
})


test('group summary titles stay short', () => {
  assert.equal(groupSummaryTitle('  运维   值班群  '), 'xiezuo-运维 值班群')
  assert.equal(groupSummaryTitle(''), 'xiezuo-群聊')
  const title = groupSummaryTitle('一个名字特别特别长的运维值班群聊')
  assert.ok(title.startsWith('xiezuo-'))
  assert.ok(title.endsWith('…'))
  assert.equal(Array.from(title.slice('xiezuo-'.length)).length, 12)
})

test('group summary keeps an independent session per group and reuses it', async () => {
  const setup = fakeSetup()
  try {
    setup.bridge.setSummarySessionId('session-global')
    const first = await summarizeChatInSession({
      ctx: setup.ctx,
      bridge: setup.bridge,
      options: { chatId: 'c1', period: 'today' },
    })
    assert.equal(first.ok, true)
    assert.equal(first.sessionId, 'session-1')
    assert.equal(first.created, true)
    assert.equal(first.title, 'xiezuo-群一')
    assert.equal(first.chatName, '群一')
    assert.equal(setup.state.renamed[0].title, 'xiezuo-群一')
    assert.equal(setup.state.prompts[0].content[0].text, 'summarize group 群一')
    assert.deepEqual(setup.buildCalls[0], { period: 'today', groupId: 'c1', senderId: '' })
    assert.equal(setup.bridge.getGroupSummarySessionId('c1'), 'session-1')
    assert.equal(setup.bridge.getSummarySessionId(), 'session-global', 'stats summary session is untouched')
    assert.deepEqual(setup.state.attached, ['session-1'], 'the session is created in the first workspace')
    assert.deepEqual(setup.secondWorkspace.attached, [])

    const secondGroup = await summarizeChatInSession({
      ctx: setup.ctx,
      bridge: setup.bridge,
      options: { chatId: 'c2', period: 'week' },
    })
    assert.equal(secondGroup.sessionId, 'session-2')
    assert.equal(secondGroup.created, true)
    assert.equal(secondGroup.chatName, '一个名字特别特别长的运维值班群聊')
    assert.ok(secondGroup.title.startsWith('xiezuo-'))
    assert.ok(secondGroup.title.endsWith('…'))
    assert.equal(Array.from(secondGroup.title.slice('xiezuo-'.length)).length, 12)
    assert.equal(setup.bridge.getGroupSummarySessionId('c2'), 'session-2')
    assert.equal(setup.bridge.getGroupSummarySessionId('c1'), 'session-1')

    const reused = await summarizeChatInSession({
      ctx: setup.ctx,
      bridge: setup.bridge,
      options: { chatId: 'c1', period: 'all' },
    })
    assert.equal(reused.created, false)
    assert.equal(reused.sessionId, 'session-1')
    assert.equal(reused.period, 'all')
    assert.equal(setup.state.created, 2)
    assert.equal(setup.state.prompts.length, 3)
    assert.deepEqual(setup.buildCalls[2], { period: 'all', groupId: 'c1', senderId: '' })
  } finally {
    setup.cleanup()
  }
})

test('group summary validates input, group type and the session controller', async () => {
  const setup = fakeSetup()
  try {
    await assert.rejects(
      () => summarizeChatInSession({ ctx: setup.ctx, bridge: setup.bridge, options: { period: 'today' } }),
      /chat id is required/,
    )
    await assert.rejects(
      () =>
        summarizeChatInSession({
          ctx: setup.ctx,
          bridge: setup.bridge,
          options: { chatId: 'c1', period: 'year' },
        }),
      /today, week, month or all/,
    )
    const singleBridge = {
      ...setup.bridge,
      getChat: () => ({ id: 'd1', name: '张三', type: 'single' }),
    }
    await assert.rejects(
      () =>
        summarizeChatInSession({
          ctx: setup.ctx,
          bridge: singleBridge,
          options: { chatId: 'd1', period: 'today' },
        }),
      /chat is not a group/,
    )
    await assert.rejects(
      () =>
        summarizeChatInSession({
          ctx: { get: () => undefined },
          bridge: setup.bridge,
          options: { chatId: 'c1', period: 'today' },
        }),
      /session controller is unavailable/,
    )
  } finally {
    setup.cleanup()
  }
})
