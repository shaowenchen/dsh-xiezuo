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
