import { test, expect } from "bun:test";
import adapter from "../src";
import { incoming, outgoing } from "../src/protocol";
import type {
  BotSender,
  BotOptions,
  Context,
  Incoming,
  Maybe,
} from "../pi-bot/sdk";
const sample = {
  post_type: "message",
  self_id: 10,
  group_id: 90,
  message_type: "group",
  message_id: -42,
  user_id: 11,
  sender: { card: "小雨" },
  message: [{ type: "text", data: { text: "你好" } }],
};
const permit = () => true;
test("text and CQ arrays, self filtering and literal outbound text", () => {
  const cq = {
    ...sample,
    message: "[CQ:reply,id=-5][CQ:at,qq=33]&#91;hi&#93;[CQ:image,file=abc]",
  };
  expect(incoming(cq, "10", permit)).toMatchObject({
    quote: "-5",
    text: "@33[hi][图片]",
    channel: "group:90",
    authorName: "小雨",
  });
  expect(incoming({ ...sample, user_id: 10 }, "10", permit)).toBeUndefined();
  expect(incoming(sample, "10", () => false)).toBeUndefined();
  expect(
    incoming({ ...sample, message_type: "private" }, "10", permit)?.channel,
  ).toBe("private:11");
  expect(
    outgoing(
      { bot: "a", channel: "private:22", text: "[CQ:at,qq=all]", quote: "-1" },
      permit,
    ),
  ).toEqual({
    action: "send_private_msg",
    params: {
      user_id: 22,
      message: [
        { type: "reply", data: { id: "-1" } },
        { type: "text", data: { text: "[CQ:at,qq=all]" } },
      ],
    },
  });
});
async function wait(fn: () => boolean) {
  for (let i = 0; i < 200; i++) {
    if (fn()) return;
    await Bun.sleep(20);
  }
  throw Error("状态超时");
}
function setup(config: Record<string, string>) {
  const stop = new AbortController(),
    clean: (() => Maybe<void>)[] = [],
    received: Incoming[] = [];
  let send!: BotSender, options!: BotOptions;
  const logs: string[] = [];
  const record = (level: string) => (message: string) =>
    logs.push(level + " " + message);
  const ctx = {
    log: {
      info: record("info"),
      debug: record("debug"),
      warn: record("warn"),
      error: record("error"),
    },
    get: () => undefined,
    set: () => {},
    config: { bot: "qq", token: "test-local", groups: "90", ...config },
    signal: stop.signal,
    bot(id: string, fn: BotSender, o: BotOptions) {
      send = fn;
      options = o;
      return async (msg: Incoming) => {
        received.push(msg);
      };
    },
    dispose(fn: () => Maybe<void>) {
      clean.unshift(fn);
    },
  } as unknown as Context;
  adapter.setup(ctx);
  return {
    options,
    logs,
    received,
    send: (text: string, signal = stop.signal) =>
      send(
        { bot: "qq", channel: "group:90", text, quote: "-42" },
        { signal, id: "id", origin: "user" },
      ),
    signal: stop.signal,
    close: async () => {
      stop.abort();
      for (const fn of clean) await fn();
    },
  };
}
function answer(ws: { send(data: string): unknown }, body: string) {
  const { echo, action, params } = JSON.parse(body);
  const text = params.message?.at(-1)?.data.text;
  if (text === "hang") return;
  const data =
    action === "get_login_info"
      ? { user_id: 10, nickname: "Bot" }
      : action === "get_friend_list"
        ? [{ user_id: 11, nickname: "小雨" }]
        : action === "get_group_list"
          ? [{ group_id: 90, group_name: "群" }, { group_id: 91 }]
          : { message_id: 101 };
  ws.send(
    JSON.stringify({
      echo,
      data,
      status: text === "error" ? "failed" : "ok",
      retcode: text === "error" ? 100 : 0,
    }),
  );
}
test("forward WS auth, dedupe, contacts, ACK, failure, cancellation, reconnect and disposal", async () => {
  let authorization = "",
    opens = 0,
    last: any,
    peer: Bun.ServerWebSocket<undefined> | undefined;
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(req, s) {
      authorization = req.headers.get("authorization") ?? "";
      if (!s.upgrade(req)) return new Response(null, { status: 404 });
    },
    websocket: {
      open(ws) {
        opens++;
        peer = ws;
        for (const m of [sample, sample, { ...sample, group_id: 91 }])
          ws.send(JSON.stringify(m));
      },
      message(ws, data) {
        last = JSON.parse(String(data));
        answer(ws, String(data));
      },
    },
  });
  const bot = setup({ url: "ws://127.0.0.1:" + server.port });
  try {
    await wait(
      () => !!bot.options.status!().online && bot.received.length === 1,
    );
    expect(authorization).toBe("Bearer test-local");
    expect(bot.options.status!().segments).toContain("sticker");
    expect(
      (await bot.options.contacts!(bot.signal)).map((c) => c.name),
    ).toEqual(["小雨", "群"]);
    expect(await bot.send("ok")).toEqual({ id: "101" });
    expect(last.params.group_id).toBe(90);
    expect(last.params.message[0].data.id).toBe("-42");
    await expect(Promise.resolve(bot.send("error"))).rejects.toThrow("100");
    const cancel = new AbortController();
    const hanging = Promise.resolve(bot.send("hang", cancel.signal));
    cancel.abort(Error("cancel"));
    await expect(hanging).rejects.toThrow("cancel");
    expect(bot.logs.filter((s) => s.startsWith("warn"))).toEqual([
      "warn OneBot 调用 send_group_msg 失败，返回码 100",
    ]);
    peer!.close();
    await wait(() => opens === 2 && !!bot.options.status!().online);
    expect(bot.received).toHaveLength(1);
  } finally {
    await bot.close();
    await server.stop(true);
  }
  expect(bot.options.status!().online).toBe(false);
  expect(bot.logs.filter((s) => s.includes("入站消息"))).toHaveLength(1);
  expect(bot.logs.filter((s) => s.includes("秒后重连"))).toHaveLength(1);
  expect(bot.logs.filter((s) => s.includes("正向连接已就绪"))).toHaveLength(2);
  expect(bot.logs).toContain("debug OneBot 调用 send_group_msg 成功");
  expect(bot.logs.join(" ")).not.toMatch(
    /你好|小雨|test-local|127\.0\.0\.1|cancel|hang|group:90/,
  );
}, 10000);
const Socket = WebSocket as typeof WebSocket & {
  new (url: string, options: Bun.WebSocketOptions): WebSocket;
};
test("reverse universal WS rejects a bad token, accepts events, closes on unload", async () => {
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch() {
      return new Response();
    },
  });
  const port = String(server.port);
  await server.stop(true);
  const bot = setup({ mode: "反向 WebSocket", port });
  const url = "ws://127.0.0.1:" + port + "/onebot";
  try {
    const bad = new Socket(url, { headers: { Authorization: "Bearer wrong" } });
    await wait(() => bad.readyState === 3);
    const ws = new Socket(url, {
      headers: {
        Authorization: "Bearer test-local",
        "X-Self-ID": "10",
        "X-Client-Role": "Universal",
      },
    });
    ws.onmessage = (e) => answer(ws, e.data);
    await wait(() => !!bot.options.status!().online);
    ws.send(JSON.stringify(sample));
    await wait(() => bot.received.length === 1);
    expect(await bot.send("ok")).toEqual({ id: "101" });
  } finally {
    await bot.close();
  }
  expect(bot.logs).toContain("debug OneBot 反向连接未通过请求校验");
  expect(bot.logs).toContain("info OneBot 反向连接已就绪");
  expect(bot.logs.join(" ")).not.toMatch(
    /wrong|test-local|你好|小雨|127\.0\.0\.1/,
  );
  expect(bot.logs.some((s) => s.startsWith("warn"))).toBe(false);
  const next = setup({ mode: "反向 WebSocket", port });
  await next.close();
}, 12000);
