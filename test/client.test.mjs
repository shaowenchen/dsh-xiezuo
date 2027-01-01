import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'

const require = createRequire(import.meta.url)
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'http://127.0.0.1:3080/',
  pretendToBeVisual: true,
})
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.HTMLElement = dom.window.HTMLElement
globalThis.Node = dom.window.Node
globalThis.Event = dom.window.Event
globalThis.MouseEvent = dom.window.MouseEvent
globalThis.KeyboardEvent = dom.window.KeyboardEvent
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = require('react')
const ReactDOMClient = require('react-dom/client')
const act = React.act

const clientSource = readFileSync(fileURLToPath(new URL('../lib/client.js', import.meta.url)), 'utf8')
let registration = null
dom.window.__ModuleLoader__ = {
  load(value) {
    registration = value
  },
}
new Function('window', clientSource)(dom.window)
assert.ok(registration, 'the client bundle registers a module factory')
const plugin = registration.factory((specifier) => {
  if (specifier === 'react') return React
  return require(specifier)
})

function makeHost(services = {}, language = 'zh') {
  const registrations = []
  const locales = new Map()
  const disposers = []
  const ctx = {
    get(name) {
      return services[name]
    },
    effect(callback) {
      const dispose = callback()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    locale: {
      register(namespace, dictionaries) {
        locales.set(namespace, dictionaries)
        return () => {}
      },
      bind(namespace) {
        return (key) => locales.get(namespace)?.[language]?.[key] ?? key
      },
    },
    slots: {
      inject(_name, callback) {
        return callback()
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
  }
  return {
    ctx,
    registrations,
    locales,
    dispose() {
      while (disposers.length > 0) disposers.pop()()
    },
  }
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25))
  })
}

function makeState(overrides = {}) {
  return {
    ok: true,
    configured: true,
    status: 'online',
    domain: 'open-platform.example.test',
    appId: 'app1',
    hasSecret: true,
    apiBase: 'https://open-platform.example.test',
    wsEndpoint: 'ws://open-platform.example.test/v7/event/ws',
    pollSec: 300,
    lookbackHours: 24,
    connection: {
      connected: true,
      connectedSince: 1000,
      eventsReceived: 2,
      eventsFailed: 0,
      lastEventAt: 1000,
      lastError: '',
      reconnects: 0,
    },
    chats: [
      {
        id: 'c1',
        name: '运维值班群',
        type: 'group',
        lastMessage: '网关 5xx 升了',
        lastTime: 1000,
        unread: 0,
      },
    ],
    activeChatId: '',
    lastChatRefreshAt: 1000,
    lastError: '',
    serverTime: 2000,
    ...overrides,
  }
}

function makeMessages() {
  return [
    {
      id: 'm1',
      chatId: 'c1',
      senderId: 'u1',
      senderType: 'user',
      senderName: '张三',
      type: 'text',
      text: '网关 5xx 升了',
      sendTime: Date.now() - 60000,
      quoteText: '',
      self: false,
      pending: false,
      media: [],
      markdown: false,
      markdownText: '',
    },
    {
      id: 'm2',
      chatId: 'c1',
      senderId: 'u2',
      senderType: 'user',
      senderName: '李四',
      type: 'text',
      text: '变更公告 详情见 链接',
      sendTime: Date.now() - 30000,
      quoteText: '',
      self: false,
      pending: false,
      media: [],
      markdown: true,
      markdownText:
        '**【变更公告】** 详情见 [链接](https://sre.wps.cn)\n\n| 时间 | 内容 |\n| --- | --- |\n| 10:00 | 发布 |',
    },
  ]
}

function makeStats(period = 'today') {
  const now = Date.now()
  return {
    period,
    start: now - 3600000,
    end: now,
    now,
    filters: { groupId: '', senderId: '', groupName: '', senderName: '' },
    overview: {
      messages: 12,
      humanMessages: 9,
      botMessages: 3,
      people: 2,
      groups: 1,
      activeDays: 1,
      activeHours: 2,
      firstAt: now - 3600000,
      lastAt: now,
      peakBucket: { key: 'x', start: now - 1800000, messages: 7, userMessages: 5, botMessages: 2, people: 2, groups: 1 },
      peakHour: { hour: 10, count: 7 },
      peakDay: { key: '2026-12-29', count: 12 },
    },
    buckets: [
      { key: 'h9', start: now - 3600000, messages: 5, userMessages: 4, botMessages: 1, people: 2, groups: 1 },
      { key: 'h10', start: now - 1800000, messages: 7, userMessages: 5, botMessages: 2, people: 2, groups: 1 },
    ],
    people: [
      { id: 'u1', name: '张三', count: 6, groups: 1, lastAt: now, share: 2 / 3 },
      { id: 'u2', name: '李四', count: 3, groups: 1, lastAt: now - 60000, share: 1 / 3 },
    ],
    groups: [
      { id: 'c1', name: '运维值班群', type: 'group', count: 12, humanMessages: 9, botMessages: 3, people: 2, lastAt: now, share: 1 },
    ],
    filterOptions: {
      groups: [{ id: 'c1', name: '运维值班群', type: 'group', count: 12 }],
      people: [
        { id: 'u1', name: '张三', count: 6 },
        { id: 'u2', name: '李四', count: 3 },
      ],
    },
  }
}

function setupFetch(initialState, initialMessages = makeMessages()) {
  const calls = []
  const originalFetch = globalThis.fetch
  let currentState = initialState
  let messages = initialMessages
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, init })
    const method = init.method ?? 'GET'
    const respond = (payload) => ({
      ok: true,
      status: 200,
      json: async () => payload,
    })
    if (method === 'GET') return respond(currentState)
    const body = JSON.parse(init.body || '{}')
    if (body.op === 'poll') {
      return respond({
        ...currentState,
        ...(body.chatId ? { messages, chat: currentState.chats[0] } : { messages: [] }),
      })
    }
    if (body.op === 'send') {
      const sent = {
        id: `pending:${messages.length + 1}`,
        chatId: body.chatId,
        senderId: 'self',
        senderType: 'app',
        senderName: '',
        text: body.text,
        sendTime: Date.now(),
        self: true,
        pending: false,
        local: true,
      }
      messages = [...messages, sent]
      return respond({ ok: true, sent: 1, messages, state: currentState })
    }
    if (
      body.op === 'refresh' ||
      body.op === 'reconnect' ||
      body.op === 'read' ||
      body.op === 'active' ||
      body.op === 'clearCache'
    ) {
      return respond(currentState)
    }
    if (body.op === 'stats') {
      return respond({
        ok: true,
        stats: makeStats(body.period || 'today'),
        cache: {
          enabled: true,
          dbPath: '/tmp/dsh-xiezuo/xiezuo.db',
          mediaDir: '/tmp/dsh-xiezuo/media',
          databaseBytes: 2048,
          mediaBytes: 4096,
          mediaFiles: 2,
          totalBytes: 6144,
          cachedMessages: 12,
        },
      })
    }
    if (body.op === 'summarizeStats') {
      return respond({ ok: true, sessionId: 'session-1', title: 'xiezuo-summary' })
    }
    if (body.op === 'summarizeChat') {
      return respond({
        ok: true,
        sessionId: `group-session-${body.chatId}`,
        title: 'xiezuo-运维值班群',
        period: body.period,
      })
    }
    if (body.op === 'ensureAnalysis') {
      return respond({
        ok: true,
        sessionId: body.fresh ? `analysis-${body.chatId}-2` : `analysis-${body.chatId}`,
        title: 'xiezuo-运维值班群-分析',
        created: Boolean(body.fresh),
        chatId: body.chatId,
      })
    }
    if (body.op === 'quoteChat') {
      return respond({
        ok: true,
        quote: {
          chatId: body.chatId,
          chatName: '运维值班群',
          period: body.period || 'today',
          start: Date.now() - 3600000,
          end: Date.now(),
          messages: 2,
          included: 2,
          truncated: false,
          preview: '[2026-12-28 10:00] 张三: 网关 5xx 升了',
          text: '群聊：运维值班群\n时间范围：今天\n\n[2026-12-28 10:00] 张三: 网关 5xx 升了',
          fallback: '> 群聊：运维值班群\n> 时间范围：今天',
        },
      })
    }
    if (body.op === 'save') {
      const fresh = makeState()
      currentState = {
        ...currentState,
        configured: true,
        status: 'online',
        appId: body.appId || currentState.appId,
        connection: fresh.connection,
        chats: currentState.chats.length > 0 ? currentState.chats : fresh.chats,
      }
      return respond(currentState)
    }
    return respond({ ok: false, error: `unknown op ${body.op}` })
  }
  return {
    calls,
    restore() {
      globalThis.fetch = originalFetch
    },
    setState(next) {
      currentState = next
    },
  }
}

async function renderPanel(initialState, t, extraProps = {}, hostServices = {}, language = 'zh') {
  const host = makeHost(hostServices, language)
  plugin.apply(host.ctx)
  const main = host.registrations.find((entry) => entry.options.name === 'main')
  assert.ok(main, 'main panel is registered')
  assert.equal(
    main.options.children?.['dsh-xiezuo.chat-session']?.scope,
    'session',
    'a session-scoped child declarations injects SessionProvider for embedded conversations',
  )
  const sidebar = host.registrations.find((entry) => entry.options.name === 'sidebar.panellist')
  assert.ok(sidebar, 'sidebar entry is registered')
  assert.equal(sidebar.options.id, 'xiezuo')
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = ReactDOMClient.createRoot(container)
  const tFn = host.ctx.locale.bind('dshXiezuo')
  await act(async () => {
    root.render(React.createElement(main.component, { t: tFn, onBack: () => {}, ...extraProps }))
  })
  await flush()
  await flush()
  return {
    host,
    container,
    root,
    t: tFn,
    async unmount() {
      await act(async () => root.unmount())
      container.remove()
      host.dispose()
    },
  }
}

test('panel lists chats, shows messages and sends from the composer', async (t) => {
  const host = setupFetch(makeState())
  const rendered = await renderPanel(makeState(), null)
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()
  assert.match(rendered.container.textContent, /运维值班群/)
  assert.match(rendered.container.textContent, /网关 5xx 升了/)
  assert.match(rendered.container.textContent, /已连接/)
  const markdown = rendered.container.querySelector('.dxz-markdown')
  assert.ok(markdown, 'markdown message renders through the markdown view')
  assert.ok(markdown.querySelector('strong'), 'bold markdown is rendered')
  assert.ok(markdown.querySelector('table'), 'markdown tables are rendered')
  assert.ok(
    markdown.querySelector('a[href="https://sre.wps.cn"]'),
    'http markdown links are rendered as links',
  )
  const textarea = rendered.container.querySelector('.dxz-textarea')
  assert.ok(textarea, 'composer textarea is present')
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set
  await act(async () => {
    setter.call(textarea, '请检查网关')
    textarea.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
  const sendButton = [...rendered.container.querySelectorAll('.dxz-composer button')].find((button) =>
    button.textContent.includes('发送'),
  )
  assert.ok(sendButton, 'send button is present')
  assert.equal(sendButton.textContent.trim(), '发送')
  assert.ok(sendButton.querySelector('svg'))
  await act(async () => {
    sendButton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
  })
  await flush()
  const sendCall = host.calls.find((call) => {
    if (call.init?.method !== 'POST') return false
    try {
      const body = JSON.parse(call.init.body)
      return body.op === 'send' && body.text === '请检查网关' && body.chatId === 'c1'
    } catch {
      return false
    }
  })
  assert.ok(sendCall, 'send request reached the host route')
  await flush()
  assert.match(rendered.container.textContent, /请检查网关/)
})

test('chat list can be collapsed and expanded', async (t) => {
  const storageKey = 'dsh-xiezuo:list-collapsed'
  dom.window.localStorage.removeItem(storageKey)
  t.after(() => dom.window.localStorage.removeItem(storageKey))
  const host = setupFetch(makeState())
  const rendered = await renderPanel(makeState(), null)
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()

  const main = rendered.container.querySelector('.dxz-main')
  const collapse = rendered.container.querySelector('.dxz-list-collapse')
  const searchRow = rendered.container.querySelector('.dxz-list-search')
  assert.ok(main)
  assert.ok(collapse)
  assert.ok(searchRow)
  assert.equal(searchRow.children[0].tagName, 'INPUT', 'no search icon or text remains left of the input')
  assert.equal(searchRow.children[1], collapse, 'the collapse arrow sits right of the search input')
  assert.equal(collapse.textContent.trim(), '')
  assert.ok(collapse.querySelector('svg'), 'the collapse control is an arrow icon')
  assert.equal(collapse.getAttribute('aria-label'), '折叠列表')
  assert.equal(rendered.container.querySelector('.dxz-list-toggle'), null)
  assert.equal(main.getAttribute('data-list-collapsed'), null)

  await act(async () => {
    collapse.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await flush()
  assert.equal(main.getAttribute('data-list-collapsed'), 'true')
  assert.equal(dom.window.localStorage.getItem(storageKey), '1')
  const rail = rendered.container.querySelector('.dxz-list-rail')
  assert.ok(rail, 'a narrow rail remains available while collapsed')
  assert.equal(rail.getAttribute('aria-label'), '展开列表')

  await act(async () => {
    rail.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await flush()
  assert.equal(main.getAttribute('data-list-collapsed'), null)
  assert.equal(dom.window.localStorage.getItem(storageKey), '0')
  assert.equal(rendered.container.querySelector('.dxz-list-rail'), null)

  const style = document.querySelector('style[data-dsh-xiezuo]')
  assert.ok(style)
  assert.ok(
    style.textContent.includes('.dxz-main[data-list-collapsed=true] .dxz-list{width:44px;min-width:44px;max-width:none'),
    'collapsed chats are hidden on desktop',
  )
})

test('sidebar entry renders the Xiezuo inline SVG at the requested size', () => {
  const host = makeHost()
  plugin.apply(host.ctx)
  try {
    const entry = host.registrations.find((item) => item.options.name === 'sidebar.panellist')
    assert.ok(entry, 'the sidebar panellist entry is registered')
    assert.equal(entry.options.id, 'xiezuo')
    const icon = entry.component({ size: 18, active: true })
    assert.equal(icon.type, 'svg')
    assert.equal(icon.props.width, 18)
    assert.equal(icon.props.height, 18)
    assert.match(icon.props.style.color, /dsw-alias-label-primary/)
    assert.equal(icon.props.children.length, 2)
    const fallback = entry.component({})
    assert.equal(fallback.props.width, 16)
    assert.equal(fallback.props.height, 16)
  } finally {
    host.dispose()
  }
})

test('unconfigured panel shows the setup form and saves credentials', async (t) => {
  const initial = makeState({ configured: false, status: 'unconfigured', appId: '', connection: null, chats: [] })
  const host = setupFetch(initial)
  const rendered = await renderPanel(initial, null)
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  assert.match(rendered.container.textContent, /连接 WPS 协作群聊/)
  const input = rendered.container.querySelector('#dxz-app-id')
  assert.ok(input, 'app id input is present')
  const secret = rendered.container.querySelector('#dxz-app-secret')
  assert.ok(secret, 'app secret input is present')
  const descriptor = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set
  await act(async () => {
    descriptor.call(input, 'app1')
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    descriptor.call(secret, 'secret-1')
    secret.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
  const form = rendered.container.querySelector('form')
  await act(async () => {
    form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }))
  })
  await flush()
  const saveCall = host.calls.find((call) => {
    if (call.init?.method !== 'POST') return false
    try {
      const body = JSON.parse(call.init.body)
      return body.op === 'save' && body.appId === 'app1' && body.appSecret === 'secret-1'
    } catch {
      return false
    }
  })
  assert.ok(saveCall, 'save request carries the app credentials')
  await flush()
  assert.match(rendered.container.textContent, /运维值班群/)
})

test('each chat keeps its own draft when switching', async (t) => {
  const state = makeState({
    chats: [
      { id: 'c1', name: '运维值班群', type: 'group', lastMessage: '网关 5xx 升了', lastTime: 2000, unread: 0 },
      { id: 'c2', name: '发布群', type: 'group', lastMessage: '今晚发布', lastTime: 1000, unread: 1 },
    ],
  })
  const host = setupFetch(state)
  const rendered = await renderPanel(state, null)
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()
  const textarea = rendered.container.querySelector('.dxz-textarea')
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set
  const type = async (value) => {
    await act(async () => {
      setter.call(textarea, value)
      textarea.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
  }
  const clickChat = async (name) => {
    const button = [...rendered.container.querySelectorAll('.dxz-chat')].find((element) =>
      element.textContent.includes(name),
    )
    assert.ok(button, `chat ${name} is listed`)
    await act(async () => {
      button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
    })
    await flush()
  }
  await type('草稿A')
  await clickChat('发布群')
  assert.equal(textarea.value, '', 'switching chats must not carry the previous draft over')
  await type('草稿B')
  await clickChat('运维值班群')
  assert.equal(textarea.value, '草稿A', 'the first chat draft comes back')
  await clickChat('发布群')
  assert.equal(textarea.value, '草稿B', 'the second chat draft comes back')
})


test('search highlights matches and the minimap appears for long chats', async (t) => {
  const many = Array.from({ length: 20 }, (_, index) => ({
    id: `n${index}`,
    chatId: 'c1',
    senderId: 'u1',
    senderType: 'user',
    senderName: '张三',
    type: 'text',
    text: index === 12 ? '消息 12 关键内容 key' : `消息 ${index}`,
    sendTime: Date.now() - (20 - index) * 60000,
    quoteText: '',
    self: false,
    pending: false,
    media: [],
    markdown: false,
    markdownText: '',
  }))
  const host = setupFetch(makeState(), many)
  const rendered = await renderPanel(makeState(), null)
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()
  assert.ok(rendered.container.querySelector('.dxz-minimap'), 'the quick-scroll minimap renders for a long chat')
  const toggle = rendered.container.querySelector('.dxz-search-toggle')
  assert.ok(toggle, 'the history search is a top-right icon toggle')
  assert.equal(toggle.getAttribute('aria-label'), '搜索聊天记录')
  assert.equal(toggle.getAttribute('title'), '搜索聊天记录')
  assert.equal(rendered.container.querySelector('.dxz-search-input'), null)
  await act(async () => {
    toggle.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await flush()
  assert.equal(
    rendered.container.querySelector('.dxz-search-toggle'),
    null,
    'the icon expands in place into the search box instead of showing a second icon',
  )
  const input = rendered.container.querySelector('.dxz-search-input')
  assert.ok(input, 'clicking the search icon reveals the history search input')
  assert.equal(document.activeElement, input, 'the expanded search input receives focus')
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set
  await act(async () => {
    setter.call(input, '关键内容')
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
  await flush()
  const count = rendered.container.querySelector('.dxz-search-count')
  assert.ok(count)
  assert.match(count.textContent, /1\/1/)
  assert.ok(rendered.container.querySelector('mark.dxz-hl'), 'the matching text is highlighted')
  const searchControl = rendered.container.querySelector('.dxz-search-btn')
  assert.ok(searchControl)
  await act(async () => {
    input.dispatchEvent(
      new dom.window.FocusEvent('focusout', { bubbles: true, relatedTarget: searchControl }),
    )
  })
  await flush()
  assert.ok(
    rendered.container.querySelector('.dxz-search-input'),
    'moving focus to a control inside the search box keeps it open',
  )
  await act(async () => {
    input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
  await flush()
  assert.equal(rendered.container.querySelector('.dxz-search-input').value, '')
  await act(async () => {
    input.dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
  })
  await flush()
  assert.equal(rendered.container.querySelector('.dxz-search-input'), null, 'blurring collapses search')
  assert.ok(rendered.container.querySelector('.dxz-search-toggle'), 'the search icon returns after blur')
})


test('settings expose the local cache switch and clear-cache action', async (t) => {
  const host = setupFetch(makeState())
  const rendered = await renderPanel(makeState(), null)
  t.after(async () => {
    host.restore()
    dom.window.confirm = originalConfirm
    await rendered.unmount()
  })
  await flush()
  const gear = rendered.container.querySelector('button[aria-label="应用设置"]')
  assert.ok(gear, 'gear button exists')
  await act(async () => {
    gear.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
  })
  await flush()
  const checkbox = rendered.container.querySelector('.dxz-check-row input[type="checkbox"]')
  assert.ok(checkbox, 'cache switch checkbox exists')
  assert.equal(checkbox.checked, true)
  assert.equal(checkbox.getAttribute('aria-label'), '本地持久化缓存')
  const checkLabel = rendered.container.querySelector('.dxz-check-row')
  assert.equal(checkLabel.textContent.trim(), '缓存')
  assert.equal(checkLabel.getAttribute('title'), '本地持久化缓存')
  const originalConfirm = dom.window.confirm
  dom.window.confirm = () => true
  for (const [visible, full] of [
    ['保存', '保存并连接'],
    ['重新连接', '重新连接'],
    ['刷新', '刷新会话'],
    ['清除', '清除本地缓存'],
  ]) {
    const action = [...rendered.container.querySelectorAll('button')].find((button) =>
      button.getAttribute('title') === full && button.getAttribute('aria-label') === full,
    )
    assert.ok(action, `${full} button exists`)
    assert.equal(action.textContent.trim(), visible)
  }
  const settingsBack = [...rendered.container.querySelectorAll('button')].find(
    (button) =>
      button.getAttribute('title') === '返回会话' &&
      button.getAttribute('aria-label') === '返回会话',
  )
  assert.ok(settingsBack, 'settings back action is a text button')
  assert.equal(settingsBack.textContent.trim(), '返回')
  const clearButton = [...rendered.container.querySelectorAll('button')].find((button) =>
    button.getAttribute('aria-label') === '清除本地缓存',
  )
  assert.ok(clearButton, 'clear cache button exists')
  await act(async () => {
    clearButton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
  })
  await flush()
  assert.ok(
    host.calls.some((call) => {
      if (call.init?.method !== 'POST') return false
      try {
        return JSON.parse(call.init.body).op === 'clearCache'
      } catch {
        return false
      }
    }),
    'clear cache request reached the host',
  )
})


test('English action controls use one-word labels with full tooltips and accessible names', async (t) => {
  const menu = fakeContextMenus()
  const dshTasks = {
    async addTodo(input) {
      return { id: 'todo-1', ...input }
    },
  }
  const host = setupFetch(makeState())
  const rendered = await renderPanel(
    makeState(),
    null,
    { useContextMenu: menu.useContextMenu },
    { contextMenus: menu.service, dshTasks },
    'en',
  )
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()

  const click = async (element) => {
    await act(async () => {
      element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush()
  }
  const buttonByTitle = (full) =>
    [...rendered.container.querySelectorAll('button')].find(
      (button) => button.getAttribute('title') === full,
    )

  const summary = rendered.container.querySelector('.dxz-summary-btn')
  assert.equal(summary.textContent.trim(), 'Summary')
  assert.match(summary.getAttribute('title'), /Summarize today/)
  await click(summary)
  const monthItem = [...rendered.container.querySelectorAll('.dxz-summary-item')].find(
    (item) => item.textContent.trim() === 'Month',
  )
  assert.ok(monthItem, 'the English summary menu keeps the month choice one word')
  assert.equal(monthItem.getAttribute('title'), 'This month')
  assert.equal(monthItem.getAttribute('aria-label'), 'This month')
  await act(async () => {
    dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape' }))
  })
  await flush()

  const message = rendered.container.querySelector('.dxz-msg[data-msg-id="m1"]')
  assert.ok(message)
  await act(async () => {
    message.dispatchEvent(
      new dom.window.MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 40,
        clientY: 50,
      }),
    )
  })
  const target = menu.opened.at(-1).target
  const addTodo = menu.resolve(target).find((action) => action.id === 'addTodo')
  assert.ok(addTodo)
  assert.equal(addTodo.label.props.children, 'Tasks')
  assert.equal(addTodo.label.props.title, 'Add to Tasks')
  assert.equal(addTodo.label.props['aria-label'], 'Add to Tasks')

  await click(rendered.container.querySelector('button[aria-label="App settings"]'))
  const save = buttonByTitle('Save and connect')
  assert.ok(save, 'save button keeps the full label as a tooltip')
  assert.equal(save.textContent.trim(), 'Save')
  assert.equal(save.getAttribute('aria-label'), 'Save and connect')
  const refresh = buttonByTitle('Refresh chats')
  assert.ok(refresh)
  assert.equal(refresh.textContent.trim(), 'Refresh')
  const clear = buttonByTitle('Clear local cache')
  assert.ok(clear)
  assert.equal(clear.textContent.trim(), 'Clear')
  const checkbox = rendered.container.querySelector('.dxz-check-row input[type="checkbox"]')
  assert.equal(checkbox.getAttribute('aria-label'), 'Persist local cache')
  const checkLabel = rendered.container.querySelector('.dxz-check-row')
  assert.equal(checkLabel.textContent.trim(), 'Cache')
  assert.equal(checkLabel.getAttribute('title'), 'Persist local cache')
  const settingsBack = buttonByTitle('Back to chats')
  assert.ok(settingsBack)
  assert.equal(settingsBack.textContent.trim(), 'Back')

  await click(settingsBack)
  await click(rendered.container.querySelector('button[aria-label="Statistics"]'))
  await flush()
  await flush()
  const week = [...rendered.container.querySelectorAll('.dxz-st-tab')].find(
    (button) => button.textContent.trim() === 'Week',
  )
  assert.ok(week)
  assert.equal(week.getAttribute('title'), 'This week')
  assert.equal(week.getAttribute('aria-label'), 'This week')
  const monthTab = [...rendered.container.querySelectorAll('.dxz-st-tab')].find(
    (button) => button.textContent.trim() === 'Month',
  )
  assert.equal(monthTab.getAttribute('title'), 'This month')
  const groupSelect = rendered.container.querySelector('select[aria-label="Group"]')
  const groupAll = groupSelect.querySelector('option[value=""]')
  assert.equal(groupAll.textContent, 'All')
  assert.equal(groupAll.getAttribute('title'), 'All groups')
  assert.equal(groupSelect.getAttribute('title'), 'All groups')
  const personSelect = rendered.container.querySelector('select[aria-label="Person"]')
  const personAll = personSelect.querySelector('option[value=""]')
  assert.equal(personAll.textContent, 'All')
  assert.equal(personAll.getAttribute('title'), 'All people')
  assert.equal(personSelect.getAttribute('title'), 'All people')
  const clearStats = buttonByTitle('Clear cache')
  assert.ok(clearStats)
  assert.equal(clearStats.textContent.trim(), 'Clear')
  assert.equal(clearStats.getAttribute('aria-label'), 'Clear cache')
  const statsBack = buttonByTitle('Back to chats')
  assert.ok(statsBack)
  assert.equal(statsBack.textContent.trim(), 'Back')
})

test('statistics page renders overview, chart, dimensions and period filters', async (t) => {
  const host = setupFetch(makeState())
  const rendered = await renderPanel(makeState(), null)
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()
  const statsButton = rendered.container.querySelector('button[aria-label="统计"]')
  assert.ok(statsButton, 'statistics button exists')
  await act(async () => {
    statsButton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
  })
  await flush()
  await flush()
  assert.match(rendered.container.textContent, /群聊统计/)
  assert.ok(rendered.container.querySelector('.dxz-st-cards'), 'overview cards render')
  assert.ok(rendered.container.querySelector('.dxz-st-chart-body'), 'chart renders')
  assert.ok(rendered.container.querySelector('.dxz-st-rows'), 'dimension lists render')
  assert.doesNotMatch(rendered.container.textContent, /统计摘要/)
  assert.equal(rendered.container.querySelector('.dxz-st-summary'), null)
  assert.match(rendered.container.textContent, /张三/)
  const weekTab = [...rendered.container.querySelectorAll('.dxz-st-tab')].find((button) =>
    button.textContent.includes('本周'),
  )
  assert.ok(weekTab)
  await act(async () => {
    weekTab.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
  })
  await flush()
  assert.ok(
    host.calls.some((call) => {
      if (call.init?.method !== 'POST') return false
      try {
        const body = JSON.parse(call.init.body)
        return body.op === 'stats' && body.period === 'week'
      } catch {
        return false
      }
    }),
    'period switch requests statistics for the new period',
  )
  const groupSelect = rendered.container.querySelector('select[aria-label="群聊"]')
  assert.ok(groupSelect, 'group filter exists')
  await act(async () => {
    groupSelect.value = 'c1'
    groupSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  })
  await flush()
  const personSelect = rendered.container.querySelector('select[aria-label="成员"]')
  assert.ok(personSelect, 'person filter exists')
  await act(async () => {
    personSelect.value = 'u1'
    personSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  })
  await flush()
  const monthTab = [...rendered.container.querySelectorAll('.dxz-st-tab')].find((button) =>
    button.textContent.includes('本月'),
  )
  assert.ok(monthTab)
  await act(async () => {
    monthTab.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
  })
  await flush()
  assert.ok(
    host.calls.some((call) => {
      if (call.init?.method !== 'POST') return false
      try {
        const body = JSON.parse(call.init.body)
        return (
          body.op === 'stats' &&
          body.period === 'month' &&
          body.groupId === 'c1' &&
          body.senderId === 'u1'
        )
      } catch {
        return false
      }
    }),
    'group, person and time filters combine in statistics',
  )
  const opened = []
  const onOpen = (event) => opened.push(event.detail?.sessionId)
  dom.window.addEventListener('dsh:open-session', onOpen)
  t.after(() => dom.window.removeEventListener('dsh:open-session', onOpen))
  const toolbar = rendered.container.querySelector('.dxz-st-toolbar')
  assert.ok(toolbar)
  assert.deepEqual(
    [...toolbar.children].map((child) => child.className),
    ['dxz-st-tabs', 'dxz-st-filters', 'dxz-btn dxz-btn-primary dxz-btn-sm'],
    'Summary sits after the filters on the right',
  )
  const summaryButton = [...rendered.container.querySelectorAll('button')].find(
    (button) => button.textContent.trim() === '总结',
  )
  assert.ok(summaryButton, 'Summary button exists')
  await act(async () => {
    summaryButton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
  })
  await flush()
  assert.ok(
    host.calls.some((call) => {
      if (call.init?.method !== 'POST') return false
      try {
        const body = JSON.parse(call.init.body)
        return (
          body.op === 'summarizeStats' &&
          body.period === 'month' &&
          body.groupId === 'c1' &&
          body.senderId === 'u1'
        )
      } catch {
        return false
      }
    }),
    'Summary requests a DSH summary session for the group, person and period filters',
  )
  assert.deepEqual(opened, ['session-1'])
  assert.match(rendered.container.textContent, /已打开总结会话/)
  assert.match(rendered.container.textContent, /本地缓存/)
  assert.match(rendered.container.textContent, /6\.00 KB/)
  const clearButton = [...rendered.container.querySelectorAll('button')].find(
    (button) => button.getAttribute('aria-label') === '清除缓存',
  )
  assert.ok(clearButton, 'stats cache clear button exists')
  assert.equal(clearButton.textContent.trim(), '清除')
  assert.equal(clearButton.getAttribute('title'), '清除缓存')
  const originalConfirm = dom.window.confirm
  dom.window.confirm = () => true
  try {
    await act(async () => {
      clearButton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
    })
    await flush()
  } finally {
    dom.window.confirm = originalConfirm
  }
  assert.ok(
    host.calls.some((call) => {
      if (call.init?.method !== 'POST') return false
      try {
        return JSON.parse(call.init.body).op === 'clearCache'
      } catch {
        return false
      }
    }),
    'stats cache clear button calls the host clearCache op',
  )
})


test('rendered images hide their [图片 name] placeholder text', async (t) => {
  const label = '[图片 demo.png]'
  const messages = [
    {
      id: 'img-1',
      chatId: 'c1',
      senderId: 'u1',
      senderType: 'user',
      senderName: '张三',
      type: 'image',
      text: label,
      sendTime: Date.now() - 60000,
      quoteText: '',
      self: false,
      pending: false,
      media: [
        {
          type: 'image',
          name: 'demo.png',
          key: 'k1',
          mime: 'image/png',
          url: '/api/dsh.xiezuo/media?key=k1',
          downloaded: true,
        },
      ],
      markdown: false,
      markdownText: '',
    },
    {
      id: 'img-2',
      chatId: 'c1',
      senderId: 'u2',
      senderType: 'user',
      senderName: '李四',
      type: 'rich_text',
      text: '看下 [图片 rich.png] 这里',
      sendTime: Date.now() - 30000,
      quoteText: '',
      self: false,
      pending: false,
      media: [
        {
          type: 'image',
          name: 'rich.png',
          key: 'k2',
          mime: 'image/png',
          url: '/api/dsh.xiezuo/media?key=k2',
          downloaded: true,
        },
      ],
      markdown: false,
      markdownText: '',
    },
  ]
  const host = setupFetch(makeState(), messages)
  const rendered = await renderPanel(makeState(), null)
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()
  const images = [...rendered.container.querySelectorAll('.dxz-bubble img')]
  assert.equal(images.length, 2)
  assert.equal(images[0].getAttribute('src'), '/api/dsh.xiezuo/media?key=k1')
  const text = rendered.container.textContent
  assert.ok(!text.includes('[图片 demo.png]'), 'pure image placeholder is removed')
  assert.ok(!text.includes('[图片 rich.png]'), 'rich-text image placeholder is removed')
  assert.match(text, /看下/)
  assert.match(text, /这里/)

  const openers = [...rendered.container.querySelectorAll('.dxz-media-open')]
  assert.equal(openers.length, 2, 'images use preview buttons instead of links')
  assert.equal(rendered.container.querySelector('.dxz-media a'), null)

  const click = async (element) => {
    await act(async () => {
      element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush()
  }

  await click(openers[0])
  const mask = rendered.container.querySelector('.dxz-preview-mask')
  assert.ok(mask, 'clicking an image opens the in-app preview')
  assert.equal(mask.getAttribute('role'), 'dialog')
  assert.equal(
    mask.querySelector('.dxz-preview-img').getAttribute('src'),
    '/api/dsh.xiezuo/media?key=k1',
  )
  const actions = [...mask.querySelectorAll('.dxz-preview-btn')]
  assert.deepEqual(
    actions.map((button) => button.getAttribute('aria-label')),
    ['下载图片', '在浏览器中打开', '关闭预览'],
  )
  assert.ok(actions.every((button) => button.getAttribute('type') === 'button'))

  const opened = []
  const originalOpen = dom.window.open
  dom.window.open = (...args) => {
    opened.push(args)
    return null
  }
  const downloaded = []
  const originalAnchorClick = dom.window.HTMLAnchorElement.prototype.click
  dom.window.HTMLAnchorElement.prototype.click = function captureDownload() {
    downloaded.push({ href: this.getAttribute('href'), download: this.getAttribute('download') })
  }
  try {
    await click(actions[1])
    assert.deepEqual(opened, [['/api/dsh.xiezuo/media?key=k1', '_blank', 'noopener,noreferrer']])
    assert.ok(rendered.container.querySelector('.dxz-preview-mask'), 'opening externally keeps the preview')
    await click(actions[0])
    assert.deepEqual(downloaded, [{ href: '/api/dsh.xiezuo/media?key=k1', download: 'demo.png' }])
  } finally {
    dom.window.open = originalOpen
    dom.window.HTMLAnchorElement.prototype.click = originalAnchorClick
  }

  await click(actions[2])
  assert.equal(rendered.container.querySelector('.dxz-preview-mask'), null, 'close button dismisses the preview')

  await click(openers[1])
  assert.ok(rendered.container.querySelector('.dxz-preview-mask'))
  await act(async () => {
    dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape' }))
  })
  await flush()
  assert.equal(rendered.container.querySelector('.dxz-preview-mask'), null, 'Escape dismisses the preview')

  await click(openers[1])
  const reopened = rendered.container.querySelector('.dxz-preview-mask')
  assert.ok(reopened)
  await click(reopened)
  assert.equal(rendered.container.querySelector('.dxz-preview-mask'), null, 'clicking the mask dismisses the preview')
})

test('mobile layout switches between the chat list and thread with responsive styles', async (t) => {
  const host = setupFetch(makeState())
  const rendered = await renderPanel(makeState(), null)
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()
  const main = rendered.container.querySelector('.dxz-main')
  assert.equal(main.getAttribute('data-mobile-view'), 'thread', 'the first chat is selected on load')
  assert.ok(rendered.container.querySelector('.dxz-list'))
  assert.ok(rendered.container.querySelector('.dxz-thread-head'))

  const style = document.querySelector('style[data-dsh-xiezuo]')
  assert.ok(style, 'responsive styles are installed')
  const css = style.textContent
  assert.match(css, /@media \(max-width:1024px\)/)
  assert.match(css, /@media \(max-width:420px\)/)
  assert.match(css, /\.dxz-main\[data-mobile-view=list\] \.dxz-thread\{display:none\}/)
  assert.match(css, /\.dxz-main\[data-mobile-view=thread\] \.dxz-list\{display:none\}/)
  assert.match(css, /\.dxz-mobile-back\{display:inline-flex/)
  assert.match(css, /\.dxz-input\{font-size:16px/)
  assert.match(css, /\.dxz-textarea\{font-size:16px/)
  assert.match(css, /\.dxz-top\{[^}]*min-height:52px/)
  assert.match(css, /\.dxz-top\{[^}]*padding:8px 16px/)
  assert.match(css, /\.dxz-title\{font-size:16px;font-weight:500;margin:0;line-height:24px\}/)
  assert.match(css, /\.dxz-messages\{[^}]*overflow-x:hidden/)
  assert.match(css, /\.dxz-msg\{[^}]*max-width:86%;min-width:0/)
  assert.match(css, /\.dxz-media img\{[^}]*max-width:min\(240px,100%\)/)
  assert.match(css, /\.dxz-textarea\{flex:1;min-width:0/)
  assert.match(css, /\.dxz-root\{[^}]*overflow:hidden/)
  assert.match(css, /\.dxz-md-pre\{[^}]*white-space:pre-wrap/)
  assert.match(css, /\.dxz-md-table th,\.dxz-md-table td\{[^}]*white-space:normal/)
  assert.match(css, /\.dxz-st-toolbar>\.dxz-btn\{flex:0 0 auto;margin-left:auto\}/)
  assert.match(css, /\.dxz-st-filters\{flex:1 1 100%;margin-left:0;flex-direction:column;align-items:stretch/)
  assert.match(css, /\.dxz-preview-btn\{width:44px;height:44px/)
  assert.match(css, /\.dxz-jump-latest\{right:calc\(26px \+ env\(safe-area-inset-right,0px\)\);bottom:12px;width:44px;height:44px\}/)
  assert.match(css, /\.dxz-summary-wrap\{margin-left:auto\}/)
  assert.match(css, /\.dxz-thread-head>\.dxz-search-toggle\{margin-left:auto\}/)
  assert.match(css, /\.dxz-summary-menu\{min-width:132px;max-width:calc\(100vw - 24px\);max-height:calc\(100dvh - 120px\);overflow-y:auto/)
  assert.match(css, /\.dxz-messages\{[^}]*padding-right:calc\(48px \+ env\(safe-area-inset-right,0px\)\)/)
  assert.match(css, /\.dxz-minimap\{width:40px;right:max\(0px,env\(safe-area-inset-right,0px\)\)/)
  assert.match(css, /\.dxz-minimap::before\{[^}]*pointer-events:none/)
  assert.match(css, /\.dxz-media-open\{min-width:40px;min-height:40px/)
  assert.match(css, /\.dxz-preview-dialog\{[^}]*overflow-y:auto;overscroll-behavior:contain/)
  assert.match(css, /\.dxz-chats\{padding:6px;padding-left:max\(6px,env\(safe-area-inset-left,0px\)\);padding-right:max\(6px,env\(safe-area-inset-right,0px\)\);padding-bottom:calc\(6px \+ env\(safe-area-inset-bottom,0px\)\)/)
  assert.match(css, /\.dxz-warn\{padding:8px 12px;padding-left:max\(12px,env\(safe-area-inset-left,0px\)\);padding-right:max\(12px,env\(safe-area-inset-right,0px\)\)\}/)
  assert.match(css, /\.dxz-empty\{padding:24px;padding-left:max\(24px,env\(safe-area-inset-left,0px\)\);padding-right:max\(24px,env\(safe-area-inset-right,0px\)\);padding-bottom:calc\(24px \+ env\(safe-area-inset-bottom,0px\)\)\}/)
  assert.match(css, /\.dxz-root button,\.dxz-root a,\.dxz-root \[role=button\]\{touch-action:manipulation\}/)
  assert.match(css, /\.dxz-icon-btn\{width:40px;height:40px\}/)
  assert.match(css, /\.dxz-btn\{height:40px;padding:0 12px;font-size:13px\}/)
  assert.match(css, /\.dxz-actions\{[^}]*justify-content:flex-end\}/)
  assert.match(css, /\.dxz-preview-actions\{[^}]*justify-content:flex-end\}/)
  assert.match(css, /\.dxz-preview-mask\{padding:0;align-items:flex-end\}/)
  assert.match(css, /env\(safe-area-inset-bottom/)

  const click = async (element) => {
    await act(async () => {
      element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush()
  }

  const back = rendered.container.querySelector('.dxz-mobile-back')
  assert.ok(back, 'thread header has a mobile back button')
  assert.equal(back.getAttribute('type'), 'button')
  assert.equal(back.getAttribute('aria-label'), '会话列表')

  await click(back)
  assert.equal(main.getAttribute('data-mobile-view'), 'list')
  assert.equal(
    rendered.container.querySelector('.dxz-chat').getAttribute('data-active'),
    'true',
    'the active chat stays highlighted in the mobile list',
  )
  assert.ok(rendered.container.querySelector('.dxz-thread'), 'the thread remains mounted but is hidden by CSS')

  await click(rendered.container.querySelector('.dxz-chat'))
  assert.equal(main.getAttribute('data-mobile-view'), 'thread')
})


test('group chat header summarizes today, a week, this month or all in a group session', async (t) => {
  const host = setupFetch(makeState())
  const rendered = await renderPanel(makeState(), null)
  const opened = []
  const onOpen = (event) => opened.push(event.detail?.sessionId)
  dom.window.addEventListener('dsh:open-session', onOpen)
  t.after(async () => {
    dom.window.removeEventListener('dsh:open-session', onOpen)
    host.restore()
    await rendered.unmount()
  })
  await flush()

  const trigger = rendered.container.querySelector('.dxz-summary-btn')
  assert.ok(trigger, 'group chat header has a summary entry')
  assert.equal(trigger.getAttribute('aria-haspopup'), 'menu')
  assert.equal(trigger.getAttribute('aria-expanded'), 'false')
  assert.equal(trigger.getAttribute('aria-label'), '总结')
  assert.equal(trigger.getAttribute('title'), '选择当天、一周、本月或全部的消息，创建该群的独立会话并总结')
  assert.ok(trigger.querySelector('svg'), 'the summary entry keeps its decorative icon')
  assert.equal(trigger.textContent.trim(), '总结')
  assert.equal(rendered.container.querySelector('.dxz-summary-menu'), null)

  const click = async (element) => {
    await act(async () => {
      element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush()
  }

  await click(trigger)
  let menu = rendered.container.querySelector('.dxz-summary-menu')
  assert.ok(menu)
  assert.equal(trigger.getAttribute('aria-expanded'), 'true')
  const items = [...menu.querySelectorAll('[role=menuitem]')]
  assert.deepEqual(
    items.map((item) => item.textContent),
    ['当天', '一周', '本月', '全部'],
  )

  await act(async () => {
    dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape' }))
  })
  await flush()
  assert.equal(rendered.container.querySelector('.dxz-summary-menu'), null, 'Escape closes the summary menu')

  await click(trigger)
  menu = rendered.container.querySelector('.dxz-summary-menu')
  await act(async () => {
    rendered.container.querySelector('.dxz-thread-name').dispatchEvent(
      new dom.window.MouseEvent('mousedown', { bubbles: true, cancelable: true }),
    )
  })
  await flush()
  assert.equal(rendered.container.querySelector('.dxz-summary-menu'), null, 'outside click closes the summary menu')

  await click(trigger)
  const month = [...rendered.container.querySelectorAll('.dxz-summary-item')].find(
    (item) => item.textContent === '本月',
  )
  assert.ok(month)
  await click(month)
  assert.ok(
    host.calls.some((call) => {
      if (call.init?.method !== 'POST') return false
      try {
        const body = JSON.parse(call.init.body)
        return body.op === 'summarizeChat' && body.chatId === 'c1' && body.period === 'month'
      } catch {
        return false
      }
    }),
    'the month menu item requests a summary for the current month',
  )
  assert.deepEqual(opened, ['group-session-c1'])

  await click(trigger)
  const all = [...rendered.container.querySelectorAll('.dxz-summary-item')].find(
    (item) => item.textContent === '全部',
  )
  assert.ok(all)
  await click(all)
  assert.ok(
    host.calls.some((call) => {
      if (call.init?.method !== 'POST') return false
      try {
        const body = JSON.parse(call.init.body)
        return body.op === 'summarizeChat' && body.chatId === 'c1' && body.period === 'all'
      } catch {
        return false
      }
    }),
    'period menu requests a summary for the active group and period',
  )
  assert.deepEqual(opened, ['group-session-c1', 'group-session-c1'])
  assert.equal(rendered.container.querySelector('.dxz-summary-menu'), null)
  assert.equal(rendered.container.querySelector('.dxz-summary-btn').getAttribute('aria-label'), '总结')
})

test('direct chats do not show the group summary entry', async (t) => {
  const state = makeState({
    chats: [
      {
        id: 'c9',
        name: '张三',
        type: 'single',
        lastMessage: '你好',
        lastTime: 1000,
        unread: 0,
      },
    ],
  })
  const host = setupFetch(state)
  const rendered = await renderPanel(state, null)
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()
  assert.ok(rendered.container.querySelector('.dxz-thread-head'))
  assert.equal(rendered.container.querySelector('.dxz-summary-wrap'), null)
  assert.equal(rendered.container.querySelector('.dxz-thread-tabs'), null)
  assert.equal(rendered.container.querySelector('.dxz-meta button'), null)
})

test('a floating jump icon appears when scrolled up and returns to the latest message', async (t) => {
  const host = setupFetch(makeState())
  const rendered = await renderPanel(makeState(), null)
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()

  const wrap = rendered.container.querySelector('.dxz-messages-wrap')
  const list = rendered.container.querySelector('.dxz-messages')
  assert.ok(wrap && list)
  assert.equal(wrap.querySelector('.dxz-jump-latest'), null, 'no jump icon while at the bottom')

  Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 1200 })
  Object.defineProperty(list, 'clientHeight', { configurable: true, value: 300 })
  const scroll = async (top) => {
    list.scrollTop = top
    await act(async () => {
      list.dispatchEvent(new dom.window.Event('scroll'))
    })
    await flush()
  }

  await scroll(100)
  const jump = wrap.querySelector('.dxz-jump-latest')
  assert.ok(jump, 'scrolling up shows the jump-to-latest icon')
  assert.equal(jump.getAttribute('type'), 'button')
  assert.equal(jump.getAttribute('aria-label'), '回到最新')
  assert.equal(jump.getAttribute('title'), '回到最新')

  await scroll(1100)
  assert.equal(wrap.querySelector('.dxz-jump-latest'), null, 'returning near the bottom hides the icon')

  await scroll(100)
  const jumpAgain = wrap.querySelector('.dxz-jump-latest')
  assert.ok(jumpAgain)
  await act(async () => {
    jumpAgain.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await flush()
  assert.equal(list.scrollTop, 1200, 'clicking the icon jumps to the newest message')
  assert.equal(wrap.querySelector('.dxz-jump-latest'), null, 'the icon hides once at the bottom')
})

test('primary actions show text while remaining icon controls keep localized tooltips', async (t) => {
  const host = setupFetch(makeState())
  const rendered = await renderPanel(makeState(), null)
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()

  const click = async (element) => {
    await act(async () => {
      element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush()
  }

  const send = [...rendered.container.querySelectorAll('.dxz-composer button')].find((button) =>
    button.textContent.includes('发送'),
  )
  assert.ok(send, 'send is a text button')
  assert.match(send.textContent, /发送/)
  assert.ok(send.querySelector('svg'), 'send keeps its decorative icon')

  const summary = rendered.container.querySelector('.dxz-summary-btn')
  assert.ok(summary, 'summary trigger exists')
  assert.match(summary.textContent, /总结/)
  assert.ok(summary.querySelector('svg'), 'summary trigger keeps its decorative icon')

  const checkIconButtons = (scope, where) => {
    const buttons = [...scope.querySelectorAll('button')].filter((button) =>
      button.querySelector('svg') && !button.textContent.trim(),
    )
    for (const button of buttons) {
      const label = button.getAttribute('aria-label')
      const title = button.getAttribute('title')
      assert.ok(label, `${where}: icon button needs aria-label (${button.className})`)
      assert.ok(title, `${where}: icon button needs a title tooltip (${button.className})`)
      assert.match(label, /[\u4e00-\u9fff]/, `${where}: icon aria-label must be localized`)
      assert.match(title, /[\u4e00-\u9fff]/, `${where}: icon title must be localized`)
    }
  }

  checkIconButtons(rendered.container, 'chat')

  await click(rendered.container.querySelector('button[aria-label="应用设置"]'))
  const save = [...rendered.container.querySelectorAll('button')].find((button) =>
    button.getAttribute('title') === '保存并连接',
  )
  assert.ok(save, 'settings save is a text button')
  assert.equal(save.textContent.trim(), '保存')
  checkIconButtons(rendered.container, 'settings')

  await click(
    [...rendered.container.querySelectorAll('button')].find(
      (button) => button.getAttribute('aria-label') === '返回会话',
    ),
  )
  await click(rendered.container.querySelector('button[aria-label="统计"]'))
  const statsSummary = [...rendered.container.querySelectorAll('button')].find(
    (button) => button.textContent.trim() === '总结',
  )
  assert.ok(statsSummary, 'statistics summary is a text button')
  checkIconButtons(rendered.container, 'stats')
  for (const control of rendered.container.querySelectorAll('input[aria-label], textarea[aria-label], select[aria-label]')) {
    assert.match(
      control.getAttribute('aria-label'),
      /[\u4e00-\u9fff]/,
      `form control aria-label must be localized (${control.className})`,
    )
  }
})


test('quoting a group message opens the analysis tab and fills the native composer', async (t) => {
  const inserted = []
  const retained = []
  const factoryCalls = []
  const menu = fakeContextMenus()
  const conversation = {
    input: {
      for: () => ({
        insertQuote: (text, summary) => {
          inserted.push({ text, summary })
          return true
        },
        focus: () => {},
      }),
      requestDraftInitialization: () => 'applied',
    },
  }
  const fakeScope = {
    get: (name) => (name === 'conversation' ? conversation : undefined),
  }
  const fakeSessions = {
    retain: (sessionId, options) => {
      retained.push({ sessionId, options })
      return {
        ready: Promise.resolve(),
        release: () => {},
        binding: {},
      }
    },
    refresh: async () => {},
    scope: (sessionId) => (sessionId === 'analysis-c1' ? fakeScope : undefined),
    binding: () => ({ id: 'binding' }),
  }
  const FakeSessionProvider = ({ children }) =>
    React.createElement('div', { className: 'mock-session-provider' }, children)
  const fakeRenderFactorySlot = (name, props, options) => {
    factoryCalls.push({ name, props, options })
    return React.createElement('div', {
      className: 'mock-native-conversation',
      'data-slot': name,
    })
  }
  const host = setupFetch(makeState())
  const rendered = await renderPanel(
    makeState(),
    null,
    {
      useContextMenu: menu.useContextMenu,
      sessionsService: fakeSessions,
      conversationService: conversation,
      renderFactorySlot: fakeRenderFactorySlot,
      SessionProvider: FakeSessionProvider,
    },
    { contextMenus: menu.service },
  )
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()

  assert.ok(rendered.container.querySelector('.dxz-thread-tabs'), 'group chats get conversation tabs')
  const threadTabs = [...rendered.container.querySelectorAll('.dxz-thread-tab')]
  const chatTab = threadTabs.find((tab) => tab.textContent === '群聊')
  const analysisTab = threadTabs.find((tab) => tab.textContent === '洞察')
  assert.ok(chatTab && analysisTab)
  assert.equal(chatTab.getAttribute('aria-selected'), 'true')
  assert.equal(chatTab.textContent, '群聊')
  assert.equal(analysisTab.textContent, '洞察')

  const quoteByMenu = async (messageId) => {
    const message = rendered.container.querySelector(`.dxz-msg[data-msg-id="${messageId}"]`)
    assert.ok(message)
    await act(async () => {
      message.dispatchEvent(
        new dom.window.MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: 12,
          clientY: 12,
        }),
      )
    })
    const target = menu.opened.at(-1).target
    const analyze = menu.resolve(target).find((action) => action.id === 'analyze')
    assert.ok(analyze)
    await act(async () => {
      analyze.run()
    })
    await flush()
    await flush()
  }
  await quoteByMenu('m1')

  assert.ok(
    host.calls.some((call) => {
      if (call.init?.method !== 'POST') return false
      try {
        const body = JSON.parse(call.init.body)
        return body.op === 'ensureAnalysis' && body.chatId === 'c1'
      } catch {
        return false
      }
    }),
    'the analysis session is ensured through the host route',
  )
  assert.equal(analysisTab.getAttribute('aria-selected'), 'true')
  assert.equal(rendered.container.querySelector('.dxz-analysis-pane') !== null, true)
  assert.equal(
    rendered.container.querySelector('.dxz-chat-pane').style.display,
    'none',
    'the group chat pane is hidden while the analysis tab is active',
  )
  assert.ok(rendered.container.querySelector('.mock-session-provider'))
  assert.ok(rendered.container.querySelector('.mock-native-conversation'))
  assert.equal(factoryCalls[0].name, 'conversation.content')
  assert.equal(factoryCalls[0].props.variant, 'embedded')
  assert.equal(retained[0].sessionId, 'analysis-c1')
  assert.equal(retained[0].options.source, 'dshXiezuoAnalysis')
  assert.equal(inserted.length, 1)
  assert.ok(inserted[0].text.includes('运维值班群'))
  assert.ok(inserted[0].text.includes('张三'))
  assert.ok(inserted[0].text.includes('网关 5xx 升了'))
  assert.equal(inserted[0].summary.label, '群聊消息')
  assert.ok(inserted[0].summary.body.includes('网关 5xx 升了'))

  const analysisCalls = () =>
    host.calls.filter((call) => {
      if (call.init?.method !== 'POST') return false
      try {
        return JSON.parse(call.init.body).op === 'ensureAnalysis'
      } catch {
        return false
      }
    }).length
  assert.equal(analysisCalls(), 1)

  const click = async (element) => {
    await act(async () => {
      element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush()
  }

  await click(chatTab)
  assert.equal(rendered.container.querySelector('.dxz-analysis-pane'), null)
  assert.notEqual(rendered.container.querySelector('.dxz-chat-pane').style.display, 'none')
  await click(analysisTab)
  await flush()
  await flush()
  assert.equal(analysisCalls(), 2, 'reopening the tab verifies the remembered session')
  assert.equal(inserted.length, 1, 'the previous quote is not inserted twice')

  await click(chatTab)
  await quoteByMenu('m2')
  assert.equal(analysisCalls(), 3, 'additional quotes verify the group analysis session')
  assert.equal(inserted.length, 2)
  assert.ok(inserted[1].text.includes('变更公告'))
})


test('an unknown analysis session is recreated and the pending quote is restored', async (t) => {
  const inserted = []
  const retainedIds = []
  const conversation = {
    input: {
      for: () => ({
        insertQuote: (text) => {
          inserted.push(text)
          return true
        },
        focus: () => {},
      }),
      requestDraftInitialization: () => 'applied',
    },
  }
  const fakeScope = {
    get: (name) => (name === 'conversation' ? conversation : undefined),
  }
  const fakeSessions = {
    retain: (sessionId) => {
      retainedIds.push(sessionId)
      if (sessionId === 'analysis-c1') {
        const error = new Error('unknown session')
        error.code = 'session/unknown'
        return {
          ready: Promise.reject(error),
          release: () => {},
          binding: {},
        }
      }
      return {
        ready: Promise.resolve(),
        release: () => {},
        binding: {},
      }
    },
    refresh: async () => {},
    scope: (sessionId) =>
      sessionId === 'analysis-c1' || sessionId === 'analysis-c1-2' ? fakeScope : undefined,
    binding: () => ({ id: 'binding' }),
  }
  const FakeSessionProvider = ({ children }) =>
    React.createElement('div', { className: 'mock-session-provider' }, children)
  const fakeRenderFactorySlot = () =>
    React.createElement('div', { className: 'mock-native-conversation' })
  const menu = fakeContextMenus()
  const host = setupFetch(makeState())
  const rendered = await renderPanel(
    makeState(),
    null,
    {
      useContextMenu: menu.useContextMenu,
      sessionsService: fakeSessions,
      conversationService: conversation,
      renderFactorySlot: fakeRenderFactorySlot,
      SessionProvider: FakeSessionProvider,
    },
    { contextMenus: menu.service },
  )
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()

  const message = rendered.container.querySelector('.dxz-msg')
  assert.ok(message)
  await act(async () => {
    message.dispatchEvent(
      new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
    )
  })
  const analyze = menu.resolve(menu.opened[0].target).find((action) => action.id === 'analyze')
  assert.ok(analyze)
  await act(async () => {
    analyze.run()
  })
  await flush()
  await flush()
  await flush()

  assert.deepEqual(retainedIds, ['analysis-c1', 'analysis-c1-2'])
  const analysisCalls = host.calls
    .filter((call) => {
      if (call.init?.method !== 'POST') return false
      try {
        return JSON.parse(call.init.body).op === 'ensureAnalysis'
      } catch {
        return false
      }
    })
    .map((call) => JSON.parse(call.init.body))
  assert.equal(analysisCalls.length, 2)
  assert.equal(analysisCalls[1].fresh, true)
  assert.equal(inserted.length, 1, 'the pending quote is inserted into the recreated session')
  assert.ok(inserted[0].includes('网关 5xx 升了'))
})


test('markdown renders rich content safely and blocks unsafe links and raw HTML', async (t) => {
  const markdownText = [
    '## 标题',
    '',
    '**粗体** ~~删除~~ `行内代码` [安全](https://example.test/path) [恶意](javascript:alert%281%29) [数据](data:text/html;base64,PHNjcmlwdD4=) [协议](ftp://evil.test/file)',
    '',
    '---',
    '',
    '- 项目一',
    '- 项目二',
    '',
    '```html',
    '<script>alert(1)</script>',
    '```',
    '',
    '<img src=x onerror=alert(1)>',
    '![tracker](https://tracker.example/pixel.png)',
  ].join('\n')
  const messages = [
    {
      id: 'md-safe-1',
      chatId: 'c1',
      senderId: 'u1',
      senderType: 'user',
      senderName: '张三',
      type: 'markdown',
      text: '安全 Markdown 渲染',
      sendTime: Date.now() - 10000,
      quoteText: '',
      self: false,
      pending: false,
      media: [],
      markdown: true,
      markdownText,
    },
  ]
  const host = setupFetch(makeState(), messages)
  const rendered = await renderPanel(makeState(), null)
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()
  const markdown = rendered.container.querySelector('.dxz-markdown')
  assert.ok(markdown)
  assert.match(markdown.querySelector('.dxz-md-heading').textContent, /标题/)
  assert.ok(markdown.querySelector('strong'))
  assert.ok(markdown.querySelector('del.dxz-md-del'))
  assert.ok(markdown.querySelector('code.dxz-md-code'))
  assert.ok(markdown.querySelector('hr.dxz-md-hr'))
  assert.equal(markdown.querySelectorAll('ul li').length, 2)
  assert.match(markdown.querySelector('pre code').textContent, /<script>alert\(1\)<\/script>/)
  const links = [...markdown.querySelectorAll('a')]
  assert.equal(links.length, 1, 'only safe protocols become clickable links')
  assert.equal(links[0].getAttribute('href'), 'https://example.test/path')
  assert.equal(links[0].getAttribute('rel'), 'noopener noreferrer nofollow')
  assert.equal(links[0].getAttribute('referrerpolicy'), 'no-referrer')
  assert.equal(markdown.querySelector('script'), null, 'raw script tags are not injected')
  assert.equal(markdown.querySelector('img'), null, 'raw HTML and markdown images do not create image elements')
  assert.match(markdown.textContent, /<img src=x onerror=alert\(1\)>/)
  assert.match(markdown.textContent, /tracker/)
})


function fakeContextMenus() {
  const providers = new Map()
  const opened = []
  const notices = []
  const service = {
    register(contribution) {
      const key = `${contribution.target}/${contribution.id}`
      providers.set(key, contribution)
      return () => providers.delete(key)
    },
    notify(text, success) {
      notices.push({ text, success })
    },
    open(target, point) {
      opened.push({ target, point })
    },
  }
  const resolve = (target) => {
    const actions = []
    for (const provider of providers.values()) {
      if (provider.target === target.kind) {
        actions.push(...provider.resolve(target.value, new AbortController().signal))
      }
    }
    return actions
  }
  const useContextMenu = () => ({
    getTriggerProps(target, handlers = {}) {
      return {
        ...handlers,
        tabIndex: handlers.tabIndex ?? 0,
        onContextMenu(event) {
          handlers.onContextMenu?.(event)
          event.preventDefault?.()
          event.stopPropagation?.()
          service.open(target, { x: 24, y: 32 })
        },
      }
    },
  })
  return { service, providers, opened, notices, resolve, useContextMenu }
}

test('right-clicking a group exposes designed actions and opens filtered statistics', async (t) => {
  const menu = fakeContextMenus()
  const host = setupFetch(makeState())
  const rendered = await renderPanel(
    makeState(),
    null,
    { useContextMenu: menu.useContextMenu },
    { contextMenus: menu.service },
  )
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()

  const chat = rendered.container.querySelector('.dxz-chat')
  assert.ok(chat)
  await act(async () => {
    chat.dispatchEvent(
      new dom.window.MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 24,
        clientY: 32,
      }),
    )
  })
  assert.equal(menu.opened.length, 1)
  const openedTarget = menu.opened[0].target
  assert.equal(openedTarget.kind, 'xiezuoChat')
  assert.deepEqual(openedTarget.value, { chatId: 'c1', name: '运维值班群', type: 'group' })

  const actions = menu.resolve(openedTarget)
  assert.deepEqual(
    actions.map((action) => action.id),
    ['analyze', 'quote', 'summarize', 'statistics', 'refresh', 'copyName'],
  )
  assert.deepEqual(
    actions.map((action) => action.label),
    ['洞察', '引用', '总结', '统计', '刷新', '复制'],
  )
  const quote = actions.find((action) => action.id === 'quote')
  assert.deepEqual(
    quote.children.map((action) => action.id),
    ['today', 'week', 'all'],
  )
  assert.deepEqual(
    quote.children.map((action) => action.label),
    ['今天', '本周', '全部'],
  )
  const summarize = actions.find((action) => action.id === 'summarize')
  assert.deepEqual(
    summarize.children.map((action) => action.id),
    ['today', 'week', 'month', 'all'],
  )
  assert.deepEqual(
    summarize.children.map((action) => action.label),
    ['今天', '本周', '本月', '全部'],
  )
  assert.equal(actions.find((action) => action.id === 'statistics').separatorBefore, true)

  const originalClipboard = Object.getOwnPropertyDescriptor(dom.window.navigator, 'clipboard')
  Object.defineProperty(dom.window.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async () => {} },
  })
  t.after(() => {
    if (originalClipboard) Object.defineProperty(dom.window.navigator, 'clipboard', originalClipboard)
    else delete dom.window.navigator.clipboard
  })
  await act(async () => {
    actions.find((action) => action.id === 'copyName').run()
  })
  await flush()
  assert.deepEqual(menu.notices.at(-1), { text: '已复制', success: true })

  await act(async () => {
    actions.find((action) => action.id === 'statistics').run()
  })
  await flush()
  await flush()
  assert.match(rendered.container.textContent, /群聊统计/)
  const groupSelect = rendered.container.querySelector('.dxz-st-select')
  assert.equal(groupSelect.value, 'c1', 'the group menu preselects that group in statistics')
})

test('right-clicking a message exposes quote, copy and image actions safely', async (t) => {
  const menu = fakeContextMenus()
  const inserted = []
  const conversation = {
    input: {
      for: () => ({
        insertQuote: (text, summary) => {
          inserted.push({ text, summary })
          return true
        },
        focus: () => {},
      }),
      requestDraftInitialization: () => 'applied',
    },
  }
  const fakeScope = { get: (name) => (name === 'conversation' ? conversation : undefined) }
  const fakeSessions = {
    retain: () => ({ ready: Promise.resolve(), release: () => {}, binding: {} }),
    refresh: async () => {},
    scope: () => fakeScope,
    binding: () => ({ id: 'binding' }),
  }
  const FakeSessionProvider = ({ children }) =>
    React.createElement('div', { className: 'mock-session-provider' }, children)
  const fakeRenderFactorySlot = () =>
    React.createElement('div', { className: 'mock-native-conversation' })
  const contextMessage = {
    id: 'ctx-msg',
    chatId: 'c1',
    senderId: 'u1',
    senderType: 'user',
    senderName: '张三',
    type: 'markdown',
    text: '告警详情',
    sendTime: Date.now() - 5000,
    quoteText: '原始告警',
    self: false,
    pending: false,
    media: [
      {
        type: 'image',
        name: 'ctx.png',
        key: 'k1',
        mime: 'image/png',
        url: '/api/dsh.xiezuo/media?key=k1',
        downloaded: true,
      },
    ],
    markdown: true,
    markdownText: '# 告警详情\n\n**网关** 5xx',
  }
  const host = setupFetch(makeState(), [contextMessage])
  const rendered = await renderPanel(
    makeState(),
    null,
    {
      useContextMenu: menu.useContextMenu,
      sessionsService: fakeSessions,
      conversationService: conversation,
      renderFactorySlot: fakeRenderFactorySlot,
      SessionProvider: FakeSessionProvider,
    },
    { contextMenus: menu.service },
  )
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()

  const message = rendered.container.querySelector('.dxz-msg[data-msg-id="ctx-msg"]')
  assert.ok(message)
  await act(async () => {
    message.dispatchEvent(
      new dom.window.MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 40,
        clientY: 50,
      }),
    )
  })
  assert.equal(menu.opened.length, 1)
  const openedTarget = menu.opened[0].target
  assert.equal(openedTarget.kind, 'xiezuoMessage')
  assert.equal(openedTarget.value.chatId, 'c1')
  assert.equal(openedTarget.value.messageId, 'ctx-msg')
  assert.equal(openedTarget.value.isGroup, true)
  assert.equal(openedTarget.value.markdownText, '# 告警详情\n\n**网关** 5xx')
  assert.equal(openedTarget.value.images[0].url, '/api/dsh.xiezuo/media?key=k1')

  const actions = menu.resolve(openedTarget)
  assert.deepEqual(
    actions.map((action) => action.id),
    ['analyze', 'quote', 'select', 'previewImage', 'copyText'],
  )
  assert.deepEqual(
    actions.map((action) => action.label),
    ['洞察', '引用', '选择', '预览', '复制'],
  )
  assert.deepEqual(
    actions.find((action) => action.id === 'quote').children.map((action) => action.label),
    ['今天', '本周', '全部'],
  )
  assert.equal(actions.find((action) => action.id === 'analyze').icon, undefined)
  assert.equal(actions.find((action) => action.id === 'copyText').separatorBefore, true)

  await act(async () => {
    actions.find((action) => action.id === 'previewImage').run()
  })
  await flush()
  const preview = rendered.container.querySelector('.dxz-preview-mask')
  assert.ok(preview)
  assert.equal(
    preview.querySelector('.dxz-preview-img').getAttribute('src'),
    '/api/dsh.xiezuo/media?key=k1',
  )
  await act(async () => {
    dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape' }))
  })
  await flush()

  await act(async () => {
    actions.find((action) => action.id === 'analyze').run()
  })
  await flush()
  await flush()
  assert.ok(
    host.calls.some((call) => {
      if (call.init?.method !== 'POST') return false
      try {
        const body = JSON.parse(call.init.body)
        return body.op === 'ensureAnalysis' && body.chatId === 'c1'
      } catch {
        return false
      }
    }),
  )
  assert.equal(rendered.container.querySelector('.dxz-analysis-pane') !== null, true)
  assert.equal(inserted.length, 1)
  assert.ok(inserted[0].text.includes('告警详情'))
  assert.ok(inserted[0].text.includes('**网关** 5xx'))
  assert.ok(inserted[0].text.includes('引用：原始告警'))
})

test('message context menu adds selected messages to tasks when dshTasks is available', async (t) => {
  const menu = fakeContextMenus()
  const added = []
  const dshTasks = {
    async addTodo(input) {
      added.push(input)
      return { id: `todo-${added.length}`, ...input }
    },
  }
  const host = setupFetch(makeState())
  const rendered = await renderPanel(
    makeState(),
    null,
    { useContextMenu: menu.useContextMenu },
    { contextMenus: menu.service, dshTasks },
  )
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()

  const message = rendered.container.querySelector('.dxz-msg[data-msg-id="m1"]')
  assert.ok(message)
  await act(async () => {
    message.dispatchEvent(
      new dom.window.MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 40,
        clientY: 50,
      }),
    )
  })
  const target = menu.opened[0].target
  const actions = menu.resolve(target)
  const addTodo = actions.find((action) => action.id === 'addTodo')
  assert.ok(addTodo, 'the message context menu exposes Add to Tasks')
  assert.equal(addTodo.label.props.children, '待办')
  assert.equal(addTodo.label.props.title, '添加到待办')
  assert.equal(addTodo.label.props['aria-label'], '添加到待办')
  assert.equal(addTodo.icon.key, 'xiezuo.todo')

  await act(async () => {
    addTodo.run()
  })
  await flush()
  assert.equal(added.length, 1)
  assert.match(added[0].title, /张三/)
  assert.ok(added[0].title.includes('网关 5xx 升了'))
  assert.match(added[0].note, /群聊：运维值班群/)
  assert.match(added[0].note, /发送者：张三/)
  assert.match(added[0].note, /消息：网关 5xx 升了/)
  assert.equal(added[0].source, 'right-click')
  assert.equal(added[0].sessionId, undefined)
  assert.ok(menu.notices.some((notice) => notice.text === '已添加到待办' && notice.success === true))

  const selectedTarget = {
    kind: 'xiezuoMessage',
    value: { ...target.value, selectionMode: true, selectedIds: ['m1', 'm2'] },
  }
  const selectedActions = menu.resolve(selectedTarget)
  const addSelected = selectedActions.find((action) => action.id === 'addTodo')
  assert.ok(addSelected)
  await act(async () => {
    addSelected.run()
  })
  await flush()
  assert.equal(added.length, 3, 'multi-select adds one todo per selected message')
  assert.ok(added.some((todo) => todo.title.includes('李四') && todo.title.includes('变更公告')))
  assert.ok(menu.notices.some((notice) => notice.text === '已添加 2 个待办' && notice.success === true))
})

test('right-click multi-select quotes all selected messages into analysis composer', async (t) => {
  const menu = fakeContextMenus()
  const inserted = []
  const conversation = {
    input: {
      for: () => ({
        insertQuote: (text, summary) => {
          inserted.push({ text, summary })
          return true
        },
        focus: () => {},
      }),
      requestDraftInitialization: () => 'applied',
    },
  }
  const fakeScope = { get: (name) => (name === 'conversation' ? conversation : undefined) }
  const fakeSessions = {
    retain: () => ({ ready: Promise.resolve(), release: () => {}, binding: {} }),
    refresh: async () => {},
    scope: () => fakeScope,
    binding: () => ({ id: 'binding' }),
  }
  const FakeSessionProvider = ({ children }) =>
    React.createElement('div', { className: 'mock-session-provider' }, children)
  const fakeRenderFactorySlot = () =>
    React.createElement('div', { className: 'mock-native-conversation' })
  const host = setupFetch(makeState())
  const rendered = await renderPanel(
    makeState(),
    null,
    {
      useContextMenu: menu.useContextMenu,
      sessionsService: fakeSessions,
      conversationService: conversation,
      renderFactorySlot: fakeRenderFactorySlot,
      SessionProvider: FakeSessionProvider,
    },
    { contextMenus: menu.service },
  )
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()

  const rightClick = async (messageId) => {
    const message = rendered.container.querySelector(`.dxz-msg[data-msg-id="${messageId}"]`)
    assert.ok(message)
    await act(async () => {
      message.dispatchEvent(
        new dom.window.MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: 16,
          clientY: 16,
        }),
      )
    })
    return menu.opened.at(-1).target
  }

  let target = await rightClick('m1')
  let actions = menu.resolve(target)
  assert.deepEqual(
    actions.map((action) => action.id),
    ['analyze', 'quote', 'select', 'copyText'],
  )
  assert.deepEqual(
    actions.map((action) => action.label),
    ['洞察', '引用', '选择', '复制'],
  )
  await act(async () => {
    actions.find((action) => action.id === 'select').run()
  })
  await flush()
  const bar = rendered.container.querySelector('.dxz-selection-bar')
  assert.ok(bar, 'entering selection mode shows the selection toolbar')
  assert.match(bar.textContent, /已选 1 条/)
  assert.ok(
    [...bar.querySelectorAll('button')].find((button) => button.textContent.trim() === '洞察'),
    'selection analysis is a text button',
  )
  assert.equal(rendered.container.querySelectorAll('.dxz-msg-check').length, 2)
  assert.equal(
    rendered.container.querySelector('.dxz-msg[data-msg-id="m1"]').getAttribute('data-selected'),
    'true',
  )

  target = await rightClick('m2')
  assert.equal(target.value.selectionMode, true)
  assert.deepEqual(target.value.selectedIds, ['m1'])
  assert.equal(target.value.isSelected, false)
  actions = menu.resolve(target)
  assert.deepEqual(
    actions.map((action) => action.id),
    ['analyze', 'quote', 'select', 'selectAll', 'cancelSelect'],
  )
  assert.deepEqual(
    actions.map((action) => action.label),
    ['洞察', '引用', '选择', '全选', '取消'],
  )
  await act(async () => {
    actions.find((action) => action.id === 'select').run()
  })
  await flush()
  assert.match(rendered.container.querySelector('.dxz-selection-bar').textContent, /已选 2 条/)
  assert.equal(
    rendered.container.querySelector('.dxz-msg[data-msg-id="m2"]').getAttribute('data-selected'),
    'true',
  )

  target = await rightClick('m2')
  assert.deepEqual(target.value.selectedIds, ['m1', 'm2'])
  assert.equal(target.value.isSelected, true)
  actions = menu.resolve(target)
  assert.deepEqual(
    actions.map((action) => action.label),
    ['洞察', '引用', '取消选择', '全选', '取消'],
  )
  await act(async () => {
    actions.find((action) => action.id === 'analyze').run()
  })
  await flush()
  await flush()
  assert.equal(inserted.length, 1)
  assert.ok(inserted[0].text.includes('网关 5xx 升了'))
  assert.ok(inserted[0].text.includes('变更公告'))
  assert.match(inserted[0].summary.title, /2 条消息/)
  assert.equal(rendered.container.querySelector('.dxz-selection-bar'), null)
  assert.equal(rendered.container.querySelectorAll('.dxz-msg-check').length, 0)
  assert.ok(rendered.container.querySelector('.dxz-analysis-pane'))
})

test('group context menu can quote today, week or all messages for analysis', async (t) => {
  const menu = fakeContextMenus()
  const inserted = []
  const conversation = {
    input: {
      for: () => ({
        insertQuote: (text, summary) => {
          inserted.push({ text, summary })
          return true
        },
        focus: () => {},
      }),
      requestDraftInitialization: () => 'applied',
    },
  }
  const fakeScope = { get: (name) => (name === 'conversation' ? conversation : undefined) }
  const fakeSessions = {
    retain: () => ({ ready: Promise.resolve(), release: () => {}, binding: {} }),
    refresh: async () => {},
    scope: () => fakeScope,
    binding: () => ({ id: 'binding' }),
  }
  const FakeSessionProvider = ({ children }) =>
    React.createElement('div', { className: 'mock-session-provider' }, children)
  const fakeRenderFactorySlot = () =>
    React.createElement('div', { className: 'mock-native-conversation' })
  const host = setupFetch(makeState())
  const rendered = await renderPanel(
    makeState(),
    null,
    {
      useContextMenu: menu.useContextMenu,
      sessionsService: fakeSessions,
      conversationService: conversation,
      renderFactorySlot: fakeRenderFactorySlot,
      SessionProvider: FakeSessionProvider,
    },
    { contextMenus: menu.service },
  )
  t.after(async () => {
    host.restore()
    await rendered.unmount()
  })
  await flush()

  const chat = rendered.container.querySelector('.dxz-chat')
  await act(async () => {
    chat.dispatchEvent(
      new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
    )
  })
  const target = menu.opened.at(-1).target
  const actions = menu.resolve(target)
  const quote = actions.find((action) => action.id === 'quote')
  assert.ok(quote)
  assert.deepEqual(
    quote.children.map((action) => action.id),
    ['today', 'week', 'all'],
  )
  await act(async () => {
    quote.children.find((action) => action.id === 'today').run()
  })
  await flush()
  await flush()
  assert.ok(
    host.calls.some((call) => {
      if (call.init?.method !== 'POST') return false
      try {
        const body = JSON.parse(call.init.body)
        return body.op === 'quoteChat' && body.chatId === 'c1' && body.period === 'today'
      } catch {
        return false
      }
    }),
  )
  assert.equal(inserted.length, 1)
  assert.ok(inserted[0].text.includes('群聊：运维值班群'))
  assert.ok(inserted[0].text.includes('网关 5xx 升了'))
  assert.match(inserted[0].summary.title, /运维值班群 · 当天/)
  assert.ok(rendered.container.querySelector('.dxz-analysis-pane'))
})
