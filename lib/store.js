/**
 * In-memory chat + message store for the panel.
 *
 * Nothing here is durable on purpose: the WPS platform remains the source of
 * truth. On startup the bridge lists chats and refetches recent history for a
 * chat when it is opened, so a host restart only loses the in-memory cache and
 * unread counters.
 */
import { previewText } from './format.js'

function compareMessages(a, b) {
  if (a.sendTime !== b.sendTime) return a.sendTime - b.sendTime
  return String(a.id).localeCompare(String(b.id))
}

export class ChatStore {
  constructor({ maxMessages = 400, now = () => Date.now() } = {}) {
    this.maxMessages = maxMessages
    this.now = now
    this.chats = new Map()
    this.messages = new Map()
    this.pendingCounter = 0
    this.activeChatId = ''
  }

  upsertChat(input) {
    const id = String(input?.id ?? input?.chatId ?? '')
    if (!id) return null
    const existing = this.chats.get(id)
    const next = existing ?? {
      id,
      name: '',
      type: '',
      status: '',
      lastMessage: '',
      lastTime: 0,
      unread: 0,
      lastSyncedAt: 0,
      syncing: false,
      order: 0,
    }
    if (input.name) next.name = String(input.name)
    if (input.type) next.type = String(input.type)
    if (input.status) next.status = String(input.status)
    if (Number.isFinite(Number(input.order))) next.order = Number(input.order)
    this.chats.set(id, next)
    return next
  }

  removeChat(chatId) {
    this.chats.delete(chatId)
    this.messages.delete(chatId)
  }

  hasChat(chatId) {
    return this.chats.has(chatId)
  }

  listChats() {
    const list = []
    for (const chat of this.chats.values()) {
      list.push({
        id: chat.id,
        name: chat.name || chat.id,
        type: chat.type,
        status: chat.status,
        lastMessage: chat.lastMessage,
        lastTime: chat.lastTime,
        unread: chat.unread,
      })
    }
    list.sort((a, b) => {
      if (b.lastTime !== a.lastTime) return b.lastTime - a.lastTime
      const orderA = this.chats.get(a.id)?.order ?? 0
      const orderB = this.chats.get(b.id)?.order ?? 0
      if (orderA !== orderB) return orderA - orderB
      return a.name.localeCompare(b.name)
    })
    return list
  }

  _bucket(chatId) {
    let bucket = this.messages.get(chatId)
    if (!bucket) {
      bucket = { list: [], seen: new Map() }
      this.messages.set(chatId, bucket)
    }
    return bucket
  }

  /**
   * Insert one normalized message. Returns true when it was new.
   * `unread` increments the chat counter unless it is the active chat.
   */
  addMessage(message, { unread = false } = {}) {
    const chatId = String(message?.chatId ?? '')
    if (!chatId) return false
    let chat = this.chats.get(chatId)
    if (!chat) chat = this.upsertChat({ id: chatId, type: message.chatType ?? '' })
    const bucket = this._bucket(chatId)
    const id = String(message.id ?? '')
    if (!id) return false
    if (bucket.seen.has(id)) return false

    const normalized = {
      id,
      chatId,
      chatType: String(message.chatType ?? chat.type ?? ''),
      senderId: String(message.senderId ?? ''),
      senderType: String(message.senderType ?? ''),
      senderName: String(message.senderName ?? ''),
      senderAppId: String(message.senderAppId ?? ''),
      type: String(message.type ?? ''),
      text: String(message.text ?? ''),
      sendTime: Number(message.sendTime) || 0,
      quoteMsgId: String(message.quoteMsgId ?? ''),
      quoteText: String(message.quoteText ?? ''),
      source: String(message.source ?? 'history'),
      self: Boolean(message.self),
      pending: false,
    }

    // Reconcile an optimistic send with the real message fetched from history.
    // History does not always identify the app's own sender (a bot may only
    // appear as an sp id), so match by text + time window and adopt the real id.
    const pendingIndex = bucket.list.findIndex(
      (item) =>
        (item.pending || item.local) &&
        item.text === normalized.text &&
        Math.abs((item.sendTime || 0) - normalized.sendTime) < 180000,
    )
    if (pendingIndex >= 0) {
      const [pending] = bucket.list.splice(pendingIndex, 1)
      bucket.seen.delete(pending.id)
      normalized.self = true
    }

    bucket.seen.set(id, this.now())
    bucket.list.push(normalized)
    bucket.list.sort(compareMessages)
    if (bucket.list.length > this.maxMessages) {
      bucket.list.splice(0, bucket.list.length - this.maxMessages)
    }
    if (bucket.seen.size > this.maxMessages * 3) {
      const keep = new Set(bucket.list.map((item) => item.id))
      for (const key of bucket.seen.keys()) {
        if (!keep.has(key)) bucket.seen.delete(key)
        if (bucket.seen.size <= this.maxMessages * 2) break
      }
    }

    if (!normalized.pending) {
      chat.lastMessage = previewText(normalized.text, 120)
      chat.lastTime = normalized.sendTime || this.now()
    }
    if (unread && !normalized.self && this.activeChatId !== chatId) {
      chat.unread = (chat.unread || 0) + 1
    }
    return true
  }

  /** Insert an optimistic "sending" bubble for a message posted from the panel. */
  addPending(chatId, text) {
    const chat = this.chats.get(chatId)
    if (!chat) return null
    const bucket = this._bucket(chatId)
    this.pendingCounter += 1
    const message = {
      id: `pending:${this.pendingCounter}`,
      chatId,
      chatType: chat.type,
      senderId: 'self',
      senderType: 'app',
      senderName: '',
      senderAppId: '',
      type: 'text',
      text,
      sendTime: this.now(),
      quoteMsgId: '',
      quoteText: '',
      source: 'local',
      self: true,
      pending: true,
      local: true,
    }
    bucket.seen.set(message.id, this.now())
    bucket.list.push(message)
    bucket.list.sort(compareMessages)
    return message
  }

  removeMessage(chatId, messageId) {
    const bucket = this.messages.get(chatId)
    if (!bucket) return
    const index = bucket.list.findIndex((item) => item.id === messageId)
    if (index >= 0) bucket.list.splice(index, 1)
    bucket.seen.delete(messageId)
  }

  updateMessage(chatId, messageId, patch) {
    const bucket = this.messages.get(chatId)
    if (!bucket || !patch || typeof patch !== 'object') return false
    const item = bucket.list.find((entry) => entry.id === messageId)
    if (!item) return false
    let changed = false
    for (const [key, value] of Object.entries(patch)) {
      if (item[key] !== value) {
        item[key] = value
        changed = true
      }
    }
    return changed
  }

  getMessages(chatId) {
    const bucket = this.messages.get(chatId)
    return bucket ? bucket.list.map((item) => ({ ...item })) : []
  }

  markRead(chatId) {
    const chat = this.chats.get(chatId)
    if (chat) chat.unread = 0
  }

  setActiveChat(chatId) {
    this.activeChatId = String(chatId ?? '')
    if (this.activeChatId) this.markRead(this.activeChatId)
  }

  /**
   * Run a name resolution result over stored messages. Returns true if any
   * message changed, so the bridge can notify.
   */
  applySenderNames(chatId, senderKey, name) {
    const bucket = this.messages.get(chatId)
    if (!bucket || !name) return false
    let changed = false
    for (const item of bucket.list) {
      const key = item.senderType === 'user' ? `user:${item.senderId}` : `app:${item.senderAppId || item.senderId}`
      if (key === senderKey && !item.senderName) {
        item.senderName = name
        changed = true
      }
    }
    return changed
  }

  chatsWithActivitySince(sinceMs) {
    const out = []
    for (const chat of this.chats.values()) {
      if (chat.lastTime >= sinceMs) out.push(chat.id)
    }
    return out
  }
}
