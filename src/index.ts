import { forms } from "./special";
import { forwarded } from "./protocol";
import { faces, destination, resolveMedia } from "./protocol";
import type { BotContact, Plugin } from "../pi-bot/sdk";
import {
  allowList,
  incoming,
  numberId,
  outgoing,
  type Permit,
} from "./protocol";
type Socket = { send(data: string): unknown; close(): void };
type Pending = (err?: Error, data?: any, failure?: string) => void;

export default {
  setup(ctx) {
    const { bot, mode, url, token, account, port, friends, groups } =
      ctx.config;
    const reverse = mode === "反向 WebSocket";
    if (!bot || !/^[a-z][a-z0-9_-]{0,63}$/.test(bot))
      throw Error("无效的 Bot ID");
    const key = "self:" + bot;
    let bound = ctx.get<string>(key) || account;
    if (account && (numberId(account) !== account || account !== bound))
      throw Error("请检查 QQ 号，切换账号时需更换 Bot ID");
    if ((reverse && !token) || (token && /[^\x21-\x7e]/.test(token)))
      throw Error("请设置有效的 Access Token");
    if (!reverse) {
      const u = new URL(url!);
      if (
        !["ws:", "wss:"].includes(u.protocol) ||
        u.username ||
        u.password ||
        u.search ||
        u.hash
      )
        throw Error("请填写 ws:// 或 wss:// 通用地址，令牌请单独配置");
    } else if (!Number.isInteger(Number(port))) throw Error("端口必须是整数");
    const friend = allowList(friends ?? ""),
      group = allowList(groups ?? "");
    const permit: Permit = (kind, id) =>
      kind === "group" ? group(id) : friend(id);
    let socket: Socket | undefined,
      online = false,
      name = "",
      detail = reverse ? "等待反向连接" : "连接中";
    const pending = new Map<string, Pending>(),
      seen = new Set<string>();
    let failures = 0,
      retry: ReturnType<typeof setTimeout> | undefined;
    function call(
      action: string,
      params: object,
      signal: AbortSignal,
    ): Promise<any> {
      signal.throwIfAborted();
      const ws = socket;
      if (!ws || (!online && action !== "get_login_info")) {
        ctx.log?.warn(`OneBot 未连接，无法调用 ${action}`);
        throw Error("OneBot 未连接");
      }
      if (pending.size >= 128) {
        ctx.log?.warn("OneBot 待处理请求已达上限");
        throw Error("OneBot 请求过多");
      }
      return new Promise((resolve, reject) => {
        const echo = crypto.randomUUID();
        const timer = setTimeout(
          () => finish(Error("OneBot " + action + " 超时"), undefined, "超时"),
          10000,
        );
        function abort() {
          finish(signal.reason ?? Error("操作已取消"));
        }
        function finish(err?: Error, data?: any, failure?: string) {
          clearTimeout(timer);
          signal.removeEventListener("abort", abort);
          pending.delete(echo);
          if (err) {
            if (failure && !signal.aborted && !ctx.signal.aborted)
              ctx.log?.warn(`OneBot 调用 ${action} ${failure}`);
            reject(err);
          } else {
            ctx.log?.debug(`OneBot 调用 ${action} 成功`);
            resolve(data);
          }
        }
        pending.set(echo, finish);
        signal.addEventListener("abort", abort, { once: true });
        try {
          ws.send(JSON.stringify({ action, params, echo }));
        } catch {
          finish(Error("OneBot 发送失败"), undefined, "发送失败");
        }
      });
    }
    const receive = ctx.bot(
      bot,
      async (msg, { signal }) => {
        const { action, params } = outgoing(msg, permit);
        const data = await call(action, params, signal);
        const id = numberId(data?.message_id, true);
        if (id) return { id };
      },
      {
        status: () => ({
          online,
          name: name || bound || "OneBot",
          detail,
          faces,
          forms,
          mediaOptions: { image: { flash: "闪照" }, audio: { magic: "变声" } },
          segments: [
            "text",
            "image",
            "audio",
            "file",
            "video",
            "face",
            "sticker",
            "at",
            "custom",
          ],
          standalone: ["audio", "file", "video"],
        }),
        async expand(part, address, signal) {
          destination(address.channel, permit);
          if (part.kind !== "onebot:forward" || !part.data.id)
            throw Error("无法展开此消息");
          return forwarded(
            await call("get_forward_msg", { id: part.data.id }, signal),
          );
        },
        async members(address, signal) {
          const { kind, target } = destination(address.channel, permit);
          if (kind !== "group") return [];
          const members = await call(
            "get_group_member_list",
            { group_id: target },
            signal,
          );
          if (!Array.isArray(members)) throw Error("无法获取群成员");
          return members.flatMap((m) => {
            const id = numberId(m?.user_id),
              name = m?.card || m?.nickname;
            return id
              ? [
                  {
                    id,
                    name: typeof name === "string" ? name.slice(0, 120) : id,
                  },
                ]
              : [];
          });
        },
        async media(part, address, signal) {
          destination(address.channel, permit);
          return resolveMedia(
            part,
            (action, params) => call(action, params, signal),
            ctx.config.mediaRoot,
          );
        },
        async contacts(signal) {
          const entries = await Promise.all(
            ["get_friend_list", "get_group_list"].map((action) =>
              call(action, {}, signal),
            ),
          );
          const result: BotContact[] = [];
          for (const [index, rows] of entries.entries()) {
            if (!Array.isArray(rows)) throw Error("联系人列表格式异常");
            const kind = index ? "group" : "private";
            for (const row of rows) {
              const id = numberId(index ? row?.group_id : row?.user_id);
              if (!id || !permit(kind, id) || (id === bound && !index))
                continue;
              const label = index ? row.group_name : row.remark || row.nickname;
              result.push({
                channel: kind + ":" + id,
                name:
                  typeof label === "string" && label ? label.slice(0, 120) : id,
                kind,
              });
            }
          }
          return result;
        },
      },
    );
    function disconnected(ws: Socket, reason?: string) {
      if (socket !== ws) return;
      socket = undefined;
      online = false;
      for (const finish of pending.values()) finish(Error("OneBot 连接已断开"));
      detail = reason ?? (reverse ? "等待反向连接" : "已断开，正在重连");
      if (ctx.signal.aborted) return;
      const cause = reason ?? "OneBot 连接已断开";
      if (reverse) {
        ctx.log?.warn(cause + "，等待反向连接");
      } else {
        const delay = Math.min(30000, 1000 * 2 ** Math.min(5, failures++));
        ctx.log?.warn(`${cause}，${delay / 1000} 秒后重连`);
        retry = setTimeout(connect, delay);
      }
    }
    let backlog: any[] = [];
    async function connected(ws: Socket, claimed?: string) {
      if (ctx.signal.aborted || (socket && ws !== socket)) {
        ws.close();
        return;
      }
      socket = ws;
      detail = "正在确认账号";
      ctx.log?.debug("WebSocket 已连接，正在核对账号");
      backlog = [];
      try {
        const data = await call("get_login_info", {}, ctx.signal);
        if (socket !== ws || ctx.signal.aborted) return;
        const self = numberId(data?.user_id);
        if (
          !self ||
          (bound && self !== bound) ||
          (claimed && claimed !== self)
        ) {
          disconnected(ws, "账号不匹配，请检查 Bot ID 和 QQ 号");
          ws.close();
          return;
        }
        bound = self;
        ctx.set(key, self);
        name =
          typeof data.nickname === "string" && data.nickname
            ? data.nickname.slice(0, 80) + " · " + self
            : self;
        online = true;
        detail = "已连接";
        ctx.log?.info(
          reverse ? "OneBot 反向连接已就绪" : "OneBot 正向连接已就绪",
        );
        failures = 0;
        for (const item of backlog) deliver(item);
        backlog = [];
      } catch {
        disconnected(ws, "获取账号失败，请检查地址和鉴权");
        ws.close();
      }
    }
    function deliver(data: any) {
      const msg = incoming(data, bound!, permit);
      if (!msg) return;
      const key = msg.channel + "/" + msg.id;
      if (seen.has(key)) return;
      seen.add(key);
      if (seen.size > 4096) seen.delete(seen.values().next().value!);
      ctx.log?.debug("OneBot 入站消息已通过过滤和去重");
      void receive(msg).catch(() => {
        if (ctx.signal.aborted) return;
        if (ctx.log) ctx.log.error("OneBot 入站消息处理失败");
        else console.warn("OneBot 消息处理失败");
      });
    }
    function frame(ws: Socket, raw: unknown) {
      if (
        ws !== socket ||
        ctx.signal.aborted ||
        typeof raw !== "string" ||
        raw.length > 12_582_912
      )
        return;
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        ctx.log?.debug("已忽略无效的 OneBot JSON 帧");
        return;
      }
      if (data?.post_type === "message" || data?.post_type === "notice") {
        if (online) deliver(data);
        else if (backlog.length < 16 && raw.length < 524288) backlog.push(data);
      } else if (typeof data?.echo === "string" && !data.post_type) {
        const ok = data.status === "ok" && data.retcode === 0;
        pending.get(data.echo)?.(
          ok
            ? undefined
            : Error(
                "OneBot 调用失败（" +
                  (Number(data.retcode) || "未知错误") +
                  "）",
              ),
          data.data,
          Number.isSafeInteger(data.retcode)
            ? `失败，返回码 ${data.retcode}`
            : "失败",
        );
      }
    }
    function connect() {
      if (ctx.signal.aborted || socket) return;
      ctx.log?.debug("正在建立 OneBot 正向连接");
      const BunSocket = WebSocket as typeof WebSocket & {
        new (url: string, options: Bun.WebSocketOptions): WebSocket;
      };
      const ws = new BunSocket(url!, {
        headers: token ? { Authorization: "Bearer " + token } : {},
      });
      socket = ws;
      const timeout = setTimeout(() => {
        disconnected(ws, "OneBot 连接超时");
        ws.close();
      }, 12000);
      ws.onopen = () => {
        clearTimeout(timeout);
        void connected(ws);
      };
      ws.onmessage = (e) => frame(ws, e.data);
      ws.onerror = () => {
        clearTimeout(timeout);
        disconnected(ws, "连接失败，请检查地址和鉴权");
        ws.close();
      };
      ws.onclose = () => {
        clearTimeout(timeout);
        disconnected(ws);
      };
    }
    ctx.dispose(() => {
      clearTimeout(retry);
      if (socket) {
        const old = socket;
        disconnected(old);
        old.close();
      }
    });
    if (reverse) {
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: Number(port),
        fetch(req, server) {
          const u = new URL(req.url),
            claimed = req.headers.get("x-self-id"),
            role = req.headers.get("x-client-role");
          if (
            u.pathname !== "/onebot" ||
            req.headers.has("origin") ||
            req.headers.get("authorization") !== "Bearer " + token ||
            (role && role.toLowerCase() !== "universal") ||
            (claimed && (!numberId(claimed) || (bound && claimed !== bound)))
          ) {
            ctx.log?.debug("OneBot 反向连接未通过请求校验");
            return new Response(null, { status: 403 });
          }
          if (socket) return new Response(null, { status: 409 });
          if (!server.upgrade(req, { data: { claimed: claimed ?? undefined } }))
            return new Response(null, { status: 400 });
        },
        websocket: {
          data: {} as { claimed?: string },
          maxPayloadLength: 12_582_912,
          open(ws) {
            void connected(ws, ws.data.claimed);
          },
          message(ws, data) {
            frame(ws, data);
          },
          close(ws) {
            disconnected(ws);
          },
        },
      });
      ctx.dispose(() => server.stop(true));
      ctx.log?.info("OneBot 已开始监听，等待反向连接");
    } else connect();
  },
} satisfies Plugin;
