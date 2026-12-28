/**
 * Turn WPS 365 message payloads into the single readable `text` string the
 * panel shows. Behaviour mirrors `extractText` in the copilot SRE bot
 * (`pkg/gatewaysre/bot.go`) so the two clients render the same messages the
 * same way: text / rich_text / markdown / card are decoded, media messages
 * become "[图片 名字]" style labels, and nothing is ever left empty.
 */

export const MAX_TEXT_CHARS = 4000
export const MAX_MARKDOWN_CHARS = 20000

export function truncateChars(text, max = MAX_TEXT_CHARS) {
  const value = String(text ?? '')
  if (!max || value.length <= max) return value
  return `${value.slice(0, max)}…`
}

/** Replace `<at id="1">张三</at>` with `@张三`. */
export function normalizeAtTags(text) {
  return String(text ?? '')
    .replace(/<at\b[^>]*>([^<]*)<\/at>/gi, (_, name) => `@${name}`)
    .replace(/<\/?at\b[^>]*>/gi, '')
}

export function typeLabelZh(messageType) {
  switch (String(messageType ?? '').trim().toLowerCase()) {
    case 'image':
      return '[图片]'
    case 'sticker':
    case 'emoji':
      return '[表情]'
    case 'file':
      return '[文件]'
    case 'voice':
    case 'audio':
      return '[语音]'
    case 'video':
      return '[视频]'
    case 'location':
      return '[位置]'
    default:
      return ''
  }
}

export function placeholderForType(messageType) {
  const value = String(messageType ?? '').trim()
  return value === '' ? '[消息]' : `[${value}]`
}

export function mediaLabel(messageType, name) {
  const label = typeLabelZh(messageType)
  if (!label) return ''
  const bare = label.slice(1, -1)
  const cleanName = String(name ?? '').trim()
  return cleanName ? `[${bare} ${cleanName}]` : `[${bare}]`
}

/** Collapse markdown noise so a card can be shown as one line. */
export function cleanCardText(raw) {
  return String(raw ?? '')
    .replace(/\[@([^\]]+)\]\(woa:\/\/[^)]*\)/g, '@$1')
    .replace(/\*\*/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .trim()
}

function elementsText(elements) {
  if (!Array.isArray(elements)) return ''
  const parts = []
  for (const element of elements) {
    if (!element || typeof element !== 'object') continue
    if (typeof element.text === 'string' && element.text.trim()) {
      parts.push(element.text)
    } else if (element.text && typeof element.text === 'object') {
      const nested = element.text.text?.content ?? element.text.content
      if (typeof nested === 'string' && nested.trim()) parts.push(nested)
    } else if (typeof element.text_content?.content === 'string' && element.text_content.content.trim()) {
      parts.push(element.text_content.content)
    }
    const child = elementsText(element.elements)
    if (child) parts.push(child)
  }
  return parts.join(' ').trim()
}

function composeCardText(title, subtitle, body) {
  const parts = []
  const cleanTitle = cleanCardText(title)
  const cleanSubtitle = cleanCardText(subtitle)
  const cleanBody = cleanCardText(body)
  if (cleanTitle) parts.push(cleanTitle)
  if (cleanSubtitle) parts.push(cleanSubtitle)
  if (cleanBody) parts.push(cleanBody)
  if (parts.length === 0) return ''
  return `【卡片】${parts.join(' — ')}`
}

function cardText(card) {
  if (!card || typeof card !== 'object') return ''
  const items = Array.isArray(card.i18n_items) ? card.i18n_items : []
  let chosen = items.find((item) => String(item?.key ?? '').toLowerCase() === 'zh-cn')
  if (!chosen) chosen = items[0]
  const value = chosen?.value
  if (value && typeof value === 'object') {
    const title = value.header?.title?.text?.content ?? value.header?.title?.content ?? ''
    const subtitle = value.header?.subtitle?.text?.content ?? value.header?.subtitle?.content ?? ''
    const body = elementsText(value.elements)
    const composed = composeCardText(title, subtitle, body)
    if (composed) return composed
  }
  const flatTitle = card.title ?? card.header?.title?.text?.content ?? ''
  const flatSubtitle = card.subtitle ?? card.header?.subtitle?.text?.content ?? ''
  const flatBody = [card.description, card.text, elementsText(card.elements)].filter(Boolean).join(' ')
  return composeCardText(flatTitle, flatSubtitle, flatBody)
}

function writeRichText(elements, out) {
  if (!Array.isArray(elements)) return
  for (const element of elements) {
    if (!element || typeof element !== 'object') continue
    const type = String(element.type ?? '').toLowerCase()
    switch (type) {
      case 'text':
      case 'emoji':
      case 'custom_emoji': {
        const value = element.text_content?.content ?? element.text?.content ?? ''
        if (value) out.push(value)
        break
      }
      case 'mention': {
        const mention = element.mention_content ?? {}
        const name = mention.name ?? mention.text ?? mention.identity?.name ?? ''
        if (name) out.push(`@${name}`)
        break
      }
      case 'image': {
        out.push(mediaLabel('image', element.image_content?.name ?? ''))
        break
      }
      case 'nl':
      case 'ol':
      case 'ul':
        out.push('\n')
        break
      default:
        break
    }
    if (Array.isArray(element.elements) && element.elements.length > 0) {
      writeRichText(element.elements, out)
    }
  }
}

function parseContent(content) {
  if (content === undefined || content === null) return {}
  if (typeof content === 'string') {
    try {
      const parsed = JSON.parse(content)
      return parsed && typeof parsed === 'object' ? parsed : { text: { content } }
    } catch {
      return { text: { content } }
    }
  }
  return typeof content === 'object' ? content : {}
}

function contentText(content) {
  return String(content?.text?.content ?? '').trim()
}

function mediaName(content, messageType) {
  const type = String(messageType ?? '').trim().toLowerCase()
  if (!type) return ''
  const object = content?.[type]
  return typeof object?.name === 'string' ? object.name : ''
}

/**
 * Extract the display text for one message.
 * @param {string} messageType
 * @param {unknown} rawContent
 */
export function extractText(messageType, rawContent) {
  const type = String(messageType ?? '').trim()
  const content = parseContent(rawContent)
  const empty = rawContent === undefined || rawContent === null || rawContent === ''
  if (empty) return type === 'card' ? '[卡片]' : placeholderForType(type)

  switch (type.toLowerCase()) {
    case '':
    case 'text': {
      const text = contentText(content)
      return text ? truncateChars(text) : placeholderForType(type)
    }
    case 'rich_text': {
      const out = []
      writeRichText(content.rich_text?.elements, out)
      const joined = out.join('').trim()
      if (joined) return truncateChars(joined)
      const fallback = contentText(content)
      return fallback ? truncateChars(fallback) : placeholderForType(type)
    }
    case 'markdown': {
      for (const raw of [content.markdown?.content, content.text?.content]) {
        const cleaned = cleanCardText(raw)
        if (cleaned) return truncateChars(cleaned)
      }
      return placeholderForType(type)
    }
    case 'card': {
      const text = cardText(content.card ?? content)
      return text ? truncateChars(text) : '[卡片]'
    }
    default: {
      const text = contentText(content)
      if (text) return truncateChars(text)
      const label = mediaLabel(type, mediaName(content, type))
      if (label) return truncateChars(label)
      const zh = typeLabelZh(type)
      return zh || placeholderForType(type)
    }
  }
}

function cardMarkdownNode(node) {
  if (!node || typeof node !== 'object') return ''
  const direct = node.text?.content ?? node.content
  return typeof direct === 'string' ? direct : ''
}

function elementsMarkdown(elements) {
  if (!Array.isArray(elements)) return ''
  const parts = []
  for (const element of elements) {
    if (!element || typeof element !== 'object') continue
    const type = String(element.type ?? element.text?.tag ?? '').trim().toLowerCase()
    if (type === 'nl') {
      parts.push('\n')
      continue
    }
    if (typeof element.text === 'string' && element.text.trim()) {
      parts.push(element.text)
    } else if (element.text && typeof element.text === 'object') {
      const nested = element.text.text?.content ?? element.text.content
      if (typeof nested === 'string' && nested.trim()) parts.push(nested)
    } else if (typeof element.text_content?.content === 'string' && element.text_content.content.trim()) {
      parts.push(element.text_content.content)
    }
    const child = elementsMarkdown(element.elements)
    if (child) parts.push(child)
  }
  return parts.join('\n').trim()
}

function cardMarkdown(card) {
  if (!card || typeof card !== 'object') return ''
  const items = Array.isArray(card.i18n_items) ? card.i18n_items : []
  let chosen = items.find((item) => String(item?.key ?? '').toLowerCase() === 'zh-cn')
  if (!chosen) chosen = items[0]
  const value = chosen?.value
  if (value && typeof value === 'object') {
    const title = cardMarkdownNode(value.header?.title)
    const subtitle = cardMarkdownNode(value.header?.subtitle)
    const body = elementsMarkdown(value.elements)
    const parts = [title, subtitle, body].filter((part) => String(part ?? '').trim())
    const joined = parts.join('\n\n').trim()
    if (joined) return joined
  }
  const flatTitle = card.title ?? card.header?.title?.text?.content ?? ''
  const flatSubtitle = card.subtitle ?? card.header?.subtitle?.text?.content ?? ''
  const flatBody = [card.description, card.text, elementsMarkdown(card.elements)]
    .filter((part) => String(part ?? '').trim())
    .join('\n')
  return [flatTitle, flatSubtitle, flatBody]
    .filter((part) => String(part ?? '').trim())
    .join('\n\n')
    .trim()
}

function looksLikeMarkdown(raw) {
  const value = String(raw ?? '')
  if (!value.trim()) return false
  if (/```/.test(value)) return true
  if (/(^|\n)\s{0,3}#{1,6}\s+\S/.test(value)) return true
  if (/(^|\n)\s{0,3}>\s?/.test(value)) return true
  if (/(^|\n)\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*(\n|$)/.test(value)) return true
  if (/(^|\n)\s*[-*+]\s+\S/.test(value) && value.includes('\n')) return true
  if (/(^|\n)\s*\d+\.\s+\S/.test(value) && value.includes('\n')) return true
  if (/\*\*[^*\n]+\*\*/.test(value)) return true
  if (/\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)]+\)/.test(value)) return true
  return false
}

/**
 * Raw markdown body when the platform flags one (a `text` message whose
 * `content.text.type` is "markdown", or a `markdown` message), plus markdown
 * preserved from AI card bodies or strongly markdown-like plain messages.
 */
export function extractMarkdown(messageType, rawContent) {
  const content = parseContent(rawContent)
  const type = String(messageType ?? '').trim().toLowerCase()
  let raw = ''
  if (type === 'text' && String(content?.text?.type ?? '').trim().toLowerCase() === 'markdown') {
    raw = String(content?.text?.content ?? '')
  } else if (type === 'markdown') {
    raw = String(content?.markdown?.content ?? content?.text?.content ?? '')
  } else if (type === 'card') {
    raw = cardMarkdown(content.card ?? content)
  } else if (type === 'text') {
    const text = contentText(content)
    if (looksLikeMarkdown(text)) raw = text
  } else if (type === 'rich_text') {
    const text = extractText('rich_text', content)
    if (looksLikeMarkdown(text)) raw = text
  }
  if (!raw.trim()) return ''
  return truncateChars(normalizeAtTags(raw).trim(), MAX_MARKDOWN_CHARS)
}

/** Plain-text approximation of markdown, used for chat-list previews. */
export function markdownToPlain(raw) {
  const value = String(raw ?? '').replace(/\r\n/g, '\n')
  if (!value.trim()) return ''
  return value
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[A-Za-z0-9_-]*\n?/g, ''))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\*\*|__/g, '')
    .replace(/[*_`~]/g, '')
    .replace(/^\s*\|(.*)\|\s*$/gm, (_, inner) =>
      inner
        .split('|')
        .map((cell) => cell.trim())
        .filter(Boolean)
        .join('  '),
    )
    .replace(/\n{2,}/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim()
}

/** The quote text the platform may inline as `content.ref_content.text`. */
export function extractQuoteText(rawContent) {
  const content = parseContent(rawContent)
  return cleanQuoteText(content?.ref_content?.text)
}

/**
 * Single cleaning entry for quoted text: drop ATMS / "标题" render residue
 * lines, restore <at> tags, keep non-empty lines.
 */
export function cleanQuoteText(raw) {
  const value = String(raw ?? '').trim()
  if (!value) return ''
  const kept = []
  for (const line of value.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (trimmed.startsWith('ATMS') || trimmed.startsWith('标题')) continue
    kept.push(normalizeAtTags(trimmed))
  }
  if (kept.length === 0) return ''
  return truncateChars(kept.join('\n'))
}

const MEDIA_LABEL_TYPES = new Set(['image', 'file', 'video', 'audio', 'voice', 'sticker', 'emoji'])

function mediaItemFrom(type, object) {
  if (!object || typeof object !== 'object') return null
  const key = String(object.storage_key ?? object.storageKey ?? '')
  if (!key) return null
  return {
    type: String(type ?? ''),
    name: String(object.name ?? ''),
    key,
    mime: String(object.type ?? ''),
  }
}

function collectRichTextMedia(elements, out) {
  if (!Array.isArray(elements)) return
  for (const element of elements) {
    if (!element || typeof element !== 'object') continue
    const type = String(element.type ?? '').toLowerCase()
    if (type === 'image') {
      const item = mediaItemFrom('image', element.image_content)
      if (item) out.push(item)
    } else if (MEDIA_LABEL_TYPES.has(type)) {
      const item = mediaItemFrom(type, element[`${type}_content`])
      if (item) out.push(item)
    }
    if (Array.isArray(element.elements)) collectRichTextMedia(element.elements, out)
  }
}

/**
 * Media attachments (images/files/...) with their platform storage keys, in
 * display order. Text extraction shows `[图片 name]`; this is what lets the
 * host download the bytes once and reference them from the local cache.
 */
export function extractMedia(messageType, rawContent) {
  const content = parseContent(rawContent)
  const type = String(messageType ?? '').trim().toLowerCase()
  const out = []
  if (MEDIA_LABEL_TYPES.has(type)) {
    const item = mediaItemFrom(type, content[type])
    if (item) out.push(item)
  }
  if (type === 'rich_text') collectRichTextMedia(content.rich_text?.elements, out)
  const seen = new Set()
  return out.filter((item) => {
    const key = `${item.type}:${item.key}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** One-line preview used in the chat list. */
export function previewText(text, max = 80) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  return `${flat.slice(0, max)}…`
}

/** Normalize a timestamp that may be seconds or milliseconds into ms. */
export function normalizeSendTime(value) {
  const n = Number(value) || 0
  if (n > 0 && n < 1_000_000_000_000) return n * 1000
  return n
}
