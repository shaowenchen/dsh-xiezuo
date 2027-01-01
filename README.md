# dsh-xiezuo

English | [简体中文](./README.zh-CN.md)

Group chat panel for DeepSeek Harness. Configure a WPS 365 (Xiezuo / 协作) app,
follow the chats that app belongs to over the official WebSocket event
subscription, read their messages, and send messages as the app.

## Overview

### Plugin

Read and reply to WPS 365 group chats without leaving DSH.

The panel lists the chats your WPS 365 app belongs to; the selected chat shows its messages and composer on the right, and you can reply as the app. Search, a message minimap, and app settings are built in.

![Xiezuo group chat panel](docs/images/dsh-xiezuo-plugin.png)

Open **Xiezuo** in the DSH sidebar:

- **Left** — the chats the app is in, newest message first, with last-message
  preview, time, and unread count. A search box filters the list, and the
  left-arrow button to its right folds the list into a narrow rail so the chat
  fills the remaining panel; the rail chevron restores it (the choice is
  remembered locally).
- **Right** — the selected chat's messages (sender name, time, quoted text,
  Markdown, cached images) and a composer that posts into the chat as the app.
  A slim minimap on the right edge shows a tick per message (colored by
  sender kind) with a draggable thumb, hover preview, and arrow/Page/Home/End
  keys for quick scrolling through long threads. When scrolled away from the
  bottom, a floating down-arrow button at the lower right jumps back to the
  newest message. The search icon in the chat header shows a text tooltip on
  hover and expands in place into a search box when clicked; focusing away
  collapses it. The box finds text in the loaded messages of the chat,
  highlights every match, and steps through matches with up/down
  (Enter / Shift+Enter).
- **Group summary** — in a group chat's header, the **Summary** menu summarizes
  today, one week, this month, or all cached messages. The prompt is built from the locally
  cached messages of that group only, and each group keeps its own DSH session
  in the first workspace, titled `xiezuo-<short group name>` (the group part is
  capped so titles stay short). Later summaries for the same group reuse that
  session; an archived session is recreated automatically.
- **Inline insights** — right-click a message and choose **Insights**
  to open an **Insights** tab beside the group chat (without leaving the panel)
  and insert the quoted message, sender and time into the native DSH composer;
  add a question and send. Each group reuses its own analysis session titled
  `xiezuo-<short group name>-分析` in the first workspace, and a stale session is
  recreated automatically while the pending quote is restored. Archived
  sessions are replaced before a quote or prompt is sent. The current group's
  latest cached messages are injected automatically into each analysis turn
  when the chat content changes, so manual quoting is optional.
- **Statistics** (bar-chart icon) — a statistics page over the locally cached
  messages: period tabs (Today / Week / Month / All), group and
  person filters, overview cards, a trend chart (messages / people / groups),
  and ranked active people and groups that can be clicked to filter. Its
  **Summary** button reads the currently filtered group, person and period
  data from the local SQLite cache, creates or reuses a DSH session titled
  `xiezuo-summary`, sends a dimension-aware prompt for group × time,
  person × time or the combined group × person × time scope with a concise
  200–400 character output target focused on conclusions, key facts and
  risks/todos, and opens that session. A **Local cache** section
  shows the SQLite and image-directory sizes and locations and can clear the
  cache without touching the app configuration.
- **Markdown messages** — flagged Markdown text, Markdown card bodies and
  strongly Markdown-like messages render headings, paragraphs, bold/italic,
  strikethrough, lists, blockquotes, tables, horizontal rules, fenced code and
  safe links. Raw HTML stays literal text, only `http`/`https`/`mailto` links
  become anchors with `noopener noreferrer nofollow`, Markdown images are not
  auto-fetched, and rendered markdown is length-capped.
- **Context menus** — right-click a group chat for **Insights**, **Quote**
  (Today / Week / All), **Summarize** (Today / Week / Month / All), **Statistics**
  (pre-filtered to that group), **Refresh** and **Copy** (chat name).
  Right-click a message for **Insights**, **Quote**, **Select**, **Preview**
  (when the message has an image) and **Copy** (message). When the dsh-tasks
  plugin is available, messages also offer **Tasks** (tooltip **Add to Tasks**), creating one
  to-do per single or multi-selected message with its chat, sender, time and
  full message text. **Quote** inserts the selected period's messages into the
  insights composer; **Insights** quotes the message or all multi-selected
  messages. Menus use the DSH shared context menu with icons and keyboard
  support.
- **App settings** (gear icon) — app id, app secret, one **open platform
  domain** field, refresh interval, history lookback, a **Cache** switch
  (tooltip **Persist local cache**) and a **Clear** button (tooltip
  **Clear local cache**), plus live connection
  status, cache/database paths, and a reconnect button.
- **Mobile & tablet** — up to 1024px (phones and iPad portrait/landscape) the
  chat list and conversation switch to a single fluid pane: the list fills the
  width and a back button returns to it. Touch targets are 40–44px, page
  padding narrows to 12px, inputs use a 16px font to avoid mobile zoom, and
  headers, toolbars, cards and filters wrap. Safe-area insets are respected on
  every edge (the chat list and composer avoid the home indicator), the
  summary menu stays inside the viewport and scrolls internally, the minimap
  keeps a 40px touch area, long messages/code/tables stay inside their
  containers, and image preview becomes an internally scrollable bottom sheet
  on small screens.
- **Action controls** — clickable labels are limited to one word (2–4
  Chinese characters): **Save**, **Refresh**, **Clear**, **Back**, **Summary**,
  **Send**, **Tasks**, **Month**, and the cache switch **Cache**; compact
  controls such as refresh, settings, statistics and search remain icon
  buttons with localized hover tooltips and accessible labels. Full
  multi-word labels stay in `title` tooltips and `aria-label` descriptions
  (for example **Save and connect**, **Refresh chats**, **Clear local cache**,
  **Back to chats**, **This week**, **This month**, **All groups**, **Add to
  Tasks**). Chat rows, ranked people/groups, chart labels, status badges and
  message content are data, not action labels, so they keep their values.

## Install

Install the latest version straight from GitHub (default `master` branch); no
npm registry or npm account is needed:

```sh
dsh plugin --profile web add github:shaowenchen/dsh-xiezuo
```

`dsh plugin` installs the package into the profile's `node_modules` and adds
`dsh-xiezuo` to the profile's `dsh.profile.bundles` automatically (the package
declares `dsh.bundle.patch`). Restart `dsh web` afterwards; the panel appears
as **Xiezuo** in the sidebar. To pin a specific commit, append `#<commit>`:
`github:shaowenchen/dsh-xiezuo#<commit>`.

Local `link:` / `file:` installs are deprecated. For local development,
commit and push the changes to GitHub first, then update from the GitHub
source:

```sh
dsh plugin --profile web update dsh-xiezuo
```

The profile dependency must use `github:shaowenchen/dsh-xiezuo` (not a local
path). Or use **Plugins** > **Add plugin** in the DSH UI with the GitHub spec
above.

Requires DSH `>=0.3.0-rc.1 <0.5.0` and Node.js `>=22`.

## Configure the WPS 365 app

The credentials are the same kind used by a WPS 365 SRE bot integration: an
app created on the WPS 365 open platform.

1. In the open platform, open the app's **事件与回调** (events and callbacks)
   page and choose **长连接** (long connection / WebSocket).
2. Subscribe `kso.app_chat_all_message` to receive every message in chats the
   app belongs to. `kso.app_chat.message` (messages addressed to the bot) also
   works but only delivers @-mentions in groups.
3. Grant `kso.chat_message.readwrite` so the app can read history and send
   messages. User and app display names additionally need the corresponding
   directory read permissions; without them the panel falls back to ids.
4. Add the app bot to each group you want to follow.
5. In the panel's setup form (or in this plugin's config), fill **App ID**
   (`APPID`), **App secret** (`APPKEY`) and the **open platform domain**.
   The domain is required and has no built-in default. The other addresses
   are derived:
   - bare domain → API `https://<domain>`, event WebSocket
     `ws://<domain>/v7/event/ws`;
   - `http://host[:port]` → API `http://host[:port]`, WebSocket
     `ws://host[:port]/v7/event/ws`;
   - `https://host[:port]` → API `https://host[:port]`, WebSocket
     `wss://host[:port]/v7/event/ws`.
   Do not include a path or query in the domain field.

Saving goes through the profile's config editor; all fields are `.volatile()`
so the running bridge reconnects with the new values immediately.

## Usage

1. Open **Xiezuo** in the DSH sidebar.
2. Pick a chat in the left list. The right pane shows its recent messages; use
   the right-edge minimap or the search box to navigate and search the loaded
   messages.
3. Type in the composer and press `Enter` to send as the app; `Shift+Enter`
   inserts a newline.
4. Use the bar-chart icon to open **Statistics** and summarize cached messages
   by time, person and group; the **Summary** button runs that summary in a DSH
   session created from the locally cached data.
5. Use the gear icon to edit the app configuration, toggle local persistence,
   clear the cache, or reconnect.

The chat list is built from the configured app's conversations and recent
history; the app only sees chats it belongs to. When the event WebSocket is
not receiving events, messages are still refreshed from the history API (the
open chat every few seconds, other chats in the background).

## How it works

- **Host plugin** (`lib/index.js`) owns one `XiezuoBridge`:
  - `lib/ws.js` opens the event WebSocket with KSO-1 handshake headers
    (`X-Kso-Date`, `X-Kso-Authorization`, `X-Ack-Mode: required`), verifies
    and decrypts envelopes, sends `{"type":"ack",...}`, answers server pings,
    handles `goaway` (`connection_replaced` stops reconnecting), and reconnects
    with exponential backoff and heartbeats.
  - `lib/wps.js` exchanges `client_credentials` for an access token and calls
    the open API with KSO-1 request signatures, serialized to roughly 6 req/s;
    HTTP 429 responses raise the global spacing, back off with `Retry-After`
    support, and retry automatically:
    list chats, chat history, one message (quotes), send text, user names, app
    names.
  - `lib/bridge.js` merges two streams: WebSocket events (user messages) and
    history queries (needed for the app's own and other bot messages, which
    do not come back over the WebSocket). History uses the platform's `ctime`
    field (the history API does not return `send_time`). The open chat fetches
    history at most every 10 s (the 3 s UI poll otherwise reuses the cache);
    after each coalesced chat-list refresh a background pass incrementally
    caches every chat (default every 5 min), spacing chats out and marking
    genuinely new messages unread.
  - `lib/store.js` keeps up to 400 messages per chat in memory and sorts chats
    by latest activity. Chats, the recent messages and unread counts are
    mirrored into a local SQLite database (`lib/db.js`, Node's built-in
    `node:sqlite`) at `$DSH_HOME/plugin-data/dsh-xiezuo/xiezuo.db`
    (default `~/.dsh/...`; override with `DSH_XIEZUO_DB`), so the panel reopens
    with its chats and history after a DSH restart. Resolved user/app names
    are cached in the same database, and the cache is cleared automatically
    when a different app id is configured.
  - `lib/media.js` downloads image resources found in messages (via the
    platform's `/resources/{key}/download` endpoint) into
    `$DSH_HOME/plugin-data/dsh-xiezuo/media` (override with
    `DSH_XIEZUO_MEDIA_DIR`) and records their status in the `media` table. Messages carry the local URL
    (`/api/dsh.xiezuo/media?key=...`), which the panel renders inline; the
    temporary platform URL is never kept in history.
  - Chats whose `name` is empty are titled from the chat info or, when the chat
    has one user member, from that person's name. A `single` chat (单聊) is
    always titled with the person's name: from member info, or from the name
    of its sole user sender when the member endpoint is unavailable.
  - `lib/format.js` turns text / rich_text / markdown / card / media messages
    into the readable text shown in the panel, matching the reference SRE
    bot's extraction rules. Messages the platform flags as markdown (`text` with
    `content.text.type = "markdown"`, or the `markdown` type) keep their raw
    body separately; the panel renders headings, bold/italic, inline code,
    fenced blocks, links, lists, quotes and tables, while the chat list uses a
    plain-text preview. Only http(s)/mailto links are clickable; `woa://`
    references render as their label.
- **Client** (`lib/client.js`) is a React panel registered in
  `sidebar.panellist` and `main`, styled with `--dsw-alias-*` theme tokens.
  It polls `/api/dsh.xiezuo` every 3 s while visible.
- The authenticated host route `/api/dsh.xiezuo` serves state and accepts
  `save`, `poll`, `messages`, `send`, `read`, `active`, `refresh`,
  `reconnect`, and `clearCache` operations.

## Limitations

- The app secret is stored in the DSH profile's plugin configuration (the same
  place the panel saves it); it is never returned to the browser and never
  written to the local SQLite database. Access tokens live only in the host
  process memory. The database keeps a hash of the app id only, to isolate
  caches between apps. Chat messages/images are cached locally because the
  panel requested it; the database and media files are created with owner-only
  permissions.
- Turning **local persistence cache** off immediately clears the SQLite cache
  and downloaded media and keeps messages/names/images in process memory only
  (nothing is written to disk until it is turned back on). **Clear local
  cache** removes cached chats, messages, name lookups and media files without
  touching the app configuration.
- Only chats the app already belongs to are visible. A brand-new group appears
  after the next chat-list refresh (default every 300 s, or press refresh).
- The local SQLite file stores chats and the recent message window; after a
  restart the panel shows the saved state immediately and refreshes it from
  the platform.
- Images are downloaded once into the local media directory (30 MB limit per
  file) and rendered inline; the matching `[图片 name]` placeholder in the
  message text is hidden once the image is rendered. Other attachments (files,
  video, voice) still appear as labels such as `[文件 name]` with no download
  link. Images are served to the browser from the authenticated media route.
  Clicking an image opens an in-app preview instead of navigating to the file;
  the preview has icon buttons to download the image, open it in a new browser
  tab, and close it (Esc or clicking the backdrop also closes it).
- Sending is plain text (no quote/reply, no cards). Messages longer than 4500
  characters are split into multiple messages.
- History is limited to about 400 messages per chat in the panel. The open
  chat is refreshed every 3 s while the panel is visible. Chat-history search
  covers the messages currently loaded for that chat (the local cache window),
  not the platform's entire history.
- The WebSocket is optional for reading (REST still works). Without it, the
  open chat still refreshes every few seconds and other chats are refreshed by
  the background pass (default every 5 minutes), so their previews/unread
  counts are not real-time.

## Development

```sh
npm install
npm test
```

After local changes pass tests, commit and push to `shaowenchen/dsh-xiezuo`,
then update the running profile from GitHub with
`dsh plugin --profile web update dsh-xiezuo`. Do not install local `link:` or
`file:` paths.

The tests cover KSO-1 signing, event encryption/signature verification and
decryption, message text extraction, the store (including local SQLite
persistence and direct-chat title resolution), a full mock
WebSocket + HTTP round trip (connect, event, ack, history sync, name/quote
resolution, send), and a jsdom rendering test of the panel (setup, chat list,
messages, composer send, search, and the cache switch).

## License

MIT
