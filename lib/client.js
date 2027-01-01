/**
 * dsh-xiezuo — browser half.
 *
 * Sidebar entry "群聊" opening a two-pane chat panel:
 *   - left: the chats the configured WPS 365 app belongs to, newest first;
 *   - right: the messages of the selected chat and a composer that sends as
 *     the app;
 *   - settings: app credentials, endpoints and connection status.
 *
 * Data comes from the authenticated `/api/dsh.xiezuo` host route; the panel
 * polls it while visible (3 s) and resets on chat selection.
 */
window.__ModuleLoader__.load({
  id: 'dsh-xiezuo',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const NS = 'dshXiezuo'
    const PANEL_ID = 'xiezuo'
    const API = '/api/dsh.xiezuo'
    const LIST_COLLAPSED_KEY = 'dsh-xiezuo:list-collapsed'

    function readListCollapsed() {
      try {
        return typeof window !== 'undefined' && window.localStorage?.getItem(LIST_COLLAPSED_KEY) === '1'
      } catch {
        return false
      }
    }

    function storeListCollapsed(collapsed) {
      try {
        if (typeof window !== 'undefined') {
          window.localStorage?.setItem(LIST_COLLAPSED_KEY, collapsed ? '1' : '0')
        }
      } catch {
        /* storage is optional */
      }
    }

    const ZH = {
      'panel.title': 'Xiezuo',
      'panel.subtitle': 'WPS Xiezuo',
      'panel.back': '返回',
      'panel.settings': '应用设置',
      'panel.refresh': '刷新',
      'panel.loading': '正在读取会话…',
      'panel.loadError': '加载失败：{message}',
      'panel.retry': '重试',
      'panel.connectionLost': '与 DSH 的连接中断，正在重试…',
      'panel.actionFailed': '操作失败：{message}',
      'status.unconfigured': '未配置',
      'status.connecting': '连接中',
      'status.online': '已连接',
      'status.error': '连接失败',
      'list.title': '会话',
      'list.collapse': '折叠列表',
      'list.expand': '展开列表',
      'list.searchPlaceholder': '搜索群聊',
      'list.empty': '还没有会话',
      'list.emptyHint': '应用加入群聊后，这里会显示会话。也可以点击刷新重试。',
      'list.loading': '正在获取会话…',
      'list.failed': '获取会话失败',
      'list.failedHint': '请检查应用凭证与开放平台权限，修正后点击刷新重试。',
      'list.noMessage': '暂无消息',
      'list.noMatch': '没有匹配的会话',
      'chat.empty': '选择一个会话开始聊天',
      'chat.emptyHint': '左侧按最新消息排序，选择后这里会显示具体内容和聊天入口。',
      'chat.group': '群聊',
      'chat.direct': '单聊',
      'chat.loading': '正在加载消息…',
      'chat.noMessages': '还没有消息',
      'chat.composerPlaceholder': '输入消息，Enter 发送…',
      'chat.send': '发送',
      'chat.sending': '发送中…',
      'chat.hint': 'Enter 发送 · Shift+Enter 换行',
      'chat.today': '今天',
      'chat.yesterday': '昨天',
      'chat.self': '我',
      'chat.bot': '机器人',
      'chat.member': '成员',
      'chat.image': '图片',
      'chat.backToList': '会话列表',
      'chat.summary': '总结',
      'chat.summarizing': '总结中…',
      'chat.summaryMenu': '选择总结时间范围',
      'chat.summaryPeriod.today': '当天',
      'chat.summaryPeriod.todayHint': '当天',
      'chat.summaryPeriod.week': '一周',
      'chat.summaryPeriod.weekHint': '一周',
      'chat.summaryPeriod.month': '本月',
      'chat.summaryPeriod.monthHint': '本月',
      'chat.summaryPeriod.all': '全部',
      'chat.summaryPeriod.allHint': '全部',
      'chat.summaryHint': '选择当天、一周、本月或全部的消息，创建该群的独立会话并总结',
      'chat.summaryFailed': '总结失败：{message}',
      'chat.analysisTab': '洞察',
      'chat.chatTab': '群聊',
      'chat.analysisTabs': '会话标签页',
      'chat.analyzeMessage': '查看消息洞察',
      'chat.analysisTitle': '群聊洞察',
      'chat.analysisLoading': '正在打开洞察会话…',
      'chat.analysisUnavailable': '当前无法内嵌 DSH 会话',
      'chat.analysisFailed': '打开洞察会话失败：{message}',
      'chat.analysisQuoteLabel': '群聊消息',
      'chat.todoTitle': '{sender}：{text}',
      'chat.todoTitleFallback': '群聊 {chat} 的消息',
      'chat.todoEmptyMessage': '[空消息]',
      'chat.todoAdded': '已添加到待办',
      'chat.todoAddedMany': '已添加 {count} 个待办',
      'chat.todoFailed': '添加待办失败：{message}',
      'chat.todoNoteChat': '群聊：{name}',
      'chat.todoNoteSender': '发送者：{name}',
      'chat.todoNoteTime': '时间：{time}',
      'chat.todoNoteMessage': '消息：{text}',
      'chat.todoNoteQuote': '引用：{text}',
      'chat.todoNoteImages': '图片：{names}',
      'chat.todoBotSender': '{name}（机器人）',
      'menu.chat': '群聊操作',
      'menu.message': '消息操作',
      'menu.analyzeGroup': '洞察',
      'menu.summarize': '总结',
      'menu.summarizeToday': '今天',
      'menu.summarizeWeek': '本周',
      'menu.summarizeMonth': '本月',
      'menu.summarizeMonthHint': '本月',
      'menu.summarizeAll': '全部',
      'menu.statistics': '统计',
      'menu.refreshChat': '刷新',
      'menu.copyName': '复制',
      'menu.analyzeMessage': '洞察',
      'menu.addTodo': '待办',
      'menu.addTodoHint': '添加到待办',
      'menu.copyMessage': '复制',
      'menu.previewImage': '预览',
      'menu.copied': '已复制',
      'menu.copyFailed': '复制失败',
      'menu.quote': '引用',
      'menu.select': '选择',
      'menu.deselect': '取消选择',
      'menu.selectAll': '全选',
      'menu.cancelSelection': '取消',
      'chat.selectionCount': '已选 {count} 条',
      'chat.selectMessage': '选择消息',
      'chat.deselectMessage': '取消选择消息',
      'chat.analysisQuoteMessages': '{count} 条消息',
      'chat.jumpLatest': '回到最新',
      'chat.imagePreview': '图片预览',
      'chat.previewImage': '预览图片',
      'chat.downloadImage': '下载图片',
      'chat.openInBrowser': '在浏览器中打开',
      'chat.closePreview': '关闭预览',
      'chat.pending': '发送中…',
      'chat.quote': '引用',
      'chat.searchPlaceholder': '搜索聊天记录',
      'chat.searchNoMatch': '无匹配',
      'chat.searchPrev': '上一个匹配',
      'chat.searchNext': '下一个匹配',
      'chat.searchClear': '清除搜索',
      'chat.minimap': '消息快速滚动',
      'chat.errorPrefix': '发送失败：{message}',
      'chat.partialSent': '已发送前 {sent} 条，剩余内容已保留在输入框：{message}',
      'chat.syncWarning': '同步异常：{message}',
      'settings.title': '应用设置',
      'settings.setupTitle': '连接 WPS 协作群聊',
      'settings.setupDesc': '填写 WPS 365 应用信息后，通过官方 WebSocket 事件订阅接收应用所在群的消息，并可在右侧直接发消息。',
      'settings.appId': '应用 APPID',
      'settings.appSecret': '应用 APPKEY',
      'settings.secretKeep': '已保存，留空保持不变',
      'settings.secretEmpty': '应用 APPKEY',
      'settings.domain': '开放平台域名',
      'settings.domainHint': '只填域名即可（可带端口或 http/https 协议）。API 地址为 https://<域名>，事件长连接为 ws://<域名>/v7/event/ws；填 https:// 时长连接改用 wss://。此项没有内置默认值。',
      'settings.domainPlaceholder': '域名或 host:port',
      'settings.pollSec': '会话列表与后台缓存刷新间隔（秒）',
      'settings.lookbackHours': '首次打开加载历史（小时）',
      'settings.save': '保存',
      'settings.saveHint': '保存并连接',
      'settings.saving': '保存中…',
      'settings.cancel': '返回',
      'settings.cancelHint': '返回会话',
      'settings.statusTitle': '连接状态',
      'settings.status': '状态',
      'settings.connected': '长连接已连接',
      'settings.disconnected': '长连接未连接',
      'settings.events': '已接收事件',
      'settings.lastEvent': '最近事件',
      'settings.lastError': '最近错误',
      'settings.chats': '会话数量',
      'settings.lastRefresh': '最近会话刷新',
      'settings.db': '本地数据库',
      'settings.cache': '本地缓存',
      'settings.cacheValue': '{messages} 条消息 · {chats} 个会话',
      'settings.mediaDir': '图片目录',
      'settings.mediaCache': '图片缓存',
      'settings.mediaCacheValue': '{done}/{total} 已下载',
      'settings.none': '无',
      'settings.never': '从未',
      'settings.reconnect': '重新连接',
      'settings.refreshChats': '刷新',
      'settings.refreshChatsHint': '刷新会话',
      'settings.reqTitle': '开放平台需要准备',
      'settings.req1': '应用已开通事件订阅并选择「长连接」方式；',
      'settings.req2': '订阅消息事件 kso.app_chat_all_message（群里所有消息）或 kso.app_chat.message（@机器人消息）；',
      'settings.req3': '申请收发消息权限 kso.chat_message.readwrite；',
      'settings.req4': '把应用机器人拉进要查看的群。',
      'settings.secretHint': 'APPKEY 用于换取 access_token、请求签名和事件解密，只保存在本机 DSH 配置中。',
      'settings.saveError': '保存失败：{message}',
      'settings.saved': '已保存并开始连接。',
      'settings.cacheEnabled': '缓存',
      'settings.cacheEnabledFull': '本地持久化缓存',
      'settings.cacheEnabledHint': '关闭后不把消息、名称和图片写入本地磁盘，并会立即清除已有本地缓存（仅保留当前进程内存）。',
      'settings.cacheDisableConfirm': '关闭本地缓存会立即清除已保存的本地消息、图片和缓存数据，确定继续？',
      'settings.clearCache': '清除',
      'settings.clearCacheHint': '清除本地缓存',
      'settings.clearing': '清除中…',
      'settings.clearCacheConfirm': '将删除本地 SQLite 中的聊天缓存和已下载图片（不影响应用配置），确定清除？',
      'settings.cleared': '本地缓存已清除。',
      'settings.cacheDisabled': '已关闭（仅内存）',
      'stats.open': '统计',
      'stats.title': '群聊统计',
      'stats.subtitle': '按时间、人、群总结本地缓存的群聊',
      'stats.back': '返回',
      'stats.backHint': '返回会话',
      'stats.refresh': '刷新',
      'stats.loading': '正在统计…',
      'stats.loadError': '统计失败：{message}',
      'stats.retry': '重试',
      'stats.period.today': '今天',
      'stats.period.todayHint': '今天',
      'stats.period.week': '本周',
      'stats.period.weekHint': '本周',
      'stats.period.month': '本月',
      'stats.period.monthHint': '本月',
      'stats.period.all': '全部',
      'stats.period.allHint': '全部',
      'stats.filterGroup': '群聊',
      'stats.filterPerson': '成员',
      'stats.allGroups': '全部',
      'stats.allGroupsHint': '全部群聊',
      'stats.allPeople': '全部',
      'stats.allPeopleHint': '全部成员',
      'stats.metric.messages': '消息',
      'stats.metric.people': '人数',
      'stats.metric.groups': '群数',
      'stats.overview.messages': '消息总数',
      'stats.overview.people': '活跃成员',
      'stats.overview.groups': '活跃群聊',
      'stats.overview.days': '活跃天数',
      'stats.overview.humanBot': '成员 {human} · 机器人 {bot}',
      'stats.overview.hours': '共 {hours} 个时段',
      'stats.overview.peak': '高峰 {label}',
      'stats.overview.topPerson': '最多：{name} {count} 条',
      'stats.overview.topGroup': '最活跃：{name} {count} 条',
      'stats.chart.title': '消息趋势',
      'stats.chart.titleToday': '今日按时段',
      'stats.chart.empty': '所选范围暂无消息',
      'stats.chart.total': '合计 {value}',
      'stats.chart.tip': '{label} · {messages} 条消息 · {people} 人 · {groups} 个群',
      'stats.summary.button': '总结',
      'stats.summary.working': '总结中…',
      'stats.summary.hint': '按当前群聊、成员或时间筛选（群×时间 / 人×时间），在 DSH 会话中生成总结',
      'stats.summary.failed': '无法生成总结：{message}',
      'stats.summary.opened': '已打开总结会话',
      'stats.people.title': '活跃成员',
      'stats.people.empty': '暂无成员发言',
      'stats.people.meta': '{count} 条 · {groups} 个群 · {share}%',
      'stats.groups.title': '活跃群聊',
      'stats.groups.empty': '暂无群消息',
      'stats.groups.meta': '{count} 条 · {people} 人 · 机器人 {bot} 条',
      'stats.note': '统计基于本地缓存的消息；可以在聊天页刷新，或等待后台同步更新。',
      'stats.updated': '更新于 {time}',
      'stats.cache.title': '本地缓存',
      'stats.cache.total': '缓存大小',
      'stats.cache.breakdown': '数据库 {db} · 图片 {media}（{files} 个文件）',
      'stats.cache.db': '数据库',
      'stats.cache.media': '图片目录',
      'stats.cache.off': '已关闭（仅内存）',
      'stats.cache.clear': '清除',
      'stats.cache.clearHint': '清除缓存',
      'stats.cache.clearing': '清除中…',
      'stats.cache.confirm': '将删除本地 SQLite 缓存和已下载图片（不影响应用配置），确定清除？',
      'stats.cache.cleared': '本地缓存已清除。',
      'stats.cache.failed': '清除缓存失败：{message}',
    }

    const EN = {
      'panel.title': 'Xiezuo',
      'panel.subtitle': 'WPS Xiezuo',
      'panel.back': 'Back',
      'panel.settings': 'App settings',
      'panel.refresh': 'Refresh',
      'panel.loading': 'Loading chats…',
      'panel.loadError': 'Failed to load: {message}',
      'panel.retry': 'Retry',
      'panel.connectionLost': 'Lost the connection to DSH, retrying…',
      'panel.actionFailed': 'Action failed: {message}',
      'status.unconfigured': 'Not configured',
      'status.connecting': 'Connecting',
      'status.online': 'Connected',
      'status.error': 'Connection failed',
      'list.title': 'Chats',
      'list.collapse': 'Collapse list',
      'list.expand': 'Expand list',
      'list.searchPlaceholder': 'Search chats',
      'list.empty': 'No chats yet',
      'list.emptyHint': 'Chats appear here once the app belongs to one. You can also refresh.',
      'list.loading': 'Loading chats…',
      'list.failed': 'Could not load chats',
      'list.failedHint': 'Check the app credentials and open-platform permissions, then press refresh.',
      'list.noMessage': 'No messages yet',
      'list.noMatch': 'No matching chats',
      'chat.empty': 'Choose a chat to start',
      'chat.emptyHint': 'Chats are sorted by latest activity. Choose one to read its messages and reply.',
      'chat.group': 'Group',
      'chat.direct': 'Direct',
      'chat.loading': 'Loading messages…',
      'chat.noMessages': 'No messages yet',
      'chat.composerPlaceholder': 'Type a message, Enter to send…',
      'chat.send': 'Send',
      'chat.sending': 'Sending…',
      'chat.hint': 'Enter to send · Shift+Enter for a new line',
      'chat.today': 'Today',
      'chat.yesterday': 'Yesterday',
      'chat.self': 'Me',
      'chat.bot': 'Bot',
      'chat.member': 'Member',
      'chat.image': 'Image',
      'chat.backToList': 'Chats',
      'chat.summary': 'Summary',
      'chat.summarizing': 'Summarizing…',
      'chat.summaryMenu': 'Choose summary range',
      'chat.summaryPeriod.today': 'Today',
      'chat.summaryPeriod.todayHint': 'Today',
      'chat.summaryPeriod.week': 'Week',
      'chat.summaryPeriod.weekHint': 'Week',
      'chat.summaryPeriod.month': 'Month',
      'chat.summaryPeriod.monthHint': 'This month',
      'chat.summaryPeriod.all': 'All',
      'chat.summaryPeriod.allHint': 'All',
      'chat.summaryHint': 'Summarize today, one week, this month, or all cached messages in a dedicated session for this group',
      'chat.summaryFailed': 'Summary failed: {message}',
      'chat.analysisTab': 'Insights',
      'chat.chatTab': 'Chat',
      'chat.analysisTabs': 'Conversation tabs',
      'chat.analyzeMessage': 'Message insights',
      'chat.analysisTitle': 'Insights',
      'chat.analysisLoading': 'Opening insights session…',
      'chat.analysisUnavailable': 'Embedded DSH conversation is unavailable',
      'chat.analysisFailed': 'Could not open insights session: {message}',
      'chat.analysisQuoteLabel': 'Chat message',
      'chat.todoTitle': '{sender}: {text}',
      'chat.todoTitleFallback': 'Message from {chat}',
      'chat.todoEmptyMessage': '[Empty message]',
      'chat.todoAdded': 'Added to Tasks',
      'chat.todoAddedMany': 'Added {count} tasks',
      'chat.todoFailed': 'Could not add task: {message}',
      'chat.todoNoteChat': 'Chat: {name}',
      'chat.todoNoteSender': 'Sender: {name}',
      'chat.todoNoteTime': 'Time: {time}',
      'chat.todoNoteMessage': 'Message: {text}',
      'chat.todoNoteQuote': 'Quote: {text}',
      'chat.todoNoteImages': 'Images: {names}',
      'chat.todoBotSender': '{name} (bot)',
      'menu.chat': 'Chat actions',
      'menu.message': 'Message actions',
      'menu.analyzeGroup': 'Insights',
      'menu.summarize': 'Summarize',
      'menu.summarizeToday': 'Today',
      'menu.summarizeWeek': 'Week',
      'menu.summarizeMonth': 'Month',
      'menu.summarizeMonthHint': 'This month',
      'menu.summarizeAll': 'All',
      'menu.statistics': 'Statistics',
      'menu.refreshChat': 'Refresh',
      'menu.copyName': 'Copy',
      'menu.analyzeMessage': 'Insights',
      'menu.addTodo': 'Tasks',
      'menu.addTodoHint': 'Add to Tasks',
      'menu.copyMessage': 'Copy',
      'menu.previewImage': 'Preview',
      'menu.copied': 'Copied',
      'menu.copyFailed': 'Copy failed',
      'menu.quote': 'Quote',
      'menu.select': 'Select',
      'menu.deselect': 'Deselect',
      'menu.selectAll': 'All',
      'menu.cancelSelection': 'Cancel',
      'chat.selectionCount': '{count} selected',
      'chat.selectMessage': 'Select message',
      'chat.deselectMessage': 'Deselect message',
      'chat.analysisQuoteMessages': '{count} messages',
      'chat.jumpLatest': 'Jump to latest',
      'chat.imagePreview': 'Image preview',
      'chat.previewImage': 'Preview image',
      'chat.downloadImage': 'Download image',
      'chat.openInBrowser': 'Open in browser',
      'chat.closePreview': 'Close preview',
      'chat.pending': 'Sending…',
      'chat.quote': 'Quote',
      'chat.searchPlaceholder': 'Search chat history',
      'chat.searchNoMatch': 'No matches',
      'chat.searchPrev': 'Previous match',
      'chat.searchNext': 'Next match',
      'chat.searchClear': 'Clear search',
      'chat.minimap': 'Quick scroll through messages',
      'chat.errorPrefix': 'Send failed: {message}',
      'chat.partialSent': 'The first {sent} message(s) were sent; the rest is back in the composer: {message}',
      'chat.syncWarning': 'Sync warning: {message}',
      'settings.title': 'App settings',
      'settings.setupTitle': 'Connect a WPS Xiezuo chat',
      'settings.setupDesc': 'Enter the WPS 365 app credentials. The panel receives messages of the groups the app belongs to over the official WebSocket event subscription, and can send messages back.',
      'settings.appId': 'App ID',
      'settings.appSecret': 'App secret',
      'settings.secretKeep': 'Saved — leave empty to keep',
      'settings.secretEmpty': 'App secret',
      'settings.domain': 'Open platform domain',
      'settings.domainHint': 'Enter just the domain (a port or an http/https scheme is allowed). The API address is https://<domain> and the event WebSocket is ws://<domain>/v7/event/ws; with https:// the WebSocket uses wss://. This field has no built-in default.',
      'settings.domainPlaceholder': 'Domain or host:port',
      'settings.pollSec': 'Chat list and background cache refresh interval (seconds)',
      'settings.lookbackHours': 'History loaded on first open (hours)',
      'settings.save': 'Save',
      'settings.saveHint': 'Save and connect',
      'settings.saving': 'Saving…',
      'settings.cancel': 'Back',
      'settings.cancelHint': 'Back to chats',
      'settings.statusTitle': 'Connection',
      'settings.status': 'Status',
      'settings.connected': 'WebSocket connected',
      'settings.disconnected': 'WebSocket disconnected',
      'settings.events': 'Events received',
      'settings.lastEvent': 'Last event',
      'settings.lastError': 'Last error',
      'settings.chats': 'Chats',
      'settings.lastRefresh': 'Last chat refresh',
      'settings.db': 'Local database',
      'settings.cache': 'Local cache',
      'settings.cacheValue': '{messages} messages · {chats} chats',
      'settings.mediaDir': 'Image directory',
      'settings.mediaCache': 'Image cache',
      'settings.mediaCacheValue': '{done}/{total} downloaded',
      'settings.none': 'None',
      'settings.never': 'Never',
      'settings.reconnect': 'Reconnect',
      'settings.refreshChats': 'Refresh',
      'settings.refreshChatsHint': 'Refresh chats',
      'settings.reqTitle': 'What the open platform app needs',
      'settings.req1': 'Event subscription enabled with the long-connection (WebSocket) transport;',
      'settings.req2': 'Message event subscribed: kso.app_chat_all_message (all group messages) or kso.app_chat.message (bot mentions);',
      'settings.req3': 'Message permission kso.chat_message.readwrite granted;',
      'settings.req4': 'The app bot added to the groups you want to follow.',
      'settings.secretHint': 'The app secret signs requests and decrypts events; it stays in this machine\'s DSH configuration.',
      'settings.saveError': 'Save failed: {message}',
      'settings.saved': 'Saved and connecting.',
      'settings.cacheEnabled': 'Cache',
      'settings.cacheEnabledFull': 'Persist local cache',
      'settings.cacheEnabledHint': 'When off, messages, names and images are not written to disk and existing local cache is cleared immediately; data stays in process memory only.',
      'settings.cacheDisableConfirm': 'Turning off the local cache immediately deletes saved local messages, images and cached data. Continue?',
      'settings.clearCache': 'Clear',
      'settings.clearCacheHint': 'Clear local cache',
      'settings.clearing': 'Clearing…',
      'settings.clearCacheConfirm': 'This deletes cached chats/messages in SQLite and downloaded images (app settings are untouched). Clear?',
      'settings.cleared': 'Local cache cleared.',
      'settings.cacheDisabled': 'Off (memory only)',
      'stats.open': 'Statistics',
      'stats.title': 'Chat statistics',
      'stats.subtitle': 'Summarize cached chats by time, person and group',
      'stats.back': 'Back',
      'stats.backHint': 'Back to chats',
      'stats.refresh': 'Refresh',
      'stats.loading': 'Calculating…',
      'stats.loadError': 'Statistics failed: {message}',
      'stats.retry': 'Retry',
      'stats.period.today': 'Today',
      'stats.period.todayHint': 'Today',
      'stats.period.week': 'Week',
      'stats.period.weekHint': 'This week',
      'stats.period.month': 'Month',
      'stats.period.monthHint': 'This month',
      'stats.period.all': 'All',
      'stats.period.allHint': 'All',
      'stats.filterGroup': 'Group',
      'stats.filterPerson': 'Person',
      'stats.allGroups': 'All',
      'stats.allGroupsHint': 'All groups',
      'stats.allPeople': 'All',
      'stats.allPeopleHint': 'All people',
      'stats.metric.messages': 'Messages',
      'stats.metric.people': 'People',
      'stats.metric.groups': 'Groups',
      'stats.overview.messages': 'Messages',
      'stats.overview.people': 'Active people',
      'stats.overview.groups': 'Active groups',
      'stats.overview.days': 'Active days',
      'stats.overview.humanBot': 'People {human} · Bots {bot}',
      'stats.overview.hours': '{hours} active hours',
      'stats.overview.peak': 'Peak {label}',
      'stats.overview.topPerson': 'Top: {name} {count}',
      'stats.overview.topGroup': 'Top: {name} {count}',
      'stats.chart.title': 'Message trend',
      'stats.chart.titleToday': 'Today by hour',
      'stats.chart.empty': 'No messages in this range',
      'stats.chart.total': 'Total {value}',
      'stats.chart.tip': '{label} · {messages} messages · {people} people · {groups} groups',
      'stats.summary.button': 'Summary',
      'stats.summary.working': 'Summarizing…',
      'stats.summary.hint': 'Summarize the current group, person or period filters (group × time / person × time) in a DSH session',
      'stats.summary.failed': 'Could not generate summary: {message}',
      'stats.summary.opened': 'Opened the summary session',
      'stats.people.title': 'Active people',
      'stats.people.empty': 'No people messages yet',
      'stats.people.meta': '{count} messages · {groups} groups · {share}%',
      'stats.groups.title': 'Active groups',
      'stats.groups.empty': 'No group messages yet',
      'stats.groups.meta': '{count} messages · {people} people · bots {bot}',
      'stats.note': 'Statistics use locally cached messages; refresh from the chats page or wait for background sync.',
      'stats.updated': 'Updated {time}',
      'stats.cache.title': 'Local cache',
      'stats.cache.total': 'Cache size',
      'stats.cache.breakdown': 'Database {db} · images {media} ({files} files)',
      'stats.cache.db': 'Database',
      'stats.cache.media': 'Image directory',
      'stats.cache.off': 'Off (memory only)',
      'stats.cache.clear': 'Clear',
      'stats.cache.clearHint': 'Clear cache',
      'stats.cache.clearing': 'Clearing…',
      'stats.cache.confirm': 'Deletes the local SQLite cache and downloaded images (app settings are untouched). Clear?',
      'stats.cache.cleared': 'Local cache cleared.',
      'stats.cache.failed': 'Could not clear cache: {message}',
    }

    const CSS = `
.dxz-root{display:flex;flex-direction:column;flex:1;height:100%;min-height:0;min-width:0;width:100%;overflow:hidden;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px}
.dxz-root button,.dxz-root a,.dxz-root [role=button]{touch-action:manipulation}
.dxz-top{display:flex;align-items:center;flex-wrap:wrap;gap:12px;row-gap:6px;padding:8px 16px;border-bottom:.5px solid var(--dsw-alias-border-l3);flex:0 0 auto;min-height:52px;box-sizing:border-box}
.dxz-title{font-size:16px;font-weight:500;margin:0;line-height:24px}
.dxz-heading{display:flex;flex-direction:column;gap:0;min-width:0}
.dxz-sub{font-size:11px;line-height:12px;color:var(--dsw-alias-label-secondary)}
.dxz-spacer{flex:1}
.dxz-pill{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;font-size:11px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);white-space:nowrap}
.dxz-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-tertiary)}
.dxz-dot[data-state=online]{background:var(--dsw-alias-state-success-primary)}
.dxz-dot[data-state=connecting]{background:var(--dsw-alias-state-warn-primary)}
.dxz-dot[data-state=error]{background:var(--dsw-alias-state-error-primary)}
.dxz-icon-btn{background:transparent;border:none;color:var(--dsw-alias-label-secondary);width:30px;height:30px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
.dxz-icon-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dxz-icon-btn:disabled{opacity:.45;cursor:default}
.dxz-icon-btn:focus-visible{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dxz-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border-radius:9px;font-size:12px;cursor:pointer;box-sizing:border-box;white-space:nowrap}
.dxz-btn:disabled{opacity:.5;cursor:not-allowed}
.dxz-btn-primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);border:none}
.dxz-btn-primary:hover{background:var(--dsw-alias-button-primary-hover)}
.dxz-btn-ghost{background:transparent;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary)}
.dxz-btn-ghost:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dxz-btn-sm{height:28px;padding:0 10px;font-size:12px}
.dxz-main{flex:1;min-height:0;display:flex;overflow:hidden}
.dxz-list{width:280px;min-width:200px;max-width:38%;border-right:1px solid var(--dsw-alias-border-l1);display:flex;flex-direction:column;min-height:0;background:var(--dsw-alias-bg-layer-1)}
.dxz-list-head{padding:10px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);display:flex;flex-direction:column;gap:8px;flex:0 0 auto}
.dxz-list-search{display:flex;align-items:center;gap:6px;min-width:0;color:var(--dsw-alias-label-secondary)}
.dxz-list-search .dxz-input{flex:1;min-width:0;width:auto}
.dxz-list-collapse{flex:0 0 auto}
.dxz-list-rail{display:none}
@media (min-width:761px){
.dxz-main[data-list-collapsed=true] .dxz-list{width:44px;min-width:44px;max-width:none;align-items:center;padding:10px 0;box-sizing:border-box}
.dxz-main[data-list-collapsed=true] .dxz-list-head,.dxz-main[data-list-collapsed=true] .dxz-chats{display:none}
.dxz-main[data-list-collapsed=true] .dxz-list-rail{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:0 0 auto}
.dxz-main[data-list-collapsed=true] .dxz-list-rail:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dxz-main[data-list-collapsed=true] .dxz-list-rail svg{transform:rotate(180deg)}
}
.dxz-input{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:7px 10px;font-size:12px;line-height:1.4;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:inherit;outline:none}
.dxz-input:focus{border-color:var(--dsw-alias-brand-primary)}
.dxz-chats{flex:1;min-height:0;overflow-y:auto;padding:6px;display:flex;flex-direction:column;gap:2px}
.dxz-chat{display:flex;gap:9px;align-items:flex-start;padding:8px 9px;border-radius:10px;cursor:pointer;border:none;background:transparent;width:100%;box-sizing:border-box;text-align:left;color:inherit;font-family:inherit}
.dxz-chat:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dxz-chat[data-active=true]{background:var(--dsw-alias-interactive-bg-hover)}
.dxz-avatar{flex:0 0 auto;width:30px;height:30px;border-radius:9px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;overflow:hidden}
.dxz-chat-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.dxz-chat-row{display:flex;align-items:baseline;gap:8px;min-width:0}
.dxz-chat-name{font-size:13px;font-weight:600;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dxz-chat-time{font-size:11px;color:var(--dsw-alias-label-tertiary);flex:0 0 auto}
.dxz-chat-preview{font-size:12px;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;gap:6px;min-width:0}
.dxz-chat-preview-text{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dxz-badge{min-width:18px;height:18px;border-radius:9px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);font-size:11px;display:inline-flex;align-items:center;justify-content:center;padding:0 5px;box-sizing:border-box;flex:0 0 auto}
.dxz-thread{flex:1;min-width:0;display:flex;flex-direction:column;min-height:0}
.dxz-thread-head{padding:10px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);display:flex;align-items:center;flex-wrap:wrap;row-gap:6px;gap:8px;flex:0 0 auto;min-height:36px}
.dxz-thread-name{font-size:14px;font-weight:600;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dxz-thread-type{font-size:11px;color:var(--dsw-alias-label-tertiary);flex:0 0 auto}
.dxz-mobile-back{display:none;align-items:center;justify-content:center;width:32px;height:32px;padding:0;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:0 0 auto}
.dxz-mobile-back:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dxz-mobile-back:focus-visible{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dxz-thread-tabs{display:flex;align-items:center;gap:4px;padding:6px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:0 0 auto;background:var(--dsw-alias-bg-layer-1)}
.dxz-thread-tab{border:none;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;font-family:inherit;padding:5px 11px;border-radius:8px;cursor:pointer}
.dxz-thread-tab:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dxz-thread-tab[data-active=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);font-weight:600}
.dxz-chat-pane{flex:1;min-height:0;display:flex;flex-direction:column}
.dxz-analysis-pane{flex:1;min-height:0;display:flex;flex-direction:column}
.dxz-analysis-head{display:flex;align-items:center;gap:8px;padding:10px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:0 0 auto;min-height:36px}
.dxz-analysis-title{font-size:13px;font-weight:600;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.dxz-analysis-session{flex:1;min-height:0;display:flex;flex-direction:column}
.dxz-analysis-native{display:flex;flex:1;width:100%;min-width:0;min-height:0}
.dxz-analysis-native>*{flex:1;min-width:0;min-height:0}
.dxz-analysis-placeholder{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:12px}
.dxz-selection-bar{display:flex;align-items:center;gap:6px;padding:6px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);flex:0 0 auto}
.dxz-selection-count{font-size:12px;color:var(--dsw-alias-label-secondary)}
.dxz-msg-check{flex:0 0 auto;width:22px;height:22px;padding:0;border-radius:50%;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary-foreground);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;align-self:center}
.dxz-msg-check[data-selected=true]{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.dxz-msg-check:focus-visible{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dxz-msg[data-selected=true] .dxz-bubble{box-shadow:0 0 0 1.5px var(--dsw-alias-brand-primary)}
.dxz-warn{flex:0 0 auto;padding:6px 16px;font-size:11px;color:var(--dsw-alias-state-warn-primary);border-bottom:1px solid var(--dsw-alias-border-l1);overflow-wrap:anywhere}
.dxz-messages-wrap{flex:1;min-height:0;min-width:0;position:relative;display:flex;overflow:hidden}
.dxz-messages{flex:1;min-height:0;min-width:0;overflow-y:auto;overflow-x:hidden;padding:14px 34px 14px 18px;display:flex;flex-direction:column;gap:10px;scrollbar-width:none;-ms-overflow-style:none}
.dxz-messages::-webkit-scrollbar{width:0;height:0;display:none}
.dxz-minimap{position:absolute;right:4px;top:10px;bottom:10px;width:14px;border-radius:7px;cursor:pointer;touch-action:none;z-index:2;background:var(--dsw-alias-bg-layer-2);opacity:.85}
.dxz-minimap:hover,.dxz-minimap:focus-visible{opacity:1;outline:1px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dxz-mm-mark{position:absolute;right:3px;width:6px;height:1.5px;border-radius:1px;background:var(--dsw-alias-label-tertiary);opacity:.45;transform:translateY(-50%);pointer-events:none}
.dxz-mm-mark[data-kind=self]{background:var(--dsw-alias-brand-primary);opacity:.8;width:9px}
.dxz-mm-mark[data-kind=bot]{background:var(--dsw-alias-state-warn-primary);opacity:.65}
.dxz-minimap-thumb{position:absolute;left:2px;right:2px;top:0;min-height:24px;border-radius:5px;background:var(--dsw-alias-scrollbar-bg-l2,var(--dsw-alias-border-l2));pointer-events:none}
.dxz-minimap-tip{position:absolute;right:22px;transform:translateY(-50%);max-width:240px;width:max-content;padding:6px 8px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent,0 2px 8px rgba(0,0,0,.15));font-size:11px;line-height:1.45;color:var(--dsw-alias-label-primary);white-space:normal;overflow-wrap:anywhere;pointer-events:none;z-index:3}
.dxz-minimap-tip-time{color:var(--dsw-alias-label-secondary);margin-bottom:2px}
.dxz-jump-latest{position:absolute;right:26px;bottom:12px;z-index:4;width:34px;height:34px;padding:0;border-radius:50%;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:var(--dsw-elevation-prominent,0 2px 10px rgba(0,0,0,.18));font-family:inherit}
.dxz-jump-latest:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dxz-jump-latest:focus-visible{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dxz-search-box{display:flex;align-items:center;gap:2px;height:28px;padding:0 4px 0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);min-width:0;flex:0 1 240px}
.dxz-search-input{flex:1;min-width:40px;width:130px;height:100%;border:none;outline:none;background:transparent;color:var(--dsw-alias-label-primary);font-size:12px;font-family:inherit}
.dxz-search-count{font-size:11px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;padding:0 2px}
.dxz-search-btn{border:none;background:transparent;color:var(--dsw-alias-label-secondary);width:22px;height:22px;padding:0;border-radius:6px;cursor:pointer;font-size:13px;line-height:1;display:inline-flex;align-items:center;justify-content:center}
.dxz-search-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dxz-summary-wrap{position:relative;display:inline-flex;flex:0 0 auto}
.dxz-summary-btn{gap:5px}
.dxz-summary-menu{position:absolute;top:calc(100% + 5px);right:0;z-index:20;min-width:112px;padding:4px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.18));display:flex;flex-direction:column;gap:2px}
.dxz-summary-item{border:none;background:transparent;color:var(--dsw-alias-label-primary);font-size:12px;font-family:inherit;text-align:left;padding:7px 10px;border-radius:7px;cursor:pointer;white-space:nowrap}
.dxz-summary-item:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dxz-summary-item:focus-visible{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:-1px}
mark.dxz-hl{background:var(--dsw-alias-state-warn-tertiary,rgba(255,196,0,.35));color:inherit;border-radius:3px;padding:0 1px}
.dxz-preview-mask{position:fixed;inset:0;z-index:1200;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--dsw-alias-bg-mask-1,rgba(0,0,0,.65))}
.dxz-preview-dialog{display:flex;flex-direction:column;align-items:center;gap:12px;max-width:92vw;max-height:92vh;overflow-y:auto;overscroll-behavior:contain;box-sizing:border-box}
.dxz-preview-img{display:block;max-width:90vw;max-height:82vh;border-radius:10px;object-fit:contain;background:var(--dsw-alias-bg-layer-1);box-shadow:var(--dsw-elevation-prominent,0 6px 24px rgba(0,0,0,.25))}
.dxz-preview-actions{display:flex;gap:8px;align-items:center;justify-content:flex-end;width:100%}
.dxz-preview-btn{width:34px;height:34px;padding:0;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;font-family:inherit}
.dxz-preview-btn:hover{background:var(--dsw-alias-bg-layer-2)}
.dxz-preview-btn:focus-visible{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dxz-msg[data-search-current=true] .dxz-bubble{box-shadow:0 0 0 1.5px var(--dsw-alias-brand-primary)}
.dxz-day{align-self:center;font-size:11px;color:var(--dsw-alias-label-tertiary);padding:2px 8px}
.dxz-msg{display:flex;gap:8px;max-width:86%;min-width:0;align-items:flex-start}
.dxz-msg[data-self=true]{align-self:flex-end;flex-direction:row-reverse}
.dxz-msg-body{display:flex;flex-direction:column;gap:3px;min-width:0;max-width:100%;align-items:flex-start}
.dxz-msg[data-self=true] .dxz-msg-body{align-items:flex-end}
.dxz-meta{font-size:11px;color:var(--dsw-alias-label-tertiary);display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dxz-bubble{font-size:13px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;padding:8px 11px;border-radius:12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);max-width:100%;min-width:0;box-sizing:border-box}
.dxz-msg[data-self=true] .dxz-bubble{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
.dxz-quote{font-size:12px;line-height:1.5;opacity:.82;padding-left:7px;border-left:2px solid currentColor;margin-bottom:5px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:4.8em;overflow:hidden}
.dxz-quote-label{font-weight:600;margin-right:4px}
.dxz-media{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:5px;max-width:100%;min-width:0}
.dxz-media-open{display:block;line-height:0;padding:0;border:none;background:transparent;border-radius:8px;cursor:zoom-in;overflow:hidden;max-width:100%}
.dxz-media-open:focus-visible{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dxz-media img{display:block;max-width:min(240px,100%);height:auto;max-height:240px;border-radius:8px;object-fit:cover;background:var(--dsw-alias-bg-layer-1)}
.dxz-markdown{display:flex;flex-direction:column;gap:4px;white-space:normal;min-width:0;max-width:100%}
.dxz-md-p{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55}
.dxz-md-heading{font-weight:600;line-height:1.45;overflow-wrap:anywhere}
.dxz-md-h1{font-size:15px}
.dxz-md-h2{font-size:14px}
.dxz-md-h3,.dxz-md-h4,.dxz-md-h5,.dxz-md-h6{font-size:13px}
.dxz-md-code{font-family:var(--dsh-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:12px;background:var(--dsw-alias-bg-layer-1);padding:1px 4px;border-radius:4px;overflow-wrap:anywhere;word-break:break-word}
.dxz-md-pre{margin:0;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-1);font-size:12px;line-height:1.5;overflow-x:auto;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;font-family:var(--dsh-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);max-width:100%;min-width:0;box-sizing:border-box}
.dxz-md-pre code{font-family:inherit;background:transparent;padding:0}
.dxz-md-table-wrap{overflow-x:auto;max-width:100%;min-width:0}
.dxz-md-table{border-collapse:collapse;font-size:12px;line-height:1.45;width:100%;max-width:100%;table-layout:auto}
.dxz-md-table th,.dxz-md-table td{border:1px solid var(--dsw-alias-border-l1);padding:4px 7px;text-align:left;vertical-align:top;white-space:normal;overflow-wrap:anywhere;word-break:break-word}
.dxz-md-table th{background:var(--dsw-alias-bg-layer-1);font-weight:600}
.dxz-md-blockquote{margin:0;padding-left:8px;border-left:2px solid var(--dsw-alias-border-l2);white-space:pre-wrap;overflow-wrap:anywhere;opacity:.9}
.dxz-md-list{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:2px;line-height:1.5}
.dxz-md-list li{overflow-wrap:anywhere}
.dxz-md-del{text-decoration:line-through;opacity:.75}
.dxz-md-hr{border:none;border-top:1px solid var(--dsw-alias-border-l1);margin:2px 0;align-self:stretch}
.dxz-md-link{color:inherit;text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}
.dxz-md-link-ref{opacity:.85}
.dxz-composer{flex:0 0 auto;min-width:0;border-top:1px solid var(--dsw-alias-border-l1);padding:10px 14px 12px;display:flex;flex-direction:column;gap:5px;background:var(--dsw-alias-bg-base)}
.dxz-composer-row{display:flex;gap:8px;align-items:flex-end;min-width:0}
.dxz-textarea{flex:1;min-width:0;resize:none;min-height:36px;max-height:160px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:8px 11px;font-size:13px;line-height:1.45;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-family:inherit;outline:none}
.dxz-textarea:focus{border-color:var(--dsw-alias-brand-primary)}
.dxz-composer-hint{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.dxz-error{font-size:12px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
.dxz-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;padding:24px;color:var(--dsw-alias-label-secondary);min-height:0}
.dxz-empty-title{font-size:13px;color:var(--dsw-alias-label-primary)}
.dxz-empty-text{font-size:12px;max-width:340px;line-height:1.6}
.dxz-settings{flex:1;min-height:0;overflow-y:auto;padding:22px 26px 48px}
.dxz-settings-inner{max-width:720px;margin:0 auto;display:flex;flex-direction:column;gap:14px}
.dxz-settings-head{display:flex;align-items:center;gap:8px}
.dxz-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:14px;padding:16px 18px;display:flex;flex-direction:column;gap:10px}
.dxz-card-title{font-size:13px;font-weight:600;margin:0}
.dxz-field{display:flex;flex-direction:column;gap:4px}
.dxz-label{font-size:12px;color:var(--dsw-alias-label-secondary)}
.dxz-grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.dxz-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.dxz-check-row{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-primary);cursor:pointer;user-select:none}
.dxz-check-row input{width:14px;height:14px;margin:0;accent-color:var(--dsw-alias-brand-primary)}
.dxz-note{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.65;margin:0;padding-left:18px}
.dxz-kv{display:grid;grid-template-columns:130px minmax(0,1fr);gap:6px 10px;font-size:12px;margin:0}
.dxz-kv dt{color:var(--dsw-alias-label-secondary)}
.dxz-kv dd{margin:0;overflow-wrap:anywhere}
.dxz-hint{font-size:11px;color:var(--dsw-alias-label-tertiary);line-height:1.55;margin:0}
.dxz-st-scroll{flex:1;min-height:0;overflow-y:auto;padding:18px 22px 40px}
.dxz-st-inner{max-width:1040px;margin:0 auto;display:flex;flex-direction:column;gap:14px}
.dxz-st-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.dxz-st-tabs{display:inline-flex;gap:2px;padding:2px;border-radius:10px;background:var(--dsw-alias-bg-layer-2)}
.dxz-st-tab{border:none;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;padding:5px 11px;border-radius:8px;cursor:pointer;font-family:inherit}
.dxz-st-tab[data-active=true]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.dxz-st-filters{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-left:auto}
.dxz-st-field{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dxz-st-select{height:28px;width:auto;min-width:120px;max-width:200px;padding:0 8px;border-radius:8px;font-size:12px}
.dxz-st-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.dxz-st-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:6px;min-width:0}
.dxz-st-card-label{font-size:11px;color:var(--dsw-alias-label-secondary)}
.dxz-st-card-value{font-size:20px;font-weight:600;line-height:1.2;font-variant-numeric:tabular-nums}
.dxz-st-card-sub{font-size:11px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}
.dxz-st-section{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:10px;min-width:0}
.dxz-st-section-head{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;flex-wrap:wrap}
.dxz-st-muted{font-size:11px;color:var(--dsw-alias-label-tertiary);font-weight:400}
.dxz-st-spacer{flex:1}
.dxz-st-metrics{display:flex;gap:2px;padding:2px;border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.dxz-st-metric{border:none;background:transparent;color:var(--dsw-alias-label-secondary);font-size:11px;padding:4px 9px;border-radius:6px;cursor:pointer;font-family:inherit}
.dxz-st-metric[data-active=true]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.dxz-st-chart-body{display:flex;gap:8px;align-items:stretch;min-height:160px}
.dxz-st-chart-scale{display:flex;flex-direction:column;justify-content:space-between;padding:0 0 20px;font-size:10px;color:var(--dsw-alias-label-tertiary);text-align:right;min-width:38px;font-variant-numeric:tabular-nums}
.dxz-st-chart-cols{flex:1;display:grid;align-items:end;gap:2px;min-width:0;overflow-x:auto}
.dxz-st-col{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px;min-width:0;height:100%;position:relative}
.dxz-st-barwrap{flex:1;display:flex;align-items:flex-end;width:100%;min-height:0}
.dxz-st-bar{width:100%;max-width:22px;margin:0 auto;border-radius:4px 4px 0 0;background:var(--dsw-alias-brand-primary);opacity:.85}
.dxz-st-label{font-size:10px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.dxz-st-empty{padding:26px 12px;text-align:center;font-size:12px;color:var(--dsw-alias-label-tertiary)}
.dxz-st-lists{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}
.dxz-st-rows{display:flex;flex-direction:column;gap:2px;max-height:320px;overflow-y:auto}
.dxz-st-row{display:flex;flex-direction:column;gap:4px;border:none;background:transparent;color:inherit;padding:7px 8px;border-radius:8px;cursor:pointer;text-align:left;font-family:inherit;width:100%}
.dxz-st-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dxz-st-row[data-active=true]{background:var(--dsw-alias-interactive-bg-hover)}
.dxz-st-row-top{display:flex;align-items:baseline;gap:8px;min-width:0}
.dxz-st-row-name{flex:1;min-width:0;font-size:12px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dxz-st-row-val{font-size:11px;color:var(--dsw-alias-label-tertiary);flex:0 0 auto;white-space:nowrap}
.dxz-st-row-bar{height:3px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.dxz-st-row-bar i{display:block;height:100%;border-radius:2px;background:var(--dsw-alias-brand-primary);opacity:.8}
.dxz-st-kv{display:grid;grid-template-columns:90px minmax(0,1fr);gap:5px 10px;font-size:12px;align-items:baseline}
.dxz-st-kv-label{color:var(--dsw-alias-label-secondary)}
.dxz-st-path{font-family:var(--dsh-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:11px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere;white-space:normal}
.dxz-st-note{font-size:11px;color:var(--dsw-alias-label-tertiary);line-height:1.5}
.dxz-st-copy{border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);font-size:11px;height:26px;padding:0 9px;border-radius:7px;cursor:pointer;font-family:inherit}
.dxz-st-copy:hover{background:var(--dsw-alias-interactive-bg-hover)}
@media (max-width:1024px){
.dxz-top{padding:8px 12px;padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right));gap:8px;row-gap:6px}
.dxz-sub{display:none}
.dxz-icon-btn{width:40px;height:40px}
.dxz-btn{height:40px;padding:0 12px;font-size:13px}
.dxz-btn-sm{height:40px;padding:0 10px}
.dxz-pill{padding:4px 9px}
.dxz-main[data-mobile-view=list] .dxz-thread{display:none}
.dxz-main[data-mobile-view=thread] .dxz-list{display:none}
.dxz-list{width:100%;min-width:0;max-width:none;border-right:none}
.dxz-list-head{padding:10px 12px;padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right))}
.dxz-list-collapse,.dxz-list-rail{display:none}
.dxz-chats{padding:6px;padding-left:max(6px,env(safe-area-inset-left,0px));padding-right:max(6px,env(safe-area-inset-right,0px));padding-bottom:calc(6px + env(safe-area-inset-bottom,0px));-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
.dxz-chat{padding:10px 9px;min-height:48px}
.dxz-avatar{width:36px;height:36px}
.dxz-input{font-size:16px;padding:9px 11px;min-height:40px}
.dxz-thread-head{position:relative;padding:10px 12px;padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right));gap:8px;row-gap:6px}
.dxz-mobile-back{display:inline-flex;width:40px;height:40px}
.dxz-thread-head .dxz-spacer{display:none}
.dxz-thread-head>.dxz-search-toggle{margin-left:auto}
.dxz-thread-name{flex:1 1 auto;min-width:0}
.dxz-search-box{position:absolute;left:max(12px,env(safe-area-inset-left));right:max(12px,env(safe-area-inset-right));top:8px;height:44px;z-index:6;flex:none;max-width:none}
.dxz-search-input{font-size:16px;width:100%}
.dxz-search-btn{width:40px;height:40px;font-size:16px}
.dxz-summary-wrap{margin-left:auto}
.dxz-summary-menu{min-width:132px;max-width:calc(100vw - 24px);max-height:calc(100dvh - 120px);overflow-y:auto;overscroll-behavior:contain;box-sizing:border-box}
.dxz-summary-item{padding:10px 12px;font-size:14px;min-height:44px;display:flex;align-items:center}
.dxz-warn{padding:8px 12px;padding-left:max(12px,env(safe-area-inset-left,0px));padding-right:max(12px,env(safe-area-inset-right,0px))}
.dxz-empty{padding:24px;padding-left:max(24px,env(safe-area-inset-left,0px));padding-right:max(24px,env(safe-area-inset-right,0px));padding-bottom:calc(24px + env(safe-area-inset-bottom,0px))}
.dxz-messages{padding:12px 48px 12px 12px;padding-left:max(12px,env(safe-area-inset-left));padding-right:calc(48px + env(safe-area-inset-right,0px));gap:8px;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
.dxz-minimap{width:40px;right:max(0px,env(safe-area-inset-right,0px));border-radius:0;background:transparent}
.dxz-minimap::before{content:'';position:absolute;right:0;top:0;bottom:0;width:20px;border-radius:7px;background:var(--dsw-alias-bg-layer-2);pointer-events:none}
.dxz-minimap-thumb{left:22px;right:2px}
.dxz-mm-mark{right:6px}
.dxz-minimap-tip{right:26px;max-width:min(240px,60vw)}
.dxz-jump-latest{right:calc(26px + env(safe-area-inset-right,0px));bottom:12px;width:44px;height:44px}
.dxz-msg{max-width:92%;gap:6px}
.dxz-bubble{font-size:13.5px;padding:8px 10px}
.dxz-md-pre,.dxz-md-table-wrap{-webkit-overflow-scrolling:touch}
.dxz-media-open{min-width:40px;min-height:40px;display:inline-flex;align-items:center;justify-content:center}
.dxz-media img{max-width:min(240px,68vw,100%);max-height:220px}
.dxz-composer{padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px));padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right));gap:6px}
.dxz-composer-row{gap:8px}
.dxz-textarea{font-size:16px;min-height:44px;padding:10px 11px}
.dxz-thread-tabs{padding:6px 12px;padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right));gap:6px}
.dxz-thread-tab{padding:8px 12px;font-size:13px;min-height:40px}
.dxz-analysis-head{padding:10px 12px;padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right));min-height:44px}
.dxz-selection-bar{padding:8px 12px;padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right));gap:8px;flex-wrap:wrap}
.dxz-msg-check{width:40px;height:40px}
.dxz-composer-hint{display:none}
.dxz-preview-mask{padding:0;align-items:flex-end}
.dxz-preview-dialog{width:100%;max-width:100vw;max-height:100vh;max-height:100dvh;padding:12px 12px calc(12px + env(safe-area-inset-bottom,0px));padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right));border-radius:16px 16px 0 0;background:var(--dsw-alias-bg-layer-1);box-shadow:var(--dsw-elevation-prominent,0 -8px 24px rgba(0,0,0,.25));box-sizing:border-box;gap:10px}
.dxz-preview-img{max-width:100%;max-height:66vh;max-height:66dvh;border-radius:8px;box-shadow:none}
.dxz-preview-btn{width:44px;height:44px;border-radius:12px}
.dxz-preview-actions{gap:12px;flex-wrap:wrap;justify-content:flex-end}
.dxz-settings{padding:16px 12px calc(32px + env(safe-area-inset-bottom,0px));padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right))}
.dxz-settings-inner{gap:12px}
.dxz-card{padding:14px 12px;border-radius:12px}
.dxz-grid2{grid-template-columns:1fr;gap:10px}
.dxz-actions .dxz-btn{flex:0 1 auto}
.dxz-check-row{min-height:40px;font-size:13px;gap:10px}
.dxz-check-row input{width:20px;height:20px}
.dxz-kv{grid-template-columns:minmax(96px,30%) minmax(0,1fr)}
.dxz-st-scroll{padding:16px 12px calc(32px + env(safe-area-inset-bottom,0px));padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right));-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
.dxz-st-inner{gap:12px}
.dxz-st-toolbar{gap:10px}
.dxz-st-tabs{flex:1 1 100%;display:flex;justify-content:space-between}
.dxz-st-tab{flex:1;padding:9px 6px;font-size:13px;min-height:40px}
.dxz-st-toolbar>.dxz-btn{flex:0 0 auto;margin-left:auto}
.dxz-st-filters{flex:1 1 100%;margin-left:0;flex-direction:column;align-items:stretch;gap:8px}
.dxz-st-field{display:flex;align-items:center;gap:8px;font-size:13px}
.dxz-st-field>span{flex:0 0 52px}
.dxz-st-select{flex:1;min-width:0;max-width:none;height:40px;font-size:16px}
.dxz-st-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.dxz-st-card{padding:12px 14px;border-radius:10px;gap:4px}
.dxz-st-card-value{font-size:18px}
.dxz-st-section{padding:12px;border-radius:10px}
.dxz-st-metrics{width:100%;flex-wrap:wrap}
.dxz-st-metric{min-height:40px;padding:8px 12px;font-size:12px;flex:1}
.dxz-st-chart-body{min-height:140px}
.dxz-st-chart-scale{min-width:30px;padding-bottom:18px}
.dxz-st-label{font-size:10px}
.dxz-st-rows{max-height:260px;-webkit-overflow-scrolling:touch}
.dxz-st-row{padding:10px 8px;min-height:44px}
.dxz-st-copy{height:40px;padding:0 12px;font-size:12px}
.dxz-st-kv{grid-template-columns:1fr;gap:2px 0}
.dxz-st-kv-label{margin-top:6px}
.dxz-st-path{font-size:11px}
}
@media (max-width:900px){.dxz-st-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.dxz-st-lists{grid-template-columns:1fr}}
@media (max-width:420px){
.dxz-top{padding:8px 12px;padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right));gap:6px}
.dxz-top .dxz-pill{font-size:0;gap:0;padding:5px;background:transparent}
.dxz-msg{max-width:96%}
.dxz-avatar{width:30px;height:30px}
}
@media (max-width:340px){
.dxz-st-cards{grid-template-columns:1fr}
}
`

    function IconChat({ size = 16 }) {
      const pixelSize = Number.isFinite(Number(size)) && Number(size) > 0 ? Number(size) : 16
      return h(
        'svg',
        {
          width: pixelSize,
          height: pixelSize,
          viewBox: '0 0 24 24',
          fill: 'none',
          'aria-hidden': 'true',
          style: {
            display: 'block',
            flex: '0 0 auto',
            color: 'var(--dsw-alias-label-primary, currentColor)',
          },
        },
        h('path', {
          d: 'M4 6.5A2.5 2.5 0 0 1 6.5 4h8A2.5 2.5 0 0 1 17 6.5v4A2.5 2.5 0 0 1 14.5 13H9.8l-3.2 2.4a.5.5 0 0 1-.8-.4V13H6.5A2.5 2.5 0 0 1 4 10.5v-4Z',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M13.2 10.6h4.3A2.5 2.5 0 0 1 20 13.1v3a2.5 2.5 0 0 1-2.5 2.5h-1.1v2.1a.5.5 0 0 1-.8.4L12.4 19h-1.6a2.5 2.5 0 0 1-2.5-2.5v-.8',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinejoin: 'round',
        }),
      )
    }

    function IconGear({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('circle', { cx: 12, cy: 12, r: 3.1, stroke: 'currentColor', strokeWidth: 1.7 }),
        h('path', {
          d: 'M19.4 13.5a7.6 7.6 0 0 0 0-3l1.6-1.2-1.7-2.9-1.9.8a7.7 7.7 0 0 0-2.6-1.5L14.4 3.7h-3.4l-.4 2a7.7 7.7 0 0 0-2.6 1.5l-1.9-.8L4.4 9.3 6 10.5a7.6 7.6 0 0 0 0 3l-1.6 1.2 1.7 2.9 1.9-.8a7.7 7.7 0 0 0 2.6 1.5l.4 2h3.4l.4-2a7.7 7.7 0 0 0 2.6-1.5l1.9.8 1.7-2.9-1.6-1.2Z',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinejoin: 'round',
        }),
      )
    }

    function IconRefresh({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 5v4h-4',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function IconSend({ size = 15 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M20 4 3.8 10.6l6.3 2.4L12.5 19 20 4Z',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinejoin: 'round',
        }),
        h('path', { d: 'm10.1 13 5.2-5', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }),
      )
    }

    function IconSearch({ size = 14 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('circle', { cx: 11, cy: 11, r: 6.2, stroke: 'currentColor', strokeWidth: 1.7 }),
        h('path', { d: 'm16 16 4 4', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }),
      )
    }

    function IconStats({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M5 19v-7M10 19V5M15 19v-5M20 19V8',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
        }),
      )
    }

    function IconBack({ size = 18 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M14.5 5.5 8 12l6.5 6.5',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function IconDownload({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M12 4v10m0 0 4-4m-4 4-4-4M5 19h14',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function IconExternal({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M14 5h5v5M19 5l-8 8M11 6H7a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-4',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function IconClose({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'm6 6 12 12M18 6 6 18',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
        }),
      )
    }

    function IconSummary({ size = 14 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M5 6h14M5 12h14M5 18h9',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
        }),
      )
    }

    function IconJumpLatest({ size = 18 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M12 4v13m0 0 5-5m-5 5-5-5M6 20h12',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function IconImage({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('rect', {
          x: 3, y: 5, width: 18, height: 14, rx: 2,
          stroke: 'currentColor', strokeWidth: 1.7,
        }),
        h('circle', {
          cx: 8, cy: 10, r: 1.5,
          stroke: 'currentColor', strokeWidth: 1.5,
        }),
        h('path', {
          d: 'm4 17 5-4 4 3 2-2 5 4',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function IconAnalysis({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'm12 3.5 1.9 5.1L19 10.5l-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5ZM18.5 15.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9.9-2.1Z',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function IconCopy({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('rect', {
          x: 9, y: 9, width: 11, height: 11, rx: 2,
          stroke: 'currentColor', strokeWidth: 1.7,
        }),
        h('path', {
          d: 'M5 15V6a2 2 0 0 1 2-2h9',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
        }),
      )
    }

    function IconCheck({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'm5 12.5 4.5 4.5L19 7.5',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function IconTodo({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('rect', {
          x: 4, y: 4, width: 16, height: 16, rx: 3,
          stroke: 'currentColor', strokeWidth: 1.7,
        }),
        h('path', {
          d: 'm8 12 2.5 2.5L16.5 8.5',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function errorMessage(error) {
      return error instanceof Error ? error.message : String(error)
    }

    function menuLabel(text, fullText) {
      const value = String(text ?? '')
      const full = String(fullText ?? '').trim()
      if (!full || full === value) return value
      return h('span', { title: full, 'aria-label': full }, value)
    }

    function pad2(value) {
      return String(value).padStart(2, '0')
    }

    function interp(template, vars) {
      if (!vars) return template
      return String(template).replace(/\{(\w+)\}/g, (_, key) =>
        vars[key] === undefined || vars[key] === null ? '' : String(vars[key]),
      )
    }

    function formatTime(ms, T) {
      if (!ms) return ''
      const date = new Date(ms)
      const now = new Date()
      const clock = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
      if (date.toDateString() === now.toDateString()) return clock
      if (date.getFullYear() === now.getFullYear()) {
        return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${clock}`
      }
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${clock}`
    }

    function formatFullTime(ms, T) {
      if (!ms) return T('settings.never')
      const date = new Date(ms)
      const clock = `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${clock}`
    }

    function dayLabel(ms, T) {
      const date = new Date(ms)
      const now = new Date()
      const startOf = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
      const diff = Math.round((startOf(now) - startOf(date)) / 86400000)
      if (diff === 0) return T('chat.today')
      if (diff === 1) return T('chat.yesterday')
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
    }

    function Avatar({ name }) {
      const text = String(name || '?').trim().slice(0, 1).toUpperCase() || '?'
      return h('span', { className: 'dxz-avatar', 'aria-hidden': 'true' }, text)
    }

    function MessageMinimap({ messages, scrollRef, T }) {
      const trackRef = useRef(null)
      const thumbRef = useRef(null)
      const dragRef = useRef(null)
      const rafRef = useRef(0)
      const [tip, setTip] = useState(null)
      const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

      const marks = React.useMemo(() => {
        const count = messages.length
        return messages.map((message, index) => {
          const top = count > 1 ? (index / (count - 1)) * 100 : 0
          const kind = message.self ? 'self' : message.senderType === 'user' ? 'user' : 'bot'
          return h('i', {
            key: message.id,
            className: 'dxz-mm-mark',
            'data-kind': kind,
            style: { top: `${top}%` },
          })
        })
      }, [messages])

      const updateThumb = useCallback(() => {
        const element = scrollRef.current
        const track = trackRef.current
        const thumb = thumbRef.current
        if (!element || !track || !thumb) return
        const trackHeight = track.clientHeight
        if (trackHeight <= 0) return
        const scrollHeight = Math.max(element.scrollHeight, 1)
        const thumbHeight = Math.max(24, Math.min(trackHeight, (element.clientHeight / scrollHeight) * trackHeight))
        const maxScroll = Math.max(element.scrollHeight - element.clientHeight, 0)
        const top = maxScroll > 0 ? (element.scrollTop / maxScroll) * (trackHeight - thumbHeight) : 0
        thumb.style.height = `${thumbHeight}px`
        thumb.style.transform = `translateY(${top}px)`
      }, [scrollRef])

      const scheduleUpdate = useCallback(() => {
        if (rafRef.current) return
        const run = () => {
          rafRef.current = 0
          updateThumb()
        }
        if (typeof requestAnimationFrame === 'function') rafRef.current = requestAnimationFrame(run)
        else rafRef.current = setTimeout(run, 16)
      }, [updateThumb])

      useEffect(() => {
        const element = scrollRef.current
        if (!element) return undefined
        updateThumb()
        element.addEventListener('scroll', scheduleUpdate, { passive: true })
        let observer
        if (typeof ResizeObserver === 'function') {
          observer = new ResizeObserver(scheduleUpdate)
          observer.observe(element)
        }
        return () => {
          element.removeEventListener('scroll', scheduleUpdate)
          if (observer) observer.disconnect()
          if (rafRef.current) {
            if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafRef.current)
            else clearTimeout(rafRef.current)
            rafRef.current = 0
          }
        }
      }, [scrollRef, scheduleUpdate, updateThumb, messages.length])

      const updateTip = useCallback(
        (clientY) => {
          const track = trackRef.current
          if (!track || messages.length === 0) return
          const rect = track.getBoundingClientRect()
          const ratio = rect.height > 0 ? clamp((clientY - rect.top) / rect.height, 0, 1) : 0
          const index = Math.round(ratio * (messages.length - 1))
          setTip((previous) => (previous && previous.index === index ? previous : { index, top: `${ratio * 100}%` }))
        },
        [messages.length],
      )

      const applyPointer = useCallback(
        (clientY, grabOffset) => {
          const element = scrollRef.current
          const track = trackRef.current
          if (!element || !track) return
          const maxScroll = Math.max(element.scrollHeight - element.clientHeight, 0)
          if (maxScroll <= 0) return
          const rect = track.getBoundingClientRect()
          const trackHeight = rect.height
          const scrollHeight = Math.max(element.scrollHeight, 1)
          const thumbHeight = Math.max(24, Math.min(trackHeight, (element.clientHeight / scrollHeight) * trackHeight))
          const usable = Math.max(trackHeight - thumbHeight, 1)
          const y = clamp(clientY - rect.top - grabOffset, 0, usable)
          element.scrollTop = (y / usable) * maxScroll
          scheduleUpdate()
        },
        [scrollRef, scheduleUpdate],
      )

      const handlePointerDown = useCallback(
        (event) => {
          const track = trackRef.current
          const thumb = thumbRef.current
          if (!track || !thumb) return
          if (event.button !== undefined && event.button !== 0) return
          event.preventDefault()
          const thumbRect = thumb.getBoundingClientRect()
          const insideThumb = event.clientY >= thumbRect.top && event.clientY <= thumbRect.bottom
          const grabOffset = insideThumb ? event.clientY - thumbRect.top : thumbRect.height / 2
          dragRef.current = { grabOffset }
          try {
            track.setPointerCapture?.(event.pointerId)
          } catch {
            /* ignore */
          }
          applyPointer(event.clientY, grabOffset)
          updateTip(event.clientY)
        },
        [applyPointer, updateTip],
      )

      const handlePointerMove = useCallback(
        (event) => {
          if (dragRef.current) applyPointer(event.clientY, dragRef.current.grabOffset)
          updateTip(event.clientY)
        },
        [applyPointer, updateTip],
      )

      const handlePointerUp = useCallback((event) => {
        if (!dragRef.current) return
        try {
          trackRef.current?.releasePointerCapture?.(event.pointerId)
        } catch {
          /* ignore */
        }
        dragRef.current = null
      }, [])

      const handlePointerLeave = useCallback(() => {
        if (!dragRef.current) setTip(null)
      }, [])

      const handleKeyDown = useCallback(
        (event) => {
          const element = scrollRef.current
          if (!element) return
          const page = Math.max(element.clientHeight * 0.8, 40)
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            element.scrollTop += 60
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            element.scrollTop -= 60
          } else if (event.key === 'PageDown') {
            event.preventDefault()
            element.scrollTop += page
          } else if (event.key === 'PageUp') {
            event.preventDefault()
            element.scrollTop -= page
          } else if (event.key === 'Home') {
            event.preventDefault()
            element.scrollTop = 0
          } else if (event.key === 'End') {
            event.preventDefault()
            element.scrollTop = element.scrollHeight
          } else {
            return
          }
          scheduleUpdate()
        },
        [scrollRef, scheduleUpdate],
      )

      const tipMessage = tip ? messages[Math.min(tip.index, messages.length - 1)] : null
      const tipKind = tipMessage
        ? tipMessage.self
          ? T('chat.self')
          : tipMessage.senderName || (tipMessage.senderType === 'user' ? T('chat.member') : T('chat.bot'))
        : ''
      const tipPreview = tipMessage ? String(tipMessage.text || '').replace(/\s+/g, ' ').slice(0, 60) : ''

      return h(
        'div',
        {
          className: 'dxz-minimap',
          ref: trackRef,
          role: 'slider',
          'aria-label': T('chat.minimap'),
          'aria-orientation': 'vertical',
          tabIndex: 0,
          onKeyDown: handleKeyDown,
          onPointerDown: handlePointerDown,
          onPointerMove: handlePointerMove,
          onPointerUp: handlePointerUp,
          onPointerCancel: handlePointerUp,
          onPointerLeave: handlePointerLeave,
        },
        marks,
        h('div', { className: 'dxz-minimap-thumb', ref: thumbRef }),
        tipMessage
          ? h(
              'div',
              { className: 'dxz-minimap-tip', style: { top: tip.top } },
              h('div', { className: 'dxz-minimap-tip-time' }, `${formatTime(tipMessage.sendTime, T)} · ${tipKind}`),
              h('div', null, tipPreview),
            )
          : null,
      )
    }

    function highlightNodes(text, keyPrefix, query) {
      const value = String(text ?? '')
      const needle = String(query ?? '').trim()
      if (!needle) return [value]
      const lower = value.toLowerCase()
      const target = needle.toLowerCase()
      if (!value || !lower.includes(target)) return [value]
      const nodes = []
      let cursor = 0
      let index = 0
      while (cursor <= lower.length) {
        const found = lower.indexOf(target, cursor)
        if (found < 0) break
        if (found > cursor) nodes.push(value.slice(cursor, found))
        nodes.push(
          h(
            'mark',
            { key: `${keyPrefix}:hl:${index++}`, className: 'dxz-hl' },
            value.slice(found, found + target.length),
          ),
        )
        cursor = found + target.length
      }
      if (cursor < value.length) nodes.push(value.slice(cursor))
      return nodes
    }

    const MAX_MARKDOWN_CHARS = 20000
    const MARKDOWN_HR_RE = /^\s{0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/

    function safeLinkHref(raw) {
      const value = String(raw ?? '').trim()
      if (!value || value.length > 4096) return ''
      if (/[\u0000-\u0020\u007f]/.test(value)) return ''
      if (!/^(?:https?:\/\/|mailto:)/i.test(value)) return ''
      try {
        const parsed = new URL(value)
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'mailto:') {
          return ''
        }
      } catch {
        return ''
      }
      return value
    }

    function renderInline(source, keyPrefix = 'i', query = '') {
      const text = String(source ?? '')
      if (!text) return []
      const nodes = []
      const pattern = /(!\[[^\]]*\]\([^)]+\))|(\[[^\]]+\]\([^)]+\))|(`[^`]+`)|(~~[^~\n]+~~)|(\*\*[^*]+\*\*)|(__[^_]+__)|(\*[^*\n]+\*)|(_[^_\n]+_)/g
      let last = 0
      let match
      let index = 0
      let segment = 0
      while ((match = pattern.exec(text))) {
        if (match.index > last) {
          nodes.push(...highlightNodes(text.slice(last, match.index), `${keyPrefix}:s${segment++}`, query))
        }
        const token = match[0]
        const key = `${keyPrefix}:${index++}`
        if (token.startsWith('![')) {
          const parsed = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(token)
          if (parsed && parsed[1]) nodes.push(h('span', { key, className: 'dxz-md-link-ref' }, parsed[1]))
        } else if (token.startsWith('[')) {
          const parsed = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)
          const label = parsed ? parsed[1] : token
          const url = parsed ? parsed[2] : ''
          const safeUrl = safeLinkHref(url)
          if (safeUrl) {
            nodes.push(
              h(
                'a',
                {
                  key,
                  href: safeUrl,
                  target: '_blank',
                  rel: 'noopener noreferrer nofollow',
                  referrerPolicy: 'no-referrer',
                  className: 'dxz-md-link',
                },
                highlightNodes(label, `${key}:l`, query),
              ),
            )
          } else {
            nodes.push(h('span', { key, className: 'dxz-md-link-ref' }, highlightNodes(label, `${key}:l`, query)))
          }
        } else if (token.startsWith('`')) {
          nodes.push(
            h('code', { key, className: 'dxz-md-code' }, highlightNodes(token.slice(1, -1), `${key}:c`, query)),
          )
        } else if (token.startsWith('~~')) {
          nodes.push(h('del', { key, className: 'dxz-md-del' }, renderInline(token.slice(2, -2), key, query)))
        } else if (token.startsWith('**') || token.startsWith('__')) {
          nodes.push(h('strong', { key }, renderInline(token.slice(2, -2), key, query)))
        } else if (token.startsWith('*') || token.startsWith('_')) {
          nodes.push(h('em', { key }, renderInline(token.slice(1, -1), key, query)))
        }
        last = match.index + token.length
      }
      if (last < text.length) {
        nodes.push(...highlightNodes(text.slice(last), `${keyPrefix}:s${segment++}`, query))
      }
      return nodes.filter((node) => node !== null)
    }

    function renderMarkdown(raw, keyPrefix = 'md', query = '') {
      let text = String(raw ?? '').replace(/\r\n?/g, '\n')
      if (text.length > MAX_MARKDOWN_CHARS) text = `${text.slice(0, MAX_MARKDOWN_CHARS)}\n…`
      const lines = text.split('\n')
      const blocks = []
      let i = 0
      let index = 0
      const tableSeparator = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(String(line || ''))
      const isSpecialStart = (line, next) =>
        /^\s*(?:```|#{1,6}\s|>|[-*+]\s|\d+\.\s)/.test(line) ||
        MARKDOWN_HR_RE.test(String(line)) ||
        (String(line).includes('|') && tableSeparator(next))
      while (i < lines.length) {
        const line = lines[i]
        if (/^\s*```/.test(line)) {
          const code = []
          i += 1
          while (i < lines.length && !/^\s*```/.test(lines[i])) {
            code.push(lines[i])
            i += 1
          }
          if (i < lines.length) i += 1
          const blockKey = `${keyPrefix}:${index++}`
          blocks.push(
            h(
              'pre',
              { key: blockKey, className: 'dxz-md-pre' },
              h('code', null, highlightNodes(code.join('\n'), `${blockKey}:code`, query)),
            ),
          )
          continue
        }
        if (line.includes('|') && i + 1 < lines.length && tableSeparator(lines[i + 1])) {
          const parseRow = (row) => {
            let value = row.trim()
            if (value.startsWith('|')) value = value.slice(1)
            if (value.endsWith('|')) value = value.slice(0, -1)
            return value.split('|').map((cell) => cell.trim())
          }
          const headers = parseRow(line)
          i += 2
          const rows = []
          while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
            rows.push(parseRow(lines[i]))
            i += 1
          }
          const blockKey = `${keyPrefix}:${index++}`
          blocks.push(
            h(
              'div',
              { key: blockKey, className: 'dxz-md-table-wrap' },
              h(
                'table',
                { className: 'dxz-md-table' },
                h(
                  'thead',
                  null,
                  h(
                    'tr',
                    null,
                    headers.map((cell, cellIndex) =>
                      h('th', { key: cellIndex }, renderInline(cell, `${blockKey}:th:${cellIndex}`, query)),
                    ),
                  ),
                ),
                h(
                  'tbody',
                  null,
                  rows.map((row, rowIndex) =>
                    h(
                      'tr',
                      { key: rowIndex },
                      row.map((cell, cellIndex) =>
                        h(
                          'td',
                          { key: cellIndex },
                          renderInline(cell, `${blockKey}:td:${rowIndex}:${cellIndex}`, query),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          )
          continue
        }
        if (MARKDOWN_HR_RE.test(line)) {
          const blockKey = `${keyPrefix}:${index++}`
          blocks.push(h('hr', { key: blockKey, className: 'dxz-md-hr' }))
          i += 1
          continue
        }
        const heading = /^\s{0,3}(#{1,6})\s+(.*)$/.exec(line)
        if (heading) {
          const blockKey = `${keyPrefix}:${index++}`
          blocks.push(
            h(
              'div',
              { key: blockKey, className: `dxz-md-heading dxz-md-h${heading[1].length}` },
              renderInline(heading[2], `${blockKey}:h`, query),
            ),
          )
          i += 1
          continue
        }
        if (/^\s{0,3}>\s?/.test(line)) {
          const quoteLines = []
          while (i < lines.length && /^\s{0,3}>\s?/.test(lines[i])) {
            quoteLines.push(lines[i].replace(/^\s{0,3}>\s?/, ''))
            i += 1
          }
          const blockKey = `${keyPrefix}:${index++}`
          blocks.push(
            h(
              'blockquote',
              { key: blockKey, className: 'dxz-md-blockquote' },
              renderInline(quoteLines.join('\n'), `${blockKey}:bq`, query),
            ),
          )
          continue
        }
        if (/^\s*(?:[-*+]|\d+\.)\s+/.test(line)) {
          const ordered = /^\s*\d+\./.test(line)
          const items = []
          while (i < lines.length && /^\s*(?:[-*+]|\d+\.)\s+/.test(lines[i])) {
            items.push(lines[i].replace(/^\s*(?:[-*+]|\d+\.)\s+/, ''))
            i += 1
          }
          const blockKey = `${keyPrefix}:${index++}`
          blocks.push(
            h(
              ordered ? 'ol' : 'ul',
              { key: blockKey, className: 'dxz-md-list' },
              items.map((item, itemIndex) =>
                h('li', { key: itemIndex }, renderInline(item, `${blockKey}:li:${itemIndex}`, query)),
              ),
            ),
          )
          continue
        }
        if (line.trim() === '') {
          i += 1
          continue
        }
        const paragraph = []
        while (
          i < lines.length &&
          lines[i].trim() !== '' &&
          !isSpecialStart(lines[i], lines[i + 1])
        ) {
          paragraph.push(lines[i])
          i += 1
        }
        if (paragraph.length === 0) {
          i += 1
          continue
        }
        const blockKey = `${keyPrefix}:${index++}`
        blocks.push(
          h(
            'div',
            { key: blockKey, className: 'dxz-md-p' },
            renderInline(paragraph.join('\n'), `${blockKey}:p`, query),
          ),
        )
      }
      return blocks
    }

    function SettingsView({
      t,
      mode,
      server,
      saving,
      error,
      notice,
      onSave,
      onCancel,
      onReconnect,
      onRefreshChats,
      onClearCache,
    }) {
      const T = useCallback((key, vars) => interp(t(key), vars), [t])
      const [form, setForm] = useState(() => ({
        appId: server?.appId ?? '',
        appSecret: '',
        domain: server?.domain || '',
        pollSec: String(server?.pollSec ?? 300),
        lookbackHours: String(server?.lookbackHours ?? 24),
        cacheEnabled: server?.cacheEnabled !== false,
      }))
      const [clearing, setClearing] = useState(false)
      const [cacheNotice, setCacheNotice] = useState('')
      const setField = (field) => (event) => {
        const value = event.target.value
        setForm((previous) => ({ ...previous, [field]: value }))
      }
      const submit = (event) => {
        event.preventDefault()
        if (
          server?.configured &&
          server?.cacheEnabled !== false &&
          form.cacheEnabled === false &&
          typeof window !== 'undefined' &&
          typeof window.confirm === 'function' &&
          !window.confirm(T('settings.cacheDisableConfirm'))
        ) {
          return
        }
        onSave({
          ...form,
          pollSec: Number(form.pollSec),
          lookbackHours: Number(form.lookbackHours),
          cacheEnabled: Boolean(form.cacheEnabled),
        })
      }
      const clearCache = async () => {
        if (clearing || !onClearCache) return
        if (
          typeof window !== 'undefined' &&
          typeof window.confirm === 'function' &&
          !window.confirm(T('settings.clearCacheConfirm'))
        ) {
          return
        }
        setClearing(true)
        setCacheNotice('')
        try {
          await onClearCache()
          setCacheNotice(T('settings.cleared'))
        } catch (caught) {
          setCacheNotice(T('settings.saveError', { message: errorMessage(caught) }))
        } finally {
          setClearing(false)
        }
      }
      const connection = server?.connection
      const online = Boolean(connection?.connected)
      const failed = Boolean(server?.configured) && server?.status === 'error'
      const statusText = !server?.configured
        ? T('status.unconfigured')
        : online
          ? T('status.online')
          : failed
            ? T('status.error')
            : T('status.connecting')
      const configured = Boolean(server?.configured)
      const hasSecret = configured || server?.hasSecret === true

      return h(
        'div',
        { className: 'dxz-root' },
        h(
          'div',
          { className: 'dxz-top' },
          h(
            'div',
            { className: 'dxz-heading' },
            h('h2', { className: 'dxz-title' }, mode === 'setup' ? T('settings.setupTitle') : T('settings.title')),
            h('span', { className: 'dxz-sub' }, T('panel.subtitle')),
          ),
          h('span', { className: 'dxz-spacer' }),
          h(
            'span',
            { className: 'dxz-pill' },
            h('i', {
              className: 'dxz-dot',
              'data-state': online ? 'online' : failed ? 'error' : server?.configured ? 'connecting' : 'idle',
            }),
            statusText,
          ),
          onCancel
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'dxz-btn dxz-btn-ghost dxz-btn-sm',
                  title: mode === 'setup' ? T('panel.back') : T('settings.cancelHint'),
                  'aria-label': mode === 'setup' ? T('panel.back') : T('settings.cancelHint'),
                  onClick: onCancel,
                },
                mode === 'setup' ? T('panel.back') : T('settings.cancel'),
              )
            : null,
        ),
        h(
          'div',
          { className: 'dxz-settings' },
          h(
            'div',
            { className: 'dxz-settings-inner' },
            mode === 'setup'
              ? h('p', { className: 'dxz-hint' }, T('settings.setupDesc'))
              : null,
            h(
              'form',
              { className: 'dxz-card', onSubmit: submit },
              h(
                'div',
                { className: 'dxz-field' },
                h('label', { className: 'dxz-label', htmlFor: 'dxz-app-id' }, T('settings.appId')),
                h('input', {
                  id: 'dxz-app-id',
                  className: 'dxz-input',
                  type: 'text',
                  value: form.appId,
                  onChange: setField('appId'),
                  autoComplete: 'off',
                  spellCheck: false,
                  placeholder: 'AK…',
                }),
              ),
              h(
                'div',
                { className: 'dxz-field' },
                h('label', { className: 'dxz-label', htmlFor: 'dxz-app-secret' }, T('settings.appSecret')),
                h('input', {
                  id: 'dxz-app-secret',
                  className: 'dxz-input',
                  type: 'password',
                  value: form.appSecret,
                  onChange: setField('appSecret'),
                  autoComplete: 'new-password',
                  spellCheck: false,
                  placeholder: hasSecret ? T('settings.secretKeep') : T('settings.secretEmpty'),
                }),
                h('p', { className: 'dxz-hint' }, T('settings.secretHint')),
              ),
              h(
                'div',
                { className: 'dxz-field' },
                h('label', { className: 'dxz-label', htmlFor: 'dxz-domain' }, T('settings.domain')),
                h('input', {
                  id: 'dxz-domain',
                  className: 'dxz-input',
                  type: 'text',
                  value: form.domain,
                  onChange: setField('domain'),
                  autoComplete: 'off',
                  spellCheck: false,
                  placeholder: T('settings.domainPlaceholder'),
                }),
                h('p', { className: 'dxz-hint' }, T('settings.domainHint')),
              ),
              h(
                'div',
                { className: 'dxz-field' },
                h(
                  'label',
                  { className: 'dxz-check-row', title: T('settings.cacheEnabledFull') },
                  h('input', {
                    type: 'checkbox',
                    checked: form.cacheEnabled,
                    'aria-label': T('settings.cacheEnabledFull'),
                    onChange: (event) => {
                      const checked = event.target.checked
                      setForm((previous) => ({ ...previous, cacheEnabled: checked }))
                    },
                  }),
                  h('span', null, T('settings.cacheEnabled')),
                ),
                h('p', { className: 'dxz-hint' }, T('settings.cacheEnabledHint')),
              ),
              h(
                'div',
                { className: 'dxz-grid2' },
                h(
                  'div',
                  { className: 'dxz-field' },
                  h('label', { className: 'dxz-label', htmlFor: 'dxz-poll' }, T('settings.pollSec')),
                  h('input', {
                    id: 'dxz-poll',
                    className: 'dxz-input',
                    type: 'number',
                    min: 30,
                    max: 3600,
                    step: 1,
                    value: form.pollSec,
                    onChange: setField('pollSec'),
                  }),
                ),
                h(
                  'div',
                  { className: 'dxz-field' },
                  h('label', { className: 'dxz-label', htmlFor: 'dxz-lookback' }, T('settings.lookbackHours')),
                  h('input', {
                    id: 'dxz-lookback',
                    className: 'dxz-input',
                    type: 'number',
                    min: 1,
                    max: 168,
                    step: 1,
                    value: form.lookbackHours,
                    onChange: setField('lookbackHours'),
                  }),
                ),
              ),
              error ? h('div', { className: 'dxz-error' }, T('settings.saveError', { message: error })) : null,
              notice ? h('div', { className: 'dxz-hint' }, notice) : null,
              h(
                'div',
                { className: 'dxz-actions' },
                h(
                  'button',
                  {
                    type: 'submit',
                    className: 'dxz-btn dxz-btn-primary',
                    title: T('settings.saveHint'),
                    'aria-label': T('settings.saveHint'),
                    disabled: saving,
                  },
                  saving ? T('settings.saving') : T('settings.save'),
                ),
                configured && onReconnect
                  ? h(
                      'button',
                      {
                        type: 'button',
                        className: 'dxz-btn dxz-btn-ghost',
                        title: T('settings.reconnect'),
                        'aria-label': T('settings.reconnect'),
                        onClick: onReconnect,
                      },
                      T('settings.reconnect'),
                    )
                  : null,
                configured && onRefreshChats
                  ? h(
                      'button',
                      {
                        type: 'button',
                        className: 'dxz-btn dxz-btn-ghost',
                        title: T('settings.refreshChatsHint'),
                        'aria-label': T('settings.refreshChatsHint'),
                        onClick: onRefreshChats,
                      },
                      T('settings.refreshChats'),
                    )
                  : null,
                onClearCache
                  ? h(
                      'button',
                      {
                        type: 'button',
                        className: 'dxz-btn dxz-btn-ghost',
                        title: T('settings.clearCacheHint'),
                        'aria-label': T('settings.clearCacheHint'),
                        disabled: clearing,
                        onClick: () => void clearCache(),
                      },
                      clearing ? T('settings.clearing') : T('settings.clearCache'),
                    )
                  : null,
              ),
              cacheNotice ? h('div', { className: 'dxz-hint' }, cacheNotice) : null,
            ),
            configured
              ? h(
                  'div',
                  { className: 'dxz-card' },
                  h('h3', { className: 'dxz-card-title' }, T('settings.statusTitle')),
                  h(
                    'dl',
                    { className: 'dxz-kv' },
                    h('dt', null, T('settings.status')),
                    h('dd', null, statusText),
                    h('dt', null, T('settings.appId')),
                    h('dd', null, server?.appId || T('settings.none')),
                    h('dt', null, T('settings.lastError')),
                    h('dd', null, server?.lastError || T('settings.none')),
                    h('dt', null, T('settings.events')),
                    h('dd', null, String(connection?.eventsReceived ?? 0)),
                    h('dt', null, T('settings.lastEvent')),
                    h('dd', null, formatFullTime(connection?.lastEventAt, T)),
                    h('dt', null, T('settings.chats')),
                    h('dd', null, String((server?.chats ?? []).length)),
                    h('dt', null, T('settings.lastRefresh')),
                    h('dd', null, formatFullTime(server?.lastChatRefreshAt, T)),
                    h('dt', null, T('settings.db')),
                    h(
                      'dd',
                      null,
                      server?.cacheEnabled === false
                        ? T('settings.cacheDisabled')
                        : server?.dbPath || server?.dbError || T('settings.none'),
                    ),
                    h('dt', null, T('settings.cache')),
                    h(
                      'dd',
                      null,
                      T('settings.cacheValue', {
                        messages: String(server?.cachedMessages ?? 0),
                        chats: String((server?.chats ?? []).length),
                      }),
                    ),
                    h('dt', null, T('settings.mediaDir')),
                    h('dd', null, server?.mediaDir || T('settings.none')),
                    h('dt', null, T('settings.mediaCache')),
                    h(
                      'dd',
                      null,
                      T('settings.mediaCacheValue', {
                        done: String(server?.mediaStats?.done ?? 0),
                        total: String(server?.mediaStats?.total ?? 0),
                      }),
                    ),
                  ),
                )
              : null,
            h(
              'div',
              { className: 'dxz-card' },
              h('h3', { className: 'dxz-card-title' }, T('settings.reqTitle')),
              h(
                'ul',
                { className: 'dxz-note' },
                h('li', null, T('settings.req1')),
                h('li', null, T('settings.req2')),
                h('li', null, T('settings.req3')),
                h('li', null, T('settings.req4')),
              ),
            ),
          ),
        ),
      )
    }

    function formatBytes(value) {
      let number = Number(value) || 0
      if (number < 1024) return `${number} B`
      const units = ['KB', 'MB', 'GB', 'TB']
      number /= 1024
      let index = 0
      while (number >= 1024 && index < units.length - 1) {
        number /= 1024
        index += 1
      }
      const digits = number >= 100 ? 0 : number >= 10 ? 1 : 2
      return `${number.toFixed(digits)} ${units[index]}`
    }

    function downloadPreviewImage(preview) {
      if (!preview || !preview.url || typeof document === 'undefined') return
      const link = document.createElement('a')
      link.href = preview.url
      link.download = preview.name || 'image'
      link.rel = 'noopener'
      document.body.appendChild(link)
      link.click()
      link.remove()
    }

    function stripRenderedMediaLabels(text, media) {
      let value = String(text ?? '')
      const images = (Array.isArray(media) ? media : []).filter((item) => item && item.type === 'image' && item.url)
      if (images.length === 0) return value
      for (const item of images) {
        const name = String(item.name ?? '').trim()
        if (name) {
          value = value.split(`[图片 ${name}]`).join('')
        } else {
          value = value.replace('[图片]', '')
        }
      }
      return value
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{2,}/g, '\n')
        .trim()
    }

    function statsBucketLabel(start, period) {
      const date = new Date(start)
      if (period === 'today') return `${pad2(date.getHours())}:00`
      const now = new Date()
      const monthDay = `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
      return date.getFullYear() === now.getFullYear() ? monthDay : `${date.getFullYear()}-${monthDay}`
    }

    function statsDateTime(ms) {
      const date = new Date(ms)
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
    }

    function StatsView({ t, onBack, openSession, onClearCache, initialGroupId = '' }) {
      const T = useCallback((key, vars) => interp(t(key), vars), [t])
      const [period, setPeriod] = useState('today')
      const [groupId, setGroupId] = useState(initialGroupId || '')
      const [senderId, setSenderId] = useState('')
      const [metric, setMetric] = useState('messages')
      const [stats, setStats] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [updatedAt, setUpdatedAt] = useState(0)
      const [summarizing, setSummarizing] = useState(false)
      const [summaryError, setSummaryError] = useState('')
      const [summaryNotice, setSummaryNotice] = useState('')
      const [cache, setCache] = useState(null)
      const [clearingCache, setClearingCache] = useState(false)
      const [cacheNotice, setCacheNotice] = useState('')
      const mountedRef = useRef(true)

      useEffect(() => {
        mountedRef.current = true
        return () => {
          mountedRef.current = false
        }
      }, [])

      const load = useCallback(
        async (silent = false) => {
          if (!silent) setLoading(true)
          try {
            const response = await fetch(API, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              credentials: 'include',
              body: JSON.stringify({ op: 'stats', period, groupId, senderId }),
            })
            const payload = await response.json().catch(() => null)
            if (!response.ok || !payload || payload.ok !== true || !payload.stats) {
              throw new Error(payload?.error || `HTTP ${response.status}`)
            }
            if (!mountedRef.current) return
            setStats(payload.stats)
            if (payload.cache) setCache(payload.cache)
            setUpdatedAt(Date.now())
            setError('')
          } catch (caught) {
            if (!mountedRef.current) return
            if (!silent) setError(errorMessage(caught))
          } finally {
            if (mountedRef.current && !silent) setLoading(false)
          }
        },
        [period, groupId, senderId],
      )

      useEffect(() => {
        void load()
      }, [load])

      useEffect(() => {
        if (typeof setInterval !== 'function') return undefined
        const timer = setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) return
          void load(true)
        }, 15000)
        return () => clearInterval(timer)
      }, [load])

      useEffect(() => {
        if (!stats) return
        const groups = stats.filterOptions?.groups ?? []
        const people = stats.filterOptions?.people ?? []
        if (groupId && !groups.some((item) => item.id === groupId)) setGroupId('')
        if (senderId && !people.some((item) => item.id === senderId)) setSenderId('')
      }, [stats, groupId, senderId])

      const header = h(
        'div',
        { className: 'dxz-top' },
        h(
          'div',
          { className: 'dxz-heading' },
          h('h2', { className: 'dxz-title' }, T('stats.title')),
          h('span', { className: 'dxz-sub' }, T('stats.subtitle')),
        ),
        h('span', { className: 'dxz-spacer' }),
        h(
          'button',
          {
            type: 'button',
            className: 'dxz-icon-btn',
            title: T('stats.refresh'),
            'aria-label': T('stats.refresh'),
            disabled: loading,
            onClick: () => void load(),
          },
          h(IconRefresh),
        ),
        onBack
          ? h(
              'button',
              {
                type: 'button',
                className: 'dxz-btn dxz-btn-ghost dxz-btn-sm',
                title: T('stats.backHint'),
                'aria-label': T('stats.backHint'),
                onClick: onBack,
              },
              T('stats.back'),
            )
          : null,
      )

      if (!stats && loading) {
        return h(
          'div',
          { className: 'dxz-root' },
          header,
          h('div', { className: 'dxz-empty' }, h('div', { className: 'dxz-empty-title' }, T('stats.loading'))),
        )
      }
      if (!stats) {
        return h(
          'div',
          { className: 'dxz-root' },
          header,
          h(
            'div',
            { className: 'dxz-empty' },
            h('div', { className: 'dxz-empty-title' }, T('stats.loadError', { message: error })),
            h(
              'button',
              { type: 'button', className: 'dxz-btn dxz-btn-primary', onClick: () => void load() },
              T('stats.retry'),
            ),
          ),
        )
      }

      const overview = stats.overview
      const groupOptions = stats.filterOptions?.groups ?? []
      const peopleOptions = stats.filterOptions?.people ?? []
      const periods = ['today', 'week', 'month', 'all']
      const metricOptions = [
        ['messages', 'stats.metric.messages'],
        ['people', 'stats.metric.people'],
        ['groups', 'stats.metric.groups'],
      ]
      const chartPoints = (stats.buckets ?? []).map((bucket) => ({
        ...bucket,
        label: statsBucketLabel(bucket.start, stats.period),
        value: Number(bucket[metric]) || 0,
      }))
      const maxValue = chartPoints.reduce((max, point) => Math.max(max, point.value), 0)
      const metricTotal = chartPoints.reduce((sum, point) => sum + point.value, 0)
      const topPerson = stats.people?.[0] ?? null
      const topGroup = stats.groups?.[0] ?? null
      const formatNumber = (value) => Number(value || 0).toLocaleString()
      const summarize = async () => {
        if (summarizing) return
        setSummarizing(true)
        setSummaryError('')
        setSummaryNotice('')
        try {
          const response = await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ op: 'summarizeStats', period, groupId, senderId }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload || payload.ok !== true) {
            throw new Error(payload?.error || `HTTP ${response.status}`)
          }
          if (!mountedRef.current) return
          setSummaryNotice(T('stats.summary.opened'))
          if (payload.sessionId) {
            if (typeof openSession === 'function') {
              openSession(payload.sessionId)
            } else {
              try {
                if (typeof window !== 'undefined' && window.dispatchEvent) {
                  window.dispatchEvent(
                    new window.CustomEvent('dsh:open-session', { detail: { sessionId: payload.sessionId } }),
                  )
                }
              } catch {
                /* no navigation surface */
              }
            }
          }
        } catch (caught) {
          if (mountedRef.current) {
            setSummaryError(T('stats.summary.failed', { message: errorMessage(caught) }))
          }
        } finally {
          if (mountedRef.current) setSummarizing(false)
        }
      }

      const clearCache = async () => {
        if (clearingCache || typeof onClearCache !== 'function') return
        if (
          typeof window !== 'undefined' &&
          typeof window.confirm === 'function' &&
          !window.confirm(T('stats.cache.confirm'))
        ) {
          return
        }
        setClearingCache(true)
        setCacheNotice('')
        try {
          await onClearCache()
          await load(true)
          if (mountedRef.current) setCacheNotice(T('stats.cache.cleared'))
        } catch (caught) {
          if (mountedRef.current) {
            setCacheNotice(T('stats.cache.failed', { message: errorMessage(caught) }))
          }
        } finally {
          if (mountedRef.current) setClearingCache(false)
        }
      }

      const cards = [
        {
          key: 'messages',
          label: T('stats.overview.messages'),
          value: formatNumber(overview.messages),
          sub: T('stats.overview.humanBot', {
            human: formatNumber(overview.humanMessages),
            bot: formatNumber(overview.botMessages),
          }),
        },
        {
          key: 'people',
          label: T('stats.overview.people'),
          value: formatNumber(overview.people),
          sub: topPerson
            ? T('stats.overview.topPerson', {
                name: topPerson.name,
                count: formatNumber(topPerson.count),
              })
            : '—',
        },
        {
          key: 'groups',
          label: T('stats.overview.groups'),
          value: formatNumber(overview.groups),
          sub: topGroup
            ? T('stats.overview.topGroup', {
                name: topGroup.name,
                count: formatNumber(topGroup.count),
              })
            : '—',
        },
        {
          key: 'days',
          label: T('stats.overview.days'),
          value: formatNumber(overview.activeDays),
          sub: T('stats.overview.hours', { hours: overview.activeHours }),
        },
      ]

      const chartTitle = stats.period === 'today' ? T('stats.chart.titleToday') : T('stats.chart.title')
      const chart = h(
        'section',
        { className: 'dxz-st-section' },
        h(
          'div',
          { className: 'dxz-st-section-head' },
          h('span', null, chartTitle),
          h('span', { className: 'dxz-st-muted' }, T('stats.chart.total', { value: formatNumber(metricTotal) })),
          h('span', { className: 'dxz-st-spacer' }),
          h(
            'div',
            { className: 'dxz-st-metrics' },
            metricOptions.map(([key, label]) =>
              h(
                'button',
                {
                  key,
                  type: 'button',
                  className: 'dxz-st-metric',
                  'data-active': metric === key ? 'true' : undefined,
                  'aria-pressed': metric === key ? 'true' : 'false',
                  onClick: () => setMetric(key),
                },
                T(label),
              ),
            ),
          ),
        ),
        overview.messages === 0 || chartPoints.length === 0
          ? h('div', { className: 'dxz-st-empty' }, T('stats.chart.empty'))
          : h(
              'div',
              { className: 'dxz-st-chart-body' },
              h(
                'div',
                { className: 'dxz-st-chart-scale', 'aria-hidden': 'true' },
                h('span', null, formatNumber(maxValue)),
                h('span', null, formatNumber(Math.round(maxValue / 2))),
                h('span', null, '0'),
              ),
              h(
                'div',
                {
                  className: 'dxz-st-chart-cols',
                  style: { gridTemplateColumns: `repeat(${chartPoints.length}, minmax(22px, 1fr))` },
                },
                chartPoints.map((point) => {
                  const height =
                    maxValue > 0 && point.value > 0
                      ? Math.max(3, Math.round((point.value / maxValue) * 100))
                      : 0
                  const label = T('stats.chart.tip', {
                    label: point.label,
                    messages: point.messages,
                    people: point.people,
                    groups: point.groups,
                  })
                  return h(
                    'div',
                    { key: point.key, className: 'dxz-st-col', title: label, 'aria-label': label },
                    h(
                      'div',
                      { className: 'dxz-st-barwrap' },
                      h('div', { className: 'dxz-st-bar', style: { height: `${height}%` } }),
                    ),
                    h('span', { className: 'dxz-st-label' }, point.label),
                  )
                }),
              ),
            ),
      )

      const peopleList =
        (stats.people ?? []).length === 0
          ? h('div', { className: 'dxz-st-empty' }, T('stats.people.empty'))
          : h(
              'div',
              { className: 'dxz-st-rows' },
              stats.people.map((person) =>
                h(
                  'button',
                  {
                    key: person.id,
                    type: 'button',
                    className: 'dxz-st-row',
                    'data-active': senderId === person.id ? 'true' : undefined,
                    onClick: () => setSenderId(senderId === person.id ? '' : person.id),
                    title: person.name,
                  },
                  h(
                    'span',
                    { className: 'dxz-st-row-top' },
                    h('span', { className: 'dxz-st-row-name' }, person.name),
                    h(
                      'span',
                      { className: 'dxz-st-row-val' },
                      T('stats.people.meta', {
                        count: formatNumber(person.count),
                        groups: person.groups,
                        share: Math.round(person.share * 100),
                      }),
                    ),
                  ),
                  h(
                    'span',
                    { className: 'dxz-st-row-bar' },
                    h('i', { style: { width: `${Math.max(2, Math.round(person.share * 100))}%` } }),
                  ),
                ),
              ),
            )

      const groupList =
        (stats.groups ?? []).length === 0
          ? h('div', { className: 'dxz-st-empty' }, T('stats.groups.empty'))
          : h(
              'div',
              { className: 'dxz-st-rows' },
              stats.groups.map((group) =>
                h(
                  'button',
                  {
                    key: group.id,
                    type: 'button',
                    className: 'dxz-st-row',
                    'data-active': groupId === group.id ? 'true' : undefined,
                    onClick: () => {
                      setGroupId(groupId === group.id ? '' : group.id)
                      setSenderId('')
                    },
                    title: group.name,
                  },
                  h(
                    'span',
                    { className: 'dxz-st-row-top' },
                    h('span', { className: 'dxz-st-row-name' }, group.name),
                    h(
                      'span',
                      { className: 'dxz-st-row-val' },
                      T('stats.groups.meta', {
                        count: formatNumber(group.count),
                        people: group.people,
                        bot: formatNumber(group.botMessages),
                      }),
                    ),
                  ),
                  h(
                    'span',
                    { className: 'dxz-st-row-bar' },
                    h('i', { style: { width: `${Math.max(2, Math.round(group.share * 100))}%` } }),
                  ),
                ),
              ),
            )

      const content = h(
        'div',
        { className: 'dxz-st-scroll' },
        h(
          'div',
          { className: 'dxz-st-inner' },
          error
            ? h('div', { className: 'dxz-warn', role: 'alert' }, T('stats.loadError', { message: error }))
            : null,
          summaryError ? h('div', { className: 'dxz-warn', role: 'alert' }, summaryError) : null,
          summaryNotice ? h('div', { className: 'dxz-hint' }, summaryNotice) : null,
          h(
            'div',
            { className: 'dxz-st-toolbar' },
            h(
              'div',
              { className: 'dxz-st-tabs', role: 'tablist', 'aria-label': T('stats.title') },
              periods.map((key) =>
                h(
                  'button',
                  {
                    key,
                    type: 'button',
                    role: 'tab',
                    className: 'dxz-st-tab',
                    'data-active': period === key ? 'true' : undefined,
                    'aria-selected': period === key ? 'true' : 'false',
                    title: T(`stats.period.${key}Hint`),
                    'aria-label': T(`stats.period.${key}Hint`),
                    onClick: () => setPeriod(key),
                  },
                  T(`stats.period.${key}`),
                ),
              ),
            ),
            h(
              'div',
              { className: 'dxz-st-filters' },
              h(
                'label',
                { className: 'dxz-st-field' },
                h('span', null, T('stats.filterGroup')),
                h(
                  'select',
                  {
                    className: 'dxz-input dxz-st-select',
                    value: groupId,
                    'aria-label': T('stats.filterGroup'),
                    title: groupId
                      ? groupOptions.find((group) => group.id === groupId)?.name || T('stats.filterGroup')
                      : T('stats.allGroupsHint'),
                    onChange: (event) => {
                      setGroupId(event.target.value)
                      setSenderId('')
                    },
                  },
                  h(
                    'option',
                    {
                      value: '',
                      title: T('stats.allGroupsHint'),
                      'aria-label': T('stats.allGroupsHint'),
                    },
                    T('stats.allGroups'),
                  ),
                  groupOptions.map((group) =>
                    h('option', { key: group.id, value: group.id }, `${group.name} (${group.count})`),
                  ),
                ),
              ),
              h(
                'label',
                { className: 'dxz-st-field' },
                h('span', null, T('stats.filterPerson')),
                h(
                  'select',
                  {
                    className: 'dxz-input dxz-st-select',
                    value: senderId,
                    'aria-label': T('stats.filterPerson'),
                    title: senderId
                      ? peopleOptions.find((person) => person.id === senderId)?.name || T('stats.filterPerson')
                      : T('stats.allPeopleHint'),
                    onChange: (event) => setSenderId(event.target.value),
                  },
                  h(
                    'option',
                    {
                      value: '',
                      title: T('stats.allPeopleHint'),
                      'aria-label': T('stats.allPeopleHint'),
                    },
                    T('stats.allPeople'),
                  ),
                  peopleOptions.map((person) =>
                    h('option', { key: person.id, value: person.id }, `${person.name} (${person.count})`),
                  ),
                ),
              ),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'dxz-btn dxz-btn-primary dxz-btn-sm',
                disabled: summarizing || overview.messages === 0,
                title: T('stats.summary.hint'),
                onClick: () => void summarize(),
              },
              summarizing ? T('stats.summary.working') : T('stats.summary.button'),
            ),
          ),
          h(
            'div',
            { className: 'dxz-st-cards' },
            cards.map((card) =>
              h(
                'div',
                { key: card.key, className: 'dxz-st-card' },
                h('span', { className: 'dxz-st-card-label' }, card.label),
                h('span', { className: 'dxz-st-card-value' }, card.value),
                h('span', { className: 'dxz-st-card-sub' }, card.sub),
              ),
            ),
          ),
          chart,
          h(
            'div',
            { className: 'dxz-st-lists' },
            h(
              'section',
              { className: 'dxz-st-section' },
              h(
                'div',
                { className: 'dxz-st-section-head' },
                h('span', null, T('stats.people.title')),
                h('span', { className: 'dxz-st-muted' }, String((stats.people ?? []).length)),
              ),
              peopleList,
            ),
            h(
              'section',
              { className: 'dxz-st-section' },
              h(
                'div',
                { className: 'dxz-st-section-head' },
                h('span', null, T('stats.groups.title')),
                h('span', { className: 'dxz-st-muted' }, String((stats.groups ?? []).length)),
              ),
              groupList,
            ),
          ),
          h(
            'section',
            { className: 'dxz-st-section' },
            h(
              'div',
              { className: 'dxz-st-section-head' },
              h('span', null, T('stats.cache.title')),
              h(
                'span',
                { className: 'dxz-st-muted' },
                cache?.enabled === false ? T('stats.cache.off') : formatBytes(cache?.totalBytes ?? 0),
              ),
              h('span', { className: 'dxz-st-spacer' }),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dxz-st-copy',
                  disabled: clearingCache || typeof onClearCache !== 'function',
                  title: T('stats.cache.clearHint'),
                  'aria-label': T('stats.cache.clearHint'),
                  onClick: () => void clearCache(),
                },
                clearingCache ? T('stats.cache.clearing') : T('stats.cache.clear'),
              ),
            ),
            h(
              'div',
              { className: 'dxz-st-kv' },
              h('span', { className: 'dxz-st-kv-label' }, T('stats.cache.total')),
              h(
                'span',
                null,
                T('stats.cache.breakdown', {
                  db: formatBytes(cache?.databaseBytes ?? 0),
                  media: formatBytes(cache?.mediaBytes ?? 0),
                  files: cache?.mediaFiles ?? 0,
                }),
              ),
              cache?.dbPath
                ? h('span', { className: 'dxz-st-kv-label' }, T('stats.cache.db'))
                : null,
              cache?.dbPath ? h('code', { className: 'dxz-st-path' }, cache.dbPath) : null,
              cache?.mediaDir
                ? h('span', { className: 'dxz-st-kv-label' }, T('stats.cache.media'))
                : null,
              cache?.mediaDir ? h('code', { className: 'dxz-st-path' }, cache.mediaDir) : null,
            ),
            cacheNotice ? h('div', { className: 'dxz-st-note' }, cacheNotice) : null,
          ),
          h('div', { className: 'dxz-st-note' }, T('stats.note')),
          updatedAt
            ? h('div', { className: 'dxz-st-note' }, T('stats.updated', { time: statsDateTime(updatedAt) }))
            : null,
        ),
      )

      return h('div', { className: 'dxz-root' }, header, content)
    }

    function isUnknownSessionError(error) {
      const code = error && typeof error === 'object' ? (error.code ?? error.name ?? '') : ''
      const message = error instanceof Error ? error.message : String(error ?? '')
      return /unknown\s+session/i.test(message) || /unknown[-_]?session/i.test(String(code))
    }

    function useNoopContextMenu() {
      return null
    }

    async function copyTextToClipboard(text) {
      const value = String(text ?? '')
      if (!value) return false
      try {
        const clipboard =
          (typeof navigator !== 'undefined' && navigator.clipboard) ||
          (typeof window !== 'undefined' && window.navigator && window.navigator.clipboard)
        if (clipboard && typeof clipboard.writeText === 'function') {
          await clipboard.writeText(value)
          return true
        }
      } catch {
        /* fall back to the selection copy below */
      }
      try {
        if (typeof document === 'undefined') return false
        const area = document.createElement('textarea')
        area.value = value
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false
        area.remove()
        return Boolean(ok)
      } catch {
        return false
      }
    }

    function buildMessageQuote(message, chat, T) {
      const chatName = chat?.name || chat?.id || ''
      const sender =
        message.senderName ||
        message.senderId ||
        (message.senderType === 'user' ? T('chat.member') : T('chat.bot'))
      const time = message.sendTime ? formatFullTime(message.sendTime, T) : ''
      const reply = String(message.quoteText || '').trim()
      const body = String(message.markdownText || message.text || '').trim()
      const parts = []
      if (reply) parts.push(`引用：${reply}`)
      if (body) parts.push(body)
      const content = parts.join('\n')
      const text = `[${chatName}] ${sender}${time ? ` ${time}` : ''}\n${content}`.trim()
      const fallback = text
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n')
      return {
        text,
        fallback,
        summary: {
          label: T('chat.analysisQuoteLabel'),
          title: `${chatName} · ${sender}`,
          detail: time,
          body: content || text,
        },
      }
    }

    function buildMessagesQuote(messages, chat, T) {
      const chatName = chat?.name || chat?.id || ''
      const entries = Array.isArray(messages) ? messages : []
      let text = entries.map((message) => buildMessageQuote(message, chat, T).text).join('\n\n')
      if (text.length > MAX_MARKDOWN_CHARS) text = `${text.slice(0, MAX_MARKDOWN_CHARS)}\n…`
      const fallback = text
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n')
      const times = entries
        .map((message) => Number(message?.sendTime) || 0)
        .filter((time) => time > 0)
      const range =
        times.length > 1
          ? `${formatFullTime(Math.min(...times), T)} ~ ${formatFullTime(Math.max(...times), T)}`
          : times.length === 1
            ? formatFullTime(times[0], T)
            : ''
      const preview = entries
        .map((message) =>
          String(message?.markdownText || message?.text || '').replace(/\s+/g, ' ').trim(),
        )
        .filter(Boolean)
        .join(' / ')
        .slice(0, 500)
      const countLabel = T('chat.analysisQuoteMessages', { count: entries.length })
      return {
        text,
        fallback,
        summary: {
          label: T('chat.analysisQuoteLabel'),
          title: `${chatName} · ${countLabel}`,
          detail: range,
          body: preview || countLabel,
        },
      }
    }

    function buildRangeQuote(payload, T) {
      const periodKey =
        payload.period === 'week'
          ? 'chat.summaryPeriod.week'
          : payload.period === 'all'
            ? 'chat.summaryPeriod.all'
            : 'chat.summaryPeriod.today'
      const text = String(payload.text || '')
      const fallback =
        String(payload.fallback || '') ||
        text
          .split('\n')
          .map((line) => `> ${line}`)
          .join('\n')
      return {
        text,
        fallback,
        summary: {
          label: T('chat.analysisQuoteLabel'),
          title: `${payload.chatName || payload.chatId} · ${T(periodKey)}`,
          detail: `${formatFullTime(payload.start, T)} ~ ${formatFullTime(payload.end, T)}`,
          body:
            payload.preview ||
            T('chat.analysisQuoteMessages', { count: payload.included ?? 0 }),
        },
      }
    }

    function insertQuoteIntoSession({ sessionsService, conversationService, sessionId, quote }) {
      try {
        const actx =
          sessionsService && typeof sessionsService.scope === 'function'
            ? sessionsService.scope(sessionId)
            : undefined
        const conversation =
          (actx && typeof actx.get === 'function' ? actx.get('conversation') : undefined) ||
          conversationService
        const input =
          actx && conversation && conversation.input && typeof conversation.input.for === 'function'
            ? conversation.input.for(actx)
            : undefined
        if (
          input &&
          typeof input.insertQuote === 'function' &&
          input.insertQuote(quote.text, quote.summary)
        ) {
          if (typeof input.focus === 'function') {
            try {
              input.focus()
            } catch {
              /* focus is best effort */
            }
          }
          return { applied: true, fallback: false }
        }
        const binding =
          sessionsService && typeof sessionsService.binding === 'function'
            ? sessionsService.binding(sessionId)
            : undefined
        if (
          binding &&
          conversation &&
          conversation.input &&
          typeof conversation.input.requestDraftInitialization === 'function'
        ) {
          const result = conversation.input.requestDraftInitialization(binding, {
            prompt: quote.fallback,
            whenDraftExists: 'append',
          })
          if (result === 'applied') {
            if (input && typeof input.focus === 'function') {
              try {
                input.focus()
              } catch {
                /* focus is best effort */
              }
            }
            return { applied: true, fallback: true }
          }
        }
        return { applied: false, error: 'The session composer is unavailable' }
      } catch (error) {
        return { applied: false, error: errorMessage(error) }
      }
    }

    function FixedAnalysisConversationView({ renderSlot }) {
      return renderSlot('conversation.session', { view: 'chat' })
    }

    const ANALYSIS_CONVERSATION_SLOTS = { views: FixedAnalysisConversationView }

    function EmbeddedAnalysisSession({
      chatId,
      sessionId,
      T,
      sessionsService,
      conversationService,
      renderFactorySlot,
      SessionProvider,
      pendingQuote,
      onQuoteApplied,
      onSessionUnavailable,
    }) {
      const [chatReference, setChatReference] = useState(null)
      const [error, setError] = useState('')
      const quoteAppliedRef = useRef('')

      useEffect(() => {
        setChatReference(null)
        setError('')
        if (!sessionId) return undefined
        if (!sessionsService || typeof sessionsService.retain !== 'function') {
          setError(T('chat.analysisUnavailable'))
          return undefined
        }
        let disposed = false
        let reference
        const handleFailure = (caught) => {
          if (disposed) return
          if (isUnknownSessionError(caught)) {
            setChatReference(null)
            if (typeof onSessionUnavailable === 'function') {
              try {
                void onSessionUnavailable(chatId, sessionId)
              } catch {
                /* best effort */
              }
            }
            return
          }
          setError(errorMessage(caught))
        }
        try {
          reference = sessionsService.retain(sessionId, {
            source: 'dshXiezuoAnalysis',
            facets: { conversation: true },
          })
          if (disposed) {
            if (reference && typeof reference.release === 'function') reference.release()
            return undefined
          }
          setChatReference({ sessionId, reference })
          if (reference && reference.ready && typeof reference.ready.then === 'function') {
            reference.ready.catch(handleFailure)
          }
        } catch (caught) {
          handleFailure(caught)
        }
        return () => {
          disposed = true
          if (reference && typeof reference.release === 'function') reference.release()
        }
      }, [sessionId, sessionsService, chatId, onSessionUnavailable, T])

      useEffect(() => {
        if (!chatReference || !pendingQuote || pendingQuote.chatId !== chatId) return undefined
        if (quoteAppliedRef.current === pendingQuote.key) return undefined
        let cancelled = false
        const apply = async () => {
          try {
            if (
              chatReference.reference.ready &&
              typeof chatReference.reference.ready.then === 'function'
            ) {
              await chatReference.reference.ready
            }
            if (cancelled) return
            await new Promise((resolve) => setTimeout(resolve, 0))
            if (cancelled) return
            const result = insertQuoteIntoSession({
              sessionsService,
              conversationService,
              sessionId,
              quote: pendingQuote,
            })
            if (cancelled) return
            if (!result.applied) {
              setError(result.error || T('chat.analysisUnavailable'))
              return
            }
            quoteAppliedRef.current = pendingQuote.key
            if (typeof onQuoteApplied === 'function') onQuoteApplied(pendingQuote.key)
          } catch (caught) {
            if (!cancelled && !isUnknownSessionError(caught)) setError(errorMessage(caught))
          }
        }
        void apply()
        return () => {
          cancelled = true
        }
      }, [
        chatReference,
        pendingQuote,
        chatId,
        sessionId,
        sessionsService,
        conversationService,
        onQuoteApplied,
        T,
      ])

      const canRenderNative =
        chatReference &&
        typeof renderFactorySlot === 'function' &&
        typeof SessionProvider === 'function'
      if (!canRenderNative) {
        return h(
          'div',
          { className: 'dxz-analysis-placeholder' },
          error ||
            (!renderFactorySlot || !SessionProvider
              ? T('chat.analysisUnavailable')
              : T('chat.analysisLoading')),
        )
      }
      return h(
        'div',
        { className: 'dxz-analysis-session' },
        error ? h('div', { className: 'dxz-warn', role: 'alert' }, error) : null,
        h(
          'div',
          { className: 'dxz-analysis-native' },
          h(
            SessionProvider,
            { session: chatReference.reference },
            renderFactorySlot(
              'conversation.content',
              {
                variant: 'embedded',
                phase: 'active',
                hero: false,
                onWorkspaceSelected: async () => {},
              },
              { slots: ANALYSIS_CONVERSATION_SLOTS },
            ),
          ),
        ),
      )
    }

    function Panel({ t, onBack, openSession, sessionsService, conversationService, renderFactorySlot, SessionProvider, useContextMenu, menuBridge, contextMenusService, getSessionsService, getConversationService, getDshTasks }) {
      const T = useCallback((key, vars) => interp(t(key), vars), [t])
      const resolveSessionsService = () =>
        sessionsService || (typeof getSessionsService === 'function' ? getSessionsService() : undefined)
      const resolveConversationService = () =>
        conversationService ||
        (typeof getConversationService === 'function' ? getConversationService() : undefined)
      const useMenuHook = typeof useContextMenu === 'function' ? useContextMenu : useNoopContextMenu
      const menuBindings = useMenuHook()
      const menuTriggerProps = (target, handlers = {}) => {
        if (menuBindings && typeof menuBindings.getTriggerProps === 'function') {
          return menuBindings.getTriggerProps(target, handlers)
        }
        return handlers
      }
      const [server, setServer] = useState(null)
      const [phase, setPhase] = useState('loading')
      const [error, setError] = useState('')
      const [activeId, setActiveId] = useState('')
      const [messages, setMessages] = useState([])
      const [messagesFor, setMessagesFor] = useState('')
      const [drafts, setDrafts] = useState({})
      const [sendingId, setSendingId] = useState('')
      const [sendError, setSendError] = useState({ chatId: '', message: '' })
      const [filter, setFilter] = useState('')
      const [searchQuery, setSearchQuery] = useState('')
      const [searchIndex, setSearchIndex] = useState(0)
      const [view, setView] = useState('chats')
      const [statsGroupId, setStatsGroupId] = useState('')
      const [refreshing, setRefreshing] = useState(false)
      const [saving, setSaving] = useState(false)
      const [saveError, setSaveError] = useState('')
      const [actionError, setActionError] = useState('')
      const [pollError, setPollError] = useState('')
      const [preview, setPreview] = useState(null)
      const [showList, setShowList] = useState(false)
      const [listCollapsed, setListCollapsed] = useState(readListCollapsed)
      const [summaryOpen, setSummaryOpen] = useState(false)
      const [summaryBusy, setSummaryBusy] = useState('')
      const [atBottom, setAtBottom] = useState(true)
      const [searchOpen, setSearchOpen] = useState(false)
      const [threadTab, setThreadTab] = useState('chat')
      const [analysisSessions, setAnalysisSessions] = useState({})
      const [analysisBusyChat, setAnalysisBusyChat] = useState('')
      const [analysisError, setAnalysisError] = useState('')
      const [analysisPendingQuote, setAnalysisPendingQuote] = useState(null)
      const [selectionMode, setSelectionMode] = useState(false)
      const [selectedIds, setSelectedIds] = useState([])

      const activeIdRef = useRef('')
      const viewRef = useRef('chats')
      const listRef = useRef(null)
      const nearBottomRef = useRef(true)
      const pollBusyRef = useRef(false)
      const pollFailuresRef = useRef(0)
      const mountedRef = useRef(true)
      const textareaRef = useRef(null)
      const summaryRef = useRef(null)
      const searchInputRef = useRef(null)
      activeIdRef.current = activeId
      viewRef.current = view
      const draft = activeId ? (drafts[activeId] ?? '') : ''
      const sending = sendingId === activeId

      const setDraftFor = useCallback((chatId, value) => {
        if (!chatId) return
        setDrafts((previous) => {
          if ((previous[chatId] ?? '') === value) return previous
          const next = { ...previous }
          if (value) next[chatId] = value
          else delete next[chatId]
          return next
        })
      }, [])

      const setListCollapsedPersisted = useCallback((collapsed) => {
        storeListCollapsed(collapsed)
        setListCollapsed(collapsed)
      }, [])

      useEffect(() => {
        mountedRef.current = true
        return () => {
          mountedRef.current = false
        }
      }, [])

      const applyServer = useCallback((payload) => {
        if (!mountedRef.current || !payload) return
        setServer(payload)
        const chats = Array.isArray(payload.chats) ? payload.chats : []
        setActiveId((previous) => {
          if (previous && chats.some((chat) => chat.id === previous)) return previous
          if (payload.activeChatId && chats.some((chat) => chat.id === payload.activeChatId)) {
            return payload.activeChatId
          }
          return chats[0]?.id ?? ''
        })
      }, [])

      const loadState = useCallback(async () => {
        setPhase('loading')
        setError('')
        try {
          const response = await fetch(API, {
            method: 'GET',
            headers: { accept: 'application/json' },
            credentials: 'include',
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload || payload.ok !== true) {
            throw new Error(payload?.error || `HTTP ${response.status}`)
          }
          applyServer(payload)
          setPhase('ready')
          return payload
        } catch (caught) {
          if (mountedRef.current) {
            setError(errorMessage(caught))
            setPhase('error')
          }
          return null
        }
      }, [applyServer])

      useEffect(() => {
        void loadState()
      }, [loadState])

      const poll = useCallback(async () => {
        if (pollBusyRef.current) return
        pollBusyRef.current = true
        const chatId = viewRef.current === 'chats' ? activeIdRef.current : ''
        let failed = false
        try {
          const response = await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ op: 'poll', chatId }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload || payload.ok !== true) {
            failed = true
            return
          }
          pollFailuresRef.current = 0
          setPollError('')
          applyServer(payload)
          if (chatId && chatId === activeIdRef.current && Array.isArray(payload.messages)) {
            setMessages(payload.messages)
            setMessagesFor(chatId)
          }
        } catch {
          failed = true
        } finally {
          pollBusyRef.current = false
          if (failed) {
            pollFailuresRef.current += 1
            if (pollFailuresRef.current >= 3) setPollError(T('panel.connectionLost'))
          }
        }
      }, [applyServer, T])

      useEffect(() => {
        if (phase !== 'ready') return undefined
        if (typeof setInterval !== 'function') return undefined
        const timer = setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) return
          void poll()
        }, 3000)
        return () => clearInterval(timer)
      }, [phase, poll])

      useEffect(() => {
        if (!activeId || view !== 'chats' || !server?.configured) return undefined
        let cancelled = false
        setMessages([])
        setMessagesFor('')
        nearBottomRef.current = true
        setAtBottom(true)
        ;(async () => {
          try {
            const response = await fetch(API, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              credentials: 'include',
              body: JSON.stringify({ op: 'poll', chatId: activeId }),
            })
            const payload = await response.json().catch(() => null)
            if (cancelled || !mountedRef.current) return
            if (!response.ok || !payload || payload.ok !== true) return
            applyServer(payload)
            if (payload.messages && activeIdRef.current === activeId) {
              setMessages(payload.messages)
              setMessagesFor(activeId)
            }
          } catch {
            /* the next poll retries */
          }
        })()
        return () => {
          cancelled = true
        }
      }, [activeId, view, server?.configured, applyServer])

      useEffect(() => {
        const element = listRef.current
        if (!element) return
        if (nearBottomRef.current) element.scrollTop = element.scrollHeight
      }, [messages])

      const onMessagesScroll = useCallback(() => {
        const element = listRef.current
        if (!element) return
        const bottom = element.scrollHeight - element.scrollTop - element.clientHeight < 120
        nearBottomRef.current = bottom
        setAtBottom(bottom)
      }, [])

      const jumpToLatest = useCallback(() => {
        const element = listRef.current
        if (!element) return
        nearBottomRef.current = true
        element.scrollTop = element.scrollHeight
        setAtBottom(true)
      }, [])

      const send = useCallback(async () => {
        const chatId = activeId
        const value = draft.trim()
        if (!value || !chatId || sendingId === chatId) return
        setSendingId(chatId)
        setSendError({ chatId: '', message: '' })
        try {
          const response = await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ op: 'send', chatId, text: value }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload || payload.ok !== true) {
            throw new Error(payload?.error || `HTTP ${response.status}`)
          }
          if (!mountedRef.current) return
          setDrafts((previous) => {
            if ((previous[chatId] ?? '') !== draft) return previous
            const next = { ...previous }
            delete next[chatId]
            return next
          })
          if (payload.state) applyServer(payload.state)
          if (Array.isArray(payload.messages) && activeIdRef.current === chatId) {
            setMessages(payload.messages)
            setMessagesFor(chatId)
            nearBottomRef.current = true
            setAtBottom(true)
          }
        } catch (caught) {
          if (!mountedRef.current) return
          const remaining = typeof caught?.remainingText === 'string' ? caught.remainingText : ''
          const sentChunks = Number(caught?.sentChunks) || 0
          if (remaining && sentChunks > 0) {
            setDrafts((previous) => {
              if ((previous[chatId] ?? '').trim() !== value) return previous
              return { ...previous, [chatId]: remaining }
            })
          }
          const message =
            sentChunks > 0
              ? T('chat.partialSent', { sent: sentChunks, message: errorMessage(caught) })
              : errorMessage(caught)
          setSendError({ chatId, message })
        } finally {
          if (mountedRef.current) setSendingId((previous) => (previous === chatId ? '' : previous))
        }
      }, [draft, activeId, sendingId, applyServer, setDrafts, T])

      useEffect(() => {
        const element = textareaRef.current
        if (!element) return
        if (!draft) {
          element.style.height = 'auto'
          return
        }
        element.style.height = 'auto'
        element.style.height = `${Math.min(element.scrollHeight, 160)}px`
      }, [draft])

      const onComposerKeyDown = useCallback(
        (event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing) {
            event.preventDefault()
            void send()
          }
        },
        [send],
      )

      const refresh = useCallback(async (chatIdOverride = '') => {
        if (refreshing) return
        setRefreshing(true)
        setActionError('')
        try {
          const targetId = String(chatIdOverride || activeIdRef.current || '')
          const response = await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ op: 'refresh', chatId: targetId }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload || payload.ok !== true) {
            throw new Error(payload?.error || `HTTP ${response.status}`)
          }
          applyServer(payload)
          if (targetId) {
            const second = await fetch(API, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              credentials: 'include',
              body: JSON.stringify({ op: 'poll', chatId: targetId }),
            })
            const secondPayload = await second.json().catch(() => null)
            if (!second.ok || !secondPayload || secondPayload.ok !== true) {
              throw new Error(secondPayload?.error || `HTTP ${second.status}`)
            }
            applyServer(secondPayload)
            if (Array.isArray(secondPayload.messages) && activeIdRef.current === targetId) {
              setMessages(secondPayload.messages)
              setMessagesFor(targetId)
            }
          }
        } catch (caught) {
          if (mountedRef.current) {
            setActionError(T('panel.actionFailed', { message: errorMessage(caught) }))
          }
        } finally {
          if (mountedRef.current) setRefreshing(false)
        }
      }, [refreshing, applyServer, T])

      const saveSettings = useCallback(async (form) => {
        setSaving(true)
        setSaveError('')
        try {
          const response = await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ op: 'save', ...form }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload || payload.ok !== true) {
            throw new Error(payload?.error || `HTTP ${response.status}`)
          }
          if (!mountedRef.current) return
          applyServer(payload)
          if (payload.chatsError) {
            // Stay on the form so the credential / permission problem is
            // visible next to the fields the user just submitted.
            setSaveError(payload.chatsError)
            return
          }
          setView('chats')
          setMessages([])
          setMessagesFor('')
          setActionError('')
          void poll()
        } catch (caught) {
          if (mountedRef.current) setSaveError(errorMessage(caught))
        } finally {
          if (mountedRef.current) setSaving(false)
        }
      }, [applyServer, poll])

      const reconnect = useCallback(async () => {
        setActionError('')
        try {
          const response = await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ op: 'reconnect' }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload || payload.ok !== true) {
            throw new Error(payload?.error || `HTTP ${response.status}`)
          }
          applyServer(payload)
        } catch (caught) {
          if (mountedRef.current) {
            setActionError(T('panel.actionFailed', { message: errorMessage(caught) }))
          }
        }
      }, [applyServer, T])

      const searchNeedle = searchQuery.trim().toLowerCase()
      const searchMatches = searchNeedle
        ? messages
            .filter((message) => {
              const haystack = [message.text, message.markdownText, message.quoteText, message.senderName]
                .filter(Boolean)
                .join('\n')
                .toLowerCase()
              return haystack.includes(searchNeedle)
            })
            .map((message) => message.id)
        : []
      const currentMatchId =
        searchMatches.length > 0 ? searchMatches[Math.min(searchIndex, searchMatches.length - 1)] : ''

      useEffect(() => {
        setPreview(null)
        setSummaryOpen(false)
        setSearchOpen(false)
        setSearchQuery('')
        setSearchIndex(0)
        setThreadTab('chat')
        setAnalysisPendingQuote(null)
        setAnalysisError('')
        setSelectionMode(false)
        setSelectedIds([])
      }, [activeId, view])

      useEffect(() => {
        if (!searchOpen) return
        const input = searchInputRef.current
        if (input && typeof input.focus === 'function') input.focus()
      }, [searchOpen, activeId])

      useEffect(() => {
        if (!preview || typeof window === 'undefined') return undefined
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setPreview(null)
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [preview])

      useEffect(() => {
        if (!summaryOpen || typeof document === 'undefined') return undefined
        const onPointerDown = (event) => {
          const node = summaryRef.current
          if (!node || node.contains(event.target)) return
          setSummaryOpen(false)
        }
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setSummaryOpen(false)
        }
        document.addEventListener('mousedown', onPointerDown)
        document.addEventListener('touchstart', onPointerDown)
        window.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('mousedown', onPointerDown)
          document.removeEventListener('touchstart', onPointerDown)
          window.removeEventListener('keydown', onKeyDown)
        }
      }, [summaryOpen])

      useEffect(() => {
        setSearchQuery('')
        setSearchIndex(0)
      }, [activeId])

      useEffect(() => {
        if (searchIndex >= searchMatches.length) setSearchIndex(0)
      }, [searchMatches.length, searchIndex])

      useEffect(() => {
        if (!searchQuery.trim() || !currentMatchId) return
        const container = listRef.current
        if (!container) return
        const node = [...container.querySelectorAll('[data-msg-id]')].find(
          (element) => element.dataset.msgId === currentMatchId,
        )
        if (!node) return
        nearBottomRef.current = false
        setAtBottom(false)
        const containerRect = container.getBoundingClientRect()
        const nodeRect = node.getBoundingClientRect()
        const top =
          container.scrollTop +
          (nodeRect.top - containerRect.top) -
          container.clientHeight / 2 +
          nodeRect.height / 2
        const target = Math.max(0, Math.min(top, container.scrollHeight))
        if (typeof container.scrollTo === 'function') {
          container.scrollTo({ top: target, behavior: 'smooth' })
        } else {
          container.scrollTop = target
        }
      }, [searchQuery, currentMatchId, messagesFor])

      const clearCache = useCallback(async () => {
        const response = await fetch(API, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ op: 'clearCache' }),
        })
        const payload = await response.json().catch(() => null)
        if (!response.ok || !payload || payload.ok !== true) {
          throw new Error(payload?.error || `HTTP ${response.status}`)
        }
        applyServer(payload)
        setMessages([])
        setMessagesFor('')
        setSearchQuery('')
        setSearchIndex(0)
        setActionError('')
        setPollError('')
        return payload
      }, [applyServer])

      const summarizeChat = async (period, chatIdOverride = '') => {
        const chatId = String(chatIdOverride || activeId || '')
        if (!chatId || summaryBusy) return
        setSummaryOpen(false)
        setSummaryBusy(period)
        setActionError('')
        try {
          const response = await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ op: 'summarizeChat', chatId, period }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload || payload.ok !== true) {
            throw new Error(payload?.error || `HTTP ${response.status}`)
          }
          if (!mountedRef.current) return
          if (payload.sessionId) {
            if (typeof openSession === 'function') {
              openSession(payload.sessionId)
            } else {
              try {
                if (typeof window !== 'undefined' && window.dispatchEvent) {
                  window.dispatchEvent(
                    new window.CustomEvent('dsh:open-session', { detail: { sessionId: payload.sessionId } }),
                  )
                }
              } catch {
                /* no navigation surface */
              }
            }
          }
        } catch (caught) {
          if (mountedRef.current) {
            setActionError(T('chat.summaryFailed', { message: errorMessage(caught) }))
          }
        } finally {
          if (mountedRef.current) setSummaryBusy('')
        }
      }

      const ensureAnalysisSession = useCallback(
        async (chatId, fresh = false) => {
          if (!chatId) throw new Error('chat is unavailable')
          if (mountedRef.current) {
            setAnalysisBusyChat(chatId)
            setAnalysisError('')
          }
          try {
            const response = await fetch(API, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                op: 'ensureAnalysis',
                chatId,
                ...(fresh ? { fresh: true } : {}),
              }),
            })
            const payload = await response.json().catch(() => null)
            if (!response.ok || !payload || payload.ok !== true) {
              throw new Error(payload?.error || `HTTP ${response.status}`)
            }
            const sessionId = String(payload.sessionId || '')
            if (!sessionId) throw new Error('analysis session is missing')
            const liveSessions = resolveSessionsService()
            if (liveSessions && typeof liveSessions.refresh === 'function') {
              try {
                await liveSessions.refresh()
              } catch {
                /* retention below reports an unknown session if refresh failed */
              }
            }
            if (mountedRef.current) {
              setAnalysisSessions((previous) => ({ ...previous, [chatId]: sessionId }))
            }
            return sessionId
          } catch (caught) {
            if (mountedRef.current) {
              setAnalysisError(T('chat.analysisFailed', { message: errorMessage(caught) }))
            }
            throw caught
          } finally {
            if (mountedRef.current) {
              setAnalysisBusyChat((previous) => (previous === chatId ? '' : previous))
            }
          }
        },
        [sessionsService, T],
      )

      const recoverAnalysisSession = useCallback(
        async (chatId, staleSessionId) => {
          if (!chatId) return ''
          try {
            return await ensureAnalysisSession(chatId, true)
          } catch {
            return ''
          }
        },
        [ensureAnalysisSession],
      )

      const handleQuoteApplied = useCallback((key) => {
        setAnalysisPendingQuote((previous) =>
          previous && previous.key === key ? null : previous,
        )
      }, [])

      const startAnalysisQuote = (chatId, quote) => {
        if (!chatId) return
        const pending = {
          chatId,
          key: `quote:${chatId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
          ...quote,
        }
        setActiveId(chatId)
        setShowList(false)
        setThreadTab('analysis')
        setAnalysisError('')
        setSelectionMode(false)
        setSelectedIds([])
        void ensureAnalysisSession(chatId)
          .then(() => {
            if (mountedRef.current) setAnalysisPendingQuote(pending)
          })
          .catch(() => {})
      }

      const quoteRangeForAnalysis = async (chatId, period) => {
        if (!chatId) return
        setActiveId(chatId)
        setShowList(false)
        setThreadTab('analysis')
        setAnalysisError('')
        setSelectionMode(false)
        setSelectedIds([])
        try {
          await ensureAnalysisSession(chatId)
          const response = await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ op: 'quoteChat', chatId, period }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload || payload.ok !== true || !payload.quote) {
            throw new Error(payload?.error || `HTTP ${response.status}`)
          }
          const quote = buildRangeQuote(payload.quote, T)
          if (mountedRef.current) {
            setAnalysisPendingQuote({
              chatId,
              key: `range:${chatId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
              ...quote,
            })
          }
        } catch (caught) {
          if (mountedRef.current) {
            setAnalysisError(T('chat.analysisFailed', { message: errorMessage(caught) }))
          }
        }
      }

      const addMessagesToTasks = async (target = {}) => {
        const tasksService = typeof getDshTasks === 'function' ? getDshTasks() : undefined
        if (!tasksService || typeof tasksService.addTodo !== 'function') return
        const chatId = String(target.chatId || '')
        if (!chatId) return
        const selected = Array.isArray(target.selectedIds) ? target.selectedIds.filter(Boolean) : []
        const entries = selected.length > 0
          ? messages.filter((message) => selected.includes(message.id))
          : [{
              id: target.messageId || '',
              chatId,
              senderId: target.senderId || '',
              senderName: target.senderName || '',
              senderType: target.senderType || '',
              sendTime: Number(target.sendTime) || 0,
              text: target.text || '',
              markdownText: target.markdownText || '',
              quoteText: target.quoteText || '',
              images: Array.isArray(target.images) ? target.images : [],
            }]
        if (entries.length === 0) return
        const chat = (server?.chats ?? []).find((item) => item.id === chatId)
        const chatName = target.chatName || chat?.name || chatId
        let added = 0
        try {
          for (const message of entries) {
            const human = message.senderType === 'user'
            const sender = message.senderName || message.senderId || (human ? T('chat.member') : T('chat.bot'))
            const senderLabel = human ? sender : T('chat.todoBotSender', { name: sender })
            const body = String(message.text || message.markdownText || '').replace(/\s+/g, ' ').trim()
            const preview = body.length > 80 ? `${body.slice(0, 79)}…` : body
            const title = preview
              ? T('chat.todoTitle', { sender, text: preview })
              : T('chat.todoTitleFallback', { chat: chatName })
            const lines = [
              T('chat.todoNoteChat', { name: chatName }),
              T('chat.todoNoteSender', { name: senderLabel }),
              message.sendTime ? T('chat.todoNoteTime', { time: formatFullTime(message.sendTime, T) }) : '',
              T('chat.todoNoteMessage', { text: body || T('chat.todoEmptyMessage') }),
            ]
            if (message.quoteText) {
              lines.push(T('chat.todoNoteQuote', { text: String(message.quoteText).trim() }))
            }
            const imageNames = (Array.isArray(message.images) ? message.images : [])
              .map((item) => item?.name)
              .filter(Boolean)
            if (imageNames.length > 0) {
              lines.push(T('chat.todoNoteImages', { names: imageNames.join(', ') }))
            }
            await tasksService.addTodo({
              title,
              note: lines.filter(Boolean).join('\n'),
              sessionId: analysisSessions[chatId] || undefined,
              source: 'right-click',
            })
            added += 1
          }
          if (mountedRef.current) {
            setActionError('')
            if (contextMenusService && typeof contextMenusService.notify === 'function') {
              contextMenusService.notify(
                added > 1 ? T('chat.todoAddedMany', { count: added }) : T('chat.todoAdded'),
                true,
              )
            }
          }
        } catch (caught) {
          if (mountedRef.current) {
            setActionError(T('chat.todoFailed', { message: errorMessage(caught) }))
          }
        }
      }

      useEffect(() => {
        if (!menuBridge) return undefined
        const notifyCopy = (ok) => {
          if (contextMenusService && typeof contextMenusService.notify === 'function') {
            contextMenusService.notify(T(ok ? 'menu.copied' : 'menu.copyFailed'), Boolean(ok))
          }
        }
        const chatAction = (action, target = {}) => {
          const chatId = String(target.chatId || '')
          if (!chatId) return
          if (action === 'analyze') {
            setActiveId(chatId)
            setShowList(false)
            setThreadTab('analysis')
            setAnalysisError('')
            void ensureAnalysisSession(chatId).catch(() => {})
            return
          }
          if (action === 'quote') {
            void quoteRangeForAnalysis(chatId, String(target.period || 'today'))
            return
          }
          if (action === 'summarize') {
            void summarizeChat(String(target.period || 'today'), chatId)
            return
          }
          if (action === 'statistics') {
            setActiveId(chatId)
            setShowList(false)
            setStatsGroupId(chatId)
            setView('stats')
            return
          }
          if (action === 'refresh') {
            setActiveId(chatId)
            setShowList(false)
            void refresh(chatId)
            return
          }
          if (action === 'copyName') {
            void copyTextToClipboard(String(target.name || chatId)).then(notifyCopy)
          }
        }
        const messageAction = (action, target = {}) => {
          const chatId = String(target.chatId || '')
          if (!chatId) return
          if (action === 'previewImage') {
            const images = Array.isArray(target.images) ? target.images : []
            const image = images.find((item) => item && item.url)
            if (image) setPreview({ url: image.url, name: image.name || '' })
            return
          }
          if (action === 'copyText') {
            const text = String(target.text || '')
            if (text) void copyTextToClipboard(text).then(notifyCopy)
            return
          }
          if (action === 'addTodo') {
            void addMessagesToTasks(target)
            return
          }
          if (action === 'quote') {
            void quoteRangeForAnalysis(chatId, String(target.period || 'today'))
            return
          }
          if (action === 'toggleSelect') {
            setSelectionMode(true)
            setSelectedIds((previous) =>
              previous.includes(target.messageId)
                ? previous.filter((id) => id !== target.messageId)
                : [...previous, target.messageId],
            )
            return
          }
          if (action === 'selectAll') {
            setSelectionMode(true)
            setSelectedIds(messages.map((message) => message.id))
            return
          }
          if (action === 'cancelSelect') {
            setSelectionMode(false)
            setSelectedIds([])
            return
          }
          if (action === 'analyze') {
            if (target.isGroup === false) return
            const chat = { id: chatId, name: target.chatName || chatId, type: 'group' }
            const selected = Array.isArray(target.selectedIds) ? target.selectedIds : []
            if (selected.length > 0) {
              const entries = messages.filter((message) => selected.includes(message.id))
              if (entries.length > 0) {
                startAnalysisQuote(chatId, buildMessagesQuote(entries, chat, T))
              }
              return
            }
            const message = {
              id: target.messageId || '',
              senderId: target.senderId || '',
              senderName: target.senderName || '',
              senderType: target.senderType || '',
              sendTime: Number(target.sendTime) || 0,
              text: target.text || '',
              markdownText: target.markdownText || '',
              markdown: Boolean(target.markdown),
              quoteText: target.quoteText || '',
            }
            startAnalysisQuote(chatId, buildMessageQuote(message, chat, T))
          }
        }
        menuBridge.chatAction = chatAction
        menuBridge.messageAction = messageAction
        return () => {
          if (menuBridge.chatAction === chatAction) menuBridge.chatAction = null
          if (menuBridge.messageAction === messageAction) menuBridge.messageAction = null
        }
      })

      if (phase === 'loading') {
        return h(
          'div',
          { className: 'dxz-root' },
          h('div', { className: 'dxz-empty' }, h('div', { className: 'dxz-empty-title' }, T('panel.loading'))),
        )
      }
      if (phase === 'error') {
        return h(
          'div',
          { className: 'dxz-root' },
          h(
            'div',
            { className: 'dxz-empty' },
            h('div', { className: 'dxz-empty-title' }, T('panel.loadError', { message: error })),
            h(
              'div',
              { className: 'dxz-actions' },
              h('button', { type: 'button', className: 'dxz-btn dxz-btn-primary', onClick: () => void loadState() }, T('panel.retry')),
              onBack
                ? h('button', { type: 'button', className: 'dxz-btn dxz-btn-ghost', onClick: onBack }, T('panel.back'))
                : null,
            ),
          ),
        )
      }

      const configured = Boolean(server?.configured)
      if (!configured || view === 'settings') {
        return h(SettingsView, {
          key: configured ? 'settings' : 'setup',
          t,
          mode: configured ? 'settings' : 'setup',
          server,
          saving,
          error: saveError,
          onSave: (form) => void saveSettings(form),
          onCancel: configured ? () => setView('chats') : onBack,
          onReconnect: reconnect,
          onRefreshChats: () => void refresh(),
          onClearCache: clearCache,
        })
      }
      if (view === 'stats') {
        return h(StatsView, {
          key: statsGroupId || 'stats',
          t,
          initialGroupId: statsGroupId,
          onBack: () => {
            setView('chats')
            setStatsGroupId('')
          },
          openSession,
          onClearCache: clearCache,
        })
      }

      const online = Boolean(server?.connection?.connected)
      const failed = server?.status === 'error'
      const chats = (server?.chats ?? []).filter((chat) => {
        const keyword = filter.trim().toLowerCase()
        if (!keyword) return true
        return String(chat.name || '').toLowerCase().includes(keyword) || String(chat.id).toLowerCase().includes(keyword)
      })
      const activeChat = (server?.chats ?? []).find((chat) => chat.id === activeId)
      const messagesReady = messagesFor === activeId
      const analysisActive = Boolean(
        activeChat && activeChat.type === 'group' && threadTab === 'analysis',
      )
      const analysisSessionId =
        activeChat && activeChat.type === 'group' ? analysisSessions[activeChat.id] || '' : ''
      const analysisBusy = Boolean(activeChat && analysisBusyChat === activeChat.id)

      const openAnalysisTab = (chatId) => {
        if (!chatId) return
        setThreadTab('analysis')
        setAnalysisError('')
        void ensureAnalysisSession(chatId).catch(() => {})
      }
      const retryAnalysis = () => {
        if (!activeChat || activeChat.type !== 'group') return
        ensureAnalysisSession(activeChat.id).catch(() => {})
      }
      const timeline = []
      let lastDay = ''
      let lastTime = 0
      for (const message of messages) {
        const day = new Date(message.sendTime || 0).toDateString()
        if (day !== lastDay) {
          timeline.push(
            h('div', { key: `day:${day}:${message.id}`, className: 'dxz-day' }, dayLabel(message.sendTime, T)),
          )
          lastDay = day
          lastTime = 0
        }
        const showTime = !lastTime || (message.sendTime || 0) - lastTime > 5 * 60 * 1000
        if (showTime) lastTime = message.sendTime || lastTime
        const self = Boolean(message.self)
        const senderName = self
          ? T('chat.self')
          : message.senderName ||
            (message.senderType === 'user' ? T('chat.member') : T('chat.bot'))
        const metaText = showTime
          ? `${senderName}${message.sendTime ? ` · ${formatTime(message.sendTime, T)}` : ''}`
          : senderName
        const bubble = []
        const media = Array.isArray(message.media) ? message.media : []
        const images = media.filter((item) => item.type === 'image' && item.url)
        if (message.quoteText) {
          bubble.push(
            h(
              'div',
              { key: 'quote', className: 'dxz-quote', title: message.quoteText },
              h('span', { className: 'dxz-quote-label' }, T('chat.quote')),
              highlightNodes(message.quoteText, `quote:${message.id}`, searchQuery),
            ),
          )
        }
        if (images.length > 0) {
          bubble.push(
            h(
              'div',
              { key: 'media', className: 'dxz-media' },
              images.map((item, index) =>
                h(
                  'button',
                  {
                    key: item.key || index,
                    type: 'button',
                    className: 'dxz-media-open',
                    title: T('chat.previewImage'),
                    'aria-label': T('chat.previewImage'),
                    onClick: () =>
                      setPreview({
                        url: item.url,
                        name: item.name || '',
                      }),
                  },
                  h('img', {
                    src: item.url,
                    alt: item.name || T('chat.image'),
                    loading: 'lazy',
                    decoding: 'async',
                  }),
                ),
              ),
            ),
          )
        }
        const displayText = stripRenderedMediaLabels(message.text, media)
        const markdownBody = message.markdown && message.markdownText
          ? stripRenderedMediaLabels(message.markdownText, media)
          : ''
        if (markdownBody) {
          bubble.push(
            h(
              'div',
              { key: 'text', className: 'dxz-markdown' },
              renderMarkdown(markdownBody, `md:${message.id}`, searchQuery),
            ),
          )
        } else if (displayText) {
          bubble.push(h('div', { key: 'text' }, highlightNodes(displayText, `text:${message.id}`, searchQuery)))
        }
        if (message.pending) {
          bubble.push(h('div', { key: 'pending', className: 'dxz-hint' }, T('chat.pending')))
        }
        timeline.push(
          h(
            'div',
            {
              key: message.id,
              className: 'dxz-msg',
              'data-self': self ? 'true' : undefined,
              'data-msg-id': message.id,
              'data-search-current': message.id === currentMatchId ? 'true' : undefined,
              'data-selected':
                selectionMode && selectedIds.includes(message.id) ? 'true' : undefined,
              ...menuTriggerProps(
                {
                  kind: 'xiezuoMessage',
                  value: {
                    chatId: activeChat?.id || '',
                    chatName: activeChat?.name || '',
                    isGroup: activeChat?.type === 'group',
                    messageId: message.id,
                    senderId: message.senderId || '',
                    senderName: message.senderName || '',
                    senderType: message.senderType || '',
                    sendTime: Number(message.sendTime) || 0,
                    text: message.text || '',
                    markdownText: message.markdownText || '',
                    markdown: Boolean(message.markdown),
                    quoteText: message.quoteText || '',
                    selectionMode,
                    selectedIds: selectionMode ? [...selectedIds] : [],
                    isSelected: selectedIds.includes(message.id),
                    images: images.map((item) => ({
                      url: item.url,
                      name: item.name || '',
                    })),
                  },
                },
                { tabIndex: -1 },
              ),
            },
            selectionMode && activeChat && activeChat.type === 'group'
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'dxz-msg-check',
                    'data-selected': selectedIds.includes(message.id) ? 'true' : undefined,
                    title: T(
                      selectedIds.includes(message.id)
                        ? 'chat.deselectMessage'
                        : 'chat.selectMessage',
                    ),
                    'aria-label': T(
                      selectedIds.includes(message.id)
                        ? 'chat.deselectMessage'
                        : 'chat.selectMessage',
                    ),
                    onClick: () =>
                      setSelectedIds((previous) =>
                        previous.includes(message.id)
                          ? previous.filter((id) => id !== message.id)
                          : [...previous, message.id],
                      ),
                  },
                  selectedIds.includes(message.id) ? h(IconCheck, { size: 14 }) : null,
                )
              : null,
            self ? null : h(Avatar, { name: message.senderName || senderName }),
            h(
              'div',
              { className: 'dxz-msg-body' },
              h(
                'div',
                { className: 'dxz-meta' },
                highlightNodes(metaText, `meta:${message.id}`, searchQuery),
              ),
              h('div', { className: 'dxz-bubble' }, bubble),
            ),
          ),
        )
      }

      return h(
        'div',
        { className: 'dxz-root' },
        h(
          'div',
          { className: 'dxz-top' },
          h(
            'div',
            { className: 'dxz-heading' },
            h('h2', { className: 'dxz-title' }, T('panel.title')),
            h('span', { className: 'dxz-sub' }, T('panel.subtitle')),
          ),
          h('span', { className: 'dxz-spacer' }),
          h(
            'span',
            { className: 'dxz-pill', title: server?.lastError || '' },
            h('i', { className: 'dxz-dot', 'data-state': online ? 'online' : failed ? 'error' : 'connecting' }),
            online ? T('status.online') : failed ? T('status.error') : T('status.connecting'),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dxz-icon-btn',
              title: T('stats.open'),
              'aria-label': T('stats.open'),
              onClick: () => {
                setStatsGroupId('')
                setView('stats')
              },
            },
            h(IconStats),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dxz-icon-btn',
              title: T('panel.refresh'),
              'aria-label': T('panel.refresh'),
              disabled: refreshing,
              onClick: () => void refresh(),
            },
            h(IconRefresh),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dxz-icon-btn',
              title: T('panel.settings'),
              'aria-label': T('panel.settings'),
              onClick: () => {
                setSaveError('')
                setView('settings')
              },
            },
            h(IconGear),
          ),
          onBack
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'dxz-btn dxz-btn-ghost dxz-btn-sm',
                  title: T('panel.back'),
                  'aria-label': T('panel.back'),
                  onClick: onBack,
                },
                T('panel.back'),
              )
            : null,
        ),
        h(
          'div',
          {
            className: 'dxz-main',
            'data-mobile-view': activeId && !showList ? 'thread' : 'list',
            'data-list-collapsed': listCollapsed ? 'true' : undefined,
          },
          h(
            'aside',
            { className: 'dxz-list' },
            h(
              'div',
              { className: 'dxz-list-head' },
              h(
                'div',
                { className: 'dxz-list-search' },
                h('input', {
                  className: 'dxz-input',
                  type: 'search',
                  value: filter,
                  onChange: (event) => setFilter(event.target.value),
                  placeholder: T('list.searchPlaceholder'),
                  'aria-label': T('list.searchPlaceholder'),
                }),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dxz-icon-btn dxz-list-collapse',
                    title: T('list.collapse'),
                    'aria-label': T('list.collapse'),
                    onClick: () => setListCollapsedPersisted(true),
                  },
                  h(IconBack, { size: 16 }),
                ),
              ),
            ),
            h(
              'div',
              { className: 'dxz-chats' },
              (server?.chats ?? []).length === 0
                ? h(
                    'div',
                    { className: 'dxz-empty' },
                    h(
                      'div',
                      { className: 'dxz-empty-title' },
                      server?.chatsError
                        ? T('list.failed')
                        : server?.lastChatRefreshAt
                          ? T('list.empty')
                          : T('list.loading'),
                    ),
                    server?.chatsError
                      ? h('div', { className: 'dxz-empty-text' }, T('list.failedHint'))
                      : server?.lastChatRefreshAt
                        ? h('div', { className: 'dxz-empty-text' }, T('list.emptyHint'))
                        : null,
                    server?.chatsError
                      ? h('div', { className: 'dxz-error', role: 'alert' }, server.chatsError)
                      : null,
                  )
                : chats.length === 0
                  ? h(
                      'div',
                      { className: 'dxz-empty' },
                      h('div', { className: 'dxz-empty-title' }, T('list.noMatch')),
                    )
                  : chats.map((chat) =>
                      h(
                        'button',
                        {
                          key: chat.id,
                          type: 'button',
                          className: 'dxz-chat',
                          'data-active': chat.id === activeId ? 'true' : undefined,
                          ...menuTriggerProps(
                            {
                              kind: 'xiezuoChat',
                              value: {
                                chatId: chat.id,
                                name: chat.name || chat.id,
                                type: chat.type || '',
                              },
                            },
                            {
                              onClick: () => {
                                setActiveId(chat.id)
                                setShowList(false)
                                setSendError({ chatId: '', message: '' })
                              },
                            },
                          ),
                        },
                        h(Avatar, { name: chat.name || chat.id }),
                        h(
                          'span',
                          { className: 'dxz-chat-body' },
                          h(
                            'span',
                            { className: 'dxz-chat-row' },
                            h('span', { className: 'dxz-chat-name' }, chat.name || chat.id),
                            h('span', { className: 'dxz-chat-time' }, formatTime(chat.lastTime, T)),
                          ),
                          h(
                            'span',
                            { className: 'dxz-chat-preview' },
                            h('span', { className: 'dxz-chat-preview-text' }, chat.lastMessage || T('list.noMessage')),
                            chat.unread > 0 ? h('span', { className: 'dxz-badge' }, String(chat.unread)) : null,
                          ),
                        ),
                      ),
                    ),
            ),
            listCollapsed
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'dxz-list-rail',
                    title: T('list.expand'),
                    'aria-label': T('list.expand'),
                    onClick: () => setListCollapsedPersisted(false),
                  },
                  h(IconBack, { size: 16 }),
                )
              : null,
          ),
          h(
            'section',
            { className: 'dxz-thread' },
            activeChat && activeChat.type === 'group'
              ? h(
                  'div',
                  {
                    className: 'dxz-thread-tabs',
                    role: 'tablist',
                    'aria-label': T('chat.analysisTabs'),
                  },
                  h(
                    'button',
                    {
                      type: 'button',
                      role: 'tab',
                      className: 'dxz-thread-tab',
                      'data-active': threadTab === 'chat' ? 'true' : undefined,
                      'aria-selected': threadTab === 'chat' ? 'true' : 'false',
                      'aria-label': T('chat.chatTab'),
                      onClick: () => setThreadTab('chat'),
                    },
                    T('chat.chatTab'),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      role: 'tab',
                      className: 'dxz-thread-tab',
                      'data-active': threadTab === 'analysis' ? 'true' : undefined,
                      'aria-selected': threadTab === 'analysis' ? 'true' : 'false',
                      'aria-label': T('chat.analysisTab'),
                      onClick: () => openAnalysisTab(activeChat.id),
                    },
                    T('chat.analysisTab'),
                  ),
                )
              : null,
            h(
              'div',
              {
                className: 'dxz-chat-pane',
                style: analysisActive ? { display: 'none' } : undefined,
              },
              activeChat
                ? h(
                    'div',
                    { className: 'dxz-thread-head' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dxz-mobile-back',
                      title: T('chat.backToList'),
                      'aria-label': T('chat.backToList'),
                      onClick: () => {
                        setShowList(true)
                        setSendError({ chatId: '', message: '' })
                        setSearchQuery('')
                        setSearchIndex(0)
                      },
                    },
                    h(IconBack),
                  ),
                  h(Avatar, { name: activeChat.name || activeChat.id }),
                  h('span', { className: 'dxz-thread-name' }, activeChat.name || activeChat.id),
                  h(
                    'span',
                    { className: 'dxz-thread-type' },
                    activeChat.type === 'group' ? T('chat.group') : activeChat.type === 'p2p' || activeChat.type === 'single' ? T('chat.direct') : activeChat.type || '',
                  ),
                  h('span', { className: 'dxz-spacer' }),
                  activeChat.type === 'group'
                    ? h(
                        'div',
                        { className: 'dxz-summary-wrap', ref: summaryRef },
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'dxz-btn dxz-btn-ghost dxz-btn-sm dxz-summary-btn',
                            title: T('chat.summaryHint'),
                            'aria-label': T('chat.summary'),
                            'aria-haspopup': 'menu',
                            'aria-expanded': summaryOpen ? 'true' : 'false',
                            disabled: Boolean(summaryBusy),
                            onClick: () => setSummaryOpen((open) => !open),
                          },
                          h(IconSummary),
                          summaryBusy ? T('chat.summarizing') : T('chat.summary'),
                        ),
                        summaryOpen
                          ? h(
                              'div',
                              {
                                className: 'dxz-summary-menu',
                                role: 'menu',
                                'aria-label': T('chat.summaryMenu'),
                              },
                              ['today', 'week', 'month', 'all'].map((period) =>
                                h(
                                  'button',
                                  {
                                    key: period,
                                    type: 'button',
                                    role: 'menuitem',
                                    className: 'dxz-summary-item',
                                    title: T(`chat.summaryPeriod.${period}Hint`),
                                    'aria-label': T(`chat.summaryPeriod.${period}Hint`),
                                    onClick: () => void summarizeChat(period),
                                  },
                                  T(`chat.summaryPeriod.${period}`),
                                ),
                              ),
                            )
                          : null,
                      )
                    : null,
                  searchOpen
                    ? h(
                      'div',
                      {
                        className: 'dxz-search-box',
                        onBlur: (event) => {
                          if (event.currentTarget.contains(event.relatedTarget)) return
                          setSearchOpen(false)
                          setSearchQuery('')
                          setSearchIndex(0)
                        },
                      },
                      h(IconSearch, { size: 13 }),
                      h('input', {
                        ref: searchInputRef,
                        className: 'dxz-search-input',
                        type: 'search',
                        value: searchQuery,
                        placeholder: T('chat.searchPlaceholder'),
                        'aria-label': T('chat.searchPlaceholder'),
                        onChange: (event) => {
                          setSearchQuery(event.target.value)
                          setSearchIndex(0)
                        },
                        onKeyDown: (event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            if (searchMatches.length > 0) {
                              setSearchIndex((previous) => {
                                const base = Math.min(previous, searchMatches.length - 1)
                                return (
                                  (base + (event.shiftKey ? -1 : 1) + searchMatches.length) %
                                  searchMatches.length
                                )
                              })
                            }
                          } else if (event.key === 'Escape') {
                            event.preventDefault()
                            if (searchQuery) {
                              setSearchQuery('')
                              setSearchIndex(0)
                            } else {
                              setSearchOpen(false)
                            }
                          }
                        },
                      }),
                      searchQuery.trim()
                        ? h(
                            'span',
                            { className: 'dxz-search-count', 'aria-live': 'polite' },
                            searchMatches.length > 0
                              ? `${Math.min(searchIndex, searchMatches.length - 1) + 1}/${searchMatches.length}`
                              : T('chat.searchNoMatch'),
                          )
                        : null,
                      searchQuery.trim() && searchMatches.length > 0
                        ? h(
                            'button',
                            {
                              type: 'button',
                              className: 'dxz-search-btn',
                              title: T('chat.searchPrev'),
                              'aria-label': T('chat.searchPrev'),
                              onClick: () =>
                                setSearchIndex((previous) => {
                                  const base = Math.min(previous, searchMatches.length - 1)
                                  return (base - 1 + searchMatches.length) % searchMatches.length
                                }),
                            },
                            '↑',
                          )
                        : null,
                      searchQuery.trim() && searchMatches.length > 0
                        ? h(
                            'button',
                            {
                              type: 'button',
                              className: 'dxz-search-btn',
                              title: T('chat.searchNext'),
                              'aria-label': T('chat.searchNext'),
                              onClick: () =>
                                setSearchIndex((previous) => {
                                  const base = Math.min(previous, searchMatches.length - 1)
                                  return (base + 1) % searchMatches.length
                                }),
                            },
                            '↓',
                          )
                        : null,
                      searchQuery
                        ? h(
                            'button',
                            {
                              type: 'button',
                              className: 'dxz-search-btn',
                              title: T('chat.searchClear'),
                              'aria-label': T('chat.searchClear'),
                              onClick: () => {
                                setSearchQuery('')
                                setSearchIndex(0)
                              },
                            },
                            '×',
                          )
                        : null,
                    )
                    : h(
                        'button',
                        {
                          type: 'button',
                          className: 'dxz-icon-btn dxz-search-toggle',
                          title: T('chat.searchPlaceholder'),
                          'aria-label': T('chat.searchPlaceholder'),
                          onClick: () => setSearchOpen(true),
                        },
                        h(IconSearch),
                      ),
                )
              : null,
            actionError || pollError
              ? h('div', { className: 'dxz-warn', role: 'status' }, actionError || pollError)
              : server?.lastError
                ? h(
                    'div',
                    { className: 'dxz-warn', role: 'status' },
                    T('chat.syncWarning', { message: server.lastError }),
                  )
                : null,
            selectionMode && activeChat
              ? h(
                  'div',
                  { className: 'dxz-selection-bar', role: 'status' },
                  h(
                    'span',
                    { className: 'dxz-selection-count' },
                    T('chat.selectionCount', { count: selectedIds.length }),
                  ),
                  h('span', { className: 'dxz-spacer' }),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dxz-btn dxz-btn-primary dxz-btn-sm',
                      title: T('chat.analyzeMessage'),
                      disabled: selectedIds.length === 0,
                      onClick: () => {
                        const entries = messages.filter((message) => selectedIds.includes(message.id))
                        if (!activeChat || entries.length === 0) return
                        startAnalysisQuote(activeChat.id, buildMessagesQuote(entries, activeChat, T))
                      },
                    },
                    T('menu.analyzeMessage'),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dxz-btn dxz-btn-ghost dxz-btn-sm',
                      onClick: () => {
                        setSelectionMode(false)
                        setSelectedIds([])
                      },
                    },
                    T('menu.cancelSelection'),
                  ),
                )
              : null,
            !activeChat
              ? h(
                  'div',
                  { className: 'dxz-empty' },
                  h('div', { className: 'dxz-empty-title' }, T('chat.empty')),
                  h('div', { className: 'dxz-empty-text' }, T('chat.emptyHint')),
                )
              : h(
                  'div',
                  { className: 'dxz-messages-wrap' },
                  h(
                    'div',
                    { className: 'dxz-messages', ref: listRef, onScroll: onMessagesScroll },
                    !messagesReady && messages.length === 0
                      ? h('div', { className: 'dxz-empty' }, h('div', { className: 'dxz-empty-title' }, T('chat.loading')))
                      : messages.length === 0
                        ? h('div', { className: 'dxz-empty' }, h('div', { className: 'dxz-empty-title' }, T('chat.noMessages')))
                        : timeline,
                  ),
                  messages.length > 0
                    ? h(MessageMinimap, { messages, scrollRef: listRef, T })
                    : null,
                  activeChat && messages.length > 0 && !atBottom
                    ? h(
                        'button',
                        {
                          type: 'button',
                          className: 'dxz-jump-latest',
                          title: T('chat.jumpLatest'),
                          'aria-label': T('chat.jumpLatest'),
                          onClick: jumpToLatest,
                        },
                        h(IconJumpLatest),
                      )
                    : null,
                ),
            activeChat
              ? h(
                  'div',
                  { className: 'dxz-composer' },
                  sendError.chatId === activeId && sendError.message
                    ? h('div', { className: 'dxz-error', role: 'alert' }, sendError.message)
                    : null,
                  h(
                    'div',
                    { className: 'dxz-composer-row' },
                    h('textarea', {
                      ref: textareaRef,
                      className: 'dxz-textarea',
                      rows: 1,
                      value: draft,
                      placeholder: T('chat.composerPlaceholder'),
                      onChange: (event) => setDraftFor(activeId, event.target.value),
                      onKeyDown: onComposerKeyDown,
                      'aria-label': T('chat.composerPlaceholder'),
                    }),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dxz-btn dxz-btn-primary',
                        disabled: sending || !draft.trim(),
                        onClick: () => void send(),
                      },
                      h(IconSend),
                      sending ? T('chat.sending') : T('chat.send'),
                    ),
                  ),
                  h('div', { className: 'dxz-composer-hint' }, T('chat.hint')),
                )
              : null,
            ),
            analysisActive
              ? h(
                  'div',
                  { className: 'dxz-analysis-pane' },
                  h(
                    'div',
                    { className: 'dxz-analysis-head' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dxz-mobile-back',
                        title: T('chat.backToList'),
                        'aria-label': T('chat.backToList'),
                        onClick: () => {
                          setShowList(true)
                          setThreadTab('chat')
                          setSendError({ chatId: '', message: '' })
                          setSearchQuery('')
                          setSearchIndex(0)
                        },
                      },
                      h(IconBack),
                    ),
                    h(
                      'span',
                      { className: 'dxz-analysis-title' },
                      `${activeChat.name || activeChat.id} · ${T('chat.analysisTitle')}`,
                    ),
                  ),
                  analysisError
                    ? h('div', { className: 'dxz-warn', role: 'alert' }, analysisError)
                    : null,
                  analysisSessionId
                    ? h(EmbeddedAnalysisSession, {
                        key: `${activeChat.id}:${analysisSessionId}`,
                        chatId: activeChat.id,
                        sessionId: analysisSessionId,
                        T,
                        sessionsService: resolveSessionsService(),
                        conversationService: resolveConversationService(),
                        renderFactorySlot,
                        SessionProvider,
                        pendingQuote:
                          analysisPendingQuote && analysisPendingQuote.chatId === activeChat.id
                            ? analysisPendingQuote
                            : null,
                        onQuoteApplied: handleQuoteApplied,
                        onSessionUnavailable: recoverAnalysisSession,
                      })
                    : analysisBusy
                      ? h(
                          'div',
                          { className: 'dxz-empty' },
                          h('div', { className: 'dxz-empty-title' }, T('chat.analysisLoading')),
                        )
                      : h(
                          'div',
                          { className: 'dxz-empty' },
                          h(
                            'div',
                            { className: 'dxz-empty-title' },
                            analysisError || T('chat.analysisLoading'),
                          ),
                          h(
                            'button',
                            { type: 'button', className: 'dxz-btn dxz-btn-primary', onClick: retryAnalysis },
                            T('panel.retry'),
                          ),
                        ),
                )
              : null,
          ),
        ),
        preview
          ? h(
              'div',
              {
                className: 'dxz-preview-mask',
                role: 'dialog',
                'aria-modal': 'true',
                'aria-label': T('chat.imagePreview'),
                onClick: () => setPreview(null),
              },
              h(
                'div',
                {
                  className: 'dxz-preview-dialog',
                  onClick: (event) => event.stopPropagation(),
                },
                h('img', {
                  className: 'dxz-preview-img',
                  src: preview.url,
                  alt: preview.name || T('chat.image'),
                }),
                h(
                  'div',
                  { className: 'dxz-preview-actions' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dxz-preview-btn',
                      title: T('chat.downloadImage'),
                      'aria-label': T('chat.downloadImage'),
                      onClick: () => downloadPreviewImage(preview),
                    },
                    h(IconDownload),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dxz-preview-btn',
                      title: T('chat.openInBrowser'),
                      'aria-label': T('chat.openInBrowser'),
                      onClick: () => {
                        if (typeof window !== 'undefined' && typeof window.open === 'function') {
                          window.open(preview.url, '_blank', 'noopener,noreferrer')
                        }
                      },
                    },
                    h(IconExternal),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dxz-preview-btn',
                      title: T('chat.closePreview'),
                      'aria-label': T('chat.closePreview'),
                      onClick: () => setPreview(null),
                    },
                    h(IconClose),
                  ),
                ),
              ),
            )
          : null,
      )
    }

    function installStyles() {
      const style = document.createElement('style')
      style.setAttribute('data-dsh-xiezuo', '')
      style.textContent = CSS
      document.head.appendChild(style)
      return () => {
        style.remove()
      }
    }

    return {
      name: 'dsh-xiezuo',
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'dsh-xiezuo: dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.effect(() => installStyles(), 'dsh-xiezuo: styles')

        const liveService = (name) => {
          try {
            return typeof ctx.get === 'function' ? ctx.get(name) : undefined
          } catch {
            return undefined
          }
        }
        let layout = liveService('layout')
        let sessionsService = liveService('sessions')
        let conversationService = liveService('conversation')
        let contextMenusService = liveService('contextMenus')
        let dshTasksService
        const getDshTasks = () => {
          if (dshTasksService) return dshTasksService
          const live = liveService('dshTasks')
          if (live) dshTasksService = live
          return dshTasksService
        }
        if (typeof ctx.inject === 'function') {
          ctx.inject(['dshTasks'], (scope) => {
            dshTasksService = scope.dshTasks
            if (typeof scope.effect === 'function') {
              scope.effect(() => () => {
                if (dshTasksService === scope.dshTasks) dshTasksService = undefined
              })
            }
          })
        }
        const resolveSessionsService = () => {
          const live = liveService('sessions')
          if (live) sessionsService = live
          return sessionsService
        }
        const resolveConversationService = () => {
          const live = liveService('conversation')
          if (live) conversationService = live
          return conversationService
        }
        const menuBridge = { chatAction: null, messageAction: null }
        if (contextMenusService && typeof contextMenusService.register === 'function') {
          const registerMenuIcon = (key, Icon) => {
            ctx.effect(
              () =>
                ctx.slots.inject('contextMenu.icon', () =>
                  ctx.slots.register(
                    { name: 'contextMenu.icon', key },
                    () => h(Icon, { size: 16 }),
                  ),
                ),
              `dsh-xiezuo: context menu icon ${key}`,
            )
          }
          registerMenuIcon('xiezuo.analyze', IconAnalysis)
          registerMenuIcon('xiezuo.summary', IconSummary)
          registerMenuIcon('xiezuo.stats', IconStats)
          registerMenuIcon('xiezuo.refresh', IconRefresh)
          registerMenuIcon('xiezuo.copy', IconCopy)
          registerMenuIcon('xiezuo.image', IconImage)
          registerMenuIcon('xiezuo.select', IconCheck)
          registerMenuIcon('xiezuo.cancel', IconClose)
          registerMenuIcon('xiezuo.todo', IconTodo)

          ctx.effect(
            () =>
              contextMenusService.register({
                id: 'xiezuo.chat',
                target: 'xiezuoChat',
                order: 100,
                resolve: (target) => {
                  const actions = []
                  if (target && target.type === 'group') {
                    actions.push(
                      {
                        id: 'analyze',
                        label: t('menu.analyzeGroup'),
                        icon: { key: 'xiezuo.analyze' },
                        run: () => menuBridge.chatAction?.('analyze', target),
                      },
                      {
                        id: 'quote',
                        label: t('menu.quote'),
                        icon: { key: 'xiezuo.analyze' },
                        children: [
                          {
                            id: 'today',
                            label: t('menu.summarizeToday'),
                            run: () =>
                              menuBridge.chatAction?.('quote', { ...target, period: 'today' }),
                          },
                          {
                            id: 'week',
                            label: t('menu.summarizeWeek'),
                            run: () =>
                              menuBridge.chatAction?.('quote', { ...target, period: 'week' }),
                          },
                          {
                            id: 'all',
                            label: t('menu.summarizeAll'),
                            run: () =>
                              menuBridge.chatAction?.('quote', { ...target, period: 'all' }),
                          },
                        ],
                      },
                      {
                        id: 'summarize',
                        label: t('menu.summarize'),
                        icon: { key: 'xiezuo.summary' },
                        children: [
                          {
                            id: 'today',
                            label: t('menu.summarizeToday'),
                            run: () =>
                              menuBridge.chatAction?.('summarize', { ...target, period: 'today' }),
                          },
                          {
                            id: 'week',
                            label: t('menu.summarizeWeek'),
                            run: () =>
                              menuBridge.chatAction?.('summarize', { ...target, period: 'week' }),
                          },
                          {
                            id: 'month',
                            label: menuLabel(t('menu.summarizeMonth'), t('menu.summarizeMonthHint')),
                            run: () =>
                              menuBridge.chatAction?.('summarize', { ...target, period: 'month' }),
                          },
                          {
                            id: 'all',
                            label: t('menu.summarizeAll'),
                            run: () =>
                              menuBridge.chatAction?.('summarize', { ...target, period: 'all' }),
                          },
                        ],
                      },
                      {
                        id: 'statistics',
                        label: t('menu.statistics'),
                        icon: { key: 'xiezuo.stats' },
                        separatorBefore: true,
                        run: () => menuBridge.chatAction?.('statistics', target),
                      },
                    )
                  }
                  actions.push({
                    id: 'refresh',
                    label: t('menu.refreshChat'),
                    icon: { key: 'xiezuo.refresh' },
                    run: () => menuBridge.chatAction?.('refresh', target),
                  })
                  actions.push({
                    id: 'copyName',
                    label: t('menu.copyName'),
                    icon: { key: 'xiezuo.copy' },
                    separatorBefore: true,
                    run: () => menuBridge.chatAction?.('copyName', target),
                  })
                  return actions
                },
              }),
            'dsh-xiezuo: chat context menu',
          )

          ctx.effect(
            () =>
              contextMenusService.register({
                id: 'xiezuo.message',
                target: 'xiezuoMessage',
                order: 100,
                resolve: (target) => {
                  const actions = []
                  const selectionMode = Boolean(target && target.selectionMode)
                  const tasksService = typeof getDshTasks === 'function' ? getDshTasks() : undefined
                  const addTodoAction = tasksService && typeof tasksService.addTodo === 'function'
                    ? {
                        id: 'addTodo',
                        label: menuLabel(t('menu.addTodo'), t('menu.addTodoHint')),
                        icon: { key: 'xiezuo.todo' },
                        run: () => menuBridge.messageAction?.('addTodo', target),
                      }
                    : null
                  const quoteSubmenu =
                    target && target.isGroup
                      ? {
                          id: 'quote',
                          label: t('menu.quote'),
                          icon: { key: 'xiezuo.analyze' },
                          children: [
                            {
                              id: 'today',
                              label: t('menu.summarizeToday'),
                              run: () =>
                                menuBridge.messageAction?.('quote', { ...target, period: 'today' }),
                            },
                            {
                              id: 'week',
                              label: t('menu.summarizeWeek'),
                              run: () =>
                                menuBridge.messageAction?.('quote', { ...target, period: 'week' }),
                            },
                            {
                              id: 'all',
                              label: t('menu.summarizeAll'),
                              run: () =>
                                menuBridge.messageAction?.('quote', { ...target, period: 'all' }),
                            },
                          ],
                        }
                      : null
                  if (selectionMode) {
                    if (Array.isArray(target.selectedIds) && target.selectedIds.length > 0) {
                      actions.push({
                        id: 'analyze',
                        label: t('menu.analyzeMessage'),
                        run: () => menuBridge.messageAction?.('analyze', target),
                      })
                    }
                    if (quoteSubmenu) actions.push(quoteSubmenu)
                    if (addTodoAction && Array.isArray(target.selectedIds) && target.selectedIds.length > 0) {
                      actions.push(addTodoAction)
                    }
                    actions.push(
                      {
                        id: 'select',
                        label: t(target.isSelected ? 'menu.deselect' : 'menu.select'),
                        icon: { key: 'xiezuo.select' },
                        run: () => menuBridge.messageAction?.('toggleSelect', target),
                      },
                      {
                        id: 'selectAll',
                        label: t('menu.selectAll'),
                        icon: { key: 'xiezuo.select' },
                        run: () => menuBridge.messageAction?.('selectAll', target),
                      },
                      {
                        id: 'cancelSelect',
                        label: t('menu.cancelSelection'),
                        icon: { key: 'xiezuo.cancel' },
                        separatorBefore: true,
                        run: () => menuBridge.messageAction?.('cancelSelect', target),
                      },
                    )
                    return actions
                  }
                  if (target && target.isGroup) {
                    actions.push({
                      id: 'analyze',
                      label: t('menu.analyzeMessage'),
                      run: () => menuBridge.messageAction?.('analyze', target),
                    })
                    if (quoteSubmenu) actions.push(quoteSubmenu)
                    if (addTodoAction) actions.push(addTodoAction)
                    actions.push({
                      id: 'select',
                      label: t('menu.select'),
                      icon: { key: 'xiezuo.select' },
                      run: () => menuBridge.messageAction?.('toggleSelect', target),
                    })
                  }
                  if (!(target && target.isGroup) && addTodoAction) actions.push(addTodoAction)
                  if (target && Array.isArray(target.images) && target.images.length > 0) {
                    actions.push({
                      id: 'previewImage',
                      label: t('menu.previewImage'),
                      icon: { key: 'xiezuo.image' },
                      separatorBefore: actions.length > 0,
                      run: () => menuBridge.messageAction?.('previewImage', target),
                    })
                  }
                  if (target && target.text) {
                    actions.push({
                      id: 'copyText',
                      label: t('menu.copyMessage'),
                      icon: { key: 'xiezuo.copy' },
                      separatorBefore: actions.length > 0,
                      run: () => menuBridge.messageAction?.('copyText', target),
                    })
                  }
                  return actions
                },
              }),
            'dsh-xiezuo: message context menu',
          )
        }
        const canGoBack = Boolean(layout && typeof layout.selectPanel === 'function')
        const goBack = () => {
          if (!canGoBack) return
          try {
            layout.selectPanel(null)
          } catch {
            /* ignore */
          }
        }
        const openSession = (sessionId) => {
          if (!sessionId) return
          try {
            const workspace = typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : undefined
            if (workspace && typeof workspace.openSession === 'function') {
              workspace.openSession(sessionId)
              return
            }
          } catch {
            /* fall back to the event */
          }
          try {
            if (typeof window !== 'undefined' && window.dispatchEvent) {
              window.dispatchEvent(new window.CustomEvent('dsh:open-session', { detail: { sessionId } }))
            }
          } catch {
            /* no navigation surface */
          }
        }

        ctx.effect(
          () =>
            ctx.slots.inject('sidebar.panellist', () =>
              ctx.slots.register(
                {
                  name: 'sidebar.panellist',
                  id: PANEL_ID,
                  order: 24,
                  label: () => t('panel.title'),
                  locale: NS,
                },
                IconChat,
              ),
            ),
          'dsh-xiezuo: sidebar entry',
        )

        ctx.effect(
          () =>
            ctx.slots.inject('main', () =>
              ctx.slots.register(
                {
                  name: 'main',
                  key: PANEL_ID,
                  locale: NS,
                  children: {
                    'dsh-xiezuo.chat-session': { kind: 'single', scope: 'session' },
                  },
                },
                (props) =>
                  h(Panel, {
                    ...props,
                    t,
                    onBack: canGoBack ? goBack : undefined,
                    openSession,
                    sessionsService: props.sessionsService ?? resolveSessionsService(),
                    conversationService: props.conversationService ?? resolveConversationService(),
                    contextMenusService: props.contextMenusService ?? contextMenusService,
                    getSessionsService: props.getSessionsService ?? resolveSessionsService,
                    getConversationService: props.getConversationService ?? resolveConversationService,
                    getDshTasks: props.getDshTasks ?? getDshTasks,
                    menuBridge,
                  }),
              ),
            ),
          'dsh-xiezuo: main panel',
        )
      },
    }
  },
})
