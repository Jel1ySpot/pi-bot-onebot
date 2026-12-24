import { readShared } from "./shared";
import { normalize, encode } from "./special";
import {
  h,
  mediaSource,
  describe,
  type Segment,
  type MediaKind,
  type Face,
  type MediaSegment,
} from "../pi-bot/sdk";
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

export const faces: Face[] = [
  ["0", "惊讶", "😮"],
  ["1", "撇嘴", "😕"],
  ["2", "色", "😍"],
  ["3", "发呆", "😶"],
  ["4", "得意", "😎"],
  ["5", "流泪", "😢"],
  ["6", "害羞", "😊"],
  ["7", "闭嘴", "🤐"],
  ["8", "睡", "😴"],
  ["9", "大哭", "😭"],
  ["14", "微笑", "🙂"],
  ["21", "可爱", "🥰"],
  ["24", "饥饿", "😋"],
  ["28", "憨笑", "😁"],
  ["30", "奋斗", "💪"],
  ["32", "疑问", "❓"],
  ["53", "蛋糕", "🎂"],
  ["66", "爱心", "❤️"],
  ["76", "赞", "👍"],
  ["79", "握手", "🤝"],
].map(([id, name, emoji]) => ({ id: id!, name, emoji }));
const stickerId = /^[\w.-]{1,128}$/;
const mediaKinds = new Map<string, MediaKind>([
  ["record", "audio"],
  ["image", "image"],
  ["file", "file"],
  ["video", "video"],
]);
const clean = (v: unknown, n = 200) =>
  typeof v === "string"
    ? v.replace(/[\x00-\x1f\x7f]/g, "").slice(0, n) || undefined
    : undefined;
function source(value: unknown, kind: MediaKind) {
  if (typeof value !== "string") return;
  if (value.startsWith("base64://"))
    value =
      "data:" +
      {
        image: "image/jpeg",
        audio: "audio/mpeg",
        video: "video/mp4",
        file: "application/octet-stream",
      }[kind] +
      ";base64," +
      value.slice(9);
  try {
    return mediaSource(value, kind);
  } catch {
    return;
  }
}
function media(kind: MediaKind, data: any): Segment {
  const src =
    source(data.url, kind) ??
    source(data.file, kind) ??
    source(data.base64 && "base64://" + data.base64, kind);
  const id = data.file_id ?? data.id ?? data.file;
  const ref =
    typeof id === "number"
      ? String(id)
      : typeof id === "string" &&
          id.length <= 2048 &&
          !/^(?:\/|[a-z]+:)|[\\\x00-\x1f\x7f]|\.\./i.test(id)
        ? id
        : undefined;
  const size = Number(data.file_size ?? data.size);
  const name =
    clean(data.name ?? data.file_name) ??
    (kind === "file" ? clean(data.file) : undefined);
  if (!src && !ref)
    return h.text(name ? "[文件 " + name + "]" : "[媒体不可用]");
  return {
    type: kind,
    options:
      kind === "image" && data.type === "flash"
        ? { flash: "1" }
        : kind === "audio" && String(data.magic) === "1"
          ? { magic: "1" }
          : undefined,
    src,
    ref,
    name,
    size: Number.isSafeInteger(size) && size >= 0 ? size : undefined,
  };
}
function sticker(d: any): Segment {
  const value = d.faceId ?? d.face_id ?? d.id ?? d.raw?.faceId;
  const id =
    (typeof value === "string" && stickerId.test(value)) ||
    (Number.isSafeInteger(value) && value >= 0)
      ? String(value)
      : undefined;
  const name =
    clean(d.name ?? d.text ?? d.summary ?? d.raw?.faceText)?.replace(
      /^\[(.*)\]$/,
      "$1",
    ) || undefined;
  const picture = media("image", {
    ...d,
    // A face ID is not an image resource ID.
    id: undefined,
    url: d.url ?? d.image_url ?? d.imageUrl ?? d.picUrl ?? d.raw?.url,
  });
  if (picture.type === "image")
    return { ...picture, type: "sticker", id, name: name ?? picture.name };
  return id ? h.sticker(id, name) : h.text("[贴纸]");
}
export function incoming(
  event: any,
  self: string,
  permit: Permit,
): Omit<Incoming, "bot"> | undefined {
  if (numberId(event?.self_id) !== self) return;
  const notice =
    event.post_type === "notice" &&
    ["group_upload", "offline_file"].includes(event.notice_type);
  if (!notice && event.post_type !== "message") return;
  const kind = notice
    ? event.notice_type === "group_upload"
      ? "group"
      : "private"
    : event.message_type;
  if (kind !== "group" && kind !== "private") return;
  const author = numberId(event.user_id),
    target = kind === "group" ? numberId(event.group_id) : author;
  const id =
    numberId(event.message_id, true) ??
    (notice && event.file?.id
      ? "file:" + clean(String(event.file.id), 180)
      : undefined);
  if (!id || !author || self === author || !target || !permit(kind, target))
    return;
  const body = notice
    ? [{ type: "file", data: event.file }]
    : (event.message ?? event.raw_message);
  const segments = typeof body === "string" ? parseCQ(body) : body;
  if (!Array.isArray(segments)) return;
  let quote: string | undefined;
  const parts: Segment[] = [];
  for (const s of segments) {
    const d = s?.data;
    if (!d || typeof s.type !== "string") continue;
    const type = mediaKinds.get(s.type);
    if (
      (s.type === "face" || s.type === "image") &&
      [6, "6"].includes(d.faceType ?? d.face_type ?? d.raw?.faceType)
    )
      parts.push(sticker(d));
    else if (type) parts.push(media(type, d));
    else if (s.type === "text") {
      if (typeof d.text === "string" && d.text) parts.push(h.text(d.text));
    } else if (s.type === "reply") quote = numberId(d.id, true);
    else if (s.type === "at") {
      const who = d.qq === "all" ? "all" : numberId(d.qq);
      parts.push(who ? h.at(who, clean(d.name)) : h.text("@用户"));
    } else if (s.type === "face") {
      const id = numberId(d.id, true);
      const face = faces.find((f) => f.id === id);
      parts.push(id ? h.face(id, face?.name, face?.emoji) : h.text("[表情]"));
    } else parts.push(normalize(s.type, d));
  }
  if (!parts.length) return;
  const name = clean(event.sender?.card) || clean(event.sender?.nickname);
  try {
    return {
      id,
      author,
      authorName: name,
      channel: kind + ":" + target,
      channelName: kind === "private" ? name : clean(event.group_name),
      ...h.message(parts),
      quote,
      raw: event,
    };
  } catch {
    const text = parts
      .map(describe)
      .join("")
      .replaceAll("\0", "")
      .slice(0, 16000);
    if (text.trim())
      return {
        id,
        author,
        channel: kind + ":" + target,
        text,
        quote,
        raw: event,
      };
  }
}
export function destination(channel: string, permit: Permit) {
  const match = /^(private|group):([1-9]\d*)$/.exec(channel);
  if (!match || !numberId(match[2]))
    throw Error("频道应为 private:QQ号 或 group:群号");
  const kind = match[1]!,
    target = match[2]!;
  if (!permit(kind, target)) throw Error("该频道不在白名单内");
  return { kind, target: Number(target) };
}
function resource(part: MediaSegment) {
  if (!part.src) throw Error("请提供可发送的媒体数据");
  const src = mediaSource(part.src, part.type);
  return src.startsWith("data:")
    ? "base64://" + src.slice(src.indexOf(",") + 1)
    : src;
}
export function outgoing(
  msg: Outgoing,
  permit: Permit,
): { action: string; params: Record<string, unknown> } {
  const { kind, target } = destination(msg.channel, permit);
  if (msg.thread) throw Error("暂不支持话题");
  const parts = h.message(msg.segments ?? [h.text(msg.text)]).segments;
  const to = { [kind === "group" ? "group_id" : "user_id"]: target };
  const message = [];
  if (
    parts.some((p) => p.type === "custom" && p.kind.startsWith("onebot:node"))
  ) {
    if (msg.quote) throw Error("合并转发不支持引用");
    const messages = parts.map((part) => {
      if (
        part.type !== "custom" ||
        !["onebot:node", "onebot:node-custom"].includes(part.kind)
      )
        throw Error("合并转发只能包含节点");
      const { data } = encode(part);
      if (data.id) return { type: "node", data };
      const text = data.content!;
      const inner = text.trimStart().startsWith("[{")
        ? h.message(JSON.parse(text)).segments
        : [h.text(text)];
      if (inner.some((p) => p.type === "custom" || p.type === "file"))
        throw Error("节点内容不支持嵌套扩展或文件");
      const encoded = outgoing(
        { bot: msg.bot, channel: msg.channel, ...h.message(inner) },
        permit,
      );
      return {
        type: "node",
        data: { ...data, content: encoded.params.message },
      };
    });
    return {
      action:
        kind === "group"
          ? "send_group_forward_msg"
          : "send_private_forward_msg",
      params: { ...to, messages },
    };
  }
  if (msg.quote !== undefined) {
    if (!numberId(msg.quote, true)) throw Error("无效引用 ID");
    message.push({ type: "reply", data: { id: msg.quote } });
  }
  for (const part of parts) {
    if (
      (part.type === "file" ||
        part.type === "audio" ||
        part.type === "video") &&
      (parts.length !== 1 || msg.quote)
    )
      throw Error("文件、语音和视频需要单独发送，不支持引用");
    switch (part.type) {
      case "text":
        message.push({ type: "text", data: { text: part.text } });
        break;
      case "at":
        if (kind !== "group" || !(part.id === "all" || numberId(part.id)))
          throw Error("请在群聊中选择有效的 @ 对象");
        message.push({ type: "at", data: { qq: part.id } });
        break;
      case "sticker":
        if (part.id && !stickerId.test(part.id)) throw Error("无效的贴纸 ID");
        if (part.src) {
          message.push({
            type: "image",
            data: {
              faceType: 6,
              file: resource(part),
              ...(part.id ? { id: part.id } : {}),
              ...(part.name ? { summary: part.name } : {}),
            },
          });
        } else if (part.id && !part.ref) {
          message.push({ type: "face", data: { id: part.id, faceType: 6 } });
        } else throw Error("请提供贴纸图片或 ID");
        break;
      case "face":
        if (!/^\d{1,8}$/.test(part.id)) throw Error("表情 ID 必须是数字");
        message.push({ type: "face", data: { id: part.id } });
        break;
      case "custom": {
        const item = encode(part);
        if (item.type === "anonymous") {
          if (kind !== "group" || parts.length < 2 || part !== parts[0])
            throw Error("请在群消息开头添加匿名段并附上内容");
        }
        message.push(item);
        break;
      }
      case "file": {
        const name = part.name ?? "attachment";
        if (/[\\/:]/.test(name) || name === "." || name === "..")
          throw Error("无效的文件名");
        return {
          action:
            kind === "group" ? "upload_group_file" : "upload_private_file",
          params: { ...to, file: resource(part), name },
        };
      }
      default:
        message.push({
          type: part.type === "audio" ? "record" : part.type,
          data: {
            file: resource(part),
            ...(part.type === "image" && part.options?.flash === "1"
              ? { type: "flash" }
              : {}),
            ...(part.type === "audio" && part.options?.magic === "1"
              ? { magic: "1" }
              : {}),
            ...Object.fromEntries(
              Object.entries(part.options ?? {}).filter(([k, v]) =>
                ["cache", "proxy"].includes(k)
                  ? /^[01]$/.test(v)
                  : k === "timeout" && /^\d{1,3}$/.test(v),
              ),
            ),
          },
        });
    }
  }
  return {
    action: kind === "group" ? "send_group_msg" : "send_private_msg",
    params: { ...to, message },
  };
}
export async function resolveMedia(
  part: MediaSegment,
  call: (action: string, params: object) => Promise<any>,
  mediaRoot?: string,
) {
  if (part.type === "sticker")
    return resolveMedia({ ...part, type: "image" }, call, mediaRoot);
  if (part.src?.startsWith("data:")) return part.src;
  if (part.ref && (part.type !== "video" || !part.src)) {
    try {
      const action =
        part.type === "audio"
          ? "get_record"
          : part.type === "image"
            ? "get_image"
            : "get_file";
      const params =
        part.type === "file" || part.type === "video"
          ? { file_id: part.ref, base64: true }
          : {
              file: part.ref,
              file_id: part.ref,
              base64: true,
              ...(part.type === "audio" ? { out_format: "mp3" } : {}),
            };
      const data = await call(action, params);
      const result =
        source(data?.base64 && "base64://" + data.base64, part.type) ??
        source(data?.url, part.type) ??
        source(data?.file, part.type);
      if (result) return result;
      if (mediaRoot && typeof data?.file === "string") {
        return await readShared(mediaRoot, data.file, part.type);
      }
    } catch (e) {
      if (!part.src) throw e;
    }
  }
  if (part.src) return mediaSource(part.src, part.type);
  throw Error("平台未提供可访问的媒体，可能已过期或仅返回本地路径");
}

export function forwarded(data: any) {
  const rows = data?.messages ?? data?.message;
  if (!Array.isArray(rows)) throw Error("平台未返回合并转发内容");
  return rows.slice(0, 100).map((row: any, i: number) => {
    const node = row?.type === "node" ? row.data : row;
    const msg = incoming(
      {
        self_id: 1,
        user_id: 2,
        post_type: "message",
        message_type: "private",
        message_id: i,
        message: node?.content ?? node?.message,
      },
      "1",
      () => true,
    );
    return {
      author:
        clean(node?.sender?.nickname) ||
        clean(node?.nickname) ||
        String(node?.user_id ?? "未知"),
      text: msg?.text || "[无法解析的消息]",
      segments: msg?.segments,
    };
  });
}
