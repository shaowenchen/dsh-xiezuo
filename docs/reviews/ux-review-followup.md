# UX review follow-up (2026-12-25)

Addressed from `docs/reviews/ux-review.md`:

- Per-chat drafts: switching chats no longer carries text into another
  composer; each chat keeps its own draft (`Panel` now stores `drafts` keyed by
  chat id).
- Send isolation: an in-flight send only updates the messages/draft of the chat
  it was sent to, and never wipes text typed while the request was running.
- Partial split sends: if chunk N fails, the unsent remainder is put back into
  that chat's composer and the error names how many chunks were already sent.
- Permanent connection failures: WebSocket handshake 401/403 and
  `connection_replaced` stop reconnecting and surface as **连接失败** with an
  error dot/status instead of "连接中" forever.
- Setup save validation: `save` now probes the token + chat list before
  answering; the panel stays on the form and shows the error when chat listing
  fails, instead of jumping to an empty chat list.
- Feedback: manual refresh/reconnect failures and three consecutive poll
  failures show a banner; the chat list has explicit loading and failed states.
- Accessibility/details: icon buttons have `aria-label`, error banners use
  `role=alert`/`role=status`, quote blocks expose the full text via `title`.

Not changed (still listed in README limitations):

- narrow layouts keep the side-by-side list/thread; no stacked mobile layout;
- unread is incremented from WebSocket events only and cleared when a chat is
  opened;
- there is no explicit "disconnect" button (clear the App ID to disconnect);
- live WPS credentials, browser rendering and light/dark visual checks remain
  unverified in this environment.
