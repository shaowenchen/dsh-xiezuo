import test from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanQuoteText,
  extractMarkdown,
  MAX_MARKDOWN_CHARS,
  extractMedia,
  extractQuoteText,
  extractText,
  markdownToPlain,
  normalizeAtTags,
  normalizeSendTime,
  previewText,
} from '../lib/format.js'

test('text message keeps its content and restores at tags', () => {
  const raw = extractText('text', { text: { content: '<at id="1">张三</at> 查一下 5xx' } })
  assert.equal(normalizeAtTags(raw), '@张三 查一下 5xx')
})

test('rich_text joins text, mentions, images and nested elements', () => {
  const text = extractText('rich_text', {
    rich_text: {
      elements: [
        { type: 'text', text: { content: 'hi ' } },
        { type: 'mention', mention_content: { identity: { name: '张三' } } },
        { type: 'image', image_content: { name: 'a.png' } },
        { type: 'text_content', elements: [{ type: 'text', text_content: { content: ' tail' } }] },
      ],
    },
  })
  assert.equal(text, 'hi @张三[图片 a.png] tail')
})

test('markdown strips bold markers and card i18n structure is decoded', () => {
  assert.equal(extractText('markdown', { markdown: { content: '**告警** 环境' } }), '告警 环境')
  const card = extractText('card', {
    card: {
      i18n_items: [
        {
          key: 'zh-CN',
          value: {
            header: {
              title: { text: { content: '模型限流告警' } },
              subtitle: { text: { content: 'doubao' } },
            },
            elements: [{ text: { tag: 'text', text: { content: '**环境：** 国内' } } }],
          },
        },
      ],
    },
  })
  assert.equal(card, '【卡片】模型限流告警 — doubao — 环境： 国内')
})

test('media types get Chinese labels and never empty text', () => {
  assert.equal(extractText('image', { image: { name: 'IMG_1.PNG' } }), '[图片 IMG_1.PNG]')
  assert.equal(extractText('image', {}), '[图片]')
  assert.equal(extractText('sticker', {}), '[表情]')
  assert.equal(extractText('mystery', {}), '[mystery]')
  assert.equal(extractText('text', {}), '[text]')
  assert.equal(extractText('', {}), '[消息]')
})

test('quoted text drops ATMS and 标题 residue lines', () => {
  assert.equal(
    cleanQuoteText('ATMS 埋点\n标题 残留\n第一行\n\n第二行'),
    '第一行\n第二行',
  )
  assert.equal(
    extractQuoteText({ ref_content: { text: '<at id="1">李四</at> 原话' } }),
    '@李四 原话',
  )
  assert.equal(extractQuoteText({}), '')
})

test('previewText collapses whitespace and normalizes timestamps', () => {
  assert.equal(previewText('a\n  b\tc', 80), 'a b c')
  assert.equal(normalizeSendTime(1794559259), 1794559259000)
  assert.equal(normalizeSendTime(1794559259276), 1794559259276)
})

test('extractMedia returns storage-keyed media for images and rich text', () => {
  assert.deepEqual(
    extractMedia('image', { image: { name: 'a.png', storage_key: 'sk-1', type: 'image/png' } }),
    [{ type: 'image', name: 'a.png', key: 'sk-1', mime: 'image/png' }],
  )
  assert.deepEqual(
    extractMedia('rich_text', {
      rich_text: {
        elements: [
          { type: 'text', text: { content: '看图 ' } },
          { type: 'image', image_content: { name: 'b.jpg', storage_key: 'sk-2', type: 'image/jpeg' } },
          { type: 'image', image_content: { name: 'b.jpg', storage_key: 'sk-2', type: 'image/jpeg' } },
        ],
      },
    }),
    [{ type: 'image', name: 'b.jpg', key: 'sk-2', mime: 'image/jpeg' }],
  )
  assert.deepEqual(extractMedia('image', {}), [])
  assert.deepEqual(extractMedia('text', { text: { content: 'no media' } }), [])
})


test('extractMarkdown covers flagged text messages and the markdown type', () => {
  assert.equal(
    extractMarkdown('text', { text: { content: '**告警**', type: 'markdown' } }),
    '**告警**',
  )
  assert.equal(extractMarkdown('text', { text: { content: '普通文本', type: 'plain' } }), '')
  assert.equal(extractMarkdown('markdown', { markdown: { content: '# 标题\n正文' } }), '# 标题\n正文')
  assert.equal(extractMarkdown('image', { image: { name: 'a.png' } }), '')
})

test('markdownToPlain strips syntax for previews', () => {
  const plain = markdownToPlain('## 标题\n\n- **加粗** [链接](https://example.test)\n| a | b |\n| --- | --- |\n| 1 | 2 |')
  assert.ok(plain.includes('标题'))
  assert.ok(plain.includes('加粗 链接'))
  assert.ok(!plain.includes('**'))
  assert.ok(!plain.includes('https://example.test'))
  assert.ok(plain.includes('1'))
})


test('card bodies and markdown-like plain messages preserve markdown structure', () => {
  const cardMarkdown = extractMarkdown('card', {
    card: {
      i18n_items: [
        {
          key: 'zh-CN',
          value: {
            header: {
              title: { text: { content: '模型报告' } },
              subtitle: { text: { content: 'AI' } },
            },
            elements: [
              { text: { content: '## 结论\n\n| 项 | 值 |\n| --- | --- |\n| A | 1 |' } },
            ],
          },
        },
      ],
    },
  })
  assert.ok(cardMarkdown.includes('模型报告'))
  assert.ok(cardMarkdown.includes('## 结论'))
  assert.ok(cardMarkdown.includes('| --- | --- |'))
  assert.equal(extractMarkdown('text', { text: { content: '**告警**\n- 检查网关' } }), '**告警**\n- 检查网关')
  assert.equal(extractMarkdown('text', { text: { content: '普通文本' } }), '')
  assert.equal(
    extractMarkdown('rich_text', {
      rich_text: { elements: [{ type: 'text', text: { content: '## 标题\n正文' } }] },
    }),
    '## 标题\n正文',
  )
  const plainCard = extractText('card', {
    card: {
      i18n_items: [
        { key: 'zh-CN', value: { elements: [{ text: { content: '**环境：** 国内' } }] } },
      ],
    },
  })
  assert.equal(plainCard, '【卡片】环境： 国内')
  const huge = extractMarkdown('markdown', { markdown: { content: 'a'.repeat(MAX_MARKDOWN_CHARS + 100) } })
  assert.equal(huge.length, MAX_MARKDOWN_CHARS + 1)
  assert.ok(huge.endsWith('…'))
})
