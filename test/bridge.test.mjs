import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { WebSocketServer } from 'ws'
import { XiezuoBridge } from '../lib/bridge.js'
import { LocalDb } from '../lib/db.js'
import { WpsApi } from '../lib/wps.js'
import { encryptEvent, kso1Sign, signEventEnvelope } from '../lib/kso.js'

const APP_ID = 'app1'
const APP_SECRET = 'secret-1'
const TOKEN = 'token-1'
const NONCE = '1234567890abcdef'

function waitFor(check, { timeout = 4000, interval = 25 } = {}) {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const timer = setInterval(() => {
      let value
      try {
        value = check()
      } catch (error) {
        clearInterval(timer)
        reject(error)
        return
      }
      if (value) {
        clearInterval(timer)
        resolve(value)
      } else if (Date.now() - started > timeout) {
        clearInterval(timer)
        reject(new Error('timed out waiting for condition'))
      }
    }, interval)
  })
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

async function createHarness() {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
    'base64',
  )
  const history = new Map()
  const calls = []
  let messageSeq = 0
  const addHistory = (chatId, item) => {
    const list = history.get(chatId) ?? []
    if (!list.some((entry) => entry.id === item.id)) list.push(item)
    list.sort((a, b) => (a.send_time ?? a.ctime) - (b.send_time ?? b.ctime))
    history.set(chatId, list)
  }
  const now = Date.now()
  addHistory('c1', {
    id: 'seed-1',
    type: 'text',
    content: { text: { content: '早上好' } },
    ctime: now - 3600_000,
    sender: { id: 'sp-self', type: 'sp', app_id: APP_ID },
  })

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    const rawBody = await readBody(req)
    calls.push({ method: req.method, path: url.pathname, query: url.search, body: rawBody })
    const sendJson = (status, payload) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(payload))
    }
    if (req.method === 'GET' && url.pathname === '/files/pic.png') {
      res.writeHead(200, { 'content-type': 'image/png', 'content-length': String(png.length) })
      res.end(png)
      return
    }
    if (url.pathname === '/oauth2/token') {
      const form = new URLSearchParams(rawBody)
      if (form.get('client_id') !== APP_ID || form.get('client_secret') !== APP_SECRET) {
        sendJson(400, { code: 400, msg: 'bad credentials' })
        return
      }
      sendJson(200, { access_token: TOKEN, expires_in: 7200 })
      return
    }
    // Verify the KSO-1 request signature on every open API call.
    const expected = kso1Sign({
      appId: APP_ID,
      appSecret: APP_SECRET,
      method: req.method,
      requestURI: `${url.pathname}${url.search}`,
      contentType: req.headers['content-type'] ?? '',
      body: rawBody,
      date: req.headers['x-kso-date'],
    })
    if (
      req.headers.authorization !== `Bearer ${TOKEN}` ||
      req.headers['x-kso-authorization'] !== expected.authorization
    ) {
      sendJson(400, { code: 400, msg: 'signature or token mismatch' })
      return
    }
    if (req.method === 'GET' && url.pathname === '/v7/chats') {
      sendJson(200, {
        code: 0,
        data: {
          items: [
            { id: 'c1', name: '运维值班群', type: 'group', status: 'active' },
            { id: 'c2', name: '', type: 'p2p', status: 'active' },
            { id: 'c3', name: '', type: 'single', status: 'active' },
          ],
          next_page_token: '',
        },
      })
      return
    }
    if (req.method === 'GET' && url.pathname === '/v7/chats/c2') {
      sendJson(200, { code: 0, data: { id: 'c2', name: '', type: 'p2p' } })
      return
    }
    if (req.method === 'GET' && url.pathname === '/v7/chats/c2/members') {
      sendJson(200, {
        code: 0,
        data: {
          items: [
            { identity: { id: 'u2', type: 'user' } },
            { identity: { id: 'sp-self', type: 'app', app_id: APP_ID } },
          ],
          next_page_token: '',
        },
      })
      return
    }
    if (req.method === 'GET' && url.pathname === '/v7/chats/c1/messages') {
      const start = Number(url.searchParams.get('start_time')) * 1000
      const end = Number(url.searchParams.get('end_time')) * 1000
      const items = (history.get('c1') ?? []).filter(
        (item) => (item.send_time ?? item.ctime) >= start && (item.send_time ?? item.ctime) <= end,
      )
      sendJson(200, { code: 0, data: { items, next_page_token: '' } })
      return
    }
    if (req.method === 'GET' && url.pathname === '/v7/chats/c3/messages') {
      sendJson(200, { code: 0, data: { items: [], next_page_token: '' } })
      return
    }
    if (req.method === 'GET' && url.pathname === '/v7/chats/c1/messages/q1') {
      sendJson(200, {
        code: 0,
        data: {
          type: 'text',
          content: { text: { content: '被引用的话' } },
          sender: { id: 'u1', type: 'user' },
        },
      })
      return
    }
    if (req.method === 'GET' && url.pathname === '/v7/users/u1') {
      sendJson(200, { code: 0, data: { user_name: '张三' } })
      return
    }
    if (req.method === 'GET' && url.pathname === '/v7/users/u2') {
      sendJson(200, { code: 0, data: { user_name: '李四' } })
      return
    }
    if (req.method === 'GET' && url.pathname === '/v7/users/u3') {
      sendJson(200, { code: 0, data: { user_name: '王五' } })
      return
    }
    if (req.method === 'GET' && url.pathname === '/v7/developer/apps') {
      sendJson(200, { code: 0, data: { items: [{ id: APP_ID, name: 'SRE 机器人' }] } })
      return
    }
    if (
      req.method === 'GET' &&
      /^\/v7\/chats\/c1\/messages\/[^/]+\/resources\/[^/]+\/download$/.test(url.pathname)
    ) {
      const port = server.address().port
      sendJson(200, { code: 0, data: { url: `http://127.0.0.1:${port}/files/pic.png` } })
      return
    }
    if (req.method === 'POST' && url.pathname === '/v7/messages/create') {
      const body = JSON.parse(rawBody)
      if (body.receiver?.receiver_id !== 'c1' || body.receiver?.type !== 'chat') {
        sendJson(400, { code: 400, msg: 'bad receiver' })
        return
      }
      messageSeq += 1
      addHistory('c1', {
        id: `sent-${messageSeq}`,
        type: 'text',
        content: { text: { content: body.content?.text?.content ?? '' } },
        ctime: Date.now() + messageSeq,
        sender: { id: 'sp-self', type: 'sp', app_id: APP_ID },
      })
      sendJson(200, { code: 0, data: {} })
      return
    }
    sendJson(404, { code: 404, msg: 'not found' })
  })

  const wss = new WebSocketServer({ noServer: true })
  let socket = null
  let upgradeHeaders = null
  const ackWaiters = []
  server.on('upgrade', (req, sock, head) => {
    upgradeHeaders = req.headers
    if (!req.headers['x-kso-authorization'] || req.headers['x-ack-mode'] !== 'required') {
      sock.destroy()
      return
    }
    wss.handleUpgrade(req, sock, head, (ws) => {
      socket = ws
      ws.on('message', (data) => {
        const message = JSON.parse(String(data))
        if (message.type === 'ack') {
          while (ackWaiters.length > 0) ackWaiters.shift()(message)
        }
      })
    })
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const baseUrl = `http://127.0.0.1:${port}`

  function pushEvent({ topic = 'kso.app_chat_all_message', operation = 'create', payload }) {
    const time = Math.floor(Date.now() / 1000)
    const data = typeof payload === 'string' ? payload : JSON.stringify(payload)
    const encryptedData = encryptEvent({ appSecret: APP_SECRET, payload: data, nonce: NONCE })
    const signature = signEventEnvelope({
      appId: APP_ID,
      appSecret: APP_SECRET,
      topic,
      nonce: NONCE,
      time,
      encryptedData,
    })
    const ack = new Promise((resolve) => ackWaiters.push(resolve))
    socket.send(JSON.stringify({ topic, operation, time, nonce: NONCE, signature, encrypted_data: encryptedData }))
    return ack
  }

  return {
    server,
    wss,
    calls,
    history,
    addHistory,
    baseUrl,
    wsEndpoint: `ws://127.0.0.1:${port}/v7/event/ws`,
    pushEvent,
    getSocket: () => socket,
    getUpgradeHeaders: () => upgradeHeaders,
    close: async () => {
      try {
        socket?.terminate()
      } catch {
        /* ignore */
      }
      await new Promise((resolve) => wss.close(resolve))
      await new Promise((resolve) => server.close(resolve))
    },
  }
}

test('bridge connects, receives events, syncs history, resolves names and quotes, and sends', async () => {
  const harness = await createHarness()
  const bridge = new XiezuoBridge({
    getConfig: () => ({
      appId: APP_ID,
      appSecret: APP_SECRET,
      domain: harness.baseUrl,
      pollSec: 300,
      lookbackHours: 24,
    }),
    dbPath: ':memory:',
  })
  try {
    const initial = bridge.configure()
    assert.equal(initial.configured, true)
    await waitFor(() => bridge.getState().connection?.connected === true)
    assert.equal(harness.getUpgradeHeaders()['x-ack-mode'], 'required')
    await waitFor(() => bridge.getState().chats.length === 3)
    const groupChat = bridge.getState().chats.find((chat) => chat.id === 'c1')
    assert.equal(groupChat.name, '运维值班群')
    assert.equal(bridge.getState().status, 'online')
    // The background cache warmer loads recent history without opening a chat.
    await waitFor(() => bridge.store.getMessages('c1').some((message) => message.id === 'seed-1'))
    assert.ok(bridge.store.getMessages('c1').find((message) => message.id === 'seed-1').sendTime > 0)
    await waitFor(() => bridge.getState().chats.find((chat) => chat.id === 'c2')?.name === '李四')

    const singleChatAck = await harness.pushEvent({
      payload: {
        company_id: 'co',
        chat: { id: 'c3', type: 'single' },
        sender: { id: 'u3', type: 'user' },
        send_time: Date.now(),
        message: {
          id: 'single-msg-1',
          type: 'text',
          content: { text: { content: '你好' } },
        },
      },
    })
    assert.equal(singleChatAck.code, 200)
    await waitFor(() => bridge.getState().chats.find((chat) => chat.id === 'c3')?.name === '王五')

    const eventPayload = {
      company_id: 'co',
      chat: { id: 'c1', type: 'group' },
      sender: { id: 'u1', type: 'user' },
      send_time: Date.now(),
      message: {
        id: 'msg-event-1',
        type: 'text',
        content: { text: { content: '<at id="1">张三</at> 网关 5xx 升了' } },
        quote_msg_id: 'q1',
      },
    }
    const ack = await harness.pushEvent({ payload: eventPayload })
    assert.equal(ack.code, 200)
    harness.addHistory('c1', {
      id: 'msg-event-1',
      type: 'text',
      content: { text: { content: '<at id="1">张三</at> 网关 5xx 升了' }, ref_content: { text: '' } },
      ctime: eventPayload.send_time,
      quote_msg_id: 'q1',
      sender: { id: 'u1', type: 'user' },
    })

    const loaded = await bridge.getMessages('c1')
    assert.equal(loaded.ok, true)
    const texts = loaded.messages.map((item) => item.text)
    assert.ok(texts.includes('@张三 网关 5xx 升了'))
    assert.ok(texts.includes('早上好'))
    assert.equal(loaded.messages.filter((item) => item.id === 'msg-event-1').length, 1)
    const botSeed = loaded.messages.find((item) => item.id === 'seed-1')
    assert.equal(botSeed.self, true)

    await waitFor(() => {
      const message = bridge.store.getMessages('c1').find((item) => item.id === 'msg-event-1')
      return message?.senderName === '张三' && message?.quoteText === '被引用的话'
    })

    const sent = await bridge.sendMessage('c1', '请检查网关')
    assert.equal(sent.ok, true)
    assert.equal(sent.sent, 1)
    const createCall = harness.calls.find((call) => call.path === '/v7/messages/create')
    assert.ok(createCall)
    assert.equal(JSON.parse(createCall.body).content.text.content, '请检查网关')
    await waitFor(() => {
      const list = bridge.store.getMessages('c1')
      return list.length > 0 && list.every((item) => !item.pending) && list.some((item) => item.id === 'sent-1')
    })
    const afterSend = bridge.store.getMessages('c1')
    const sends = afterSend.filter((item) => item.text === '请检查网关')
    assert.equal(sends.length, 1)
    assert.equal(sends[0].self, true)
    assert.equal(sends[0].id, 'sent-1')
    const stats = bridge.getStats({ period: 'all' })
    assert.ok(stats.overview.messages >= 1)
    assert.ok(stats.people.length >= 1)
    const summary = bridge.buildSummaryPrompt({ period: 'all' })
    assert.ok(summary.messages >= 1)
    assert.match(summary.prompt, /按时间、人、群三个维度/)
    assert.ok(summary.prompt.includes('运维值班群'))
    assert.ok(summary.prompt.includes('早上好'))
    const groupSummary = bridge.buildSummaryPrompt({ period: 'all', groupId: 'c1' })
    assert.ok(groupSummary.messages >= 1)
    assert.match(groupSummary.prompt, /群聊「运维值班群」/)
    assert.ok(groupSummary.prompt.includes('早上好'))
    const quote = bridge.buildChatQuote({ chatId: 'c1', period: 'all' })
    assert.equal(quote.chatName, '运维值班群')
    assert.ok(quote.included >= 1)
    assert.ok(quote.text.includes('早上好'))
    bridge.setGroupSummarySessionId('c1', 'group-session-1')
    assert.equal(bridge.getGroupSummarySessionId('c1'), 'group-session-1')
    assert.equal(bridge.getGroupSummarySessionId('c2'), '')
    bridge.setGroupAnalysisSessionId('c1', 'analysis-session-1')
    assert.equal(bridge.getGroupAnalysisSessionId('c1'), 'analysis-session-1')
    assert.equal(bridge.getGroupAnalysisSessionId('c2'), '')
    assert.equal(bridge.getSummarySessionId(), '')
  } finally {
    bridge.dispose()
    await harness.close()
  }
})

test('bridge stays unconfigured without credentials and validates config changes', () => {
  const bridge = new XiezuoBridge({ getConfig: () => ({ appId: '', appSecret: '' }) })
  const state = bridge.configure()
  assert.equal(state.configured, false)
  assert.equal(state.status, 'unconfigured')
  assert.deepEqual(state.chats, [])
  bridge.dispose()
})

test('active chat polls do not fetch history more often than the sync interval', async () => {
  const historyCalls = []
  const fetchImpl = async (url) => {
    const target = String(url)
    if (target.endsWith('/oauth2/token')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ access_token: 'token', expires_in: 7200 }),
      }
    }
    if (target.includes('/messages?')) {
      historyCalls.push(target)
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ code: 0, data: { items: [], next_page_token: '' } }),
      }
    }
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ code: 0, data: {} }),
    }
  }
  let now = 1_000_000
  const bridge = new XiezuoBridge({
    getConfig: () => ({}),
    fetchImpl,
    now: () => now,
    dbPath: ':memory:',
  })
  try {
    bridge.api = new WpsApi({
      appId: 'a',
      appSecret: 's',
      apiBase: 'http://127.0.0.1',
      fetchImpl,
      throttleMs: 0,
    })
    bridge.store.upsertChat({ id: 'c1', name: '群一', type: 'group' })
    await bridge.getMessages('c1')
    assert.equal(historyCalls.length, 1)

    now += 3000
    await bridge.getMessages('c1')
    assert.equal(historyCalls.length, 1, 'a poll inside the interval reuses cached history')

    now += 12000
    await bridge.getMessages('c1')
    await bridge.syncStates.get('c1')?.promise
    assert.equal(historyCalls.length, 2, 'a later poll refreshes history again')
  } finally {
    bridge.dispose()
  }
})

test('analysis context resolves the owning chat and includes cached messages', () => {
  const NOW = Date.now()
  const bridge = new XiezuoBridge({
    getConfig: () => ({}),
    now: () => NOW,
    dbPath: ':memory:',
  })
  try {
    bridge.persistenceEnabled = true
    bridge.db = new LocalDb(':memory:').open()
    bridge.store.upsertChat({ id: 'c1', name: '群一', type: 'group' })
    bridge.store.addMessage({
      id: 'ctx-1',
      chatId: 'c1',
      senderId: 'u1',
      senderType: 'user',
      senderName: '张三',
      type: 'text',
      text: '早上好',
      sendTime: NOW - 60000,
      self: false,
      media: [],
    })
    bridge.setGroupAnalysisSessionId('c1', 'analysis-session')
    assert.equal(bridge.getAnalysisChatIdForSession('analysis-session'), 'c1')
    assert.equal(bridge.getAnalysisChatIdForSession('unknown'), '')

    const context = bridge.buildAnalysisChatContext('c1')
    assert.ok(context)
    assert.equal(context.chatName, '群一')
    assert.match(context.text, /当前群聊聊天内容/)
    assert.ok(context.text.includes('群一'))
    assert.ok(context.text.includes('张三'))
    assert.ok(context.text.includes('早上好'))
    const signature = context.signature

    bridge.store.addMessage({
      id: 'ctx-2',
      chatId: 'c1',
      senderId: 'u1',
      senderType: 'user',
      senderName: '张三',
      type: 'text',
      text: '新消息',
      sendTime: NOW - 30000,
      self: false,
      media: [],
    })
    const updated = bridge.buildAnalysisChatContext('c1')
    assert.ok(updated.signature !== signature)
    assert.ok(updated.text.includes('新消息'))

    bridge.groupAnalysisSessionIds.clear()
    assert.equal(bridge.getAnalysisChatIdForSession('analysis-session'), 'c1')
    assert.equal(bridge.buildAnalysisChatContext('missing'), null)
  } finally {
    bridge.db?.close()
    bridge.dispose()
  }
})

test('bridge persists chats and messages in the local SQLite database across restarts', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-xiezuo-db-'))
  const dbPath = path.join(tmpDir, 'xiezuo.db')
  const harness = await createHarness()
  let bridge1
  let bridge2
  t.after(async () => {
    bridge1?.dispose()
    bridge2?.dispose()
    await harness.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })
  const config = {
    appId: APP_ID,
    appSecret: APP_SECRET,
    domain: harness.baseUrl,
    pollSec: 300,
    lookbackHours: 24,
  }
  bridge1 = new XiezuoBridge({ getConfig: () => config, dbPath })
  bridge1.configure()
  await waitFor(() => bridge1.getState().connection?.connected === true)
  await waitFor(() => bridge1.getState().chats.length === 3)
  await waitFor(() => bridge1.getState().chats.find((chat) => chat.id === 'c2')?.name === '李四')
  await bridge1.getMessages('c1')
  await bridge1.sendMessage('c1', '持久化消息')
  await waitFor(() => bridge1.store.getMessages('c1').some((message) => message.id === 'sent-1'))
  bridge1.dispose()
  bridge1 = null
  assert.equal(fs.existsSync(dbPath), true, 'the sqlite file exists')

  const offlineConfig = {
    ...config,
    domain: 'http://127.0.0.1:9',
  }
  bridge2 = new XiezuoBridge({ getConfig: () => offlineConfig, dbPath })
  const restored = bridge2.configure()
  const restoredGroup = restored.chats.find((chat) => chat.id === 'c1')
  assert.equal(restoredGroup?.name, '运维值班群')
  assert.equal(restored.chats.find((chat) => chat.id === 'c2')?.name, '李四')
  const messages = bridge2.store.getMessages('c1')
  assert.ok(messages.some((message) => message.id === 'seed-1'))
  assert.ok(messages.some((message) => message.text === '持久化消息'))
  assert.equal(restored.dbPath, dbPath)
})

test('bridge backfills missing sender names from cached messages after restart', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-xiezuo-names-'))
  const dbPath = path.join(tmpDir, 'xiezuo.db')
  const seed = new LocalDb(dbPath).open()
  seed.setMeta('app_id', APP_ID)
  seed.saveChat({ id: 'c1', name: '运维值班群', type: 'group', lastMessage: '旧消息', lastTime: Date.now() - 100000, unread: 0, order: 0 })
  seed.saveMessage({
    chatId: 'c1',
    id: 'old-1',
    senderId: 'u1',
    senderType: 'user',
    senderName: '',
    type: 'text',
    text: '旧消息',
    sendTime: Date.now() - 100000,
    source: 'history',
  })
  seed.close()
  const harness = await createHarness()
  let bridge
  t.after(async () => {
    bridge?.dispose()
    await harness.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })
  bridge = new XiezuoBridge({
    getConfig: () => ({
      appId: APP_ID,
      appSecret: APP_SECRET,
      domain: harness.baseUrl,
      pollSec: 300,
      lookbackHours: 24,
    }),
    dbPath,
  })
  const state = bridge.configure()
  assert.equal(state.chats.find((chat) => chat.id === 'c1')?.lastMessage, '旧消息')
  await waitFor(() => {
    const message = bridge.store.getMessages('c1').find((item) => item.id === 'old-1')
    return message?.senderName === '张三'
  })
})

test('bridge extracts image media, downloads it locally and exposes a local URL', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-xiezuo-img-'))
  const dbPath = path.join(tmpDir, 'xiezuo.db')
  const mediaDir = path.join(tmpDir, 'media')
  const harness = await createHarness()
  let bridge
  t.after(async () => {
    bridge?.dispose()
    await harness.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })
  bridge = new XiezuoBridge({
    getConfig: () => ({
      appId: APP_ID,
      appSecret: APP_SECRET,
      domain: harness.baseUrl,
      pollSec: 300,
      lookbackHours: 24,
    }),
    dbPath,
    mediaDir,
  })
  bridge.configure()
  await waitFor(() => bridge.getState().connection?.connected === true)
  const ack = await harness.pushEvent({
    payload: {
      company_id: 'co',
      chat: { id: 'c1', type: 'group' },
      sender: { id: 'u1', type: 'user' },
      send_time: Date.now(),
      message: {
        id: 'img-msg-1',
        type: 'image',
        content: { image: { name: 'pic.png', storage_key: 'storage-1', type: 'image/png' } },
      },
    },
  })
  assert.equal(ack.code, 200)
  await waitFor(() => bridge.mediaCache?.isDone('storage-1'))
  const file = bridge.getMediaFile('storage-1')
  assert.ok(file, 'media file is recorded')
  assert.ok(fs.existsSync(file.path))
  assert.ok(file.path.startsWith(mediaDir))
  assert.equal(file.mime, 'image/png')
  const cacheInfo = bridge.getCacheInfo()
  assert.equal(cacheInfo.enabled, true)
  assert.ok(cacheInfo.mediaFiles >= 1)
  assert.ok(cacheInfo.mediaBytes > 0)
  assert.ok(cacheInfo.totalBytes >= cacheInfo.mediaBytes)
  const loaded = await bridge.getMessages('c1')
  const message = loaded.messages.find((item) => item.id === 'img-msg-1')
  assert.ok(message)
  assert.equal(message.media[0].key, 'storage-1')
  assert.equal(message.media[0].url, '/api/dsh.xiezuo/media?key=storage-1')
  assert.equal(message.media[0].downloaded, true)
  bridge.dispose()
  bridge = null
  const db = new LocalDb(dbPath).open()
  try {
    const row = db.loadMedia().find((item) => item.key === 'storage-1')
    assert.equal(row?.status, 'done')
  } finally {
    db.close()
  }
})

test('bridge keeps markdown bodies separately from the plain preview text', async (t) => {
  const harness = await createHarness()
  let bridge
  t.after(async () => {
    bridge?.dispose()
    await harness.close()
  })
  bridge = new XiezuoBridge({
    getConfig: () => ({
      appId: APP_ID,
      appSecret: APP_SECRET,
      domain: harness.baseUrl,
      pollSec: 300,
      lookbackHours: 24,
    }),
    dbPath: ':memory:',
  })
  bridge.configure()
  await waitFor(() => bridge.getState().connection?.connected === true)
  const ack = await harness.pushEvent({
    payload: {
      company_id: 'co',
      chat: { id: 'c1', type: 'group' },
      sender: { id: 'u1', type: 'user' },
      send_time: Date.now(),
      message: {
        id: 'md-msg-1',
        type: 'text',
        content: { text: { content: '**告警** 内容', type: 'markdown' } },
      },
    },
  })
  assert.equal(ack.code, 200)
  await waitFor(() => bridge.store.getMessages('c1').some((item) => item.id === 'md-msg-1'))
  const message = bridge.store.getMessages('c1').find((item) => item.id === 'md-msg-1')
  assert.equal(message.markdown, true)
  assert.equal(message.markdownText, '**告警** 内容')
  assert.equal(message.text, '告警 内容')

  const cardAck = await harness.pushEvent({
    payload: {
      company_id: 'co',
      chat: { id: 'c1', type: 'group' },
      sender: { id: 'u1', type: 'user' },
      send_time: Date.now(),
      message: {
        id: 'md-card-1',
        type: 'card',
        content: {
          card: {
            i18n_items: [
              {
                key: 'zh-CN',
                value: {
                  header: { title: { text: { content: '巡检报告' } } },
                  elements: [{ text: { content: '## 结论\n- 正常' } }],
                },
              },
            ],
          },
        },
      },
    },
  })
  assert.equal(cardAck.code, 200)
  await waitFor(() => bridge.store.getMessages('c1').some((item) => item.id === 'md-card-1'))
  const cardMessage = bridge.store.getMessages('c1').find((item) => item.id === 'md-card-1')
  assert.equal(cardMessage.markdown, true)
  assert.match(cardMessage.markdownText, /## 结论/)
  assert.match(cardMessage.text, /巡检报告/)
  assert.ok(!cardMessage.text.includes('##'))
})

test('cacheEnabled=false purges existing cache and keeps messages in memory only', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-xiezuo-nocache-'))
  const dbPath = path.join(tmpDir, 'xiezuo.db')
  const mediaDir = path.join(tmpDir, 'media')
  const fileName = `${'a'.repeat(40)}.png`
  const seed = new LocalDb(dbPath).open()
  seed.saveChat({ id: 'c1', name: '旧会话', type: 'group', lastMessage: '旧消息', lastTime: 1000, unread: 0, order: 0 })
  seed.saveMessage({ chatId: 'c1', id: 'old-1', type: 'text', text: '旧消息', sendTime: 1000, source: 'history' })
  seed.saveMedia({ key: 'sk-old', chatId: 'c1', messageId: 'old-1', name: 'a.png', mime: 'image/png', fileName, size: 1, status: 'done', updatedAt: 1000 })
  seed.close()
  fs.mkdirSync(mediaDir, { recursive: true })
  fs.writeFileSync(path.join(mediaDir, fileName), 'x')
  const harness = await createHarness()
  let bridge
  t.after(async () => {
    bridge?.dispose()
    await harness.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })
  bridge = new XiezuoBridge({
    getConfig: () => ({
      appId: APP_ID,
      appSecret: APP_SECRET,
      domain: harness.baseUrl,
      pollSec: 300,
      lookbackHours: 24,
      cacheEnabled: false,
    }),
    dbPath,
    mediaDir,
  })
  const state = bridge.configure()
  assert.equal(state.cacheEnabled, false)
  assert.equal(state.dbPath, '')
  assert.equal(fs.existsSync(path.join(mediaDir, fileName)), false, 'old media files are removed')
  const audit = new LocalDb(dbPath).open()
  assert.equal(audit.loadChats().length, 0)
  assert.equal(audit.loadMessages(100).size, 0)
  assert.equal(audit.loadMedia().length, 0)
  audit.close()
  await waitFor(() => bridge.getState().connection?.connected === true)
  const ack = await harness.pushEvent({
    payload: {
      company_id: 'co',
      chat: { id: 'c1', type: 'group' },
      sender: { id: 'u1', type: 'user' },
      send_time: Date.now(),
      message: { id: 'mem-1', type: 'text', content: { text: { content: '仅内存' } } },
    },
  })
  assert.equal(ack.code, 200)
  await waitFor(() => bridge.store.getMessages('c1').some((message) => message.id === 'mem-1'))
  const audit2 = new LocalDb(dbPath).open()
  assert.equal(audit2.loadMessages(100).size, 0, 'nothing is persisted while the cache is off')
  audit2.close()
})

test('clearLocalCache removes persisted data and memory state', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-xiezuo-clear-'))
  const dbPath = path.join(tmpDir, 'xiezuo.db')
  const mediaDir = path.join(tmpDir, 'media')
  const harness = await createHarness()
  let bridge
  t.after(async () => {
    bridge?.dispose()
    await harness.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })
  bridge = new XiezuoBridge({
    getConfig: () => ({
      appId: APP_ID,
      appSecret: APP_SECRET,
      domain: harness.baseUrl,
      pollSec: 300,
      lookbackHours: 24,
      cacheEnabled: true,
    }),
    dbPath,
    mediaDir,
  })
  bridge.configure()
  await waitFor(() => bridge.getState().connection?.connected === true)
  await bridge.getMessages('c1')
  await waitFor(() => bridge.store.getMessages('c1').some((message) => message.id === 'seed-1'))
  const cleared = bridge.clearLocalCache()
  assert.equal(cleared.chats.length, 0)
  assert.equal(bridge.store.countMessages(), 0)
  const audit = new LocalDb(dbPath).open()
  assert.equal(audit.loadChats().length, 0)
  assert.equal(audit.loadMessages(100).size, 0)
  assert.equal(audit.loadMedia().length, 0)
  audit.close()
  const files = fs.existsSync(mediaDir) ? fs.readdirSync(mediaDir) : []
  assert.equal(files.length, 0)
})
