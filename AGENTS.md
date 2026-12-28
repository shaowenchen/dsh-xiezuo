# dsh-xiezuo 仓库约定

## 提交后自动更新运行 profile

每次修改插件代码并提交、推送到 `origin/master` 后，必须自动把当前 web
profile 同步到最新版本：

```sh
dsh plugin --profile web update dsh-xiezuo
```

- 命令需要写入 `~/.dsh/profiles/web`；如果 bash 沙箱处于 workspace-write，请用提升权限执行同一条命令（不要只说“请用户自己更新”）。
- 更新后校验 `~/.dsh/profiles/web/node_modules/dsh-xiezuo/lib/client.js` 与仓库 `HEAD` 一致，并确认 profile 内已出现本次新增的代码标记。
- 仅更新文件不会让运行中的 Host 加载新的后端路由。更新后必须通过 plugin_manager 执行
  `set_plugin`（`target: "include:dsh-xiezuo"`, `enabled: true`）触发插件重载，并确认返回
  `application: "applied"`；否则前端可能报 `unknown op: ...`。
- 完成后提示用户刷新页面；除非用户明确要求，不要重启 `dsh-web`。
- 仅修改文档、测试或 `AGENTS.md` 而不改运行时文件时，可以跳过 profile 更新。
