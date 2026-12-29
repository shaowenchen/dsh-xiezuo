import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  ensureGroupAnalysisSession,
  groupAnalysisTitle,
  registerAnalysisContext,
} from '../lib/analysis.js'

function fakeSetup() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-xiezuo-analysis-'))
  const state = { created: 0, renamed: [], attached: [] }
  const workspace = {
    path: cwd,
    sessionIds: [],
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
  const sessionController = {
    async create() {
      state.created += 1
      return { sessionId: `analysis-${state.created}` }
    },
    async rename(payload) {
      state.renamed.push(payload)
    },
  }
  const registry = {
    list: () => [workspace, secondWorkspace],
    environments: { mainDirectory: () => cwd },
    archivedSessionIds: [],
  }
  const ctx = {
    get(name) {
      if (name === 'sessionController') return sessionController
      if (name === 'workspaceRegistry') return registry
      return undefined
    },
  }
  const stored = new Map()
  const bridge = {
    getChat: (chatId) => ({
      id: chatId,
      name: chatId === 'c2' ? '一个名字特别特别长的运维值班群聊' : '群一',
      type: chatId === 'c3' ? 'single' : 'group',
    }),
    getGroupAnalysisSessionId: (chatId) => stored.get(String(chatId)) || '',
    setGroupAnalysisSessionId: (chatId, sessionId) => {
      stored.set(String(chatId), String(sessionId))
    },
  }
  return {
    ctx,
    bridge,
    state,
    workspace,
    secondWorkspace,
    registry,
    stored,
    cleanup: () => fs.rmSync(cwd, { recursive: true, force: true }),
  }
}

test('analysis titles are short and distinct from summary titles', () => {
  assert.equal(groupAnalysisTitle('  运维   值班群  '), 'xiezuo-运维 值班群-分析')
  assert.equal(groupAnalysisTitle(''), 'xiezuo-群聊-分析')
  const title = groupAnalysisTitle('一个名字特别特别长的运维值班群聊')
  assert.ok(title.startsWith('xiezuo-'))
  assert.ok(title.endsWith('-分析'))
  assert.equal(title.length, 'xiezuo-'.length + 10 + '-分析'.length)
})

test('analysis session is created in the first workspace and reused per group', async () => {
  const setup = fakeSetup()
  try {
    const first = await ensureGroupAnalysisSession({
      ctx: setup.ctx,
      bridge: setup.bridge,
      options: { chatId: 'c1' },
    })
    assert.equal(first.ok, true)
    assert.equal(first.sessionId, 'analysis-1')
    assert.equal(first.created, true)
    assert.equal(first.title, 'xiezuo-群一-分析')
    assert.equal(setup.state.created, 1)
    assert.equal(setup.state.renamed[0].title, 'xiezuo-群一-分析')
    assert.deepEqual(setup.state.attached, ['analysis-1'])
    assert.deepEqual(setup.secondWorkspace.attached, [])
    assert.equal(setup.bridge.getGroupAnalysisSessionId('c1'), 'analysis-1')

    const secondGroup = await ensureGroupAnalysisSession({
      ctx: setup.ctx,
      bridge: setup.bridge,
      options: { chatId: 'c2' },
    })
    assert.equal(secondGroup.sessionId, 'analysis-2')
    assert.equal(secondGroup.created, true)
    assert.ok(secondGroup.title.startsWith('xiezuo-'))
    assert.ok(secondGroup.title.endsWith('-分析'))
    assert.equal(setup.bridge.getGroupAnalysisSessionId('c2'), 'analysis-2')

    const reused = await ensureGroupAnalysisSession({
      ctx: setup.ctx,
      bridge: setup.bridge,
      options: { chatId: 'c1' },
    })
    assert.equal(reused.created, false)
    assert.equal(reused.sessionId, 'analysis-1')
    assert.equal(setup.state.created, 2)

    const fresh = await ensureGroupAnalysisSession({
      ctx: setup.ctx,
      bridge: setup.bridge,
      options: { chatId: 'c1', fresh: true },
    })
    assert.equal(fresh.created, true)
    assert.equal(fresh.sessionId, 'analysis-3')
    assert.equal(setup.bridge.getGroupAnalysisSessionId('c1'), 'analysis-3')
  } finally {
    setup.cleanup()
  }
})

test('analysis session validates chat id, group type and controller', async () => {
  const setup = fakeSetup()
  try {
    await assert.rejects(
      () => ensureGroupAnalysisSession({ ctx: setup.ctx, bridge: setup.bridge, options: {} }),
      /chat id is required/,
    )
    await assert.rejects(
      () =>
        ensureGroupAnalysisSession({
          ctx: setup.ctx,
          bridge: setup.bridge,
          options: { chatId: 'c3' },
        }),
      /chat is not a group/,
    )
    await assert.rejects(
      () =>
        ensureGroupAnalysisSession({
          ctx: { get: () => undefined },
          bridge: setup.bridge,
          options: { chatId: 'c1' },
        }),
      /session controller is unavailable/,
    )
  } finally {
    setup.cleanup()
  }
})

test('archived analysis session is recreated and replaced', async () => {
  const setup = fakeSetup()
  try {
    const first = await ensureGroupAnalysisSession({
      ctx: setup.ctx,
      bridge: setup.bridge,
      options: { chatId: 'c1' },
    })
    assert.equal(first.sessionId, 'analysis-1')
    setup.registry.archivedSessionIds.push('analysis-1')

    const recreated = await ensureGroupAnalysisSession({
      ctx: setup.ctx,
      bridge: setup.bridge,
      options: { chatId: 'c1' },
    })
    assert.equal(recreated.created, true)
    assert.equal(recreated.sessionId, 'analysis-2')
    assert.equal(setup.bridge.getGroupAnalysisSessionId('c1'), 'analysis-2')
    assert.equal(setup.workspace.sessionIds.includes('analysis-1'), true)
    assert.equal(setup.workspace.sessionIds.includes('analysis-2'), true)
  } finally {
    setup.cleanup()
  }
})

test('analysis context injects the current chat snapshot once per content change', async () => {
  let listener
  let disposed = false
  const ctx = {
    on(event, fn) {
      assert.equal(event, 'agent/pre-step')
      listener = fn
      return () => {
        disposed = true
      }
    },
  }
  let context = { text: '当前群聊聊天内容：早上好', signature: 'sig-1' }
  const bridge = {
    getAnalysisChatIdForSession: (sessionId) => (sessionId === 'analysis-session' ? 'c1' : ''),
    buildAnalysisChatContext: (chatId) => (chatId === 'c1' ? context : null),
  }
  const dispose = registerAnalysisContext(ctx, bridge)
  const payload = {
    step: 1,
    agent: { session: { id: 'analysis-session' } },
    signal: { aborted: false },
  }
  const decision = { kind: 'enter', messages: [{ id: 'user-1' }] }
  const next = async () => decision

  let result = await listener(payload, next)
  assert.equal(result.messages.length, 2)
  assert.equal(result.messages[1].role, 'user')
  assert.equal(result.messages[1].source.kind, 'xiezuo-analysis-chat')
  assert.match(result.messages[1].content[0].text, /早上好/)

  result = await listener(payload, next)
  assert.equal(result.messages.length, 1, 'unchanged chat content is not injected twice')

  context = { text: '当前群聊聊天内容：新消息', signature: 'sig-2' }
  result = await listener(payload, next)
  assert.equal(result.messages.length, 2)
  assert.match(result.messages[1].content[0].text, /新消息/)

  result = await listener({ ...payload, agent: { session: { id: 'other-session' } } }, next)
  assert.equal(result.messages.length, 1, 'non-analysis sessions are untouched')

  result = await listener({ ...payload, step: 2 }, next)
  assert.equal(result.messages.length, 1, 'context is only injected at the start of a turn')

  result = await listener(payload, async () => ({ kind: 'reject' }))
  assert.equal(result.kind, 'reject')

  dispose()
  assert.equal(disposed, true)
})
