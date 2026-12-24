/**
 * Chat + message store for the panel.
 *
 * The WPS platform remains the source of truth. This store keeps the recent
 * window in memory and mirrors chats/messages into the local SQLite database
 * through an optional `persist` adapter, so the panel reopens with its chats
 * and history after a DSH restart while the next refresh fills in new data.
 */
import { previewText } from './format.js'

function compareMessages(a, b) {
  if (a.sendTime !== b.sendTime) return a.sendTime - b.sendTime
  return String(a.id).localeCompare(String(b.id))
}

export class ChatStore {
  constructor({ maxMessages = 400, now = () => Date.now(), persist = null } = {}) {
    this.maxMessages = maxMessages
    this.now = now
    this.persist = persist && typeof persist === 'object' ? persist : null
    this.chats = new Map()
    this.messages = new Map()
    this.pendingCounter = 0
    this.activeChatId = ''
  }

  _persistChat(chat) {
    if (!this.persist?.saveChat) return
    try {
      this.persist.saveChat(chat)
    } catch {
      /* persistence is a cache; never break the UI because of it */
    }
  }

  _persistMessage(message) {
    if (!this.persist?.saveMessage || !message || message.pending) return
    try {
      this.persist.saveMessage(message)
    } catch {
      /* ignore */
    }
  }

  _persistDeleteMessage(chatId, messageId) {
    if (!this.persist?.deleteMessage) return
    try {
      this.persist.deleteMessage(chatId, messageId)
    } catch {
      /* ignore */
    }
  }

  _persistDeleteChat(chatId) {
    if (!this.persist?.deleteChat) return
    try {
      this.persist.deleteChat(chatId)
    } catch {
      /* ignore */
    }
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
    this._persistChat(next)
    return next
  }

  /** Set a chat title after a name lookup (e.g. a direct chat's person). */
  renameChat(chatId, name) {
    const chat = this.chats.get(chatId)
    const next = String(name ?? '').trim()
    if (!chat || !next || chat.name === next) return false
    chat.name = next
    this._persistChat(chat)
    return true
  }

  removeChat(chatId) {
    this.chats.delete(chatId)
    this.messages.delete(chatId)
    this._persistDeleteChat(chatId)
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
      local: Boolean(message.local),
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
      this._persistDeleteMessage(chatId, pending.id)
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
    this._persistMessage(normalized)
    this._persistChat(chat)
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
    this._persistDeleteMessage(chatId, messageId)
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
    if (changed) this._persistMessage(item)
    return changed
  }

  getMessages(chatId) {
    const bucket = this.messages.get(chatId)
    return bucket ? bucket.list.map((item) => ({ ...item })) : []
  }

  markRead(chatId) {
    const chat = this.chats.get(chatId)
    if (chat && chat.unread !== 0) {
      chat.unread = 0
      this._persistChat(chat)
    }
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
        this._persistMessage(item)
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

  /** Replace the store contents with rows loaded from the local database. */
  hydrate({ chats = [], messagesByChat = new Map() } = {}) {
    for (const chat of chats) {
      const id = String(chat?.id ?? '')
      if (!id) continue
      this.chats.set(id, {
        id,
        name: String(chat.name ?? ''),
        type: String(chat.type ?? ''),
        status: String(chat.status ?? ''),
        lastMessage: String(chat.lastMessage ?? ''),
        lastTime: Number(chat.lastTime) || 0,
        unread: Number(chat.unread) || 0,
        lastSyncedAt: 0,
        syncing: false,
        order: Number(chat.order) || 0,
      })
    }
    for (const [rawChatId, list] of messagesByChat) {
      const chatId = String(rawChatId)
      const bucket = this._bucket(chatId)
      const chatType = this.chats.get(chatId)?.type ?? ''
      for (const message of list) {
        const id = String(message?.id ?? '')
        if (!id || bucket.seen.has(id)) continue
        bucket.seen.set(id, this.now())
        bucket.list.push({
          id,
          chatId,
          chatType,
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
          local: Boolean(message.local),
        })
      }
      bucket.list.sort(compareMessages)
      if (bucket.list.length > this.maxMessages) {
        bucket.list.splice(0, bucket.list.length - this.maxMessages)
      }
    }
  }
}
