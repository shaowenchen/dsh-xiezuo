import test from 'node:test'
import assert from 'node:assert/strict'
import { ChatStore } from '../lib/store.js'

function message(overrides = {}) {
  return {
    id: 'm1',
    chatId: 'c1',
    senderId: 'u1',
    senderType: 'user',
    senderName: '',
    type: 'text',
    text: 'hello',
    sendTime: 1000,
    source: 'ws',
    ...overrides,
  }
}

test('chats are listed by latest message time and unread increments off-chat only', () => {
  const store = new ChatStore({ now: () => 5000 })
  store.upsertChat({ id: 'c1', name: '群一', type: 'group' })
  store.upsertChat({ id: 'c2', name: '群二', type: 'group' })
  store.setActiveChat('c1')
  store.addMessage(message({ id: 'm1', chatId: 'c1', sendTime: 1000 }), { unread: true })
  store.addMessage(message({ id: 'm2', chatId: 'c2', sendTime: 2000 }), { unread: true })
  const chats = store.listChats()
  assert.deepEqual(chats.map((chat) => chat.id), ['c2', 'c1'])
  assert.equal(chats.find((chat) => chat.id === 'c1').unread, 0)
  assert.equal(chats.find((chat) => chat.id === 'c2').unread, 1)
  assert.equal(store.getMessages('c1')[0].text, 'hello')
  store.markRead('c2')
  assert.equal(store.chats.get('c2').unread, 0)
})

test('duplicate message ids are ignored and messages sort chronologically', () => {
  const store = new ChatStore({ now: () => 5000 })
  store.upsertChat({ id: 'c1' })
  assert.equal(store.addMessage(message({ id: 'b', sendTime: 2000 })), true)
  assert.equal(store.addMessage(message({ id: 'a', sendTime: 1000 })), true)
  assert.equal(store.addMessage(message({ id: 'a', sendTime: 1000 })), false)
  assert.deepEqual(store.getMessages('c1').map((item) => item.id), ['a', 'b'])
})

test('an optimistic pending message is adopted by the matching history message', () => {
  const store = new ChatStore({ now: () => 10_000 })
  store.upsertChat({ id: 'c1', type: 'group' })
  const pending = store.addPending('c1', '收到了')
  assert.ok(pending)
  store.updateMessage('c1', pending.id, { pending: false, local: true })
  const added = store.addMessage(
    message({
      id: 'real-1',
      chatId: 'c1',
      senderId: 'sp-9',
      senderType: 'sp',
      text: '收到了',
      sendTime: 9000,
      source: 'history',
    }),
  )
  assert.equal(added, true)
  const list = store.getMessages('c1')
  assert.equal(list.length, 1)
  assert.equal(list[0].id, 'real-1')
  assert.equal(list[0].self, true)
  assert.equal(list[0].pending, false)
})

test('sender name resolution updates stored messages', () => {
  const store = new ChatStore({ now: () => 5000 })
  store.upsertChat({ id: 'c1' })
  store.addMessage(message({ id: 'm1', senderId: 'u1' }))
  assert.equal(store.applySenderNames('c1', 'user:u1', '张三'), true)
  assert.equal(store.getMessages('c1')[0].senderName, '张三')
  assert.equal(store.applySenderNames('c1', 'user:u2', '李四'), false)
})

test('a second delivery fills a missing timestamp and recomputes the chat summary', () => {
  const store = new ChatStore({ now: () => 10_000 })
  store.upsertChat({ id: 'c1', name: '群' })
  store.addMessage(message({ id: 'm1', sendTime: 0, text: '旧消息' }))
  store.addMessage(message({ id: 'm2', sendTime: 2000, text: '新消息' }))
  assert.equal(store.chats.get('c1').lastTime, 2000)
  store.addMessage(message({ id: 'm1', sendTime: 5000, text: '旧消息' }))
  const list = store.getMessages('c1')
  assert.equal(list.find((item) => item.id === 'm1').sendTime, 5000)
  assert.equal(store.chats.get('c1').lastTime, 5000)
  assert.equal(store.chats.get('c1').lastMessage, '旧消息')
})
