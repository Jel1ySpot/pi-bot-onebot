import { open as e, realpath as t } from "node:fs/promises";
import { isAbsolute as n, sep as r } from "node:path";
var i = (e) => e.type === "image" || e.type === "audio" || e.type === "video" || e.type === "file" || e.type === "sticker";
function a(e) {
	switch (e.type) {
		case "custom": return "[" + (e.name || e.kind) + (e.data.title ? " · " + e.data.title.slice(0, 60) : "") + "]";
		case "text": return e.text;
		case "at": return "@" + (e.id === "all" ? "全体成员" : e.name || e.id);
		case "face": return "[" + (e.name || "表情 " + e.id) + "]";
		case "sticker": return e.name || e.id ? "[贴纸 " + (e.name || e.id) + "]" : "[贴纸]";
		case "file": return "[文件" + (e.name ? " " + e.name : "") + "]";
		case "audio": return "[语音]";
		case "image": return "[图片]";
		case "video": return "[视频]";
	}
}
function o(e, t, n = !1) {
	if (e !== void 0 || n) {
		if (typeof e != "string" || !e || e.length > t || /[\0-\x1f\x7f]/.test(e)) throw Error("消息段属性无效");
		return e;
	}
}
function s(e, t) {
	if (t === "sticker" && (t = "image"), typeof e != "string") throw Error("缺少媒体数据");
	if (e.startsWith("https://") && e.length <= 8192) {
		let t = new URL(e);
		if (!t.username && !t.password && t.hostname) return t.href;
	}
	if (e.startsWith("data:") && e.length <= 0xaaab2c) {
		let n = e.indexOf(","), r = e.slice(5, n).match(/^([a-z]+\/[a-z0-9.+_-]+);base64$/i)?.[1]?.toLowerCase(), i = e.slice(n + 1);
		if (r && (t === "file" || r.startsWith(t + "/")) && r !== "image/svg+xml" && i.length % 4 == 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(i)) return e;
	}
	throw Error("媒体必须使用 HTTPS 或有效的 Base64 Data URL");
}
function c(e) {
	if (!e || typeof e != "object" || Array.isArray(e) || Object.keys(e).length > 32) throw Error("消息段属性无效");
	let t = {};
	for (let [n, r] of Object.entries(e)) {
		if (!/^[a-z][\w.-]{0,63}$/i.test(n) || Object.hasOwn(Object.prototype, n) || typeof r != "string" || r.includes("\0")) throw Error("消息段属性无效");
		t[n] = r;
	}
	return t;
}
function l(e) {
	if (!Array.isArray(e) || !e.length || e.length > 128) throw Error("消息需要 1 至 128 个消息段");
	let t = 0, n = 0, r = 0;
	return e.map((e) => {
		if (!e || typeof e != "object") throw Error("消息段无效");
		let a = e.type;
		if (a === "text") {
			if (typeof e.text != "string" || !e.text || e.text.length > 16e3 || e.text.includes("\0")) throw Error("文本段无效");
			return {
				type: a,
				text: e.text
			};
		}
		let l = o(e.name, 255), u = (e) => {
			let t = c(e);
			if ((n += JSON.stringify(t).length) > 65536) throw Error("扩展消息段数据过大");
			return t;
		};
		if (a === "custom") {
			let t = o(e.kind, 100, !0);
			if (!/^[a-z][\w-]*:[\w.-]+$/i.test(t)) throw Error("扩展消息段需要命名空间");
			return {
				type: a,
				kind: t,
				name: l,
				data: u(e.data),
				expandable: e.expandable === !0
			};
		}
		if (a === "at" || a === "face") {
			let t = o(e.id, 128, !0);
			if (!t.trim()) throw Error("无效的消息段 ID");
			return a === "face" ? {
				type: a,
				id: t,
				name: l,
				emoji: o(e.emoji, 32)
			} : {
				type: a,
				id: t,
				name: l
			};
		}
		if (!i(e)) throw Error("未知的消息段类型");
		let d = e.type === "sticker" ? o(e.id, 128) : void 0;
		if (d && !d.trim()) throw Error("无效的消息段 ID");
		let f = o(e.ref, 2048), p = e.src === void 0 ? void 0 : s(e.src, e.type);
		if (e.type === "sticker" && d && !p && !f) return {
			type: "sticker",
			id: d,
			name: l
		};
		if (!p && !f) throw Error("缺少媒体来源");
		let m = e.size;
		if (p?.startsWith("data:") && (m = (p.length - p.indexOf(",") - 1) * 3 / 4 - (p.endsWith("==") ? 2 : +!!p.endsWith("=")), t += m), m !== void 0 && (!Number.isSafeInteger(m) || m < 0)) throw Error("无效的文件大小");
		if (++r > 12 || t > 8388608) throw Error("每条消息最多 12 个附件，内嵌数据合计不超过 8 MiB");
		let h = {
			src: p,
			ref: f,
			name: l,
			size: m,
			options: e.options ? u(e.options) : void 0
		};
		return e.type === "sticker" ? {
			type: e.type,
			id: d,
			...h
		} : {
			type: e.type,
			...h
		};
	});
}
var u = {
	custom: (e, t = {}, n) => ({
		type: "custom",
		kind: e,
		data: t,
		name: n
	}),
	text: (e) => ({
		type: "text",
		text: e
	}),
	at: (e, t) => ({
		type: "at",
		id: e,
		name: t
	}),
	face: (e, t, n) => ({
		type: "face",
		id: e,
		name: t,
		emoji: n
	}),
	sticker: (e, t, n) => n === void 0 && e && /^(?:https:\/\/|data:)/.test(e) ? {
		type: "sticker",
		name: t,
		src: e
	} : n === void 0 ? {
		type: "sticker",
		id: e,
		name: t
	} : {
		type: "sticker",
		id: e,
		name: t,
		src: n
	},
	image: (e, t) => ({
		type: "image",
		src: e,
		name: t
	}),
	audio: (e, t) => ({
		type: "audio",
		src: e,
		name: t
	}),
	video: (e, t) => ({
		type: "video",
		src: e,
		name: t
	}),
	file: (e, t) => ({
		type: "file",
		src: e,
		name: t
	}),
	message: function(e) {
		let t = l(e), n = t.map(a).join("");
		if (!n.trim() || n.length > 16e3) throw Error("消息为空或过长");
		return {
			segments: t,
			text: n
		};
	}
}, d = (e, t = !0, n) => ({
	label: e,
	required: t,
	options: n
}), f = (e, t = !0) => ({
	label: e,
	required: t,
	multiline: !0
}), p = d("标题"), m = d("链接"), h = f("描述", !1), g = d("封面链接", !1), _ = (e, t, n = {}) => ({
	kind: "onebot:" + e,
	name: t,
	fields: n
}), v = [
	_("dice", "掷骰子"),
	_("rps", "猜拳"),
	_("shake", "窗口抖动"),
	_("poke", "戳一戳", {
		type: d("类型"),
		id: d("戳一戳 ID")
	}),
	_("anonymous", "匿名发送", { ignore: d("匿名不可用时允许实名发送", !0, ["0", "1"]) }),
	_("share", "链接分享", {
		title: p,
		url: m,
		content: h,
		image: g
	}),
	_("contact", "推荐好友或群", {
		type: d("类型", !0, ["qq", "group"]),
		id: d("QQ 号或群号")
	}),
	_("location", "位置", {
		lat: d("纬度"),
		lon: d("经度"),
		title: d("地点", !1),
		content: h
	}),
	_("music", "音乐分享", {
		type: d("平台", !0, [
			"qq",
			"163",
			"xm"
		]),
		id: d("歌曲 ID")
	}),
	_("music-custom", "自定义音乐", {
		title: p,
		url: m,
		audio: d("音频链接"),
		content: h,
		image: g
	}),
	_("node", "合并转发 · 引用", { id: d("原消息 ID") }),
	_("node-custom", "合并转发 · 自定义", {
		user_id: d("发送者 QQ 号"),
		nickname: d("昵称"),
		content: f("内容（纯文本或通用消息段 JSON 数组）")
	}),
	_("json", "JSON 卡片", { data: f("JSON 数据") }),
	_("xml", "XML 卡片", { data: f("XML 数据") })
], y = new Map(v.map((e) => [e.kind, e.name]));
y.set("onebot:forward", "合并转发");
function b(e, t) {
	let n = "onebot:" + e, r = {};
	for (let [e, n] of Object.entries(t)) n != null && /^[a-z][\w.-]*$/i.test(e) && !Object.hasOwn(Object.prototype, e) && (r[e] = typeof n == "string" ? n : JSON.stringify(n));
	return {
		...u.custom(n, r, y.get(n) ?? e),
		expandable: e === "forward" && !!r.id
	};
}
function x(e) {
	let { kind: t } = e, n = e.data;
	t === "onebot:music" && n.type === "custom" && (t += "-custom"), t === "onebot:node" && !n.id && (t += "-custom");
	let r = v.find((e) => e.kind === t);
	if (!r) throw Error("此扩展段仅支持接收或不属于 OneBot");
	let i = t.slice(7).replace(/-custom$/, ""), a = {};
	for (let [e, t] of Object.entries(r.fields ?? {})) {
		let r = n[e];
		if (r?.trim()) {
			if (t.options && !t.options.includes(r)) throw Error("无效的" + t.label);
			if ([
				"url",
				"audio",
				"image"
			].includes(e)) {
				let e = new URL(r);
				if (!["http:", "https:"].includes(e.protocol) || e.username || e.password) throw Error("无效的链接");
			}
			if ((e === "user_id" || e === "id" && i !== "music" || i === "poke") && !/^-?\d+$/.test(r)) throw Error("无效的" + t.label);
			if ((e === "lat" || e === "lon") && (!Number.isFinite(Number(r)) || Math.abs(Number(r)) > (e === "lat" ? 90 : 180))) throw Error("坐标超出范围");
			a[e] = r;
		} else if (t.required) throw Error("请填写" + t.label);
	}
	if (i === "music" && t.endsWith("-custom") && (a.type = "custom"), i === "json" && JSON.parse(a.data), i === "xml" && !a.data.trim().startsWith("<")) throw Error("请提供 XML 内容");
	return {
		type: i,
		data: a
	};
}
// src/shared.ts
async function S(i, a, o) {
	try {
		if (!n(i) || !n(a)) throw Error();
		let c = await t(i), l = await t(a);
		if (c === r || !l.startsWith(c + r)) throw Error();
		let u = await e(l, "r");
		try {
			let e = await u.stat();
			if (!e.isFile() || e.size <= 0 || e.size > 8388608 || process.platform === "linux" && !(await t("/proc/self/fd/" + u.fd)).startsWith(c + r)) throw Error();
			let n = Buffer.alloc(e.size), { bytesRead: i } = await u.read(n, 0, n.length, 0);
			if (i !== n.length) throw Error();
			return s("data:" + (o === "file" ? "application/octet-stream" : Bun.file(l).type.split(";")[0] || {
				audio: "audio/mpeg",
				image: "image/jpeg",
				video: "video/mp4"
			}[o]) + ";base64," + n.toString("base64"), o);
		} finally {
			await u.close();
		}
	} catch {
		throw Error("无法读取共享媒体，请检查专用目录、格式及文件大小");
	}
}
// src/protocol.ts
function C(e, t = !1) {
	if ((typeof e == "string" || typeof e == "number") && (t ? /^-?\d+$/ : /^[1-9]\d*$/).test(String(e)) && Number.isSafeInteger(Number(e))) return String(Number(e));
}
function w(e) {
	let t = e.split(/[,，\s]+/).filter(Boolean);
	if (t.some((e) => !C(e))) throw Error("白名单应为数字 ID");
	let n = new Set(t);
	return (e) => !n.size || n.has(e);
}
var T = (e) => e.replaceAll("&#91;", "[").replaceAll("&#93;", "]").replaceAll("&#44;", ",").replaceAll("&amp;", "&");
function E(e) {
	let t = [], n = 0;
	for (let r of e.matchAll(/\[CQ:(\w+)((?:,[^\[\]]*)?)\]/g)) {
		t.push({
			type: "text",
			data: { text: T(e.slice(n, r.index)) }
		});
		let i = Object.create(null);
		for (let e of r[2].split(",")) {
			let t = e.indexOf("=");
			t > 0 && (i[e.slice(0, t)] = T(e.slice(t + 1)));
		}
		t.push({
			type: r[1],
			data: i
		}), n = r.index + r[0].length;
	}
	return t.push({
		type: "text",
		data: { text: T(e.slice(n)) }
	}), t;
}
var D = [
	[
		"0",
		"惊讶",
		"😮"
	],
	[
		"1",
		"撇嘴",
		"😕"
	],
	[
		"2",
		"色",
		"😍"
	],
	[
		"3",
		"发呆",
		"😶"
	],
	[
		"4",
		"得意",
		"😎"
	],
	[
		"5",
		"流泪",
		"😢"
	],
	[
		"6",
		"害羞",
		"😊"
	],
	[
		"7",
		"闭嘴",
		"🤐"
	],
	[
		"8",
		"睡",
		"😴"
	],
	[
		"9",
		"大哭",
		"😭"
	],
	[
		"14",
		"微笑",
		"🙂"
	],
	[
		"21",
		"可爱",
		"🥰"
	],
	[
		"24",
		"饥饿",
		"😋"
	],
	[
		"28",
		"憨笑",
		"😁"
	],
	[
		"30",
		"奋斗",
		"💪"
	],
	[
		"32",
		"疑问",
		"❓"
	],
	[
		"53",
		"蛋糕",
		"🎂"
	],
	[
		"66",
		"爱心",
		"❤️"
	],
	[
		"76",
		"赞",
		"👍"
	],
	[
		"79",
		"握手",
		"🤝"
	]
].map(([e, t, n]) => ({
	id: e,
	name: t,
	emoji: n
})), O = /^[\w.-]{1,128}$/, k = /* @__PURE__ */ new Map([
	["record", "audio"],
	["image", "image"],
	["file", "file"],
	["video", "video"]
]), A = (e, t = 200) => typeof e == "string" && e.replace(/[\x00-\x1f\x7f]/g, "").slice(0, t) || void 0;
function j(e, t) {
	if (typeof e == "string") {
		e.startsWith("base64://") && (e = "data:" + {
			image: "image/jpeg",
			audio: "audio/mpeg",
			video: "video/mp4",
			file: "application/octet-stream"
		}[t] + ";base64," + e.slice(9));
		try {
			return s(e, t);
		} catch {}
	}
}
function M(e, t) {
	let n = j(t.url, e) ?? j(t.file, e) ?? j(t.base64 && "base64://" + t.base64, e), r = t.file_id ?? t.id ?? t.file, i = typeof r == "number" ? String(r) : typeof r == "string" && r.length <= 2048 && !/^(?:\/|[a-z]+:)|[\\\x00-\x1f\x7f]|\.\./i.test(r) ? r : void 0, a = Number(t.file_size ?? t.size), o = A(t.name ?? t.file_name) ?? (e === "file" ? A(t.file) : void 0);
	return !n && !i ? u.text(o ? "[文件 " + o + "]" : "[媒体不可用]") : {
		type: e,
		options: e === "image" && t.type === "flash" ? { flash: "1" } : e === "audio" && String(t.magic) === "1" ? { magic: "1" } : void 0,
		src: n,
		ref: i,
		name: o,
		size: Number.isSafeInteger(a) && a >= 0 ? a : void 0
	};
}
function N(e) {
	let t = e.faceId ?? e.face_id ?? e.id ?? e.raw?.faceId, n = typeof t == "string" && O.test(t) || Number.isSafeInteger(t) && t >= 0 ? String(t) : void 0, r = A(e.name ?? e.text ?? e.summary ?? e.raw?.faceText)?.replace(/^\[(.*)\]$/, "$1") || void 0, i = M("image", {
		...e,
		id: void 0,
		url: e.url ?? e.image_url ?? e.imageUrl ?? e.picUrl ?? e.raw?.url
	});
	return i.type === "image" ? {
		...i,
		type: "sticker",
		id: n,
		name: r ?? i.name
	} : n ? u.sticker(n, r) : u.text("[贴纸]");
}
function P(e, t, n) {
	if (C(e?.self_id) !== t) return;
	let r = e.post_type === "notice" && ["group_upload", "offline_file"].includes(e.notice_type);
	if (!r && e.post_type !== "message") return;
	let i = r ? e.notice_type === "group_upload" ? "group" : "private" : e.message_type;
	if (i !== "group" && i !== "private") return;
	let o = C(e.user_id), s = i === "group" ? C(e.group_id) : o, c = C(e.message_id, !0) ?? (r && e.file?.id ? "file:" + A(String(e.file.id), 180) : void 0);
	if (!c || !o || t === o || !s || !n(i, s)) return;
	let l = r ? [{
		type: "file",
		data: e.file
	}] : e.message ?? e.raw_message, d = typeof l == "string" ? E(l) : l;
	if (!Array.isArray(d)) return;
	let f, p = [];
	for (let e of d) {
		let t = e?.data;
		if (!t || typeof e.type != "string") continue;
		let n = k.get(e.type);
		if ((e.type === "face" || e.type === "image") && [6, "6"].includes(t.faceType ?? t.face_type ?? t.raw?.faceType)) p.push(N(t));
		else if (n) p.push(M(n, t));
		else if (e.type === "text") typeof t.text == "string" && t.text && p.push(u.text(t.text));
		else if (e.type === "reply") f = C(t.id, !0);
		else if (e.type === "at") {
			let e = t.qq === "all" ? "all" : C(t.qq);
			p.push(e ? u.at(e, A(t.name)) : u.text("@用户"));
		} else if (e.type === "face") {
			let e = C(t.id, !0), n = D.find((t) => t.id === e);
			p.push(e ? u.face(e, n?.name, n?.emoji) : u.text("[表情]"));
		} else p.push(b(e.type, t));
	}
	if (!p.length) return;
	let m = A(e.sender?.card) || A(e.sender?.nickname);
	try {
		return {
			id: c,
			author: o,
			authorName: m,
			channel: i + ":" + s,
			channelName: i === "private" ? m : A(e.group_name),
			...u.message(p),
			quote: f,
			raw: e
		};
	} catch {
		let t = p.map(a).join("").replaceAll("\0", "").slice(0, 16e3);
		if (t.trim()) return {
			id: c,
			author: o,
			channel: i + ":" + s,
			text: t,
			quote: f,
			raw: e
		};
	}
}
function F(e, t) {
	let n = /^(private|group):([1-9]\d*)$/.exec(e);
	if (!n || !C(n[2])) throw Error("频道应为 private:QQ号 或 group:群号");
	let r = n[1], i = n[2];
	if (!t(r, i)) throw Error("该频道不在白名单内");
	return {
		kind: r,
		target: Number(i)
	};
}
function I(e) {
	if (!e.src) throw Error("请提供可发送的媒体数据");
	let t = s(e.src, e.type);
	return t.startsWith("data:") ? "base64://" + t.slice(t.indexOf(",") + 1) : t;
}
function L(e, t) {
	let { kind: n, target: r } = F(e.channel, t);
	if (e.thread) throw Error("暂不支持话题");
	let i = u.message(e.segments ?? [u.text(e.text)]).segments, a = { [n === "group" ? "group_id" : "user_id"]: r }, o = [];
	if (i.some((e) => e.type === "custom" && e.kind.startsWith("onebot:node"))) {
		if (e.quote) throw Error("合并转发不支持引用");
		let r = i.map((n) => {
			if (n.type !== "custom" || !["onebot:node", "onebot:node-custom"].includes(n.kind)) throw Error("合并转发只能包含节点");
			let { data: r } = x(n);
			if (r.id) return {
				type: "node",
				data: r
			};
			let i = r.content, a = i.trimStart().startsWith("[{") ? u.message(JSON.parse(i)).segments : [u.text(i)];
			if (a.some((e) => e.type === "custom" || e.type === "file")) throw Error("节点内容不支持嵌套扩展或文件");
			let o = L({
				bot: e.bot,
				channel: e.channel,
				...u.message(a)
			}, t);
			return {
				type: "node",
				data: {
					...r,
					content: o.params.message
				}
			};
		});
		return {
			action: n === "group" ? "send_group_forward_msg" : "send_private_forward_msg",
			params: {
				...a,
				messages: r
			}
		};
	}
	if (e.quote !== void 0) {
		if (!C(e.quote, !0)) throw Error("无效引用 ID");
		o.push({
			type: "reply",
			data: { id: e.quote }
		});
	}
	for (let t of i) {
		if ((t.type === "file" || t.type === "audio" || t.type === "video") && (i.length !== 1 || e.quote)) throw Error("文件、语音和视频需要单独发送，不支持引用");
		switch (t.type) {
			case "text":
				o.push({
					type: "text",
					data: { text: t.text }
				});
				break;
			case "at":
				if (n !== "group" || !(t.id === "all" || C(t.id))) throw Error("请在群聊中选择有效的 @ 对象");
				o.push({
					type: "at",
					data: { qq: t.id }
				});
				break;
			case "sticker":
				if (t.id && !O.test(t.id)) throw Error("无效的贴纸 ID");
				if (t.src) o.push({
					type: "image",
					data: {
						faceType: 6,
						file: I(t),
						...t.id ? { id: t.id } : {},
						...t.name ? { summary: t.name } : {}
					}
				});
				else if (t.id && !t.ref) o.push({
					type: "face",
					data: {
						id: t.id,
						faceType: 6
					}
				});
				else throw Error("请提供贴纸图片或 ID");
				break;
			case "face":
				if (!/^\d{1,8}$/.test(t.id)) throw Error("表情 ID 必须是数字");
				o.push({
					type: "face",
					data: { id: t.id }
				});
				break;
			case "custom": {
				let e = x(t);
				if (e.type === "anonymous" && (n !== "group" || i.length < 2 || t !== i[0])) throw Error("请在群消息开头添加匿名段并附上内容");
				o.push(e);
				break;
			}
			case "file": {
				let e = t.name ?? "attachment";
				if (/[\\/:]/.test(e) || e === "." || e === "..") throw Error("无效的文件名");
				return {
					action: n === "group" ? "upload_group_file" : "upload_private_file",
					params: {
						...a,
						file: I(t),
						name: e
					}
				};
			}
			default: o.push({
				type: t.type === "audio" ? "record" : t.type,
				data: {
					file: I(t),
					...t.type === "image" && t.options?.flash === "1" ? { type: "flash" } : {},
					...t.type === "audio" && t.options?.magic === "1" ? { magic: "1" } : {},
					...Object.fromEntries(Object.entries(t.options ?? {}).filter(([e, t]) => ["cache", "proxy"].includes(e) ? /^[01]$/.test(t) : e === "timeout" && /^\d{1,3}$/.test(t)))
				}
			});
		}
	}
	return {
		action: n === "group" ? "send_group_msg" : "send_private_msg",
		params: {
			...a,
			message: o
		}
	};
}
async function R(e, t, n) {
	if (e.type === "sticker") return R({
		...e,
		type: "image"
	}, t, n);
	if (e.src?.startsWith("data:")) return e.src;
	if (e.ref && (e.type !== "video" || !e.src)) try {
		let r = await t(e.type === "audio" ? "get_record" : e.type === "image" ? "get_image" : "get_file", e.type === "file" || e.type === "video" ? {
			file_id: e.ref,
			base64: !0
		} : {
			file: e.ref,
			file_id: e.ref,
			base64: !0,
			...e.type === "audio" ? { out_format: "mp3" } : {}
		}), i = j(r?.base64 && "base64://" + r.base64, e.type) ?? j(r?.url, e.type) ?? j(r?.file, e.type);
		if (i) return i;
		if (n && typeof r?.file == "string") return await S(n, r.file, e.type);
	} catch (t) {
		if (!e.src) throw t;
	}
	if (e.src) return s(e.src, e.type);
	throw Error("平台未提供可访问的媒体，可能已过期或仅返回本地路径");
}
function z(e) {
	let t = e?.messages ?? e?.message;
	if (!Array.isArray(t)) throw Error("平台未返回合并转发内容");
	return t.slice(0, 100).map((e, t) => {
		let n = e?.type === "node" ? e.data : e, r = P({
			self_id: 1,
			user_id: 2,
			post_type: "message",
			message_type: "private",
			message_id: t,
			message: n?.content ?? n?.message
		}, "1", () => !0);
		return {
			author: A(n?.sender?.nickname) || A(n?.nickname) || String(n?.user_id ?? "未知"),
			text: r?.text || "[无法解析的消息]",
			segments: r?.segments
		};
	});
}
// src/index.ts
var B = { setup(e) {
	let { bot: t, mode: n, url: r, token: i, account: a, port: o, friends: s, groups: c } = e.config, l = n === "反向 WebSocket";
	if (!t || !/^[a-z][a-z0-9_-]{0,63}$/.test(t)) throw Error("无效的 Bot ID");
	let u = "self:" + t, d = e.get(u) || a;
	if (a && (C(a) !== a || a !== d)) throw Error("请检查 QQ 号，切换账号时需更换 Bot ID");
	if (l && !i || i && /[^\x21-\x7e]/.test(i)) throw Error("请设置有效的 Access Token");
	if (!l) {
		let e = new URL(r);
		if (!["ws:", "wss:"].includes(e.protocol) || e.username || e.password || e.search || e.hash) throw Error("请填写 ws:// 或 wss:// 通用地址，令牌请单独配置");
	} else if (!Number.isInteger(Number(o))) throw Error("端口必须是整数");
	let f = w(s ?? ""), p = w(c ?? ""), m = (e, t) => e === "group" ? p(t) : f(t), h, g = !1, _ = "", y = l ? "等待反向连接" : "连接中", b = /* @__PURE__ */ new Map(), x = /* @__PURE__ */ new Set(), S = 0, T;
	function E(e, t, n) {
		n.throwIfAborted();
		let r = h;
		if (!r || !g && e !== "get_login_info") throw Error("OneBot 未连接");
		if (b.size >= 128) throw Error("OneBot 请求过多");
		return new Promise((i, a) => {
			let o = crypto.randomUUID(), s = setTimeout(() => l(Error("OneBot " + e + " 超时")), 1e4);
			function c() {
				l(n.reason ?? Error("操作已取消"));
			}
			function l(e, t) {
				clearTimeout(s), n.removeEventListener("abort", c), b.delete(o), e ? a(e) : i(t);
			}
			b.set(o, l), n.addEventListener("abort", c, { once: !0 });
			try {
				r.send(JSON.stringify({
					action: e,
					params: t,
					echo: o
				}));
			} catch {
				l(Error("OneBot 发送失败"));
			}
		});
	}
	let O = e.bot(t, async (e, { signal: t }) => {
		let { action: n, params: r } = L(e, m), i = C((await E(n, r, t))?.message_id, !0);
		if (i) return { id: i };
	}, {
		status: () => ({
			online: g,
			name: _ || d || "OneBot",
			detail: y,
			faces: D,
			forms: v,
			mediaOptions: {
				image: { flash: "闪照" },
				audio: { magic: "变声" }
			},
			segments: [
				"text",
				"image",
				"audio",
				"file",
				"video",
				"face",
				"sticker",
				"at",
				"custom"
			],
			standalone: [
				"audio",
				"file",
				"video"
			]
		}),
		async expand(e, t, n) {
			if (F(t.channel, m), e.kind !== "onebot:forward" || !e.data.id) throw Error("无法展开此消息");
			return z(await E("get_forward_msg", { id: e.data.id }, n));
		},
		async members(e, t) {
			let { kind: n, target: r } = F(e.channel, m);
			if (n !== "group") return [];
			let i = await E("get_group_member_list", { group_id: r }, t);
			if (!Array.isArray(i)) throw Error("无法获取群成员");
			return i.flatMap((e) => {
				let t = C(e?.user_id), n = e?.card || e?.nickname;
				return t ? [{
					id: t,
					name: typeof n == "string" ? n.slice(0, 120) : t
				}] : [];
			});
		},
		async media(t, n, r) {
			return F(n.channel, m), R(t, (e, t) => E(e, t, r), e.config.mediaRoot);
		},
		async contacts(e) {
			let t = await Promise.all(["get_friend_list", "get_group_list"].map((t) => E(t, {}, e))), n = [];
			for (let [e, r] of t.entries()) {
				if (!Array.isArray(r)) throw Error("联系人列表格式异常");
				let t = e ? "group" : "private";
				for (let i of r) {
					let r = C(e ? i?.group_id : i?.user_id);
					if (!r || !m(t, r) || r === d && !e) continue;
					let a = e ? i.group_name : i.remark || i.nickname;
					n.push({
						channel: t + ":" + r,
						name: typeof a == "string" && a ? a.slice(0, 120) : r,
						kind: t
					});
				}
			}
			return n;
		}
	});
	function k(t, n) {
		if (h === t) {
			h = void 0, g = !1;
			for (let e of b.values()) e(Error("OneBot 连接已断开"));
			y = n ?? (l ? "等待反向连接" : "已断开，正在重连"), !l && !e.signal.aborted && (T = setTimeout(I, Math.min(3e4, 1e3 * 2 ** Math.min(5, S++))));
		}
	}
	let A = [];
	async function j(t, n) {
		if (e.signal.aborted || h && t !== h) t.close();
		else {
			h = t, y = "正在确认账号", A = [];
			try {
				let r = await E("get_login_info", {}, e.signal);
				if (h !== t || e.signal.aborted) return;
				let i = C(r?.user_id);
				if (!i || d && i !== d || n && n !== i) {
					k(t, "账号不匹配，请检查 Bot ID 和 QQ 号"), t.close();
					return;
				}
				d = i, e.set(u, i), _ = typeof r.nickname == "string" && r.nickname ? r.nickname.slice(0, 80) + " · " + i : i, g = !0, y = "已连接", S = 0;
				for (let e of A) M(e);
				A = [];
			} catch {
				k(t, "获取账号失败，请检查地址和鉴权"), t.close();
			}
		}
	}
	function M(t) {
		let n = P(t, d, m);
		if (!n) return;
		let r = n.channel + "/" + n.id;
		x.has(r) || (x.add(r), x.size > 4096 && x.delete(x.values().next().value), O(n).catch(() => {
			e.signal.aborted || console.warn("OneBot 消息处理失败");
		}));
	}
	function N(t, n) {
		if (t !== h || e.signal.aborted || typeof n != "string" || n.length > 0xc00000) return;
		let r;
		try {
			r = JSON.parse(n);
		} catch {
			return;
		}
		if (r?.post_type === "message" || r?.post_type === "notice") g ? M(r) : A.length < 16 && n.length < 524288 && A.push(r);
		else if (typeof r?.echo == "string" && !r.post_type) {
			let e = r.status === "ok" && r.retcode === 0;
			b.get(r.echo)?.(e ? void 0 : Error("OneBot 调用失败（" + (Number(r.retcode) || "未知错误") + "）"), r.data);
		}
	}
	function I() {
		if (e.signal.aborted || h) return;
		let t = new WebSocket(r, { headers: i ? { Authorization: "Bearer " + i } : {} });
		h = t;
		let n = setTimeout(() => {
			k(t), t.close();
		}, 12e3);
		t.onopen = () => {
			clearTimeout(n), j(t);
		}, t.onmessage = (e) => N(t, e.data), t.onerror = () => {
			clearTimeout(n), k(t, "连接失败，请检查地址和鉴权"), t.close();
		}, t.onclose = () => {
			clearTimeout(n), k(t);
		};
	}
	if (e.dispose(() => {
		if (clearTimeout(T), h) {
			let e = h;
			k(e), e.close();
		}
	}), l) {
		let t = Bun.serve({
			hostname: "127.0.0.1",
			port: Number(o),
			fetch(e, t) {
				let n = new URL(e.url), r = e.headers.get("x-self-id"), a = e.headers.get("x-client-role");
				if (n.pathname !== "/onebot" || e.headers.has("origin") || e.headers.get("authorization") !== "Bearer " + i || a && a.toLowerCase() !== "universal" || r && (!C(r) || d && r !== d)) return new Response(null, { status: 403 });
				if (h) return new Response(null, { status: 409 });
				if (!t.upgrade(e, { data: { claimed: r ?? void 0 } })) return new Response(null, { status: 400 });
			},
			websocket: {
				data: {},
				maxPayloadLength: 0xc00000,
				open(e) {
					j(e, e.data.claimed);
				},
				message(e, t) {
					N(e, t);
				},
				close(e) {
					k(e);
				}
			}
		});
		e.dispose(() => t.stop(!0));
	} else I();
} };
export { B as default };
