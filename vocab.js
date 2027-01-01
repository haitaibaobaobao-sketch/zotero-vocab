// Zotero 生词本 v1.0.0
// 读文献时划词记生词，自动查中文释义；生词本里按记忆曲线复习背诵。
// 作者：小猫Lolita日记

var ZoteroVocab = {
	id: null,
	version: null,
	rootURI: null,
	initialized: false,
	readerRegistered: false,
	_popupHandler: null,
	addedIDs: ["zotero-vocab-menuitem", "zotero-vocab-sep"],

	init({ id, version, rootURI }) {
		if (this.initialized) return;
		this.id = id;
		this.version = version;
		this.rootURI = rootURI;
		this.initialized = true;
	},

	log(msg) {
		Zotero.debug("Zotero 生词本: " + msg);
	},

	// ===== 主窗口「工具」菜单 =====
	addToAllWindows() {
		for (let win of Zotero.getMainWindows()) {
			if (!win.ZoteroPane) continue;
			this.addToWindow(win);
		}
	},

	addToWindow(window) {
		let doc = window.document;
		if (doc.getElementById("zotero-vocab-menuitem")) return;
		let popup = doc.getElementById("menu_ToolsPopup");
		if (!popup) return;
		try {
			let sep = doc.createXULElement("menuseparator");
			sep.id = "zotero-vocab-sep";
			let item = doc.createXULElement("menuitem");
			item.id = "zotero-vocab-menuitem";
			item.setAttribute("label", "生词本（背单词）…");
			item.addEventListener("command", () => {
				this.openReviewWindow(window).catch(e => this.log("openReviewWindow error: " + e));
			});
			popup.appendChild(sep);
			popup.appendChild(item);
		}
		catch (e) {
			this.log("addToWindow error: " + e);
		}
	},

	removeFromWindow(window) {
		let doc = window.document;
		for (let id of this.addedIDs) {
			try {
				let el = doc.getElementById(id);
				if (el) el.remove();
			}
			catch (e) {}
		}
	},

	removeFromAllWindows() {
		for (let win of Zotero.getMainWindows()) {
			if (!win.ZoteroPane) continue;
			this.removeFromWindow(win);
		}
	},

	// ===== 存储：Zotero 数据目录里的 vocab-words.json =====
	_path() {
		return PathUtils.join(Zotero.DataDirectory.dir, "vocab-words.json");
	},

	async load() {
		try {
			let txt = await Zotero.File.getContentsAsync(this._path());
			if (!txt) return [];
			let data = JSON.parse(txt);
			if (Array.isArray(data)) return data;
			if (data && Array.isArray(data.words)) return data.words;
			return [];
		}
		catch (e) {
			return [];
		}
	},

	async save(words) {
		await Zotero.File.putContentsAsync(this._path(), JSON.stringify({ words: words }, null, 1));
	},

	// ===== 查词典（有道 suggest，公开接口）=====
	async fetchMeaning(word) {
		try {
			let url = "https://dict.youdao.com/suggest?num=1&doctype=json&q=" + encodeURIComponent(word);
			let xhr = await Zotero.HTTP.request("GET", url, { timeout: 6000 });
			let j = JSON.parse(xhr.responseText);
			let entries = j && j.data && j.data.entries;
			if (entries && entries.length) {
				let ex = String(entries[0].explain || "").trim();
				if (ex) return ex;
			}
		}
		catch (e) {
			this.log("fetchMeaning error: " + e);
		}
		return "";
	},

	// ===== 阅读器里划词 =====
	registerReader() {
		if (this.readerRegistered) return;
		try {
			this._popupHandler = (event) => { this.onSelectionPopup(event); };
			Zotero.Reader.registerEventListener("renderTextSelectionPopup", this._popupHandler, this.id);
			this.readerRegistered = true;
			this.log("reader listener registered");
		}
		catch (e) {
			this.log("registerReader error: " + e);
		}
	},

	unregisterReader() {
		try {
			if (this.readerRegistered && this._popupHandler) {
				Zotero.Reader.unregisterEventListener("renderTextSelectionPopup", this._popupHandler);
			}
		}
		catch (e) {}
		this.readerRegistered = false;
		this._popupHandler = null;
	},

	onSelectionPopup(event) {
		try {
			const { reader, doc, params, append } = event;
			let text = "";
			if (params) {
				if (params.annotation && params.annotation.text) text = params.annotation.text;
				else if (typeof params.text === "string") text = params.text;
			}
			text = String(text || "").replace(/\s+/g, " ").trim();
			if (!text || text.length > 60) return;
			// 只要英文单词/短语（字母、连字符、撇号、空格）
			if (!/^[A-Za-z][A-Za-z'’\- ]*$/.test(text)) return;

			const btn = doc.createElement("button");
			btn.type = "button";
			btn.textContent = "＋ 生词本";
			btn.title = "把这个词加入生词本";
			btn.style.cssText = "margin:4px;padding:3px 10px;cursor:pointer;border:1px solid #1f6feb;"
				+ "border-radius:6px;background:#fff;color:#1f6feb;font-size:12px;";
			btn.addEventListener("click", (e) => {
				e.preventDefault();
				e.stopPropagation();
				this.addWord(text, reader).then((res) => {
					btn.textContent = res === "exists" ? "已在生词本" : "✓ 已加入生词本";
					btn.style.color = "#1a7f37";
					btn.style.borderColor = "#1a7f37";
				}).catch((err) => {
					this.log("addWord error: " + err);
					btn.textContent = "加入失败";
				});
			});
			append(btn);
		}
		catch (e) {
			this.log("onSelectionPopup error: " + e);
		}
	},

	async addWord(word, reader) {
		let words = await this.load();
		let key = word.toLowerCase();
		if (words.some(w => String(w.word || "").toLowerCase() === key)) return "exists";

		let source = "";
		try {
			let itemID = null;
			if (reader) itemID = reader.itemID || (reader._item && reader._item.id) || null;
			let item = itemID ? Zotero.Items.get(itemID) : null;
			if (item && item.isRegularItem && item.isRegularItem()) source = item.getField("title") || "";
		}
		catch (e) {}

		words.unshift({
			word: word,
			meaning: "",
			source: source,
			added: Date.now(),
			box: 0,
			last: 0,
			next: 0
		});
		await this.save(words);

		// 后台查释义，查到再写回
		this.fetchMeaning(word).then(async (m) => {
			if (!m) return;
			let ws = await this.load();
			let w = ws.find(x => String(x.word || "").toLowerCase() === key);
			if (w && !w.meaning) {
				w.meaning = m;
				await this.save(ws);
			}
		}).catch(e => this.log("meaning err: " + e));

		return "ok";
	},

	// ===== 生词本窗口 =====
	async openReviewWindow(win) {
		let words = await this.load();
		let w;
		try {
			w = win.openDialog("about:blank", "zotero-vocab-review",
				"chrome,centerscreen,resizable=yes,width=680,height=780");
		}
		catch (e) {
			this.log("openDialog error: " + e);
			try { Services.prompt.alert(win, "生词本", "打开窗口失败：" + e); } catch (e2) {}
			return;
		}
		let doc = w.document;
		doc.open();
		doc.write("<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>生词本</title></head>"
			+ "<body><div id=\"app\"></div></body></html>");
		doc.close();
		let style = doc.createElement("style");
		style.textContent = this._css();
		doc.head.appendChild(style);
		this._buildReview(w, doc, words);
	},

	_css() {
		return `
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif;
	background: #f4f6f8; color: #1f2937; font-size: 14px; }
#app { max-width: 640px; margin: 0 auto; padding: 18px 18px 30px; }
.hdr { display: flex; align-items: baseline; gap: 12px; margin-bottom: 12px; }
.ttl { font-size: 22px; font-weight: 700; color: #123a5c; }
.sub { color: #6b7280; font-size: 12.5px; }
.tabs { display: flex; gap: 8px; margin-bottom: 14px; }
.tab { border: 1px solid #d0d7de; background: #fff; border-radius: 8px; padding: 6px 16px;
	cursor: pointer; font-size: 13.5px; color: #374151; }
.tab.on { background: #1f6feb; border-color: #1f6feb; color: #fff; }
.card { background: #fff; border-radius: 14px; padding: 26px 24px 20px;
	box-shadow: 0 1px 4px rgba(16,24,40,.08); text-align: center; }
.prog { color: #9ca3af; font-size: 12px; margin-bottom: 8px; }
.word { font-size: 40px; font-weight: 700; letter-spacing: .5px; color: #111827;
	margin: 8px 0 4px; word-break: break-word; }
.src { color: #8892a0; font-size: 12px; margin-bottom: 18px; word-break: break-word; }
.btn1 { background: #1f6feb; color: #fff; border: none; border-radius: 10px;
	padding: 10px 26px; font-size: 15px; cursor: pointer; margin-top: 8px; }
.btn1:hover { background: #1a5fd0; }
.meaning { font-size: 19px; margin: 6px auto 18px; color: #0f5132; max-width: 520px;
	line-height: 1.5; word-break: break-word; }
.nom { color: #9ca3af; font-size: 13px; }
.row { display: flex; gap: 14px; justify-content: center; }
.btnNo, .btnYes { border: none; border-radius: 10px; padding: 10px 30px; font-size: 15px;
	cursor: pointer; }
.btnNo { background: #f3f4f6; color: #374151; }
.btnYes { background: #1a7f37; color: #fff; }
.mini { margin-top: 14px; color: #9ca3af; font-size: 12px; }
.mini a { cursor: pointer; color: #6b7280; text-decoration: underline; margin: 0 4px; }
.empty { background: #fff; border-radius: 14px; padding: 40px 20px; text-align: center;
	color: #6b7280; line-height: 1.8; }
.btn2 { margin-top: 12px; border: 1px solid #d0d7de; background: #fff; border-radius: 8px;
	padding: 6px 16px; cursor: pointer; font-size: 13px; color: #374151; }
.list { background: #fff; border-radius: 12px; overflow: hidden;
	box-shadow: 0 1px 3px rgba(16,24,40,.08); }
.lrow { display: flex; gap: 8px; padding: 8px 12px; border-bottom: 1px solid #eef2f6;
	align-items: baseline; }
.lhead { background: #f8fafc; color: #6b7280; font-size: 12px; }
.lw { flex: 0 0 150px; font-weight: 600; word-break: break-word; }
.lm { flex: 1; color: #374151; font-size: 12.5px; word-break: break-word; }
.lx { flex: 0 0 54px; text-align: right; white-space: nowrap; }
.lx a { cursor: pointer; color: #2563eb; margin-left: 6px; font-size: 12px; }
.bx { font-style: normal; background: #eef2ff; color: #4f46e5; border-radius: 6px;
	font-size: 10px; padding: 0 4px; margin-left: 4px; }
`;
	},

	_buildReview(w, doc, words) {
		const self = this;
		let state = { words: words, tab: "review", q: [], qi: 0, revealed: false };

		function esc(s) {
			return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
				return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
			});
		}

		function dueCount() {
			let now = Date.now();
			return state.words.filter(function (x) { return !x.next || x.next <= now; }).length;
		}

		function startQueue() {
			let now = Date.now();
			state.q = state.words.filter(function (x) { return !x.next || x.next <= now; });
			state.q.sort(function (a, b) { return (a.box || 0) - (b.box || 0); });
			state.qi = 0;
			state.revealed = false;
		}

		function saveAll() {
			return self.save(state.words).catch(function (e) { self.log("save err " + e); });
		}

		function render() {
			let app = doc.getElementById("app");
			let total = state.words.length;
			let due = dueCount();
			let html = "";

			html += '<div class="hdr"><div class="ttl">生词本</div>';
			html += '<div class="sub">共 ' + total + ' 个词 · 现在该复习 ' + due + ' 个</div></div>';
			html += '<div class="tabs">';
			html += '<button id="tabReview" class="tab' + (state.tab === "review" ? " on" : "") + '">复习</button>';
			html += '<button id="tabList" class="tab' + (state.tab === "list" ? " on" : "") + '">全部词表</button>';
			html += '</div>';

			if (state.tab === "review") {
				if (!total) {
					html += '<div class="empty">生词本还是空的。<br>打开一篇文献，选中不认识的单词，点「＋ 生词本」就记进来了。</div>';
				}
				else if (!state.q.length) {
					html += '<div class="empty">今天的复习做完了。<br><small>共 ' + total + ' 个词</small><br>'
						+ '<button id="againBtn" class="btn2">再来一轮（全部词）</button></div>';
				}
				else {
					let cur = state.q[state.qi];
					html += '<div class="card">';
					html += '<div class="prog">' + (state.qi + 1) + ' / ' + state.q.length + '</div>';
					html += '<div class="word">' + esc(cur.word) + '</div>';
					if (cur.source) html += '<div class="src">出自：' + esc(cur.source) + '</div>';
					if (!state.revealed) {
						html += '<button id="showBtn" class="btn1">显示释义</button>';
					}
					else {
						html += '<div class="meaning">' + (cur.meaning ? esc(cur.meaning)
							: '<span class="nom">（没有查到释义，点「改释义」自己填）</span>') + '</div>';
						html += '<div class="row"><button id="againQ" class="btnNo">不认识</button>'
							+ '<button id="knowBtn" class="btnYes">认识</button></div>';
						html += '<div class="mini"><a id="editM">改释义</a> · <a id="delW">删掉这个词</a></div>';
					}
					html += '</div>';
				}
			}
			else {
				if (!total) {
					html += '<div class="empty">还没有词。</div>';
				}
				else {
					html += '<div class="list">';
					html += '<div class="lrow lhead"><span class="lw">单词</span><span class="lm">释义</span><span class="lx"></span></div>';
					state.words.forEach(function (x, i) {
						html += '<div class="lrow">';
						html += '<span class="lw">' + esc(x.word) + '<em class="bx">' + (x.box || 0) + '</em></span>';
						html += '<span class="lm">' + esc(x.meaning || '—') + '</span>';
						html += '<span class="lx"><a data-edit="' + i + '">改</a> <a data-del="' + i + '">删</a></span>';
						html += '</div>';
					});
					html += '</div>';
				}
			}

			app.innerHTML = html;

			let el;
			if ((el = doc.getElementById("tabReview"))) {
				el.addEventListener("click", function () { state.tab = "review"; startQueue(); render(); });
			}
			if ((el = doc.getElementById("tabList"))) {
				el.addEventListener("click", function () { state.tab = "list"; render(); });
			}
			if ((el = doc.getElementById("againBtn"))) {
				el.addEventListener("click", function () {
					state.q = state.words.slice().sort(function (a, b) { return (a.box || 0) - (b.box || 0); });
					state.qi = 0;
					state.revealed = false;
					render();
				});
			}
			if ((el = doc.getElementById("showBtn"))) {
				el.addEventListener("click", function () { state.revealed = true; render(); });
			}
			if ((el = doc.getElementById("knowBtn"))) {
				el.addEventListener("click", function () {
					let cur = state.q[state.qi];
					if (!cur) return;
					cur.box = Math.min((cur.box || 0) + 1, 5);
					cur.last = Date.now();
					let days = [1, 2, 4, 7, 15, 30][cur.box];
					cur.next = Date.now() + days * 24 * 3600 * 1000;
					saveAll();
					state.qi++;
					state.revealed = false;
					if (state.qi >= state.q.length) startQueue();
					render();
				});
			}
			if ((el = doc.getElementById("againQ"))) {
				el.addEventListener("click", function () {
					let cur = state.q[state.qi];
					if (!cur) return;
					cur.box = 0;
					cur.last = Date.now();
					cur.next = Date.now();
					saveAll();
					// 挪到这一轮最后，过一会儿还会再出现
					state.q.push(state.q.splice(state.qi, 1)[0]);
					if (state.qi >= state.q.length) state.qi = 0;
					state.revealed = false;
					render();
				});
			}
			if ((el = doc.getElementById("editM"))) {
				el.addEventListener("click", function () {
					let cur = state.q[state.qi];
					if (!cur) return;
					let v = w.prompt("输入/修改释义：", cur.meaning || "");
					if (v === null) return;
					cur.meaning = String(v).trim();
					saveAll();
					render();
				});
			}
			if ((el = doc.getElementById("delW"))) {
				el.addEventListener("click", function () {
					let cur = state.q[state.qi];
					if (!cur) return;
					let i = state.words.indexOf(cur);
					if (i >= 0) state.words.splice(i, 1);
					state.q.splice(state.qi, 1);
					if (state.qi >= state.q.length) state.qi = 0;
					state.revealed = false;
					saveAll();
					render();
				});
			}
			doc.querySelectorAll("[data-edit]").forEach(function (a) {
				a.addEventListener("click", function () {
					let i = parseInt(a.getAttribute("data-edit"), 10);
					let x = state.words[i];
					if (!x) return;
					let v = w.prompt("输入/修改释义：", x.meaning || "");
					if (v === null) return;
					x.meaning = String(v).trim();
					saveAll();
					render();
				});
			});
			doc.querySelectorAll("[data-del]").forEach(function (a) {
				a.addEventListener("click", function () {
					let i = parseInt(a.getAttribute("data-del"), 10);
					if (!state.words[i]) return;
					state.words.splice(i, 1);
					saveAll();
					startQueue();
					render();
				});
			});
		}

		startQueue();
		render();
	}
};
