# Pi Bot OneBot v11

独立的 Bun + TypeScript 适配器，插件 ID 为 `pi-bot-onebot`，默认 Bot ID 为 `onebot`。提供单账号正向和反向 Universal WebSocket 连接。配合支持 `bot.contacts`、`bot.status`、`bot.sent` 的 Pi Bot 和内置「消息中心」使用。收发消息不依赖聊天页面或模型。

## 直接安装

在 [Pi Bot](https://github.com/Jel1ySpot/pi-bot) 打开「插件 → 安装插件 → GitHub 安装」，粘贴下面的清单链接，预览后安装。配置连接参数并启用，再打开「消息中心」。

```text
https://raw.githubusercontent.com/Jel1ySpot/pi-bot-onebot/main/dist/manifest.json
```

上面的链接跟踪 main 分支。仓库根目录的 manifest.json 是构建输入，安装请使用 dist 下带文件摘要的清单。如果已安装同 ID 的开发插件，请使用独立数据目录测试正式版本，避免丢失原配置。

## 本地调试

1. 在 Pi Bot 的「插件 → 安装插件 → 开发调试」中创建 **pi-bot-onebot**。本仓库已经是完整模板，无需再次运行 npm create。
2. 把弹窗里的两行配置写到仓库根目录的 `.env.local`，确认使用的是当前宿主地址。这里的 `PI_BOT_TOKEN` 只用于开发包上传。
3. 在 WSL 中用 Bun 1.5 或更新版本安装依赖并启动 Vite 同步。

```bash
bun install --frozen-lockfile
bun run dev
```

首次推送会启用插件并尝试连接本机 3001 端口。在 Pi Bot 的插件设置中填写下表参数，保存即可重新连接。调试完成可按 Ctrl+C 并撤销开发令牌，已安装的版本继续运行。

## 连接账号

| 模式 | OneBot 端 | Pi Bot 端 |
| --- | --- | --- |
| 正向 | 在 OneBot 实现中开启 WebSocket 服务 | 选择正向，填写通用地址，例如 `ws://127.0.0.1:3001/`。使用远程服务时建议使用 `wss://` |
| 反向 | 配置通用 WebSocket 客户端连接 `ws://127.0.0.1:6700/onebot` | 选择反向，设置相同端口和非空 Access Token。只监听 127.0.0.1，请在同一网络环境连接 |

使用 [OneBot v11 通用接口](https://github.com/botuniverse/onebot-11/blob/master/communication/ws.md)，反向模式使用 [Universal 连接](https://github.com/botuniverse/onebot-11/blob/master/communication/ws-reverse.md)。两种模式的 Access Token 对应 OneBot 服务配置，通过 [Authorization 请求头](https://github.com/botuniverse/onebot-11/blob/master/communication/authorization.md)传递。请在设置中单独填写，勿拼到 URL。正向服务未配置鉴权时可留空。变更目标时需重新输入密钥。

- 通过 `get_login_info` 确认账号。可预填 QQ 号，留空则首次成功登录后绑定。切换账号时请使用新的 Bot ID，避免串用本地历史。
- 可分别填写私聊 QQ 号、群号白名单，用逗号分隔。空白代表该类全部允许。白名单同时约束收消息、联系人和发送，群白名单按群号匹配。启用自动应答插件前请确认接收范围。
- 正向连接断开后自动重连，退避上限 30 秒。反向连接由 OneBot 客户端重连。请求超时为 10 秒，断线或超时不会自动重发，以免重复发送。

## 收发消息

打开「消息中心」，选择 Bot ID，然后选好友或群。可点加号手动输入 `private:123456` 或 `group:123456`。收到消息时通过 `ctx.bot` 广播 `bot.message`，业务插件可以调用 `msg.reply("收到", { quote: true })`。也可以主动发送。

```ts
await ctx.request("bot.send", {
  bot: "onebot", channel: "group:123456", text: "活动开始了",
})
```

入站支持消息段数组及 CQ 码字符串，保留发送者、群名（若提供）和引用 ID。图片、文件、语音等显示文字占位，完整平台事件在 `msg.raw`。忽略机器人自己的消息，按频道和消息 ID 对最近 4096 条消息去重。出站发送纯文本和可选引用，文本中的 CQ 代码按字面发送。当前不支持富媒体发送、平台历史回补及 OneBot 12。

## 检查与打包

```bash
bun test
bun run build
```

测试在本地模拟两个方向的 WebSocket 服务。正式构建生成 `dist/manifest.json`、`dist/plugin.js` 和 `dist/assets/`，将三者一起发布到 GitHub 可使用 Raw 清单安装。勿发布开发令牌或 OneBot 密钥。
