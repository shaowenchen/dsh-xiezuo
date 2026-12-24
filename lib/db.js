/**
 * Local SQLite persistence for the Xiezuo panel.
 *
 * Uses Node's built-in `node:sqlite` (no native dependency). The database is
 * a cache of what the WPS platform returned, so losing it only costs a refetch.
 * Default location: `$DSH_HOME/plugin-data/dsh-xiezuo/xiezuo.db`
 * (`~/.dsh` when DSH_HOME is unset). `DSH_XIEZUO_DB` overrides the path.
 */
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export function resolveDbPath() {
  if (process.env.DSH_XIEZUO_DB) return process.env.DSH_XIEZUO_DB
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(home, 'plugin-data', 'dsh-xiezuo', 'xiezuo.db')
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  last_message TEXT NOT NULL DEFAULT '',
  last_time INTEGER NOT NULL DEFAULT 0,
  unread INTEGER NOT NULL DEFAULT 0,
  chat_order INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS messages (
  chat_id TEXT NOT NULL,
  id TEXT NOT NULL,
  sender_id TEXT NOT NULL DEFAULT '',
  sender_type TEXT NOT NULL DEFAULT '',
  sender_name TEXT NOT NULL DEFAULT '',
  sender_app_id TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  send_time INTEGER NOT NULL DEFAULT 0,
  quote_msg_id TEXT NOT NULL DEFAULT '',
  quote_text TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  self INTEGER NOT NULL DEFAULT 0,
  local INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (chat_id, id)
);
CREATE INDEX IF NOT EXISTS idx_xiezuo_messages_chat_time
  ON messages (chat_id, send_time, id);
CREATE TABLE IF NOT EXISTS user_names (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  expires_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS app_names (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  expires_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);
`

export class LocalDb {
  constructor(filePath) {
    this.filePath = filePath || resolveDbPath()
    this.db = null
    this.stmts = {}
  }

  open() {
    if (this.filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true, mode: 0o700 })
    }
    this.db = new DatabaseSync(this.filePath)
    if (this.filePath !== ':memory:') {
      try {
        fs.chmodSync(this.filePath, 0o600)
      } catch {
        /* best effort */
      }
    }
    this.db.exec('PRAGMA journal_mode = WAL;')
    this.db.exec('PRAGMA synchronous = NORMAL;')
    this.db.exec('PRAGMA busy_timeout = 3000;')
    this.db.exec(SCHEMA)
    this._migrate()
    this.stmts = {
      upsertChat: this.db.prepare(`
        INSERT INTO chats (id, name, type, status, last_message, last_time, unread, chat_order, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          type = excluded.type,
          status = excluded.status,
          last_message = excluded.last_message,
          last_time = excluded.last_time,
          unread = excluded.unread,
          chat_order = excluded.chat_order,
          updated_at = excluded.updated_at
      `),
      loadChats: this.db.prepare(
        'SELECT id, name, type, status, last_message, last_time, unread, chat_order FROM chats ORDER BY chat_order ASC, last_time DESC',
      ),
      deleteChat: this.db.prepare('DELETE FROM chats WHERE id = ?'),
      deleteChatMessages: this.db.prepare('DELETE FROM messages WHERE chat_id = ?'),
      upsertMessage: this.db.prepare(`
        INSERT INTO messages
          (chat_id, id, sender_id, sender_type, sender_name, sender_app_id, type, text,
           send_time, quote_msg_id, quote_text, source, self, local)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(chat_id, id) DO UPDATE SET
          sender_id = excluded.sender_id,
          sender_type = excluded.sender_type,
          sender_name = excluded.sender_name,
          sender_app_id = excluded.sender_app_id,
          type = excluded.type,
          text = excluded.text,
          send_time = excluded.send_time,
          quote_msg_id = excluded.quote_msg_id,
          quote_text = excluded.quote_text,
          source = excluded.source,
          self = excluded.self,
          local = excluded.local
      `),
      deleteMessage: this.db.prepare('DELETE FROM messages WHERE chat_id = ? AND id = ?'),
      loadMessages: this.db.prepare(`
        SELECT chat_id, id, sender_id, sender_type, sender_name, sender_app_id, type, text,
               send_time, quote_msg_id, quote_text, source, self, local
        FROM (
          SELECT *, ROW_NUMBER() OVER (
            PARTITION BY chat_id ORDER BY send_time DESC, id DESC
          ) AS rn
          FROM messages
        )
        WHERE rn <= ?
        ORDER BY chat_id ASC, send_time ASC, id ASC
      `),
      pruneMessages: this.db.prepare(`
        DELETE FROM messages
        WHERE chat_id = ?
          AND id NOT IN (
            SELECT id FROM messages WHERE chat_id = ?
            ORDER BY send_time DESC, id DESC LIMIT ?
          )
      `),
      loadUserNames: this.db.prepare('SELECT id, name, expires_at FROM user_names'),
      saveUserName: this.db.prepare(`
        INSERT INTO user_names (id, name, expires_at) VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET name = excluded.name, expires_at = excluded.expires_at
      `),
      loadAppNames: this.db.prepare('SELECT id, name, expires_at FROM app_names'),
      saveAppName: this.db.prepare(`
        INSERT INTO app_names (id, name, expires_at) VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET name = excluded.name, expires_at = excluded.expires_at
      `),
      getMeta: this.db.prepare('SELECT value FROM meta WHERE key = ?'),
      setMeta: this.db.prepare(`
        INSERT INTO meta (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
      deleteChats: this.db.prepare('DELETE FROM chats'),
      deleteMessages: this.db.prepare('DELETE FROM messages'),
      deleteUserNames: this.db.prepare('DELETE FROM user_names'),
      deleteAppNames: this.db.prepare('DELETE FROM app_names'),
    }
    return this
  }

  _migrate() {
    const row = this.db.prepare('PRAGMA user_version').get()
    const version = Number(row?.user_version) || 0
    if (version < 1) {
      // v1: history rows written before the platform started returning `ctime`
      // (instead of `send_time`) have send_time = 0. Drop those rows and
      // recompute chat summaries from whatever remains; the next sync refetches
      // them with correct timestamps.
      this.db.exec(`
        DELETE FROM messages WHERE send_time <= 0;
        UPDATE chats SET
          last_time = COALESCE((SELECT MAX(send_time) FROM messages m WHERE m.chat_id = chats.id), 0),
          last_message = COALESCE((
            SELECT substr(text, 1, 120) FROM messages m
            WHERE m.chat_id = chats.id
            ORDER BY send_time DESC, id DESC LIMIT 1
          ), '');
      `)
    }
    if (version < 1) this.db.exec('PRAGMA user_version = 1;')
  }

  loadChats() {
    if (!this.db) return []
    return this.stmts.loadChats.all().map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ''),
      type: String(row.type ?? ''),
      status: String(row.status ?? ''),
      lastMessage: String(row.last_message ?? ''),
      lastTime: Number(row.last_time) || 0,
      unread: Number(row.unread) || 0,
      order: Number(row.chat_order) || 0,
    }))
  }

  /** Latest `perChat` messages per chat, grouped by chat id. */
  loadMessages(perChat = 400) {
    const out = new Map()
    if (!this.db) return out
    const rows = this.stmts.loadMessages.all(Math.max(1, Number(perChat) || 400))
    for (const row of rows) {
      const chatId = String(row.chat_id)
      const message = {
        id: String(row.id),
        chatId,
        senderId: String(row.sender_id ?? ''),
        senderType: String(row.sender_type ?? ''),
        senderName: String(row.sender_name ?? ''),
        senderAppId: String(row.sender_app_id ?? ''),
        type: String(row.type ?? ''),
        text: String(row.text ?? ''),
        sendTime: Number(row.send_time) || 0,
        quoteMsgId: String(row.quote_msg_id ?? ''),
        quoteText: String(row.quote_text ?? ''),
        source: String(row.source ?? ''),
        self: Number(row.self) === 1,
        local: Number(row.local) === 1,
      }
      let list = out.get(chatId)
      if (!list) {
        list = []
        out.set(chatId, list)
      }
      list.push(message)
    }
    return out
  }

  saveChat(chat) {
    if (!this.db || !chat?.id) return
    this.stmts.upsertChat.run(
      String(chat.id),
      String(chat.name ?? ''),
      String(chat.type ?? ''),
      String(chat.status ?? ''),
      String(chat.lastMessage ?? ''),
      Number(chat.lastTime) || 0,
      Number(chat.unread) || 0,
      Number(chat.order) || 0,
      Date.now(),
    )
  }

  saveMessage(message) {
    if (!this.db || !message?.id || !message?.chatId || message.pending) return
    this.stmts.upsertMessage.run(
      String(message.chatId),
      String(message.id),
      String(message.senderId ?? ''),
      String(message.senderType ?? ''),
      String(message.senderName ?? ''),
      String(message.senderAppId ?? ''),
      String(message.type ?? ''),
      String(message.text ?? ''),
      Number(message.sendTime) || 0,
      String(message.quoteMsgId ?? ''),
      String(message.quoteText ?? ''),
      String(message.source ?? ''),
      message.self ? 1 : 0,
      message.local ? 1 : 0,
    )
  }

  deleteMessage(chatId, messageId) {
    if (!this.db) return
    this.stmts.deleteMessage.run(String(chatId), String(messageId))
  }

  deleteChat(chatId) {
    if (!this.db) return
    this.stmts.deleteChatMessages.run(String(chatId))
    this.stmts.deleteChat.run(String(chatId))
  }

  pruneMessages(chatId, keep = 500) {
    if (!this.db || !chatId) return
    this.stmts.pruneMessages.run(String(chatId), String(chatId), Math.max(1, Number(keep) || 500))
  }

  loadUserNames() {
    if (!this.db) return []
    return this.stmts.loadUserNames.all().map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ''),
      expiresAt: Number(row.expires_at) || 0,
    }))
  }

  loadAppNames() {
    if (!this.db) return []
    return this.stmts.loadAppNames.all().map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ''),
      expiresAt: Number(row.expires_at) || 0,
    }))
  }

  saveUserName(id, name, expiresAt) {
    if (!this.db || !id || !name) return
    this.stmts.saveUserName.run(String(id), String(name), Number(expiresAt) || 0)
  }

  saveAppName(id, name, expiresAt) {
    if (!this.db || !id || !name) return
    this.stmts.saveAppName.run(String(id), String(name), Number(expiresAt) || 0)
  }

  getMeta(key) {
    if (!this.db) return ''
    const row = this.stmts.getMeta.get(String(key))
    return row ? String(row.value ?? '') : ''
  }

  setMeta(key, value) {
    if (!this.db) return
    this.stmts.setMeta.run(String(key), String(value ?? ''))
  }

  /** Drop all cached chats, messages and name lookups (used when the app changes). */
  resetCaches() {
    if (!this.db) return
    this.stmts.deleteMessages.run()
    this.stmts.deleteChats.run()
    this.stmts.deleteUserNames.run()
    this.stmts.deleteAppNames.run()
  }

  close() {
    if (!this.db) return
    try {
      this.db.close()
    } catch {
      /* ignore */
    }
    this.db = null
    this.stmts = {}
  }
}
