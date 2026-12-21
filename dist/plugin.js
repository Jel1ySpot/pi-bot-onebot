// src/protocol.ts
function e(e, t = !1) {
	if ((typeof e == "string" || typeof e == "number") && (t ? /^-?\d+$/ : /^[1-9]\d*$/).test(String(e)) && Number.isSafeInteger(Number(e))) return String(Number(e));
}
function t(t) {
	let n = t.split(/[,，\s]+/).filter(Boolean);
	if (n.some((t) => !e(t))) throw Error("白名单应为数字 ID");
	let r = new Set(n);
	return (e) => !r.size || r.has(e);
}
var n = (e) => e.replaceAll("&#91;", "[").replaceAll("&#93;", "]").replaceAll("&#44;", ",").replaceAll("&amp;", "&");
function r(e) {
	let t = [], r = 0;
	for (let i of e.matchAll(/\[CQ:(\w+)((?:,[^\[\]]*)?)\]/g)) {
		t.push({
			type: "text",
			data: { text: n(e.slice(r, i.index)) }
		});
		let a = Object.create(null);
		for (let e of i[2].split(",")) {
			let t = e.indexOf("=");
			t > 0 && (a[e.slice(0, t)] = n(e.slice(t + 1)));
		}
		t.push({
			type: i[1],
			data: a
		}), r = i.index + i[0].length;
	}
	return t.push({
		type: "text",
		data: { text: n(e.slice(r)) }
	}), t;
}
var i = new Map(Object.entries({
	image: "图片",
	record: "语音",
	video: "视频",
	face: "表情",
	file: "文件",
	forward: "转发消息",
	json: "卡片",
	xml: "卡片",
	share: "分享",
	location: "位置"
}));
function a(t, n, a) {
	if (t?.post_type !== "message" || e(t.self_id) !== n) return;
	let o = t.message_type;
	if (o !== "group" && o !== "private") return;
	let s = e(t.user_id), c = e(t.message_id, !0), l = o === "group" ? e(t.group_id) : s;
	if (!c || !s || n === s || !l || !a(o, l)) return;
	let u = t.message ?? t.raw_message, d = typeof u == "string" ? r(u) : u;
	if (!Array.isArray(d)) return;
	let f = "", p;
	for (let t of d) {
		let n = t?.data;
		n && typeof t.type == "string" && (t.type === "text" ? f += typeof n.text == "string" ? n.text : "" : t.type === "reply" ? p = e(n.id, !0) : t.type === "at" ? f += n.qq === "all" ? "@全体成员" : "@" + (e(n.qq) ?? "用户") : f += "[" + (i.get(t.type) ?? "消息") + "]");
	}
	if (!f.trim()) return;
	let m = [t.sender?.card, t.sender?.nickname].find((e) => typeof e == "string" && e.trim())?.slice(0, 120);
	return {
		id: c,
		author: s,
		authorName: m,
		channel: o + ":" + l,
		channelName: o === "private" ? m : typeof t.group_name == "string" ? t.group_name.slice(0, 120) : void 0,
		text: f,
		quote: p,
		raw: t
	};
}
function o(t, n) {
	let r = /^(private|group):([1-9]\d*)$/.exec(t.channel);
	if (!r || t.thread || !e(r[2])) throw Error("频道应为 private:QQ号 或 group:群号，暂不支持话题");
	let [, i, a] = r;
	if (!n(i, a)) throw Error("该频道不在白名单内");
	if (!t.text.trim() || t.text.length > 16e3) throw Error("消息为空或过长");
	let o = [];
	if (t.quote !== void 0) {
		if (!e(t.quote, !0)) throw Error("无效引用 ID");
		o.push({
			type: "reply",
			data: { id: t.quote }
		});
	}
	return o.push({
		type: "text",
		data: { text: t.text }
	}), {
		action: i === "group" ? "send_group_msg" : "send_private_msg",
		params: {
			[i === "group" ? "group_id" : "user_id"]: Number(a),
			message: o
		}
	};
}
// src/index.ts
var s = { setup(n) {
	let { bot: r, mode: i, url: s, token: c, account: l, port: u, friends: d, groups: f } = n.config, p = i === "反向 WebSocket";
	if (!r || !/^[a-z][a-z0-9_-]{0,63}$/.test(r)) throw Error("无效的 Bot ID");
	let m = "self:" + r, h = n.get(m) || l;
	if (l && (e(l) !== l || l !== h)) throw Error("请检查 QQ 号，切换账号时需更换 Bot ID");
	if (p && !c || c && /[^\x21-\x7e]/.test(c)) throw Error("请设置有效的 Access Token");
	if (!p) {
		let e = new URL(s);
		if (!["ws:", "wss:"].includes(e.protocol) || e.username || e.password || e.search || e.hash) throw Error("请填写 ws:// 或 wss:// 通用地址，令牌请单独配置");
	} else if (!Number.isInteger(Number(u))) throw Error("端口必须是整数");
	let g = t(d ?? ""), _ = t(f ?? ""), v = (e, t) => e === "group" ? _(t) : g(t), y, b = !1, x = "", S = p ? "等待反向连接" : "连接中", C = /* @__PURE__ */ new Map(), w = /* @__PURE__ */ new Set(), T = 0, E;
	function D(e, t, n) {
		n.throwIfAborted();
		let r = y;
		if (!r || !b && e !== "get_login_info") throw Error("OneBot 未连接");
		if (C.size >= 128) throw Error("OneBot 请求过多");
		return new Promise((i, a) => {
			let o = crypto.randomUUID(), s = setTimeout(() => l(Error("OneBot " + e + " 超时")), 1e4);
			function c() {
				l(n.reason ?? Error("操作已取消"));
			}
			function l(e, t) {
				clearTimeout(s), n.removeEventListener("abort", c), C.delete(o), e ? a(e) : i(t);
			}
			C.set(o, l), n.addEventListener("abort", c, { once: !0 });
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
	let O = n.bot(r, async (t, { signal: n }) => {
		let { action: r, params: i } = o(t, v), a = e((await D(r, i, n))?.message_id, !0);
		if (a) return { id: a };
	}, {
		status: () => ({
			online: b,
			name: x || h || "OneBot",
			detail: S
		}),
		async contacts(t) {
			let n = await Promise.all(["get_friend_list", "get_group_list"].map((e) => D(e, {}, t))), r = [];
			for (let [t, i] of n.entries()) {
				if (!Array.isArray(i)) throw Error("联系人列表格式异常");
				let n = t ? "group" : "private";
				for (let a of i) {
					let i = e(t ? a?.group_id : a?.user_id);
					if (!i || !v(n, i) || i === h && !t) continue;
					let o = t ? a.group_name : a.remark || a.nickname;
					r.push({
						channel: n + ":" + i,
						name: typeof o == "string" && o ? o.slice(0, 120) : i,
						kind: n
					});
				}
			}
			return r;
		}
	});
	function k(e, t) {
		if (y === e) {
			y = void 0, b = !1;
			for (let e of C.values()) e(Error("OneBot 连接已断开"));
			S = t ?? (p ? "等待反向连接" : "已断开，正在重连"), !p && !n.signal.aborted && (E = setTimeout(P, Math.min(3e4, 1e3 * 2 ** Math.min(5, T++))));
		}
	}
	let A = [];
	async function j(t, r) {
		if (n.signal.aborted || y && t !== y) t.close();
		else {
			y = t, S = "正在确认账号", A = [];
			try {
				let i = await D("get_login_info", {}, n.signal);
				if (y !== t || n.signal.aborted) return;
				let a = e(i?.user_id);
				if (!a || h && a !== h || r && r !== a) {
					k(t, "账号不匹配，请检查 Bot ID 和 QQ 号"), t.close();
					return;
				}
				h = a, n.set(m, a), x = typeof i.nickname == "string" && i.nickname ? i.nickname.slice(0, 80) + " · " + a : a, b = !0, S = "已连接", T = 0;
				for (let e of A) M(e);
				A = [];
			} catch {
				k(t, "获取账号失败，请检查地址和鉴权"), t.close();
			}
		}
	}
	function M(e) {
		let t = a(e, h, v);
		if (!t) return;
		let r = t.channel + "/" + t.id;
		w.has(r) || (w.add(r), w.size > 4096 && w.delete(w.values().next().value), O(t).catch(() => {
			n.signal.aborted || console.warn("OneBot 消息处理失败");
		}));
	}
	function N(e, t) {
		if (e !== y || n.signal.aborted || typeof t != "string" || t.length > 2e6) return;
		let r;
		try {
			r = JSON.parse(t);
		} catch {
			return;
		}
		if (r?.post_type === "message") b ? M(r) : A.length < 64 && A.push(r);
		else if (typeof r?.echo == "string" && !r.post_type) {
			let e = r.status === "ok" && r.retcode === 0;
			C.get(r.echo)?.(e ? void 0 : Error("OneBot 调用失败（" + (Number(r.retcode) || "未知错误") + "）"), r.data);
		}
	}
	function P() {
		if (n.signal.aborted || y) return;
		let e = new WebSocket(s, { headers: c ? { Authorization: "Bearer " + c } : {} });
		y = e;
		let t = setTimeout(() => {
			k(e), e.close();
		}, 12e3);
		e.onopen = () => {
			clearTimeout(t), j(e);
		}, e.onmessage = (t) => N(e, t.data), e.onerror = () => {
			clearTimeout(t), k(e, "连接失败，请检查地址和鉴权"), e.close();
		}, e.onclose = () => {
			clearTimeout(t), k(e);
		};
	}
	if (n.dispose(() => {
		if (clearTimeout(E), y) {
			let e = y;
			k(e), e.close();
		}
	}), p) {
		let t = Bun.serve({
			hostname: "127.0.0.1",
			port: Number(u),
			fetch(t, n) {
				let r = new URL(t.url), i = t.headers.get("x-self-id"), a = t.headers.get("x-client-role");
				if (r.pathname !== "/onebot" || t.headers.has("origin") || t.headers.get("authorization") !== "Bearer " + c || a && a.toLowerCase() !== "universal" || i && (!e(i) || h && i !== h)) return new Response(null, { status: 403 });
				if (y) return new Response(null, { status: 409 });
				if (!n.upgrade(t, { data: { claimed: i ?? void 0 } })) return new Response(null, { status: 400 });
			},
			websocket: {
				data: {},
				maxPayloadLength: 2e6,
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
		n.dispose(() => t.stop(!0));
	} else P();
} };
export { s as default };
