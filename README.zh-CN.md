# dsh-xiezuo

[English](./README.md) | 简体中文

DeepSeek Harness 的群聊面板。配置一个 WPS 365（协作 / Xiezuo）应用后，通过官方
WebSocket 事件订阅跟踪该应用所在的会话，读取群消息，并以应用身份发送消息。

## 效果

### 插件

在 DSH 里看 WPS 365 群消息，并以应用身份回复。

面板列出应用所在的群会话；右侧显示所选会话的消息与输入框，可以直接以应用身份发言。还内置了搜索、消息缩略地图和应用设置。

![协作群聊面板](docs/images/dsh-xiezuo-plugin.png)

在 DSH 侧边栏打开 **Xiezuo**：

- **左侧** — 应用所在的会话列表，按最新消息排序，显示最后一条消息预览、时间和
  未读数。顶部搜索框可筛选会话。
- **右侧** — 当前会话的消息（发送者、时间、引用内容、Markdown、已缓存的图片）以及
  以应用身份发言的输入框。右边缘有一条消息缩略地图，用刻度表示每条消息（按发送者
  类型着色），带可拖动的滑块、悬停预览，以及方向键 / PageUp / PageDown / Home / End
  快速滚动；顶部搜索框可在当前已加载的消息中查找文本、高亮所有匹配，并用上/下按钮
  或 Enter / Shift+Enter 在匹配间切换。
- **统计**（柱状图图标）— 基于本地缓存消息的统计页面：今天 / 本周 / 本月 / 全部
  时间范围、群聊与成员筛选、概览卡片、趋势图（消息 / 人数 / 群数）、按时间、人、群
  生成的统计摘要，以及可点击筛选的活跃成员与活跃群聊排行。**总结**按钮会从本地
  SQLite 缓存读取当前筛选范围的数据，创建或复用 DSH 会话 `xiezuo-summary`，按时间、
  人、群发送总结提示词，并自动打开该会话。页面底部的**本地缓存**区域显示 SQLite
  与图片目录的大小和路径，并可清除缓存（不改动应用配置）。
- **应用设置**（齿轮图标）— 应用 APPID、APPKEY、一个**开放平台域名**字段、刷新间隔、
  历史回看时长、**本地持久化缓存**开关和**清除本地缓存**按钮，以及连接状态、
  缓存/数据库路径和重新连接按钮。
- **移动端** — 窄屏下会话列表与聊天界面切换为单栏：列表占满宽度，聊天页顶部的
  返回按钮可回到列表。触控目标加大，输入框使用 16px 字号避免移动端自动缩放，
  输入区和图片预览适配安全区，图片、图表与统计控件也会适配视口宽度。

## 安装

从 GitHub 直接安装最新版本（默认使用 `master` 分支），无需 npm registry 或 npm 账号：

```sh
dsh plugin --profile web add github:shaowenchen/dsh-xiezuo
```

`dsh plugin` 会把包安装到 profile 的 `node_modules`，并自动将 `dsh-xiezuo` 加入
profile 的 `dsh.profile.bundles`（该包声明了 `dsh.bundle.patch`）。之后重启
`dsh web`，侧边栏会出现 **Xiezuo** 面板。需要固定某个提交时可在末尾追加
`#<commit>`：`github:shaowenchen/dsh-xiezuo#<commit>`。

也可以安装本地 checkout：

```sh
dsh plugin --profile web add file:/path/to/dsh-xiezuo
```

或者在 DSH 界面的 **Plugins** > **Add plugin** 中填写上面的 GitHub 安装地址。

要求 DSH `>=0.3.0-rc.1 <0.5.0`、Node.js `>=22`。

## 配置 WPS 365 应用

所需凭证与 WPS 365 SRE 机器人集成使用的凭证类型相同：在 WPS 365 开放平台创建的
应用。

1. 在开放平台打开该应用的 **事件与回调** 页面，选择 **长连接**（WebSocket）。
2. 订阅 `kso.app_chat_all_message`，接收应用所在会话中的全部消息。
   `kso.app_chat.message`（发给机器人的消息）也可用，但在群里只会收到 @ 机器人的消息。
3. 授予 `kso.chat_message.readwrite` 权限，以便读取历史消息和发送消息；要显示用户和
   应用名称，还需要对应的通讯录读取权限，否则面板会回退为显示 ID。
4. 把应用机器人加入需要查看的群。
5. 在面板的设置表单（或本插件配置）中填写 **App ID**（`APPID`）、
   **App secret**（`APPKEY`）和**开放平台域名**。域名为必填项，没有内置默认值。
   其他地址由域名推导：
   - 只写域名 → API `https://<domain>`，事件长连接
     `ws://<domain>/v7/event/ws`；
   - `http://host[:port]` → API `http://host[:port]`，WebSocket
     `ws://host[:port]/v7/event/ws`；
   - `https://host[:port]` → API `https://host[:port]`，WebSocket
     `wss://host[:port]/v7/event/ws`。
   域名字段中不要包含路径或查询参数。

保存通过 profile 的配置编辑器完成；所有字段都是 `.volatile()`，运行中的 bridge 会
立即使用新值重连。

## 使用

1. 在 DSH 侧边栏打开 **Xiezuo**。
2. 在左侧列表选择会话。右侧显示最近的消息；可以用右边缘的缩略地图或顶部搜索框
   浏览、搜索当前已加载的消息。
3. 在输入框中输入文字后按 `Enter` 以应用身份发送；`Shift+Enter` 换行。
4. 点击柱状图图标打开**统计**，按时间、人、群总结本地缓存的群聊；点击**总结**会在
   基于本地缓存数据创建的 DSH 会话中生成总结。
5. 点击齿轮图标可以修改应用配置、开关本地持久化缓存、清除缓存或重新连接。

会话列表由配置应用所在的会话和最近历史生成；应用只能看到自己加入的会话。即使事件
WebSocket 还没有收到事件，消息仍会通过历史接口刷新（当前打开的会话每隔几秒刷新，
其他会话在后台刷新）。

## 工作原理

- **Host 端插件**（`lib/index.js`）持有一个 `XiezuoBridge`：
  - `lib/ws.js` 使用 KSO-1 握手头（`X-Kso-Date`、`X-Kso-Authorization`、
    `X-Ack-Mode: required`）建立事件 WebSocket，验签并解密事件信封，回复
    `{"type":"ack",...}` 和服务端 ping，处理 `goaway`（`connection_replaced`
    时停止重连），并带着心跳和指数退避重连。
  - `lib/wps.js` 用 `client_credentials` 换取 access token，并以 KSO-1 请求签名调用
    开放 API，限流约为每秒 10 次请求：会话列表、历史消息、按 ID 查询单条消息
    （用于引用）、发送文本、用户名、应用名。
  - `lib/bridge.js` 合并两条数据流：WebSocket 事件（用户消息）和历史查询（应用自身
    及其他机器人的消息不会通过 WebSocket 回流，需要历史补齐）。历史消息使用平台的
    `ctime` 字段（历史接口不返回 `send_time`）。当前打开的会话每隔几秒刷新；每次
    刷新会话列表后，后台会增量缓存所有会话（默认每 5 分钟一次），并把真正的新消息
    计入未读。
  - `lib/store.js` 在内存中为每个会话保留最多 400 条消息，并按最新活动排序。会话、
    最近的消息和未读数还会同步写入本地 SQLite 数据库（`lib/db.js`，Node 内置的
    `node:sqlite`），路径为 `$DSH_HOME/plugin-data/dsh-xiezuo/xiezuo.db`
    （默认在 `~/.dsh/...`，可用 `DSH_XIEZUO_DB` 覆盖），因此 DSH 重启后面板能带着
    会话和历史恢复。解析出的用户名/应用名也缓存在同一个数据库里；更换应用 ID 时会
    自动清空缓存。
  - `lib/media.js` 把消息中的图片资源（通过平台的
    `/resources/{key}/download` 接口）下载到
    `$DSH_HOME/plugin-data/dsh-xiezuo/media`（可用 `DSH_XIEZUO_MEDIA_DIR` 覆盖），
    并在 `media` 表中记录状态。消息携带本地 URL
    （`/api/dsh.xiezuo/media?key=...`），面板会在消息气泡中直接显示图片；历史记录
    中不会保留平台的临时下载地址。
  - 标题为空的会话会根据会话信息补全；当会话只有一个用户成员时，使用该用户的姓名。
    `single` 会话（单聊）始终使用对方姓名：优先取成员信息，成员接口不可用时取该
    会话唯一用户发送者的姓名。
  - `lib/format.js` 把 text / rich_text / markdown / card / 媒体消息转换为面板中
    可读的文本，抽取规则与参考 SRE 机器人一致。平台标记为 Markdown 的消息
    （`content.text.type = "markdown"` 的 `text` 消息，或 `markdown` 类型）会单独
    保留原始正文；面板渲染标题、加粗/斜体、行内代码、代码块、链接、列表、引用和
    表格，而会话列表使用纯文本预览。只有 http(s)/mailto 链接可以点击；`woa://`
    引用显示为链接文本。
- **Client 端**（`lib/client.js`）是注册在 `sidebar.panellist` 和 `main` 中的 React
  面板，使用 `--dsw-alias-*` 主题 token。页面可见时每 3 秒轮询一次 `/api/dsh.xiezuo`。
- 需要鉴权的 host 路由 `/api/dsh.xiezuo` 返回状态，并接受 `save`、`poll`、
  `messages`、`send`、`read`、`active`、`refresh`、`reconnect` 和 `clearCache`
  操作。

## 限制

- 应用密钥保存在 DSH profile 的插件配置中（面板保存配置的同一位置），既不会返回给
  浏览器，也不会写入本地 SQLite 数据库。access token 只存在于 host 进程内存中。
  数据库中只保存应用 ID 的哈希值，用于隔离不同应用的缓存。聊天消息和图片会缓存在
  本地（面板按需读取）；数据库和媒体文件仅当前用户可读写。
- 关闭**本地持久化缓存**会立即清除 SQLite 缓存和已下载的媒体，之后消息/名称/图片
  只保留在进程内存中（重新开启前不会写入磁盘）。**清除本地缓存**会删除已缓存的
  会话、消息、名称查询结果和媒体文件，但不会改动应用配置。
- 只能看到应用已经加入的会话。新建的群会在下一次会话列表刷新后出现（默认每 300 秒
  一次，也可以手动点击刷新）。
- 本地 SQLite 保存会话和最近一段消息；重启后先显示已保存状态，再从平台刷新。
- 图片会下载到本地媒体目录（单个文件上限 30 MB）并在消息中内联显示，图片显示后
  对应的 `[图片 name]` 占位文本会隐藏；其他附件（文件、视频、语音）仍显示为
  `[文件 name]` 这类占位文本，不提供下载链接。图片通过带鉴权的媒体路由提供给浏览器；
  点击图片会在应用内打开预览（不会直接跳转浏览器），预览中提供下载图片、在浏览器中
  打开、关闭预览三个图标按钮，按 Esc 或点击遮罩也能关闭预览。
- 发送仅支持纯文本（不支持引用回复、卡片）。超过 4500 字符的消息会被拆成多条发送。
- 面板每个会话的历史消息限制在约 400 条；当前打开的会话在页面可见时每 3 秒刷新。
  聊天记录搜索只覆盖当前会话已加载的消息（本地缓存窗口），不是平台的全部历史。
- WebSocket 对读取是可选的（REST 仍可工作）。没有 WebSocket 时，当前会话仍会每隔
  几秒刷新，其他会话由后台刷新（默认每 5 分钟），因此这些会话的预览和未读数不是
  实时的。

## 开发

```sh
npm install
npm test
```

测试覆盖 KSO-1 签名、事件加密/验签/解密、消息正文抽取、存储（包括本地 SQLite
持久化和单聊标题解析）、完整的 mock WebSocket + HTTP 往返（连接、事件、ACK、历史
同步、用户名/引用解析、发送），以及面板的 jsdom 渲染测试（配置、会话列表、消息、
输入框发送、搜索和缓存开关）。

## 许可证

MIT
