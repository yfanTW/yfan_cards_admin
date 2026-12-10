// Checklist mobile admin — phase 1: find a card, edit it, mark pulled, attach a reference
// photo, then publish everything as one commit to the site repo.
//
// Edits are kept as per-card patches (not whole files), so publishing always re-reads the
// latest files from GitHub and applies the patches on top: if the desktop admin committed in
// the meantime, nothing of theirs is lost.

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = s => String(s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
  del(k) { try { localStorage.removeItem(k); } catch (_) {} },
};
const EDIT_FIELDS = ["player", "team", "rc", "first", "pulled", "tags", "note"];
const MAX_ROWS = 200;

let HEAD = "";          // commit the data on screen was read from
let INDEX = null;       // data/products.json
let TEAMS = null;       // data/teams.json
let CACHE = {};         // slug -> product json at HEAD
let SLUG = "";          // open product
let CARD = null;        // card being edited (merged view)
// PATCH[slug][cardId] = { fields: {player:…, pulled:true|false, …}, ref: {dataUrl, ext} | "remove" | undefined }
let PATCH = {};
const F = { q: "", set: "", tracked: false };

// ── small UI helpers ──
function toast(msg, bad) { const t = $("toast"); t.textContent = msg; t.className = "toast show" + (bad ? " bad" : ""); clearTimeout(toast.t); toast.t = setTimeout(() => t.className = "toast", bad ? 6000 : 2200); }
function busy(msg) { $("busy").hidden = !msg; if (msg) $("busy-msg").textContent = msg; }
function show(view, title, back) {
  for (const s of document.querySelectorAll("main > section")) s.hidden = s.id !== "v-" + view;
  $("title").textContent = title; $("back").hidden = !back; $("back").onclick = back || null;
  updateFab(); window.scrollTo(0, 0);
}
function pendingCount() { return Object.values(PATCH).reduce((n, p) => n + Object.keys(p).length, 0); }
function updateFab() {
  const n = pendingCount();
  $("fab").hidden = !n || !$("v-review").hidden || !$("v-card").hidden; $("fab-n").textContent = n;
  LS.set("patchMeta", n);   // only a count; photos are not stored on the phone
}
window.addEventListener("beforeunload", e => { if (pendingCount()) { e.preventDefault(); e.returnValue = ""; } });

// ── config / login ──
function loadCfg() {
  const c = LS.get("cfg", {});
  GH.repo = c.repo || "yfanTW/yfan_cards"; GH.branch = c.branch || "main"; GH.token = c.token || "";
  if (c.api) GH.api = c.api;   // only for local testing
}
function openSetup() {
  $("s-repo").value = GH.repo; $("s-branch").value = GH.branch; $("s-token").value = "";
  $("s-token").placeholder = GH.token ? "（已儲存，留空表示不變）" : "github_pat_…";
  $("s-logout").hidden = !GH.token; $("s-err").textContent = "";
  show("setup", "設定", GH.token && INDEX ? () => openProducts() : null);
}
$("settings-btn").onclick = openSetup;
$("s-save").onclick = async () => {
  const repo = $("s-repo").value.trim() || "yfanTW/yfan_cards", branch = $("s-branch").value.trim() || "main";
  const token = $("s-token").value.trim() || GH.token;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { $("s-err").textContent = "Repo 格式是 owner/name"; return; }
  if (!token) { $("s-err").textContent = "請貼上 token"; return; }
  const old = { repo: GH.repo, branch: GH.branch, token: GH.token };
  Object.assign(GH, { repo, branch, token });
  try { busy("連接 GitHub…"); await reload(); LS.set("cfg", { ...LS.get("cfg", {}), repo, branch, token }); toast("已連接"); openProducts(); }
  catch (e) { Object.assign(GH, old); $("s-err").textContent = explain(e); }
  finally { busy(); }
};
$("s-logout").onclick = () => {
  if (!confirm("從這支手機移除 GitHub token？")) return;
  const c = LS.get("cfg", {}); delete c.token; LS.set("cfg", c); GH.token = ""; INDEX = null; openSetup();
};
function explain(e) {
  if (e.status === 401) return "Token 無效或已過期";
  if (e.status === 403) return "Token 沒有這個 repo 的權限（需要 Contents: Read and write）";
  if (e.status === 404) return "找不到 repo 或 branch（也可能是 token 沒有開放這個 repo）";
  if (e instanceof TypeError) return "連不到 GitHub，請檢查網路";
  return e.message;
}

// ── data ──
async function reload() {
  HEAD = await GH.head();
  [INDEX, TEAMS] = await Promise.all([GH.readJSON("data/products.json", HEAD), GH.readJSON("data/teams.json", HEAD)]);
  CACHE = {};
  $("dl-teams").innerHTML = Object.keys(TEAMS.teams).sort().map(t => `<option value="${esc(t)}">`).join("");
}
async function product(slug) {
  if (!CACHE[slug]) { busy("讀取清單…"); try { CACHE[slug] = await GH.readJSON(`data/products/${slug}.json`, HEAD); } finally { busy(); } }
  return CACHE[slug];
}
// The card as it will look after this phone's pending edits.
function merged(slug, c) {
  const p = PATCH[slug] && PATCH[slug][c.id]; if (!p) return c;
  const m = { ...c, ...p.fields };
  if (m.pulled === false) delete m.pulled;
  return m;
}
const tracks = (prod, c) => (prod.pulled_sets || []).includes(c.set);
const rawUrl = path => `https://raw.githubusercontent.com/${GH.repo}/${HEAD}/data/${path.split("/").map(encodeURIComponent).join("/")}`;

// ── product list ──
function openProducts() {
  SLUG = "";
  $("plist").innerHTML = INDEX.products.map(p => {
    const n = Object.keys(PATCH[p.slug] || {}).length;
    return `<button class="item" data-slug="${esc(p.slug)}"><div class="t">${esc(p.name)}</div><div class="dim small">${esc(p.year || "")} · 更新 ${esc(p.updated || "")}${n ? ` · <b class="hot">${n} 張待發布</b>` : ""}</div></button>`;
  }).join("") || `<div class="dim pad">沒有產品</div>`;
  show("products", "產品", null);
}
$("plist").onclick = async e => {
  const b = e.target.closest("[data-slug]"); if (!b) return;
  try { await openCards(b.dataset.slug, true); } catch (err) { toast(explain(err), true); }
};

// ── card list ──
async function openCards(slug, resetFilters) {
  const prod = await product(slug);
  if (slug !== SLUG || resetFilters) {
    SLUG = slug; F.q = ""; F.set = ""; F.tracked = false; $("q").value = "";
  }
  const sets = [...new Set(prod.cards.map(c => c.set))];
  $("fset").innerHTML = `<option value="">所有子系列（${prod.cards.length}）</option>` + sets.map(s => `<option value="${esc(s)}" ${s === F.set ? "selected" : ""}>${tracks(prod, { set: s }) ? "★ " : ""}${esc(s)}（${prod.cards.filter(c => c.set === s).length}）</option>`).join("");
  $("fpulled-only").hidden = !(prod.pulled_sets || []).length;
  $("fpulled-only").dataset.on = F.tracked ? "1" : "0";
  $("bdbtn").hidden = !(prod.pulled_sets || []).length;
  show("cards", prod.name, () => openProducts());
  renderCards();
}
// Team breakdown image of a pulled-tracked set, including this phone's unpublished edits.
$("bdbtn").onclick = async () => {
  const prod = CACHE[SLUG]; const ps = prod.pulled_sets || [];
  const set = ps.includes(F.set) ? F.set : ps[0];
  // With unpublished edits on this phone the image shows them, so label it with "now".
  let updated;
  if (Object.keys(PATCH[SLUG] || {}).length) updated = Breakdown.stamp(new Date()) + " · 含未發布的修改";
  else {
    busy("讀取更新時間…");
    try { updated = await Breakdown.lastCommit(GH.repo, `data/products/${SLUG}.json`, { Authorization: `Bearer ${GH.token}` }); } finally { busy(); }
  }
  Breakdown.open({ product: prod.name, set, teams: TEAMS, cards: prod.cards.filter(c => c.set === set).map(c => merged(SLUG, c)), updated });
};
function renderCards() {
  const prod = CACHE[SLUG]; const q = norm(F.q).trim();
  const rows = prod.cards.map(c => merged(SLUG, c)).filter(c =>
    (!F.set || c.set === F.set) && (!F.tracked || tracks(prod, c)) &&
    (!q || norm(`${c.no} ${c.player} ${c.team}`).includes(q)));
  $("count").textContent = rows.length > MAX_ROWS ? `${rows.length} 張，顯示前 ${MAX_ROWS} 張，請縮小搜尋` : `${rows.length} 張`;
  $("clist").innerHTML = rows.slice(0, MAX_ROWS).map(c => {
    const p = PATCH[SLUG] && PATCH[SLUG][c.id];
    const ref = p && p.ref ? (p.ref === "remove" ? "" : "🖼") : (c.ref_image ? "🖼" : "");
    return `<button class="item card-row ${c.pulled ? "is-pulled" : ""} ${p ? "dirty" : ""}" data-id="${esc(c.id)}">
      <div class="no">#${esc(c.no)}</div>
      <div class="who"><div class="t">${esc(c.player)} ${c.rc ? '<span class="b rc">RC</span>' : ""}${c.first ? '<span class="b first">1st</span>' : ""}${c.pulled ? '<span class="b pulled">已抽出</span>' : ""}${ref ? ` <span>${ref}</span>` : ""}</div>
      <div class="dim small">${esc(c.team)} · ${esc(c.set)}</div></div>
      ${tracks(prod, c) ? `<span class="tick ${c.pulled ? "on" : ""}" data-toggle="${esc(c.id)}" role="switch" aria-checked="${c.pulled ? "true" : "false"}" aria-label="已抽出">${c.pulled ? "✓" : ""}</span>` : ""}
    </button>`;
  }).join("") || `<div class="dim pad">沒有符合的卡片</div>`;
}
let qT = 0;
$("q").oninput = e => { clearTimeout(qT); qT = setTimeout(() => { F.q = e.target.value; renderCards(); }, 120); };
$("fset").onchange = e => { F.set = e.target.value; renderCards(); };
$("fpulled-only").onclick = e => { F.tracked = !F.tracked; e.currentTarget.dataset.on = F.tracked ? "1" : "0"; renderCards(); };
$("clist").onclick = e => {
  const t = e.target.closest("[data-toggle]");
  const prod = CACHE[SLUG];
  if (t) {   // quick pulled toggle right from the list
    const base = prod.cards.find(c => c.id === t.dataset.toggle);
    const cur = merged(SLUG, base);
    setFields(SLUG, base, { pulled: !cur.pulled });
    toast(!cur.pulled ? `#${base.no} 標記為已抽出` : `#${base.no} 取消已抽出`);
    renderCards(); updateFab(); return;
  }
  const b = e.target.closest("[data-id]"); if (!b) return;
  openCard(prod.cards.find(c => c.id === b.dataset.id));
};

// Record field changes as a patch relative to the card at HEAD (drop values equal to base).
function setFields(slug, base, fields) {
  const P = (PATCH[slug] ||= {}); const p = (P[base.id] ||= { fields: {} });
  for (const [k, v] of Object.entries(fields)) {
    const b = k === "pulled" ? !!base.pulled : k === "tags" ? JSON.stringify(base.tags || []) : base[k];
    const nv = k === "tags" ? JSON.stringify(v) : v;
    if (nv === b || (k !== "tags" && k !== "pulled" && k !== "rc" && k !== "first" && (nv ?? "") === (b ?? ""))) delete p.fields[k];
    else p.fields[k] = v;
  }
  if (!Object.keys(p.fields).length && !p.ref) delete P[base.id];
  if (!Object.keys(P).length) delete PATCH[slug];
}

// ── edit one card ──
let EDIT_REF;   // undefined = unchanged, "remove", or {dataUrl, ext}
function openCard(base) {
  const prod = CACHE[SLUG]; const c = merged(SLUG, base); CARD = base;
  const p = PATCH[SLUG] && PATCH[SLUG][base.id];
  EDIT_REF = p ? p.ref : undefined;
  $("e-where").textContent = `${prod.name} · ${c.group} · ${c.set}`;
  $("e-no").value = c.no; $("e-player").value = c.player; $("e-team").value = c.team;
  $("e-rc").checked = !!c.rc; $("e-first").checked = !!c.first; $("e-first-wrap").hidden = !prod.use_first;
  const tr = tracks(prod, c);
  $("e-pulled").checked = !!c.pulled; $("e-pulled-wrap").hidden = !tr; $("e-ref-wrap").hidden = !tr;
  $("e-tags").value = (c.tags || []).join(", "); $("e-note").value = c.note || "";
  showRef();
  show("card", `#${c.no} ${c.player}`, () => { openCards(SLUG); });
}
function showRef() {
  const img = $("e-ref");
  let src = "";
  if (EDIT_REF && EDIT_REF !== "remove") src = EDIT_REF.dataUrl;
  else if (EDIT_REF !== "remove" && CARD.ref_image) src = rawUrl(CARD.ref_image) + "?v=" + (CARD.ref_image_v || "");
  img.hidden = !src; if (src) img.src = src; $("e-ref-none").hidden = !!src;
  $("e-ref-rm").hidden = !src;
}
$("e-file").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try { busy("處理圖片…"); EDIT_REF = await shrink(f, 1400); showRef(); }
  catch (err) { toast(err.message, true); }
  finally { busy(); }
};
$("e-ref-rm").onclick = () => { EDIT_REF = CARD.ref_image ? "remove" : undefined; showRef(); };
$("e-cancel").onclick = () => openCards(SLUG);
$("e-ok").onclick = () => {
  const prod = CACHE[SLUG];
  const player = $("e-player").value.replace(/\s*\/\s*/g, " / ").trim(), team = $("e-team").value.replace(/\s*\/\s*/g, " / ").trim();
  if (!player) { toast("球員不能空白", true); return; }
  const fields = {
    player, team, rc: $("e-rc").checked, note: $("e-note").value.trim(),
    tags: $("e-tags").value.split(",").map(s => s.trim()).filter(Boolean),
  };
  if (prod.use_first) fields.first = $("e-first").checked;
  if (tracks(prod, CARD)) fields.pulled = $("e-pulled").checked;
  setFields(SLUG, CARD, fields);
  // reference photo
  const P = (PATCH[SLUG] ||= {});
  if (EDIT_REF !== undefined && tracks(prod, CARD)) { (P[CARD.id] ||= { fields: {} }).ref = EDIT_REF; }
  else if (P[CARD.id]) { delete P[CARD.id].ref; if (!Object.keys(P[CARD.id].fields).length) delete P[CARD.id]; }
  if (!Object.keys(P).length) delete PATCH[SLUG];
  const n = player.split(" / ").length, nt = team ? team.split(" / ").length : 0;
  if (nt && nt !== n) toast(`提醒：${n} 位球員但有 ${nt} 個球隊`, true);
  openCards(SLUG);
};

// Phone photo -> WebP (or JPEG where the browser can't encode WebP, e.g. older iOS) <= max px.
function shrink(file, max) {
  return new Promise((ok, bad) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement("canvas"); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u);
      let d = cv.toDataURL("image/webp", 0.85), ext = "webp";
      if (!d.startsWith("data:image/webp")) { d = cv.toDataURL("image/jpeg", 0.85); ext = "jpg"; }
      ok({ dataUrl: d, ext });
    };
    img.onerror = () => { URL.revokeObjectURL(u); bad(new Error("無法讀取這張圖片")); };
    img.src = u;
  });
}

// ── review & publish ──
$("fab").onclick = openReview;
function describe(slug, base, p) {
  const out = [];
  for (const [k, v] of Object.entries(p.fields)) {
    const label = { player: "球員", team: "球隊", rc: "RC", first: "1st", pulled: "已抽出", tags: "Tags", note: "備註" }[k];
    const from = k === "tags" ? (base.tags || []).join(", ") : k === "pulled" ? !!base.pulled : base[k];
    const to = k === "tags" ? v.join(", ") : v;
    out.push(typeof to === "boolean" ? `${label}：${to ? "✓" : "✗"}` : `${label}：${esc(from || "（空）")} → ${esc(to || "（空）")}`);
  }
  if (p.ref) out.push(p.ref === "remove" ? "移除參考圖片" : (base.ref_image ? "更換參考圖片" : "附上參考圖片"));
  return out;
}
function openReview() {
  const blocks = [];
  for (const [slug, cards] of Object.entries(PATCH)) {
    const prod = CACHE[slug];
    blocks.push(`<div class="lbl">${esc(prod ? prod.name : slug)}</div>` + Object.entries(cards).map(([id, p]) => {
      const base = prod.cards.find(c => c.id === id) || { id, no: id };
      return `<div class="change"><div><b>#${esc(base.no)}</b> ${esc(base.player || "")}</div><div class="dim small">${describe(slug, base, p).join("<br>")}</div>
        <button class="ghost small" data-undo="${esc(slug)}|${esc(id)}">復原</button></div>`;
    }).join(""));
  }
  $("r-list").innerHTML = blocks.join("") || `<div class="dim">沒有待發布的變更</div>`;
  const n = pendingCount();
  $("r-msg").value = defaultMessage(); $("r-err").textContent = "";
  $("r-go").disabled = !n;
  show("review", `待發布（${n}）`, () => SLUG ? openCards(SLUG) : openProducts());
}
function defaultMessage() {
  const pulled = [], other = [];
  for (const [slug, cards] of Object.entries(PATCH)) for (const [id, p] of Object.entries(cards)) {
    const base = CACHE[slug].cards.find(c => c.id === id) || { no: id };
    (p.fields.pulled === true ? pulled : other).push(base.no);
  }
  const parts = [];
  if (pulled.length) parts.push(`Pulled ${pulled.join(", ")}`);
  if (other.length) parts.push(`Edit ${other.join(", ")}`);
  return ("Mobile: " + parts.join("; ")).slice(0, 120);
}
$("r-list").onclick = e => {
  const b = e.target.closest("[data-undo]"); if (!b) return;
  const [slug, id] = b.dataset.undo.split("|");
  delete PATCH[slug][id]; if (!Object.keys(PATCH[slug]).length) delete PATCH[slug];
  openReview();
};
$("r-discard").onclick = () => { if (!confirm("放棄所有還沒發布的變更？")) return; PATCH = {}; toast("已放棄"); openProducts(); };
$("r-go").onclick = async () => {
  $("r-err").textContent = "";
  const msg = $("r-msg").value.trim() || defaultMessage();
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      busy(attempt === 1 ? "發布中…" : "GitHub 上有新的變更，重新套用中…");
      const head = await GH.head();
      const { files, skipped } = await buildFiles(head);
      await GH.commit(head, files, msg + "\n\n(from the mobile admin)");
      PATCH = {};
      await reload();
      busy();
      toast(skipped.length ? `已發布；${skipped.length} 張卡在 GitHub 上已不存在，略過` : "已發布！網站約 1～2 分鐘後更新");
      if (SLUG) await openCards(SLUG); else openProducts();
      return;
    } catch (e) {
      busy();
      if (e.conflict && attempt < 3) continue;
      $("r-err").textContent = e.conflict ? "GitHub 上的資料一直在變動，請稍後再試" : explain(e);
      return;
    }
  }
};

// Re-read the latest files and apply this phone's patches on top.
async function buildFiles(head) {
  const files = [], skipped = [];
  const index = await GH.readJSON("data/products.json", head);
  const today = new Date().toLocaleDateString("sv-SE");   // YYYY-MM-DD
  for (const [slug, cards] of Object.entries(PATCH)) {
    const prod = await GH.readJSON(`data/products/${slug}.json`, head);
    const sets = new Set(prod.pulled_sets || []);
    for (const [id, p] of Object.entries(cards)) {
      const c = prod.cards.find(x => x.id === id);
      if (!c) { skipped.push(id); continue; }
      for (const [k, v] of Object.entries(p.fields)) {
        if (k === "pulled") { if (v && sets.has(c.set)) c.pulled = true; else delete c.pulled; }
        else if (k === "first") { if (prod.use_first) c.first = !!v; }
        else c[k] = v;
      }
      if (p.ref) {
        const stem = `images/cards/${slug}/${id.replace("/", "__")}`;
        if (c.ref_image && (p.ref === "remove" || c.ref_image !== `${stem}.${p.ref.ext}`)) files.push({ path: "data/" + c.ref_image, delete: true });
        if (p.ref === "remove") { delete c.ref_image; delete c.ref_image_v; }
        else {
          files.push({ path: `data/${stem}.${p.ref.ext}`, base64: p.ref.dataUrl.split(",")[1] });
          c.ref_image = `${stem}.${p.ref.ext}`; c.ref_image_v = Math.floor(Date.now() / 1000);
        }
      }
    }
    files.push({ path: `data/products/${slug}.json`, text: JSON.stringify(prod, null, 2) + "\n" });
    const entry = index.products.find(x => x.slug === slug); if (entry) entry.updated = today;
  }
  files.push({ path: "data/products.json", text: JSON.stringify(index, null, 2) + "\n" });
  return { files, skipped };
}

// ── start ──
(async () => {
  loadCfg();
  if (!GH.token) return openSetup();
  try { busy("連接 GitHub…"); await reload(); openProducts(); }
  catch (e) { openSetup(); $("s-err").textContent = explain(e); }
  finally { busy(); }
})();
