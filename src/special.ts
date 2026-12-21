import { h, type CustomSegment, type SegmentForm } from "../pi-bot/sdk";
const field = (label: string, required = true, options?: string[]) => ({
  label,
  required,
  options,
});
const long = (label: string, required = true) => ({
  label,
  required,
  multiline: true,
});
const title = field("标题"),
  url = field("链接"),
  content = long("描述", false),
  image = field("封面链接", false);
const form = (
  kind: string,
  name: string,
  fields: SegmentForm["fields"] = {},
): SegmentForm => ({ kind: "onebot:" + kind, name, fields });
export const forms = [
  form("dice", "掷骰子"),
  form("rps", "猜拳"),
  form("shake", "窗口抖动"),
  form("poke", "戳一戳", { type: field("类型"), id: field("戳一戳 ID") }),
  form("anonymous", "匿名发送", {
    ignore: field("匿名不可用时允许实名发送", true, ["0", "1"]),
  }),
  form("share", "链接分享", { title, url, content, image }),
  form("contact", "推荐好友或群", {
    type: field("类型", true, ["qq", "group"]),
    id: field("QQ 号或群号"),
  }),
  form("location", "位置", {
    lat: field("纬度"),
    lon: field("经度"),
    title: field("地点", false),
    content,
  }),
  form("music", "音乐分享", {
    type: field("平台", true, ["qq", "163", "xm"]),
    id: field("歌曲 ID"),
  }),
  form("music-custom", "自定义音乐", {
    title,
    url,
    audio: field("音频链接"),
    content,
    image,
  }),
  form("node", "合并转发 · 引用", { id: field("原消息 ID") }),
  form("node-custom", "合并转发 · 自定义", {
    user_id: field("发送者 QQ 号"),
    nickname: field("昵称"),
    content: long("内容（纯文本或通用消息段 JSON 数组）"),
  }),
  form("json", "JSON 卡片", { data: long("JSON 数据") }),
  form("xml", "XML 卡片", { data: long("XML 数据") }),
];
const names = new Map(forms.map((f) => [f.kind, f.name]));
names.set("onebot:forward", "合并转发");
export function normalize(
  type: string,
  data: Record<string, unknown>,
): CustomSegment {
  const kind = "onebot:" + type;
  const attrs: Record<string, string> = {};
  for (const [k, v] of Object.entries(data)) {
    if (
      v == null ||
      !/^[a-z][\w.-]*$/i.test(k) ||
      Object.hasOwn(Object.prototype, k)
    )
      continue;
    attrs[k] = typeof v === "string" ? v : JSON.stringify(v);
  }
  return {
    ...h.custom(kind, attrs, names.get(kind) ?? type),
    expandable: type === "forward" && !!attrs.id,
  };
}
export function encode(segment: CustomSegment) {
  let { kind } = segment;
  const input = segment.data;
  if (kind === "onebot:music" && input.type === "custom") kind += "-custom";
  if (kind === "onebot:node" && !input.id) kind += "-custom";
  const schema = forms.find((f) => f.kind === kind);
  if (!schema) throw Error("此扩展段仅支持接收或不属于 OneBot");
  const type = kind.slice(7).replace(/-custom$/, "");
  const data: Record<string, string> = {};
  for (const [key, f] of Object.entries(schema.fields ?? {})) {
    const value = input[key];
    if (!value?.trim()) {
      if (f.required) throw Error("请填写" + f.label);
      continue;
    }
    if (f.options && !f.options.includes(value))
      throw Error("无效的" + f.label);
    if (["url", "audio", "image"].includes(key)) {
      const url = new URL(value);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password
      )
        throw Error("无效的链接");
    }
    if (
      (key === "user_id" ||
        (key === "id" && type !== "music") ||
        type === "poke") &&
      !/^-?\d+$/.test(value)
    )
      throw Error("无效的" + f.label);
    if (key === "lat" || key === "lon") {
      if (
        !Number.isFinite(Number(value)) ||
        Math.abs(Number(value)) > (key === "lat" ? 90 : 180)
      )
        throw Error("坐标超出范围");
    }
    data[key] = value;
  }
  if (type === "music" && kind.endsWith("-custom")) data.type = "custom";
  if (type === "json") JSON.parse(data.data!);
  if (type === "xml" && !data.data!.trim().startsWith("<"))
    throw Error("请提供 XML 内容");
  return { type, data };
}
