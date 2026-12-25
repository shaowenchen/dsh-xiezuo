/**
 * Downloads WPS message resources (images, files) into a local directory and
 * keeps their status in the local database, so chat history can reference the
 * cached copy instead of a short-lived platform URL.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const MAX_MEDIA_BYTES = 30 * 1024 * 1024
const RETRY_TTL = 5 * 60 * 1000
const CONCURRENCY = 2

const MIME_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
}

const EXT_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  txt: 'text/plain',
}

function normalizeMime(value) {
  const mime = String(value ?? '').split(';')[0].trim().toLowerCase()
  return mime && mime !== 'application/octet-stream' ? mime : ''
}

/** Best MIME guess: declared type, then response header, then extension. */
function inferMime(name, fileName, ...declared) {
  for (const value of declared) {
    const mime = normalizeMime(value)
    if (mime) return mime
  }
  for (const candidate of [name, fileName]) {
    const ext = /\.([A-Za-z0-9]{1,8})$/.exec(String(candidate ?? ''))
    if (ext && EXT_MIME[ext[1].toLowerCase()]) return EXT_MIME[ext[1].toLowerCase()]
  }
  return 'application/octet-stream'
}

function extensionFor(name, contentType) {
  const fromName = /\.([A-Za-z0-9]{1,8})$/.exec(String(name ?? ''))
  if (fromName) return fromName[1].toLowerCase()
  const mime = String(contentType ?? '').split(';')[0].trim().toLowerCase()
  return MIME_EXT[mime] || 'bin'
}

function safeFileName(key, name, contentType) {
  const hash = crypto.createHash('sha1').update(String(key)).digest('hex')
  return `${hash}.${extensionFor(name, contentType)}`
}

const OWN_FILE = /^[0-9a-f]{40}\.[A-Za-z0-9]{1,8}(?:\.\d+\.[0-9a-f]+\.tmp)?$/

/**
 * Remove cached media files from the local directory. Only files recorded in
 * the database plus files matching our own hashed naming scheme are deleted,
 * so a user-supplied directory shared with other data is not wiped.
 */
export function removeMediaFiles(dir, records = []) {
  if (!dir) return
  const names = new Set()
  for (const record of records) {
    if (record?.fileName) names.add(String(record.fileName))
  }
  let entries = []
  try {
    entries = fs.readdirSync(dir)
  } catch {
    return
  }
  for (const name of entries) {
    if (!names.has(name) && !OWN_FILE.test(name)) continue
    try {
      fs.unlinkSync(path.join(dir, name))
    } catch {
      /* ignore */
    }
  }
}

export class MediaCache {
  constructor({ db = null, dir = '', getApi, fetchImpl = globalThis.fetch, logger = null, now = () => Date.now() } = {}) {
    this.db = db
    this.dir = dir || ''
    this.getApi = typeof getApi === 'function' ? getApi : () => null
    this.fetchImpl = fetchImpl
    this.logger = logger
    this.now = now
    this.records = new Map()
    this.queue = []
    this.queued = new Set()
    this.active = 0
  }

  /** Load persisted records (and check that the local file still exists). */
  load() {
    if (!this.db) return
    let rows = []
    try {
      rows = this.db.loadMedia()
    } catch (error) {
      this.logger?.warn?.(`xiezuo media: failed to load records: ${error.message}`)
    }
    const now = this.now()
    for (const row of rows) {
      const record = { ...row }
      if (record.status === 'done') {
        if (!record.fileName || !this._exists(record.fileName)) {
          record.status = 'error'
          record.error = 'local file missing'
          record.updatedAt = 0
        } else {
          const mime = inferMime(record.name, record.fileName, record.mime)
          if (mime !== record.mime) {
            record.mime = mime
            record.updatedAt = now
            this._save(record)
          }
        }
      } else if (record.status === 'downloading') {
        record.status = 'error'
        record.error = 'download interrupted'
        record.updatedAt = now
      }
      this.records.set(record.key, record)
    }
  }

  _path(fileName) {
    return path.join(this.dir, fileName)
  }

  _exists(fileName) {
    if (!fileName || !this.dir) return false
    try {
      return fs.existsSync(this._path(fileName))
    } catch {
      return false
    }
  }

  _save(record) {
    if (!this.db) return
    try {
      this.db.saveMedia(record)
    } catch (error) {
      this.logger?.warn?.(`xiezuo media: failed to save record: ${error.message}`)
    }
  }

  /**
   * Queue downloads for the media of one message. Safe to call repeatedly:
   * finished, queued, active, and recently failed items are skipped.
   */
  register(chatId, messageId, items) {
    if (!this.dir || !Array.isArray(items) || items.length === 0) return
    const now = this.now()
    for (const item of items) {
      const key = String(item?.key ?? '')
      if (!key || this.queued.has(key)) continue
      const existing = this.records.get(key)
      if (existing?.status === 'done' && this._exists(existing.fileName)) continue
      if (existing?.status === 'error' && now - (existing.updatedAt || 0) < RETRY_TTL) continue
      this.queue.push({
        key,
        chatId: String(chatId ?? ''),
        messageId: String(messageId ?? ''),
        name: String(item.name ?? ''),
        mime: String(item.mime ?? ''),
      })
      this.queued.add(key)
    }
    this._pump()
  }

  _pump() {
    while (this.active < CONCURRENCY && this.queue.length > 0) {
      const task = this.queue.shift()
      this.active += 1
      this._download(task)
        .catch((error) => {
          this.logger?.debug?.(`xiezuo media: task failed key=${task.key}: ${error.message}`)
        })
        .finally(() => {
          this.queued.delete(task.key)
          this.active -= 1
          this._pump()
        })
    }
  }

  async _download(task) {
    const api = this.getApi()
    const now = this.now()
    const record = {
      key: task.key,
      chatId: task.chatId,
      messageId: task.messageId,
      name: task.name,
      mime: task.mime,
      fileName: '',
      size: 0,
      status: 'downloading',
      error: '',
      updatedAt: now,
    }
    if (!api) {
      record.status = 'error'
      record.error = 'api unavailable'
      record.updatedAt = now
      this.records.set(task.key, record)
      this._save(record)
      return
    }
    this.records.set(task.key, record)
    try {
      const url = await api.getMediaDownloadUrl(task.chatId, task.messageId, task.key, task.name)
      if (!url) throw new Error('empty download url')
      const response = await this.fetchImpl(url, { signal: AbortSignal.timeout(30000) })
      if (!response.ok) throw new Error(`download HTTP ${response.status}`)
      const buffer = Buffer.from(await response.arrayBuffer())
      if (buffer.length === 0) throw new Error('empty file')
      if (buffer.length > MAX_MEDIA_BYTES) throw new Error('file too large')
      const contentType = String(response.headers?.get?.('content-type') || '')
      const mime = inferMime(task.name, '', task.mime, contentType)
      const fileName = safeFileName(task.key, task.name || url, mime)
      fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 })
      const target = this._path(fileName)
      const temporary = `${target}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
      fs.writeFileSync(temporary, buffer, { mode: 0o600 })
      fs.renameSync(temporary, target)
      record.fileName = fileName
      record.mime = mime
      record.size = buffer.length
      record.status = 'done'
      record.error = ''
      record.updatedAt = this.now()
      this._save(record)
    } catch (error) {
      record.status = 'error'
      record.error = String(error?.message ?? error).slice(0, 200)
      record.updatedAt = this.now()
      this._save(record)
      this.logger?.debug?.(`xiezuo media: download failed key=${task.key}: ${record.error}`)
    }
  }

  isDone(key) {
    const record = this.records.get(key)
    return Boolean(record && record.status === 'done' && this._exists(record.fileName))
  }

  /** Public URL used by the panel for a downloaded image/file. */
  urlFor(key) {
    return this.isDone(key) ? `/api/dsh.xiezuo/media?key=${encodeURIComponent(key)}` : ''
  }

  /** Local file info for the media route; null when not downloaded. */
  getFile(key) {
    const record = this.records.get(key)
    if (!record || record.status !== 'done' || !this._exists(record.fileName)) return null
    return {
      path: this._path(record.fileName),
      mime: inferMime(record.name, record.fileName, record.mime),
      size: record.size || 0,
      name: record.name || record.fileName,
    }
  }

  stats() {
    let done = 0
    let failed = 0
    for (const record of this.records.values()) {
      if (record.status === 'done') done += 1
      else if (record.status === 'error') failed += 1
    }
    return { total: this.records.size, done, failed, queued: this.queue.length, active: this.active }
  }
}
