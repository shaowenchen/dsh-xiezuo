/**
 * Chat statistics for the Xiezuo statistics page.
 *
 * Pure aggregation over the locally cached messages: no platform requests are
 * made here. Callers pass the normalized messages and chat metadata; results
 * are grouped by time (period buckets), person (human senders), and group
 * (chats), with optional group/person filters applied to every metric.
 */

const PERIODS = new Set(['today', 'week', 'month', 'all'])

function pad(value) {
  return String(value).padStart(2, '0')
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

function startOfHour(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()).getTime()
}

export function localDateKey(value) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function isValidMessage(message) {
  if (!message || typeof message !== 'object') return false
  if (message.pending) return false
  const time = Number(message.sendTime)
  return Number.isFinite(time) && time > 0
}

function humanSender(message) {
  return Boolean(message && message.senderType === 'user' && message.senderId)
}

export function periodBounds(period, messages, now = Date.now()) {
  const current = new Date(now)
  const end = current.getTime()
  let start
  if (period === 'today') {
    start = startOfDay(current)
  } else if (period === 'week') {
    const offset = (current.getDay() + 6) % 7
    start = new Date(current.getFullYear(), current.getMonth(), current.getDate() - offset).getTime()
  } else if (period === 'month') {
    start = new Date(current.getFullYear(), current.getMonth(), 1).getTime()
  } else {
    let earliest = Infinity
    for (const message of Array.isArray(messages) ? messages : []) {
      if (!isValidMessage(message)) continue
      const time = Number(message.sendTime)
      if (time <= end && time < earliest) earliest = time
    }
    start = Number.isFinite(earliest) ? startOfDay(new Date(earliest)) : startOfDay(current)
  }
  return { start, end }
}

function buildBuckets(period, start, end, allMessages) {
  const buckets = []
  if (period === 'today') {
    const endHour = new Date(end).getHours()
    const dayStart = startOfDay(new Date(end))
    for (let hour = 0; hour <= endHour; hour += 1) {
      const time = new Date(dayStart)
      time.setHours(hour, 0, 0, 0)
      buckets.push({
        key: `${localDateKey(time)}T${pad(hour)}`,
        start: time.getTime(),
        messages: 0,
        userMessages: 0,
        botMessages: 0,
        _people: new Set(),
        _groups: new Set(),
      })
    }
    return buckets
  }
  // For "all", start at the first cached message's day when available.
  let rangeStart = start
  if (period === 'all') {
    let earliest = Infinity
    for (const message of allMessages) {
      if (!isValidMessage(message)) continue
      const time = Number(message.sendTime)
      if (time <= end && time < earliest) earliest = time
    }
    if (Number.isFinite(earliest)) rangeStart = startOfDay(new Date(earliest))
  }
  const cursor = new Date(startOfDay(new Date(rangeStart)))
  const endDay = startOfDay(new Date(end))
  let guard = 0
  while (cursor.getTime() <= endDay && guard < 400) {
    const time = cursor.getTime()
    buckets.push({
      key: localDateKey(cursor),
      start: time,
      messages: 0,
      userMessages: 0,
      botMessages: 0,
      _people: new Set(),
      _groups: new Set(),
    })
    cursor.setDate(cursor.getDate() + 1)
    guard += 1
  }
  return buckets
}

function bucketIndexFor(period, time, bucketMap) {
  if (period === 'today') {
    const hour = new Date(time).getHours()
    return bucketMap.get(`${localDateKey(time)}T${pad(hour)}`)
  }
  return bucketMap.get(localDateKey(time))
}

function chatNameOf(chat, fallbackId) {
  if (!chat) return String(fallbackId ?? '')
  return String(chat.name || chat.id || chat.chatId || fallbackId || '')
}

/**
 * Aggregate messages and return the statistics payload.
 *
 * @param {object} input
 * @param {Array<object>} input.messages normalized messages from the store
 * @param {Array<object>} input.chats chat metadata (id/name/type)
 * @param {string} [input.period] today | week | month | all
 * @param {string} [input.groupId] filter to one chat id
 * @param {string} [input.senderId] filter to one human sender id
 * @param {number} [input.now] timestamp for period boundaries
 */
export function buildChatStats({ messages = [], chats = [], period = 'today', groupId = '', senderId = '', now = Date.now() } = {}) {
  const safePeriod = PERIODS.has(period) ? period : 'today'
  const all = (Array.isArray(messages) ? messages : []).filter(isValidMessage)
  const { start, end } = periodBounds(safePeriod, all, now)
  const chatMap = new Map()
  for (const chat of Array.isArray(chats) ? chats : []) {
    const id = String(chat?.id ?? chat?.chatId ?? '')
    if (id) chatMap.set(id, chat)
  }

  const inPeriod = all.filter((message) => {
    const time = Number(message.sendTime)
    return time >= start && time <= end
  })

  const optionPeople = new Map()
  const optionGroups = new Map()
  for (const message of inPeriod) {
    const chatId = String(message.chatId ?? '')
    if (chatId) {
      const entry = optionGroups.get(chatId) ?? { id: chatId, count: 0 }
      entry.count += 1
      optionGroups.set(chatId, entry)
    }
    if (humanSender(message)) {
      const id = String(message.senderId)
      const entry = optionPeople.get(id) ?? { id, count: 0 }
      entry.count += 1
      optionPeople.set(id, entry)
    }
  }

  const filterOptions = {
    groups: [...optionGroups.values()]
      .map((entry) => ({
        ...entry,
        name: chatNameOf(chatMap.get(entry.id), entry.id),
        type: String(chatMap.get(entry.id)?.type ?? ''),
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    people: [...optionPeople.values()]
      .map((entry) => ({
        id: entry.id,
        count: entry.count,
        name: '',
      }))
      .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)),
  }
  // Fill display names from the first matching message.
  const optionPeopleNames = new Map()
  for (const message of inPeriod) {
    if (!humanSender(message)) continue
    const id = String(message.senderId)
    if (!optionPeopleNames.has(id) && message.senderName) optionPeopleNames.set(id, String(message.senderName))
  }
  for (const person of filterOptions.people) {
    person.name = optionPeopleNames.get(person.id) || person.id
  }

  const filtered = inPeriod.filter((message) => {
    if (groupId && String(message.chatId ?? '') !== String(groupId)) return false
    if (senderId && !(String(message.senderId ?? '') === String(senderId) && humanSender(message))) return false
    return true
  })

  const buckets = buildBuckets(safePeriod, start, end, all)
  const bucketMap = new Map(buckets.map((bucket) => [bucket.key, bucket]))
  const peopleMap = new Map()
  const groupsMap = new Map()
  const activeDays = new Set()
  const activeHours = new Set()
  const hourCounts = new Map()
  const dayCounts = new Map()
  let humanMessages = 0
  let botMessages = 0
  let firstAt = 0
  let lastAt = 0

  for (const message of filtered) {
    const time = Number(message.sendTime)
    const chatId = String(message.chatId ?? '')
    const human = humanSender(message)
    if (!firstAt || time < firstAt) firstAt = time
    if (time > lastAt) lastAt = time
    if (human) humanMessages += 1
    else botMessages += 1
    const dayKey = localDateKey(time)
    activeDays.add(dayKey)
    const hour = new Date(time).getHours()
    activeHours.add(`${dayKey}T${pad(hour)}`)
    hourCounts.set(hour, (hourCounts.get(hour) ?? 0) + 1)
    dayCounts.set(dayKey, (dayCounts.get(dayKey) ?? 0) + 1)

    const bucket = bucketIndexFor(safePeriod, time, bucketMap)
    if (bucket) {
      bucket.messages += 1
      if (human) bucket.userMessages += 1
      else bucket.botMessages += 1
      if (human) bucket._people.add(String(message.senderId))
      if (chatId) bucket._groups.add(chatId)
    }

    if (chatId) {
      const group = groupsMap.get(chatId) ?? {
        id: chatId,
        count: 0,
        humanMessages: 0,
        botMessages: 0,
        _people: new Set(),
        lastAt: 0,
      }
      group.count += 1
      if (human) {
        group.humanMessages += 1
        group._people.add(String(message.senderId))
      } else {
        group.botMessages += 1
      }
      if (time > group.lastAt) group.lastAt = time
      groupsMap.set(chatId, group)
    }

    if (human) {
      const id = String(message.senderId)
      const person = peopleMap.get(id) ?? {
        id,
        name: '',
        count: 0,
        _groups: new Set(),
        lastAt: 0,
      }
      person.count += 1
      if (!person.name && message.senderName) person.name = String(message.senderName)
      if (time > person.lastAt) person.lastAt = time
      if (chatId) person._groups.add(chatId)
      peopleMap.set(id, person)
    }
  }

  const people = [...peopleMap.values()]
    .map((person) => ({
      id: person.id,
      name: person.name || person.id,
      count: person.count,
      groups: person._groups.size,
      lastAt: person.lastAt,
      share: humanMessages > 0 ? person.count / humanMessages : 0,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

  const groups = [...groupsMap.values()]
    .map((group) => {
      const chat = chatMap.get(group.id)
      return {
        id: group.id,
        name: chatNameOf(chat, group.id),
        type: String(chat?.type ?? ''),
        count: group.count,
        humanMessages: group.humanMessages,
        botMessages: group.botMessages,
        people: group._people.size,
        lastAt: group.lastAt,
        share: filtered.length > 0 ? group.count / filtered.length : 0,
      }
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

  const simpleBuckets = buckets.map((bucket) => ({
    key: bucket.key,
    start: bucket.start,
    messages: bucket.messages,
    userMessages: bucket.userMessages,
    botMessages: bucket.botMessages,
    people: bucket._people.size,
    groups: bucket._groups.size,
  }))

  let peakBucket = null
  for (const bucket of simpleBuckets) {
    if (!peakBucket || bucket.messages > peakBucket.messages) peakBucket = bucket
  }
  if (peakBucket && peakBucket.messages === 0) peakBucket = null
  let peakHour = null
  for (const [hour, count] of hourCounts) {
    if (!peakHour || count > peakHour.count) peakHour = { hour, count }
  }
  let peakDay = null
  for (const [key, count] of dayCounts) {
    if (!peakDay || count > peakDay.count) peakDay = { key, count }
  }

  const humanPeople = new Set()
  const activeGroups = new Set()
  for (const message of filtered) {
    if (humanSender(message)) humanPeople.add(String(message.senderId))
    if (message.chatId) activeGroups.add(String(message.chatId))
  }

  return {
    period: safePeriod,
    start,
    end,
    now,
    filters: {
      groupId: String(groupId ?? ''),
      senderId: String(senderId ?? ''),
      groupName: groupId ? chatNameOf(chatMap.get(String(groupId)), String(groupId)) : '',
      senderName: senderId ? (peopleMap.get(String(senderId))?.name || optionPeopleNames.get(String(senderId)) || String(senderId)) : '',
    },
    overview: {
      messages: filtered.length,
      humanMessages,
      botMessages,
      people: humanPeople.size,
      groups: activeGroups.size,
      activeDays: activeDays.size,
      activeHours: activeHours.size,
      firstAt,
      lastAt,
      peakBucket,
      peakHour,
      peakDay,
    },
    buckets: simpleBuckets,
    people,
    groups,
    filterOptions,
  }
}

/**
 * Filter messages by the same period/group/person rules used by the stats page.
 */
export function filterChatMessages(messages = [], { period = 'today', groupId = '', senderId = '', now = Date.now() } = {}) {
  const safePeriod = PERIODS.has(period) ? period : 'today'
  const all = (Array.isArray(messages) ? messages : []).filter(isValidMessage)
  const { start, end } = periodBounds(safePeriod, all, now)
  const filtered = all.filter((message) => {
    const time = Number(message.sendTime)
    if (time < start || time > end) return false
    if (groupId && String(message.chatId ?? '') !== String(groupId)) return false
    if (senderId && !(String(message.senderId ?? '') === String(senderId) && humanSender(message))) return false
    return true
  })
  return { period: safePeriod, start, end, messages: filtered }
}

function dateTimeText(ms) {
  const date = new Date(ms)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function periodLabelZh(period) {
  if (period === 'today') return '今天'
  if (period === 'week') return '本周'
  if (period === 'month') return '本月'
  return '全部'
}

function bucketLabelZh(start, period) {
  const date = new Date(start)
  if (period === 'today') return `${pad(date.getHours())}:00`
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * Build the prompt used by the in-session Summary action. All figures and
 * message lines come from the messages passed in (normally loaded from the
 * local SQLite cache).
 */
export function buildChatSummaryPrompt({
  messages = [],
  chats = [],
  period = 'today',
  groupId = '',
  senderId = '',
  now = Date.now(),
  maxChars = 16000,
  maxMessages = 120,
} = {}) {
  const safePeriod = PERIODS.has(period) ? period : 'today'
  const stats = buildChatStats({ messages, chats, period: safePeriod, groupId, senderId, now })
  const filtered = filterChatMessages(messages, { period: safePeriod, groupId, senderId, now }).messages
  filtered.sort((a, b) => Number(a.sendTime) - Number(b.sendTime) || String(a.id ?? '').localeCompare(String(b.id ?? '')))
  const chatMap = new Map()
  for (const chat of Array.isArray(chats) ? chats : []) {
    const id = String(chat?.id ?? chat?.chatId ?? '')
    if (id) chatMap.set(id, chat)
  }
  const overview = stats.overview
  const topPeople = stats.people.slice(0, 5).map((person) => `${person.name}（${person.count} 条，${Math.round(person.share * 100)}%）`)
  const topGroups = stats.groups.slice(0, 5).map((group) => `${group.name}（${group.count} 条）`)
  const activeBuckets = stats.buckets
    .filter((bucket) => bucket.messages > 0)
    .sort((a, b) => b.messages - a.messages)
    .slice(0, 5)
    .map((bucket) => `${bucketLabelZh(bucket.start, stats.period)} ${bucket.messages} 条`)
  const peak = overview.peakBucket
    ? `${bucketLabelZh(overview.peakBucket.start, stats.period)}（${overview.peakBucket.messages} 条）`
    : '无'
  const groupName = stats.filters.groupName || '全部群聊'
  const personName = stats.filters.senderName || '全部成员'
  const groupScoped = Boolean(String(groupId ?? '').trim())
  const personScoped = Boolean(String(senderId ?? '').trim())
  const dimensionLabel =
    groupScoped && personScoped
      ? '群聊 × 成员 × 时间'
      : groupScoped
        ? '群聊 × 时间'
        : personScoped
          ? '成员 × 时间'
          : '时间 × 成员 × 群聊'
  const intro =
    groupScoped && personScoped
      ? `请根据下面从本地数据库取出的群聊「${groupName}」中成员「${personName}」的统计数据和消息记录，总结该群中该成员在这段时间的发言情况。`
      : groupScoped
        ? `请根据下面从本地数据库取出的群聊「${groupName}」统计数据和消息记录，总结该群在这段时间的聊天情况。`
        : personScoped
          ? `请根据下面从本地数据库取出的成员「${personName}」跨群聊的统计数据和消息记录，总结该成员在这段时间的发言情况。`
          : '请根据下面从本地数据库取出的群聊统计数据和消息记录，按时间、人、群三个维度总结这段时间的聊天情况。'
  const focus =
    groupScoped && personScoped
      ? '聚焦此人的主要观点、请求、决策、与他人互动和待办。'
      : groupScoped
        ? '聚焦本群的重要讨论、结论、决策、变更、风险与待办。'
        : personScoped
          ? '聚焦此人参与的事项、主要观点、请求、决策、跨群活动与待办。'
          : '聚焦各群最重要动态、主要人员关注点、风险与待办。'

  const lines = []
  let chars = 0
  for (let index = filtered.length - 1; index >= 0; index -= 1) {
    if (lines.length >= maxMessages) break
    const message = filtered[index]
    const chat = chatMap.get(String(message.chatId ?? ''))
    const chatName = chat?.name || String(message.chatId ?? '')
    const human = message.senderType === 'user'
    const sender = message.senderName || message.senderId || (human ? '成员' : '机器人')
    const senderLabel = human ? sender : `${sender}（机器人）`
    const rawText = String(message.markdownText || message.text || '').replace(/\s+/g, ' ').trim()
    const text = rawText.length > 300 ? `${rawText.slice(0, 299)}…` : rawText || '[空消息]'
    const line = `[${dateTimeText(Number(message.sendTime))}] ${chatName} | ${senderLabel}: ${text}`
    if (lines.length > 0 && chars + line.length > maxChars) break
    lines.push(line)
    chars += line.length + 1
  }
  lines.reverse()

  const statLines = [
    `- 消息总数：${overview.messages}（成员 ${overview.humanMessages}，机器人 ${overview.botMessages}）`,
    `- 活跃成员：${overview.people}；活跃群聊：${overview.groups}；活跃天数：${overview.activeDays}；活跃时段：${overview.activeHours}`,
    `- 高峰：${peak}`,
  ]
  if (!personScoped && topPeople.length > 0) {
    statLines.push(`- 活跃成员排行：${topPeople.join('、')}`)
  }
  if (!groupScoped && topGroups.length > 0) {
    statLines.push(`- 活跃群聊排行：${topGroups.join('、')}`)
  }
  statLines.push(`- 活跃时段前5：${activeBuckets.length > 0 ? activeBuckets.join('、') : '无'}`)

  const prompt = [
    intro,
    focus,
    '请严格按以下格式输出，总字数控制在 200–400 字、最多 6 条要点；不要逐条复述聊天内容，不要输出“根据材料/数据显示”等套话，不要编造。',
    '',
    '输出格式：',
    '核心结论：1–2 句直接说明最值得关注的结果。',
    '关键信息：',
    '- 2–4 条，每条不超过 40 字，写清决策、变更、数据或明确结论。',
    '风险与待办：',
    '- 只列材料中有依据的风险、阻塞、负责人或时间点；没有则写“无”。',
    '',
    '只依据下面提供的材料，不要调用工具。',
    '',
    '## 筛选条件',
    `- 时间范围：${dateTimeText(stats.start)} ~ ${dateTimeText(stats.end)}（${periodLabelZh(stats.period)}）`,
    `- 群聊：${groupName}`,
    `- 成员：${personName}`,
    `- 总结视角：${dimensionLabel}`,
    '',
    '## 统计数据',
    ...statLines,
    '',
    `## 聊天材料（按时间升序，共 ${filtered.length} 条，节选 ${lines.length} 条${lines.length < filtered.length ? '，优先保留较新的消息' : ''}；不要逐条复述）`,
    '',
    lines.length > 0 ? lines.join('\n') : '（没有消息）',
  ].join('\n')

  return {
    prompt,
    period: stats.period,
    start: stats.start,
    end: stats.end,
    filters: stats.filters,
    stats,
    messages: filtered.length,
    included: lines.length,
    truncated: lines.length < filtered.length,
  }
}


/**
 * Build a quoted chat excerpt for a group and period (today / week / all),
 * used to prefill the analysis composer.
 */
export function buildChatQuoteBundle({
  messages = [],
  chats = [],
  period = 'today',
  groupId = '',
  now = Date.now(),
  maxChars = 24000,
  maxMessages = 200,
} = {}) {
  const chatId = String(groupId ?? '').trim()
  if (!chatId) throw new Error('chat id is required')
  const safePeriod = PERIODS.has(period) ? period : 'today'
  const chatMap = new Map()
  for (const chat of Array.isArray(chats) ? chats : []) {
    const id = String(chat?.id ?? chat?.chatId ?? '')
    if (id) chatMap.set(id, chat)
  }
  const chatName = chatNameOf(chatMap.get(chatId), chatId)
  const { start, end, messages: filtered } = filterChatMessages(messages, {
    period: safePeriod,
    groupId: chatId,
    now,
  })
  filtered.sort(
    (a, b) =>
      Number(a.sendTime) - Number(b.sendTime) ||
      String(a.id ?? '').localeCompare(String(b.id ?? '')),
  )
  const lines = []
  let chars = 0
  for (let index = filtered.length - 1; index >= 0; index -= 1) {
    if (lines.length >= maxMessages) break
    const message = filtered[index]
    const human = message.senderType === 'user'
    const sender = message.senderName || message.senderId || (human ? '成员' : '机器人')
    const senderLabel = human ? sender : `${sender}（机器人）`
    const rawText = String(message.markdownText || message.text || '').replace(/\s+/g, ' ').trim()
    const text = rawText.length > 600 ? `${rawText.slice(0, 599)}…` : rawText || '[空消息]'
    const line = `[${dateTimeText(Number(message.sendTime))}] ${senderLabel}: ${text}`
    if (lines.length > 0 && chars + line.length > maxChars) break
    lines.push(line)
    chars += line.length + 1
  }
  lines.reverse()
  const header = [
    `群聊：${chatName}`,
    `时间范围：${dateTimeText(start)} ~ ${dateTimeText(end)}（${periodLabelZh(safePeriod)}）`,
    `消息：共 ${filtered.length} 条，引用 ${lines.length} 条${lines.length < filtered.length ? '，优先保留较新的消息' : ''}`,
  ].join('\n')
  const body = lines.length > 0 ? lines.join('\n') : '（没有消息）'
  const text = `${header}\n\n${body}`
  const fallback = text
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n')
  return {
    chatId,
    chatName,
    period: safePeriod,
    start,
    end,
    messages: filtered.length,
    included: lines.length,
    truncated: lines.length < filtered.length,
    preview: lines.slice(0, 3).join('\n').slice(0, 600),
    text,
    fallback,
  }
}
