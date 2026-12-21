import type { Incoming, Outgoing } from "../pi-bot/sdk";

export function numberId(value: unknown, signed = false): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return;
  if (
    !(signed ? /^-?\d+$/ : /^[1-9]\d*$/).test(String(value)) ||
    !Number.isSafeInteger(Number(value))
  )
    return;
  return String(Number(value));
}
export function allowList(input: string) {
  const ids = input.split(/[,，\s]+/).filter(Boolean);
  if (ids.some((id) => !numberId(id))) throw Error("白名单应为数字 ID");
  const set = new Set(ids);
  return (id: string) => !set.size || set.has(id);
}
export type Permit = (kind: string, id: string) => boolean;
const decode = (s: string) =>
  s
    .replaceAll("&#91;", "[")
    .replaceAll("&#93;", "]")
    .replaceAll("&#44;", ",")
    .replaceAll("&amp;", "&");
function parseCQ(s: string) {
  const result = [];
  let start = 0;
  for (const match of s.matchAll(/\[CQ:(\w+)((?:,[^\[\]]*)?)\]/g)) {
    result.push({
      type: "text",
      data: { text: decode(s.slice(start, match.index)) },
    });
    const data: Record<string, string> = Object.create(null);
    for (const pair of match[2]!.split(",")) {
      const index = pair.indexOf("=");
      if (index > 0) data[pair.slice(0, index)] = decode(pair.slice(index + 1));
    }
    result.push({ type: match[1], data });
    start = match.index + match[0].length;
  }
  result.push({ type: "text", data: { text: decode(s.slice(start)) } });
  return result;
}
const labels = new Map(
  Object.entries({
    image: "图片",
    record: "语音",
    video: "视频",
    face: "表情",
    file: "文件",
    forward: "转发消息",
    json: "卡片",
    xml: "卡片",
    share: "分享",
    location: "位置",
  }),
);
export function incoming(
  event: any,
  self: string,
  permit: Permit,
): Omit<Incoming, "bot"> | undefined {
  if (event?.post_type !== "message" || numberId(event.self_id) !== self)
    return;
  const kind = event.message_type;
  if (kind !== "group" && kind !== "private") return;
  const author = numberId(event.user_id),
    id = numberId(event.message_id, true);
  const target = kind === "group" ? numberId(event.group_id) : author;
  if (!id || !author || self === author || !target || !permit(kind, target))
    return;
  const body = event.message ?? event.raw_message;
  const segments = typeof body === "string" ? parseCQ(body) : body;
  if (!Array.isArray(segments)) return;
  let text = "",
    quote: string | undefined;
  for (const s of segments) {
    const data = s?.data;
    if (!data || typeof s.type !== "string") continue;
    if (s.type === "text")
      text += typeof data.text === "string" ? data.text : "";
    else if (s.type === "reply") quote = numberId(data.id, true);
    else if (s.type === "at")
      text +=
        data.qq === "all" ? "@全体成员" : "@" + (numberId(data.qq) ?? "用户");
    else text += "[" + (labels.get(s.type) ?? "消息") + "]";
  }
  if (!text.trim()) return;
  const name = [event.sender?.card, event.sender?.nickname]
    .find((v) => typeof v === "string" && v.trim())
    ?.slice(0, 120);
  return {
    id,
    author,
    authorName: name,
    channel: kind + ":" + target,
    channelName:
      kind === "private"
        ? name
        : typeof event.group_name === "string"
          ? event.group_name.slice(0, 120)
          : undefined,
    text,
    quote,
    raw: event,
  };
}
export function outgoing(msg: Outgoing, permit: Permit) {
  const match = /^(private|group):([1-9]\d*)$/.exec(msg.channel);
  if (!match || msg.thread || !numberId(match[2]))
    throw Error("频道应为 private:QQ号 或 group:群号，暂不支持话题");
  const [, kind, target] = match;
  if (!permit(kind!, target!)) throw Error("该频道不在白名单内");
  if (!msg.text.trim() || msg.text.length > 16000)
    throw Error("消息为空或过长");
  const message = [];
  if (msg.quote !== undefined) {
    if (!numberId(msg.quote, true)) throw Error("无效引用 ID");
    message.push({ type: "reply", data: { id: msg.quote } });
  }
  message.push({ type: "text", data: { text: msg.text } });
  return {
    action: kind === "group" ? "send_group_msg" : "send_private_msg",
    params: {
      [kind === "group" ? "group_id" : "user_id"]: Number(target),
      message,
    },
  };
}
