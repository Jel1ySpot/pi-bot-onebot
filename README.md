# Pi Bot OneBot v11

独立的 Bun + TypeScript 适配器，插件 ID 为 `pi-bot-onebot`，默认 Bot ID 为 `onebot`。提供单账号正向和反向 Universal WebSocket 连接。配合支持 `bot.contacts`、`bot.status`、`bot.sent` 的 Pi Bot 和内置「消息中心」使用。收发消息不依赖聊天页面或模型。

## 直接安装

从 0.3.1 版起，插件使用 CommonJS 入口，请先将 Pi Bot 升级到 0.9.0 或更高版本。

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

## 消息段与可用范围

入站接受消息段数组及 CQ 码字符串。`msg.segments` 保留顺序和类型，`msg.text` 提供可读摘要，原始事件在 `msg.raw`。出站普通文本按字面发送。按频道和消息 ID 对最近 4096 条去重，忽略机器人本人的消息。不回补平台历史。

```ts
import { h } from "./pi-bot/sdk"

ctx.on("bot.message", async msg => {
  if (msg.text !== "/收到") return
  await msg.reply([h.text("收到 "), h.face("14")], { quote: true })
})
await ctx.request("bot.send", {
  bot: "onebot", channel: "group:123456",
  ...h.message([h.at("123"), h.text(" 集合啦"), h.image("https://example.org/map.png")]),
})
```

[OneBot v11 消息段规范](https://github.com/botuniverse/onebot-11/blob/master/message/segment.md) 中的类型按协议方向处理。平台端是否执行操作取决于具体实现和账号权限。

| 类型 | 消息中心与适配器行为 |
| --- | --- |
| `sticker` | `faceType=6` 的 `image` 或 `face` 段保留图片和文件引用，可用 `get_image` 读取。`h.sticker("42", "挥手", src)` 发为带 `faceType: 6` 的 `image` 段。只有 ID 时使用 `face` 段。需要 OneBot 实现支持该扩展 |
| `text`、`face`、`at`、`reply` | 文字、QQ 表情 ID、群成员搜索或输入 ID、全体成员及引用。表情图标是近似预览，发送的是平台 ID |
| `image`、`record`、`video` | 图片或闪照、普通或变声语音、短视频。语音与视频单独发送。支持粘贴图片和最长 60 秒的浏览器录音 |
| `rps`、`dice`、`poke`、`shake` | 猜拳、骰子、指定类型与 ID 的戳一戳、窗口抖动。窗口抖动仅发送 |
| `anonymous` | 在群消息开头添加匿名段，再输入正文。ignore 默认 0，避免匿名失败后自动实名发送 |
| `share`、`contact`、`location` | 链接、好友或群名片、经纬度位置 |
| `music` | 按平台与 ID 分享歌曲，或填写自定义音乐参数。标准只定义发送 |
| `forward`、`node` | 收到合并转发后点击展开，按需调用 get_forward_msg，最多显示 100 个节点。发送时添加一至多个节点，再通过 send_group_forward_msg 或 send_private_forward_msg 发送。节点可引用原消息 ID，也可提供发送者及纯文本或通用段数组。不能将 forward ID 作为普通消息直接发送 |
| `xml`、`json` | 通过“更多消息”填写卡片数据，收到的内容只按文本展示 |
| 文件扩展 | 识别 file 段、群文件和离线文件通知。单独发送文件时使用 upload_group_file / upload_private_file，要求服务端支持 Base64 上传。文件和合并转发发送 API 属于实现扩展 |

“更多消息”表单由适配器声明。业务插件可以用 `h.custom("onebot:dice")`、`h.custom("onebot:location", { lat: "30", lon: "120" })` 等创建消息段。`onebot:node-custom` 和 `onebot:music-custom` 表示自定义转发节点和自定义音乐。未识别的入站扩展尽量保留为命名空间消息段，发送只允许适配器实现的类型。

### 媒体与本机目录

每条消息的内嵌附件合计上限 8 MiB。上传数据发送为 `base64://`。远程图片、语音、视频和文件由用户点击加载。适配器尝试获取 HTTPS 链接或 Base64 数据。语音通过 get_record 请求 MP3，浏览器录音编码与平台支持不匹配时可直接上传音频。链接和平台资源 ID 可能过期，参见 [NapCat 资源说明](https://napneko.github.io/onebot/napcat)。

如果平台获取媒体接口只返回本地路径，可以在「共享媒体目录」填写专门的缓存目录绝对路径，需要宿主能读到同一目录。默认不读磁盘。仅处理取件 API 返回且真实路径位于该目录下的普通文件，请勿指定主目录、应用数据目录或包含凭据的目录。

## 运行日志

Pi Bot 0.11.0 及以上可在「运行日志」选择来源 `pi-bot-onebot`。默认记录反向监听、连接就绪、掉线、重连等待时间、API 超时或失败及入站处理错误。将最低记录等级设为 `debug` 可查看握手进度、反向请求校验失败、通过过滤和去重的消息以及成功的 API 操作。日志不包含账号、连接地址、令牌、联系人和消息内容。

## 检查与打包

```bash
bun test
bun run build
```

测试在本地模拟两个方向的 WebSocket 服务。正式构建生成 `dist/manifest.json`、`dist/plugin.cjs` 和 `dist/assets/`，将三者一起发布到 GitHub 可使用 Raw 清单安装。勿发布开发令牌或 OneBot 密钥。
