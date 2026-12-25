import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { LocalDb } from '../lib/db.js'
import { MediaCache } from '../lib/media.js'

function waitFor(check, { timeout = 3000, interval = 20 } = {}) {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const timer = setInterval(() => {
      if (check()) {
        clearInterval(timer)
        resolve()
      } else if (Date.now() - started > timeout) {
        clearInterval(timer)
        reject(new Error('timed out waiting for media'))
      }
    }, interval)
  })
}

test('MediaCache downloads a resource into the local directory and records it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-xiezuo-media-'))
  const db = new LocalDb(path.join(dir, 'xiezuo.db')).open()
  const bytes = Buffer.from('fake-png-bytes')
  const cache = new MediaCache({
    db,
    dir: path.join(dir, 'media'),
    getApi: () => ({
      async getMediaDownloadUrl(chatId, messageId, storageKey, name) {
        assert.equal(chatId, 'c1')
        assert.equal(messageId, 'm1')
        assert.equal(storageKey, 'sk-1')
        assert.equal(name, 'a.png')
        return 'http://example.test/a.png'
      },
    }),
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/octet-stream' },
      arrayBuffer: async () => bytes,
    }),
  })
  try {
    cache.register('c1', 'm1', [{ type: 'image', name: 'a.png', key: 'sk-1', mime: 'image/png' }])
    await waitFor(() => cache.isDone('sk-1'))
    const file = cache.getFile('sk-1')
    assert.ok(file)
    assert.equal(file.mime, 'image/png')
    assert.equal(fs.readFileSync(file.path).toString(), bytes.toString())
    assert.ok(file.path.startsWith(path.join(dir, 'media')))
    assert.equal(cache.urlFor('sk-1'), '/api/dsh.xiezuo/media?key=sk-1')
    assert.equal(cache.getFile('missing'), null)
    assert.deepEqual(db.loadMedia().map((row) => [row.key, row.status, row.mime]), [
      ['sk-1', 'done', 'image/png'],
    ])
    // A second call is a no-op and does not download again.
    cache.register('c1', 'm1', [{ type: 'image', name: 'a.png', key: 'sk-1', mime: 'image/png' }])
    assert.equal(cache.stats().done, 1)
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('MediaCache records failures without throwing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-xiezuo-media-'))
  const db = new LocalDb(path.join(dir, 'xiezuo.db')).open()
  let attempts = 0
  const cache = new MediaCache({
    db,
    dir: path.join(dir, 'media'),
    getApi: () => ({
      async getMediaDownloadUrl() {
        attempts += 1
        return 'http://example.test/missing.png'
      },
    }),
    fetchImpl: async () => ({ ok: false, status: 404, headers: { get: () => 'text/plain' } }),
  })
  try {
    cache.register('c1', 'm1', [{ type: 'image', name: 'a.png', key: 'sk-2', mime: 'image/png' }])
    await waitFor(() => cache.stats().failed === 1)
    assert.equal(cache.isDone('sk-2'), false)
    assert.equal(cache.urlFor('sk-2'), '')
    assert.equal(attempts, 1)
    // Recently failed items are not retried immediately.
    cache.register('c1', 'm1', [{ type: 'image', name: 'a.png', key: 'sk-2', mime: 'image/png' }])
    assert.equal(attempts, 1)
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
