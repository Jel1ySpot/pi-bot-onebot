import { test, expect } from "bun:test";
import { h, type Segment } from "../pi-bot/sdk";
import { incoming, outgoing, forwarded } from "../src/protocol";
import { forms } from "../src/special";
const bot = { bot: "qq", channel: "group:23" };
const send = (parts: Segment[]) =>
  outgoing({ ...bot, ...h.message(parts) }, () => true);
const cases: Record<string, Record<string, string>> = {
  dice: {},
  rps: {},
  shake: {},
  poke: { type: "1", id: "-1" },
  anonymous: { ignore: "0" },
  share: { url: "https://example.org", title: "hello" },
  contact: { type: "qq", id: "44" },
  location: { lat: "39.1", lon: "120.2" },
  music: { type: "163", id: "1" },
  "music-custom": {
    title: "OK",
    url: "https://example.org",
    audio: "https://example.org/1",
  },
  json: { data: '{"x":true}' },
  xml: { data: "<msg/>" },
};
test("all official non-media send types expose forms and round-trip safely", () => {
  for (const [name, data] of Object.entries(cases)) {
    const kind = "onebot:" + name;
    expect(forms.some((f) => f.kind === kind)).toBe(true);
    const part = h.custom(kind, data);
    const { params } = send(
      name === "anonymous" ? [part, h.text("hello")] : [part],
    );
    const first = (params.message as any[])[0];
    expect(first.type).toBe(name.split("-")[0]);
    expect(first.data).toMatchObject(data);
    const result = incoming(
      {
        self_id: 1,
        user_id: 2,
        post_type: "message",
        message_type: "private",
        message_id: 77,
        message: [first],
      },
      "1",
      () => true,
    );
    expect(result?.segments?.[0]).toMatchObject({ type: "custom", data });
  }
  expect(() => send([h.custom("onebot:forward", { id: "123" })])).toThrow();
  expect(() =>
    send([h.custom("onebot:contact", { type: "admin", id: "1" })]),
  ).toThrow();
  expect(() =>
    send([h.custom("onebot:location", { lat: "95", lon: "5" })]),
  ).toThrow();
  expect(() =>
    send([
      h.custom("onebot:share", { url: "javascript:alert(1)", title: "x" }),
    ]),
  ).toThrow();
  expect(() => send([h.custom("onebot:json", { data: "invalid" })])).toThrow();
});
test("forward nodes route via dedicated API, expand replies and disallow unsafe nesting", () => {
  const nodes = [
    h.custom("onebot:node", { id: "-5" }),
    h.custom("onebot:node-custom", {
      user_id: "11",
      nickname: "A",
      content: '[{"type":"face","id":"0"}]',
    }),
  ];
  const result = send(nodes);
  expect(result.action).toBe("send_group_forward_msg");
  expect((result.params.messages as any[])[1].data.content).toEqual([
    { type: "face", data: { id: "0" } },
  ]);
  expect(
    outgoing(
      { bot: "qq", channel: "private:23", ...h.message(nodes) },
      () => true,
    ).action,
  ).toBe("send_private_forward_msg");
  expect(
    forwarded({
      messages: [{ sender: { nickname: "林" }, content: "[CQ:at,qq=42] hi" }],
    }),
  ).toMatchObject([{ author: "林", text: "@42 hi" }]);
  const f = incoming(
    {
      self_id: 1,
      user_id: 2,
      post_type: "message",
      message_type: "private",
      message_id: 77,
      message: "[CQ:forward,id=ab]",
    },
    "1",
    () => true,
  );
  expect(f?.segments?.[0]).toMatchObject({
    type: "custom",
    kind: "onebot:forward",
    expandable: true,
  });
  expect(() => send([...nodes, h.text("x")])).toThrow();
});
test("flash images and magic voice", () => {
  expect(
    send([{ ...h.image("https://example.org/x"), options: { flash: "1" } }])
      .params.message,
  ).toMatchObject([{ type: "image", data: { type: "flash" } }]);
  expect(
    send([{ ...h.audio("https://example.org/x"), options: { magic: "1" } }])
      .params.message,
  ).toMatchObject([{ type: "record", data: { magic: "1" } }]);
});
