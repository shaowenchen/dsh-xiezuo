import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { LocalDb } from '../lib/db.js'

function tempDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-xiezuo-dbtest-'))
  return { dir, file: path.join(dir, 'xiezuo.db') }
}

test('LocalDb persists names, metadata, and resets caches', () => {
  const { dir, file } = tempDbPath()
  try {
    let db = new LocalDb(file).open()
    db.setMeta('app_id', 'app1')
    db.saveUserName('u1', '张三', 5000)
    db.saveAppName('sp1', 'SRE 机器人', 6000)
    db.saveChat({ id: 'c1', name: '群', lastMessage: 'hi', lastTime: 100, unread: 2, order: 1 })
    db.close()
    db = new LocalDb(file).open()
    assert.equal(db.getMeta('app_id'), 'app1')
    assert.deepEqual(db.loadUserNames(), [{ id: 'u1', name: '张三', expiresAt: 5000 }])
    assert.deepEqual(db.loadAppNames(), [{ id: 'sp1', name: 'SRE 机器人', expiresAt: 6000 }])
    assert.equal(db.loadChats()[0].unread, 2)
    db.resetCaches()
    assert.equal(db.loadChats().length, 0)
    assert.equal(db.loadUserNames().length, 0)
    assert.equal(db.loadAppNames().length, 0)
    db.close()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('v0 migration drops zero-timestamp rows and recomputes chat summaries', () => {
  const { dir, file } = tempDbPath()
  try {
    const db = new LocalDb(file).open()
    db.saveChat({ id: 'c1', name: '群一', lastMessage: 'bad', lastTime: 999, unread: 1, order: 0 })
    db.saveChat({ id: 'c2', name: '群二', lastMessage: 'bad', lastTime: 999, unread: 0, order: 1 })
    db.saveMessage({ chatId: 'c1', id: 'bad-1', sendTime: 0, text: '没有时间', source: 'history' })
    db.saveMessage({ chatId: 'c2', id: 'ok-1', sendTime: 1000, text: '有时间', source: 'history' })
    db.saveMessage({ chatId: 'c2', id: 'ok-2', sendTime: 2000, text: '更晚', source: 'history' })
    db.close()
    // Simulate a database written by the earlier version (user_version = 0).
    const raw = new DatabaseSync(file)
    raw.exec('PRAGMA user_version = 0;')
    raw.close()

    const migrated = new LocalDb(file).open()
    const messages = migrated.loadMessages(100)
    assert.equal(messages.has('c1'), false, 'zero-timestamp rows are dropped')
    assert.deepEqual(
      messages.get('c2').map((item) => item.id),
      ['ok-1', 'ok-2'],
    )
    const chats = migrated.loadChats()
    const c1 = chats.find((chat) => chat.id === 'c1')
    const c2 = chats.find((chat) => chat.id === 'c2')
    assert.equal(c1.lastTime, 0)
    assert.equal(c1.lastMessage, '')
    assert.equal(c2.lastTime, 2000)
    assert.equal(c2.lastMessage, '更晚')
    assert.equal(migrated.getMeta('media_backfill'), '1')
    migrated.close()
    const inspect = new DatabaseSync(file)
    const columns = inspect.prepare('PRAGMA table_info(messages)').all().map((column) => column.name)
    assert.ok(columns.includes('media'), 'messages gain the media column')
    assert.ok(columns.includes('markdown'), 'messages gain the markdown column')
    inspect.close()
    const rawAfter = new DatabaseSync(file)
    assert.equal(rawAfter.prepare('PRAGMA user_version').get().user_version, 3)
    rawAfter.close()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
