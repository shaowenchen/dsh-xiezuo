# Xiezuo (dsh-xiezuo)

Adds a **Xiezuo** entry to the DSH sidebar.

## What it shows

- Left: every chat the configured WPS 365 (Xiezuo) app belongs to, sorted by
  latest message, with last-message preview, time, unread count, and search.
  On desktop a left-arrow icon button to the right of the search box folds the
  list into a narrow rail; the rail chevron expands it, and the collapsed state
  is remembered locally.
- Right: the selected chat's messages with sender names, times, quoted text
  and media labels, plus a composer that sends as the app. Enter sends,
  Shift+Enter inserts a newline.
- Group chat header: a **Summary** menu summarizes today, one week, this month, or all
  cached messages for that group. Each group gets an independent, reusable DSH
  session in the first workspace titled `xiezuo-<short group name>` (the group
  name part is capped in length); archived sessions are recreated before the
  prompt is queued.
- Markdown messages: flagged markdown text, card bodies and clearly markdown-like
  text render through the same React-only renderer (headings, paragraphs,
  emphasis, strikethrough, lists, quotes, tables, horizontal rules, code blocks,
  safe links). Raw HTML remains escaped text, only http/https/mailto links are
  anchors with `noopener noreferrer nofollow`, markdown images do not trigger
  network fetches, and input is length-capped; no HTML injection path exists.
- Group chat insights and quotes: right-click a message and choose Insights
  (the sender meta row itself stays clean without an inline quote
  icon). It opens an in-panel Insights tab that embeds the native DSH
  conversation and composer through `sessions.retain` + `SessionProvider` +
  `conversation.content`, inserting the quoted message as a composer quote
  rather than sending a summary or leaving the panel. The per-group analysis
  session lives in the first workspace with title `xiezuo-<short group>-分析`
  and is recreated when DSH reports an unknown session or when the stored
  session appears in `workspaceRegistry.archivedSessionIds`. The panel verifies
  the session before opening analysis or inserting a quote so archived sessions
  are not reused and prompts do not end as `blocked`. On each analysis turn the
  host resolves the group from the analysis session id and injects its latest
  cached messages as a `system-reminder` context message; the snapshot is only
  re-injected when the content signature changes.
- Context menus use the DSH shared `contextMenus` service with custom target
  families for group rows (`xiezuoChat`) and message rows (`xiezuoMessage`).
  Group actions: Insights, Quote (Today/Week/All submenu), Summarize
  (Today/Week/Month/All submenu), Statistics pre-filtered to the group, Refresh, Copy
  (chat name). Message actions: Insights, Quote (Today/Week/All), Select,
  Preview (when an image is present) and Copy (message). Quote inserts the
  period's messages into the insights composer; Insights inserts the current
  message or all multi-selected messages. When the optional client service
  `dshTasks` is available, message actions also offer Tasks (tooltip Add to
  Tasks), creating one
  `right-click` todo per current or selected message (chat, sender, time, text).
  Selecting a message enters multi-select mode with checkboxes and a selection
  toolbar; select multiple messages and choose Insights to quote them together.
  Icons are registered for the shared menu and actions dispatch to the live
  panel handlers.
- Statistics page: period tabs (Today/Week/Month/All, with full ranges in
  tooltips), group and person
  filters, overview cards, a trend chart (messages/people/groups), a
  ranked active people/groups list; all figures use the locally cached
  messages. **Summary** reads the current group, person and period filter from
  the local SQLite cache, creates/reuses the `xiezuo-summary` DSH session with
  a dimension-aware prompt for group × time, person × time or group × person ×
  time, targets a concise 200–400 character summary focused on conclusions,
  key facts and risks/todos, and opens it. A local-cache section
  shows the database/media sizes and paths and has a Clear button (tooltip
  Clear cache).
- App settings: app id, app secret, one open-platform domain (the API base
  `https://<domain>` and event WebSocket `ws://<domain>/v7/event/ws` are
  derived; `http://`/`https://` inputs are honoured), chat-list refresh
  interval, history lookback, a Cache switch (tooltip Persist local cache), a
  Clear button (tooltip Clear local cache), connection status, and
  reconnect/refresh actions. Turning the cache
  off wipes local data and keeps only process memory; clearing removes cached
  chats/messages/media without touching app settings.
- Long threads get a right-edge message minimap (draggable thumb, per-message
  ticks, hover preview, keyboard scrolling), a floating down-arrow button that
  returns to the newest message when scrolled up, and a search icon (hover
  tooltip) that expands in place into a search box and collapses when focus
  leaves; the box highlights matches and steps through them (search covers
  loaded/cached messages).
- On phones and tablets (up to 1024px) the chat list and thread switch to a
  single fluid pane with a back button in the thread header; touch targets are
  40–44px, padding narrows to 12px, inputs use 16px, headers/toolbars/cards
  wrap, safe-area padding is honored on all edges (the chat list and composer
  avoid the home indicator), the summary menu is clamped to the viewport and
  scrolls internally, the minimap keeps a 40px touch area, long
  messages/code/tables stay inside their containers, and the image preview
  becomes an internally scrollable bottom sheet.
- Clickable action labels are limited to one word (2–4 Chinese characters):
  Back, Summary, Send, Copy, Clear, Save, Refresh, Tasks, Month, Cache, etc.
  Full multi-word labels live in `title` tooltips and `aria-label`
  descriptions (for example Save and connect, Refresh chats, Clear local
  cache, Back to chats, This week, This month, All groups, Add to Tasks);
  compact controls such as refresh, settings, statistics and search remain
  icon buttons with localized hover tooltips and accessible labels. Chat
  rows, ranked people/groups, chart labels, status badges and message content
  are data, not action labels, so they keep their values.

## Requirements

- A WPS 365 open-platform app with the **long connection (WebSocket)** event
  transport enabled.
- Event subscription: `kso.app_chat_all_message` (all messages in chats the
  app is in) or `kso.app_chat.message` (@-mentions only).
- Permission `kso.chat_message.readwrite`; directory read permission for
  user/app names.
- The app bot added to the groups to follow.

## Behaviour and limits

- The host bridge connects to the event WebSocket derived from the configured
  open-platform domain (`ws://<domain>/v7/event/ws`, or `wss://` when the
  domain was entered with `https://`), verifies and decrypts events, sends
  ACKs, reconnects with backoff, and stops reconnecting when the platform says
  the connection was replaced. The domain is required and has no built-in
  default.
- History is loaded over the open API (24 h default; history items use the
  platform's `ctime`). The open chat refreshes history at most every 10 s; the
  3 s panel poll otherwise reuses cached messages. A coalesced chat-list
  refresh starts a background pass that incrementally caches every chat
  (default 5 min) with a gap between chats; bot messages, which the WebSocket
  does not return, arrive through history. Open API requests are serialized
  at roughly 6 req/s, and HTTP 429 responses raise the global spacing, honor
  `Retry-After`, and retry a bounded number of times before surfacing an error.
- Chats and up to 400 recent messages per chat are persisted locally in
  SQLite (`$DSH_HOME/plugin-data/dsh-xiezuo/xiezuo.db`, or `DSH_XIEZUO_DB`).
  App settings stay in the profile's plugin configuration; the app secret and
  access tokens are never written to SQLite (only a hashed app reference).
- A chat with an empty name is titled from the chat info or, when it has a
  single user member, from that person's name. A `single` chat (单聊) is always
  titled with the person's name (member info, or its sole user sender's name
  when the member endpoint is unavailable).
- Markdown message bodies (flagged `text.type=markdown` or type `markdown`)
  render as markdown: headings, emphasis, code, links, lists, quotes, tables;
  the chat-list preview stays plain text.
- Sending is plain text; messages over 4500 characters are split.
- Message images are downloaded to `$DSH_HOME/plugin-data/dsh-xiezuo/media`
  and rendered inline through `/api/dsh.xiezuo/media?key=...`. Clicking an
  image opens an in-app preview overlay with icon buttons to download it,
  open it in a browser tab, or close the preview (Esc/backdrop also close);
  other attachments (files/video/voice) still render as labels.
