import { test, expect } from "bun:test";
import { h } from "../pi-bot/sdk";
import { incoming, outgoing, resolveMedia } from "../src/protocol";
const bot = { bot: "onebot", channel: "group:30" };
const allow = () => true;
const msg = {
  post_type: "message",
  self_id: 7,
  user_id: 8,
  message_id: 9,
  group_id: 30,
  message_type: "group",
};
const img = "data:image/png;base64,YWJj";
test("mixed CQ and array messages retain ordering and map to OneBot segments", () => {
  const m = incoming(
    {
      ...msg,
      message:
        "[CQ:reply,id=5]Hi[CQ:at,qq=9][CQ:face,id=14][CQ:image,file=a.png,url=https://example.org/a.png]",
    },
    "7",
    allow,
  )!;
  expect(m.quote).toBe("5");
  expect(m.segments?.map((s) => s.type)).toEqual([
    "text",
    "at",
    "face",
    "image",
  ]);
  expect(m.segments?.[3]).toMatchObject({
    ref: "a.png",
    src: "https://example.org/a.png",
  });
  const result = outgoing(
    {
      ...bot,
      quote: "5",
      ...h.message([h.text("Hi"), h.at("9"), h.face("14"), h.image(img)]),
    },
    allow,
  );
  expect(result.params.message).toEqual([
    { type: "reply", data: { id: "5" } },
    { type: "text", data: { text: "Hi" } },
    { type: "at", data: { qq: "9" } },
    { type: "face", data: { id: "14" } },
    { type: "image", data: { file: "base64://YWJj" } },
  ]);
  expect(
    incoming(
      {
        ...msg,
        message: [
          { type: "record", data: { file: "memo.amr" } },
          { type: "at", data: { qq: "all" } },
        ],
      },
      "7",
      allow,
    )?.text,
  ).toBe("[语音]@全体成员");
});
test("faceType 6 is a sticker in arrays and CQ, independent of ordinary face IDs", () => {
  const sticker = { type: "face", data: { id: "14", faceType: 6 } };
  for (const message of [
    [sticker, { type: "face", data: { id: 14, faceType: 1 } }],
    "[CQ:face,id=14,faceType=6][CQ:face,id=14]",
    "[CQ:face,id=14,face_type=6][CQ:face,id=14]",
    [
      { type: "face", data: { id: 14, raw: { faceType: 6 } } },
      { type: "face", data: { id: 14 } },
    ],
  ]) {
    const m = incoming({ ...msg, message }, "7", allow)!;
    expect(m.segments).toEqual([h.sticker("14"), h.face("14", "微笑", "🙂")]);
    expect(m.text).toBe("[贴纸 14][微笑]");
    expect(outgoing({ ...bot, ...m }, allow).params.message).toEqual([
      sticker,
      { type: "face", data: { id: "14" } },
    ]);
  }
  expect(
    incoming(
      {
        ...msg,
        message: [
          {
            type: "face",
            data: { faceType: 6, faceId: "pack-42", name: "挥手" },
          },
        ],
      },
      "7",
      allow,
    )?.segments,
  ).toEqual([h.sticker("pack-42", "挥手")]);
  expect(() =>
    outgoing({ ...bot, ...h.message([h.sticker("a,b")]) }, allow),
  ).toThrow("贴纸");
});
test("faceType 6 keeps image data, uses get_image and sends a single sticker", async () => {
  const message = [
    {
      type: "face",
      data: {
        id: 14,
        faceType: 6,
        url: "https://example.org/14.gif",
        file: "14.gif",
        text: "[挥手]",
      },
    },
    { type: "image", data: { faceType: "6", file: "base64://YWJj" } },
    { type: "image", data: { file: "plain.gif" } },
  ];
  const parts = incoming({ ...msg, message }, "7", allow)!.segments!;
  expect(parts[0]).toMatchObject({
    type: "sticker",
    id: "14",
    name: "挥手",
    src: "https://example.org/14.gif",
    ref: "14.gif",
  });
  expect(parts[1]).toMatchObject({
    type: "sticker",
    src: "data:image/jpeg;base64,YWJj",
  });
  expect(parts[2]).toMatchObject({ type: "image", ref: "plain.gif" });
  const part = parts[0]!;
  if (part.type !== "sticker") throw Error();
  const calls: string[] = [];
  expect(
    await resolveMedia(part, async (action) => {
      calls.push(action);
      return { base64: "YWJj" };
    }),
  ).toBe("data:image/jpeg;base64,YWJj");
  expect(calls).toEqual(["get_image"]);
  expect(
    outgoing({ ...bot, ...h.message([h.sticker("14", "挥手", img)]) }, allow)
      .params.message,
  ).toEqual([
    {
      type: "image",
      data: { id: "14", faceType: 6, file: "base64://YWJj", summary: "挥手" },
    },
  ]);
});
test("standalone audio, file, video and membership checks", () => {
  const audio = h.audio("data:audio/wav;base64,YWJj");
  expect(
    outgoing({ ...bot, ...h.message([audio]) }, allow).params.message,
  ).toEqual([{ type: "record", data: { file: "base64://YWJj" } }]);
  const file = h.file("data:application/octet-stream;base64,YWJj", "a.txt");
  expect(outgoing({ ...bot, ...h.message([file]) }, allow)).toEqual({
    action: "upload_group_file",
    params: { group_id: 30, file: "base64://YWJj", name: "a.txt" },
  });
  expect(
    outgoing({ ...bot, channel: "private:8", ...h.message([file]) }, allow)
      .action,
  ).toBe("upload_private_file");
  expect(
    outgoing(
      { ...bot, ...h.message([h.video("https://example.org/video")]) },
      allow,
    ).params.message,
  ).toEqual([{ type: "video", data: { file: "https://example.org/video" } }]);
  expect(() =>
    outgoing({ ...bot, ...h.message([file, h.text("test")]) }, allow),
  ).toThrow();
  expect(() =>
    outgoing(
      { ...bot, ...h.message([h.at("all")]), channel: "private:12" },
      allow,
    ),
  ).toThrow();
  expect(() =>
    outgoing({ ...bot, ...h.message([h.image("file:///etc/passwd")]) }, allow),
  ).toThrow();
});
test("file notices, platform lookup, fallback and no filesystem paths", async () => {
  const upload = incoming(
    {
      ...msg,
      post_type: "notice",
      notice_type: "group_upload",
      message_id: undefined,
      file: { id: "fid", name: "a.txt", size: 12 },
    },
    "7",
    allow,
  );
  expect(upload?.segments?.[0]).toMatchObject({
    type: "file",
    ref: "fid",
    name: "a.txt",
    size: 12,
  });
  expect(
    await resolveMedia(
      { type: "audio", ref: "abc" },
      async (action, params) => {
        expect(action).toBe("get_record");
        expect(params).toMatchObject({ out_format: "mp3" });
        return { base64: "YWJj" };
      },
    ),
  ).toBe("data:audio/mpeg;base64,YWJj");
  await expect(
    resolveMedia({ type: "file", ref: "fid" }, async () => ({
      file: "/tmp/file.txt",
    })),
  ).rejects.toThrow();
});
