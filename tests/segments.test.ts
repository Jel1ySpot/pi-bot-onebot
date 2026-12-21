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
