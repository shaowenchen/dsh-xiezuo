import test from 'node:test'
import assert from 'node:assert/strict'
import { buildChatQuoteBundle, buildChatStats, buildChatSummaryPrompt, localDateKey } from '../lib/stats.js'

const NOW = new Date(2026, 11, 29, 12, 0, 0).getTime()

function msg(id, chatId, senderId, senderType, senderName, date, extra = {}) {
  return {
    id,
    chatId,
    senderId,
    senderType,
    senderName,
    type: 'text',
    text: `message ${id}`,
    sendTime: date.getTime(),
    ...extra,
  }
}

function fixture() {
  return {
    chats: [
      { id: 'c1', name: '群一', type: 'group' },
      { id: 'c2', name: '群二', type: 'group' },
    ],
    messages: [
      msg('m1', 'c1', 'u1', 'user', '张三', new Date(2026, 11, 29, 9, 0)),
      msg('m2', 'c1', 'u2', 'user', '李四', new Date(2026, 11, 29, 10, 0)),
      msg('m3', 'c2', 'u1', 'user', '张三', new Date(2026, 11, 29, 10, 30)),
      msg('m4', 'c2', 'app1', 'sp', '告警机器人', new Date(2026, 11, 29, 11, 0)),
      msg('m5', 'c1', 'u2', 'user', '李四', new Date(2026, 11, 28, 15, 0)),
      msg('m6', 'c2', 'u1', 'user', '张三', new Date(2026, 11, 21, 8, 0)),
      msg('m7', 'c1', 'u1', 'user', '张三', new Date(2026, 11, 29, 12, 0), { pending: true }),
      msg('m8', 'c1', 'u1', 'user', '张三', new Date(2026, 11, 29, 12, 0), { sendTime: 0 }),
    ],
  }
}

test('today statistics group by hour, person and chat', () => {
  const { messages, chats } = fixture()
  const stats = buildChatStats({ messages, chats, period: 'today', now: NOW })
  assert.equal(stats.start, new Date(2026, 11, 29, 0, 0).getTime())
  assert.equal(stats.overview.messages, 4)
  assert.equal(stats.overview.humanMessages, 3)
  assert.equal(stats.overview.botMessages, 1)
  assert.equal(stats.overview.people, 2)
  assert.equal(stats.overview.groups, 2)
  assert.equal(stats.overview.activeDays, 1)
  assert.equal(stats.overview.activeHours, 3)
  assert.equal(stats.buckets.length, 13)
  assert.equal(stats.buckets[9].messages, 1)
  assert.equal(stats.buckets[10].messages, 2)
  assert.equal(stats.buckets[10].people, 2)
  assert.equal(stats.buckets[11].groups, 1)
  assert.equal(stats.overview.peakBucket.messages, 2)
  assert.equal(stats.overview.peakHour.hour, 10)
  assert.equal(stats.overview.peakHour.count, 2)
  assert.deepEqual(stats.people.map((person) => [person.id, person.count, person.groups]), [
    ['u1', 2, 2],
    ['u2', 1, 1],
  ])
  assert.equal(stats.people[0].share, 2 / 3)
  assert.deepEqual(stats.groups.map((group) => [group.id, group.count, group.people]), [
    ['c1', 2, 2],
    ['c2', 2, 1],
  ])
})

test('week/month/all include older messages and filters narrow every dimension', () => {
  const { messages, chats } = fixture()
  const week = buildChatStats({ messages, chats, period: 'week', now: NOW })
  assert.equal(week.overview.messages, 5)
  assert.equal(week.overview.activeDays, 2)
  assert.ok(week.buckets.length >= 2)
  const month = buildChatStats({ messages, chats, period: 'month', now: NOW })
  assert.equal(month.overview.messages, 6)
  const all = buildChatStats({ messages, chats, period: 'all', now: NOW })
  assert.equal(all.overview.messages, 6)

  const group = buildChatStats({ messages, chats, period: 'today', groupId: 'c1', now: NOW })
  assert.equal(group.overview.messages, 2)
  assert.equal(group.overview.people, 2)
  assert.equal(group.overview.groups, 1)
  assert.equal(group.filters.groupName, '群一')
  assert.equal(group.filterOptions.groups.length, 2, 'filter options stay period-wide')

  const person = buildChatStats({ messages, chats, period: 'today', senderId: 'u1', now: NOW })
  assert.equal(person.overview.messages, 2)
  assert.equal(person.overview.botMessages, 0)
  assert.equal(person.overview.groups, 2)
  assert.deepEqual(person.groups.map((item) => item.id), ['c1', 'c2'])
})

test('invalid period falls back to today and empty data is safe', () => {
  const { messages, chats } = fixture()
  const fallback = buildChatStats({ messages, chats, period: 'nope', now: NOW })
  assert.equal(fallback.period, 'today')
  const empty = buildChatStats({ messages: [], chats: [], period: 'all', now: NOW })
  assert.equal(empty.overview.messages, 0)
  assert.equal(empty.overview.peakBucket, null)
  assert.deepEqual(empty.people, [])
  assert.equal(localDateKey(new Date(2026, 11, 29, 12, 0)), '2026-12-29')
})

test('summary prompt is built from the filtered messages and includes all dimensions', () => {
  const { messages, chats } = fixture()
  const built = buildChatSummaryPrompt({
    messages,
    chats,
    period: 'today',
    now: NOW,
    maxChars: 10000,
    maxMessages: 100,
  })
  assert.equal(built.period, 'today')
  assert.equal(built.messages, 4)
  assert.equal(built.included, 4)
  assert.equal(built.truncated, false)
  assert.ok(built.prompt.includes('按时间、人、群三个维度'))
  assert.ok(built.prompt.includes('统计'))
  assert.ok(built.prompt.includes('message m1'))
  assert.ok(built.prompt.includes('message m4'))
  assert.ok(built.prompt.includes('张三'))
  assert.ok(built.prompt.includes('群一'))
  assert.ok(built.prompt.includes('当前') === false)
  assert.ok(built.prompt.includes('全部群聊'))
  assert.ok(built.prompt.includes('200–400 字'))
  assert.ok(built.prompt.includes('不要逐条复述'))
  assert.ok(built.prompt.includes('风险与待办'))
  assert.ok(!built.prompt.includes('请输出：1.'), 'the old verbose five-part outline is gone')
  const filtered = buildChatSummaryPrompt({
    messages,
    chats,
    period: 'today',
    groupId: 'c1',
    senderId: 'u1',
    now: NOW,
  })
  assert.equal(filtered.messages, 1)
  assert.ok(filtered.prompt.includes('群一'))
  assert.match(filtered.prompt, /群聊「群一」/)
  assert.ok(filtered.prompt.includes('总结该群'))
  assert.ok(filtered.prompt.includes('张三'))
  assert.ok(!filtered.prompt.includes('message m2'))
  const limited = buildChatSummaryPrompt({
    messages,
    chats,
    period: 'today',
    now: NOW,
    maxMessages: 2,
  })
  assert.equal(limited.included, 2)
  assert.equal(limited.truncated, true)
  assert.ok(limited.prompt.includes('优先保留较新的消息'))
})

test('summary prompt supports group x time, person x time and combined scopes', () => {
  const { messages, chats } = fixture()
  const group = buildChatSummaryPrompt({
    messages,
    chats,
    period: 'month',
    groupId: 'c1',
    now: NOW,
  })
  assert.match(group.prompt, /总结该群在这段时间的聊天情况/)
  assert.ok(group.prompt.includes('群聊 × 时间'))
  assert.ok(group.prompt.includes('聚焦本群的重要讨论'))
  assert.ok(group.prompt.includes('群聊：群一'))
  assert.ok(group.prompt.includes('成员：全部成员'))

  const person = buildChatSummaryPrompt({
    messages,
    chats,
    period: 'all',
    senderId: 'u1',
    now: NOW,
  })
  assert.match(person.prompt, /成员「张三」跨群聊/)
  assert.ok(person.prompt.includes('成员 × 时间'))
  assert.ok(person.prompt.includes('聚焦此人参与的事项'))
  assert.ok(person.prompt.includes('群聊：全部群聊'))
  assert.ok(person.prompt.includes('成员：张三'))
  assert.ok(person.prompt.includes('message m1'))
  assert.ok(person.prompt.includes('message m3'))
  assert.ok(!person.prompt.includes('message m2'))

  const combined = buildChatSummaryPrompt({
    messages,
    chats,
    period: 'today',
    groupId: 'c1',
    senderId: 'u1',
    now: NOW,
  })
  assert.match(combined.prompt, /群聊「群一」中成员「张三」/)
  assert.ok(combined.prompt.includes('群聊 × 成员 × 时间'))
  assert.ok(combined.prompt.includes('聚焦此人的主要观点'))
  assert.equal(combined.messages, 1)
})


test('chat quote bundle filters by group and period and caps output', () => {
  const { messages, chats } = fixture()
  const today = buildChatQuoteBundle({ messages, chats, period: 'today', groupId: 'c1', now: NOW })
  assert.equal(today.chatName, '群一')
  assert.equal(today.period, 'today')
  assert.equal(today.messages, 2)
  assert.equal(today.included, 2)
  assert.equal(today.truncated, false)
  assert.ok(today.text.includes('群聊：群一'))
  assert.ok(today.text.includes('message m1'))
  assert.ok(today.text.includes('message m2'))
  assert.ok(!today.text.includes('message m3'))
  assert.ok(today.fallback.startsWith('> '))

  const all = buildChatQuoteBundle({ messages, chats, period: 'all', groupId: 'c2', now: NOW })
  assert.equal(all.messages, 3)
  assert.ok(all.text.includes('群二'))
  assert.ok(all.text.includes('message m3'))
  assert.ok(all.text.includes('message m4'))
  assert.ok(all.text.includes('message m6'))

  const capped = buildChatQuoteBundle({
    messages,
    chats,
    period: 'today',
    groupId: 'c1',
    now: NOW,
    maxMessages: 1,
  })
  assert.equal(capped.included, 1)
  assert.equal(capped.truncated, true)
  assert.ok(capped.text.includes('message m2'))
  assert.ok(!capped.text.includes('message m1'))

  assert.throws(
    () => buildChatQuoteBundle({ messages, chats, period: 'today', now: NOW }),
    /chat id is required/,
  )
})
