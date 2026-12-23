/* Team breakdown image: draws one set's checklist grouped by team on a canvas.
 * Each team box shows "still available/total" in the header, and pulled players are ticked.
 * With hidePulled, pulled players are left out and fully pulled teams move to a strip at the bottom.
 * Self-contained (no dependencies), shared by the public site and the mobile admin.
 *
 *   Breakdown.open({ product, set, cards, teams, updated, hidePulled })
 *     product: product name     set: set name
 *     cards:   [{player, team, pulled, no}]   (already limited to the set)
 *     teams:   teams.json object ({teams, legacy}); used for colors and legacy → franchise
 */
(function () {
  // Two layouts: "wide" (landscape, 6 columns, height grows with the list) and
  // "tall" (one phone screen, 1080×2340 = 9:19.5, 4 columns; line height shrinks to fit).
  const LAYOUTS = {
    wide: { W: 1800, PAD: 44, GAP: 18, COLS: 6, NAME: 20, TOP: 250 },
    tall: { W: 1080, H: 2340, PAD: 20, GAP: 10, COLS: 4, NAME: 20, TOP: 290 },
  };
  const FONT = '"Segoe UI", "Helvetica Neue", Arial, "Microsoft JhengHei", "PingFang TC", sans-serif';

  function split(s) { return String(s || "").split(" / ").map(x => x.trim()).filter(Boolean); }
  function cmpName(a, b) { return a.localeCompare(b, "en", { sensitivity: "base" }); }

  function groupByTeam(cards, teams) {
    const legacy = (teams && teams.legacy) || {};
    const map = new Map();
    for (const c of cards) {
      const ps = split(c.player), ts = split(c.team);
      ps.forEach((p, i) => {
        const t = legacy[ts[i] || ts[0]] || ts[i] || ts[0] || "Unknown";
        if (!map.has(t)) map.set(t, new Map());
        const m = map.get(t);
        // Same player twice in one team (two cards) → pulled only if all copies are pulled.
        m.set(p, m.has(p) ? (m.get(p) && !!c.pulled) : !!c.pulled);
      });
    }
    const out = [...map].map(([team, m]) => ({
      team, color: ((teams && teams.teams && teams.teams[team]) || {}).color || "#3b4a6b",
      players: [...m].map(([name, pulled]) => ({ name, pulled })).sort((a, b) => cmpName(a.name, b.name)),
    }));
    const tail = t => /^(non-mlb|unknown)$/i.test(t) ? 1 : 0;
    return out.sort((a, b) => tail(a.team) - tail(b.team) || a.team.localeCompare(b.team));
  }

  function shade(hex, f) {   // f < 0 darker, f > 0 lighter
    const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
    return `rgb(${c.join(",")})`;
  }

  function isLight(hex) {
    const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
    return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 160;
  }

  function fit(ctx, text, max) {
    if (ctx.measureText(text).width <= max) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + "…").width > max) t = t.slice(0, -1);
    return t + "…";
  }

  // Looks for a team whose players have all been pulled.
  const DONE = {
    gray:  { body: "#c8cdd6", head: ["#4b5563", "#6b7280"], rule: "#9ca3af", headText: "#fff", nameText: "#5b6270" },
    gold:  { body: "#fff4cc", head: ["#a8740a", "#f2c230"], rule: "#a8740a", headText: "#2a1d00", border: "#d9a514" },
    green: { body: "#dcf5e3", head: ["#166534", "#22a35a"], rule: "#166534", headText: "#fff", border: "#22a35a" },
    stamp: { body: "#eceff4", nameText: "#6b7280", stamp: "ALL PULLED", stampColor: "#d4202c", pill: "#d4202c", pillText: "#fff" },
  };

  function draw(opt) {
    const L = LAYOUTS[opt.layout] || LAYOUTS.wide, tall = L === LAYOUTS.tall;
    const { W, PAD, GAP, COLS } = L;
    const hide = !!opt.hidePulled;
    const all = groupByTeam(opt.cards, opt.teams).map(g => ({ ...g, total: g.players.length, got: g.players.filter(p => p.pulled).length }));
    const gone = hide ? all.filter(g => g.got === g.total) : [];   // listed in the bottom strip
    const groups = hide ? all.filter(g => g.got < g.total).map(g => ({ ...g, players: g.players.filter(p => !p.pulled) })) : all;
    const boxW = (W - PAD * 2 - GAP * (COLS - 1)) / COLS;
    const HEAD = tall ? 38 : 44, BOXPAD = tall ? 6 : 12, MINROWS = tall ? 2 : 4;
    const strip = gone.length ? wrapNames(gone.map(g => g.team), W - PAD * 2 - 40) : [];
    const STRIP = strip.length ? 52 + strip.length * 28 : 0;
    const TOP = L.TOP, FOOT = (tall ? 84 : 70) + (STRIP ? STRIP + GAP : 0);
    const rows = [];
    for (let i = 0; i < groups.length; i += COLS) rows.push(groups.slice(i, i + COLS));
    const lines = rows.map(r => Math.max(MINROWS, ...r.map(g => g.players.length)));
    let LINE = 30;
    if (tall) {   // fit everything into the fixed phone height (never below 18px lines)
      const fixed = TOP + 6 + FOOT + GAP * Math.max(0, rows.length - 1) + rows.length * (HEAD + BOXPAD * 2);
      LINE = Math.max(18, Math.min(32, Math.floor((L.H - fixed) / lines.reduce((a, b) => a + b, 0))));
    }
    const rowH = lines.map(n => HEAD + BOXPAD * 2 + LINE * n);
    const H = Math.max(tall ? L.H : 0, TOP + 6 + rowH.reduce((a, b) => a + b, 0) + GAP * Math.max(0, rows.length - 1) + FOOT);
    const NAMEPX = Math.min(L.NAME, Math.round(LINE * 0.78)), BS = Math.min(18, LINE - 6);

    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d");

    // Background
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#1b1f6b"); bg.addColorStop(0.55, "#2846a8"); bg.addColorStop(1, "#1aa3d6");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.07; ctx.fillStyle = "#fff";
    for (let x = -H; x < W; x += 46) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 18, 0); ctx.lineTo(x + 18 + H * 0.35, H); ctx.lineTo(x + H * 0.35, H); ctx.fill(); }
    ctx.globalAlpha = 1;

    // Header
    const total = all.reduce((n, g) => n + g.total, 0);
    const pulled = all.reduce((n, g) => n + g.got, 0);
    const stats = hide ? `${total - pulled} OF ${total} STILL AVAILABLE  •  ${plural(groups.length, "TEAM")}`
      : `${total} PLAYERS  •  ${groups.length} TEAMS  •  ${pulled} PULLED`;
    ctx.textAlign = "center"; ctx.fillStyle = "#cfe0ff";
    ctx.fillText(spaced(fitFont(ctx, opt.product.toUpperCase(), W - 80, 600, 26, 16)), W / 2, 62);
    ctx.fillStyle = "#fff";
    ctx.fillText(fitFont(ctx, opt.set.toUpperCase(), W - (tall ? 60 : 200), 800, 58, 30), W / 2, 130);
    ctx.fillStyle = "#dbe7ff"; ctx.font = `500 26px ${FONT}`; ctx.fillText(spaced(hide ? "STILL AVAILABLE BY TEAM" : "PLAYER / TEAM BREAKDOWN"), W / 2, 176);
    ctx.fillStyle = "#b9ccf5"; ctx.font = `600 20px ${FONT}`;
    if (tall) {   // stats on two lines so they fit the narrow width
      ctx.fillText(spaced(stats), W / 2, 214);
      ctx.fillText(spaced(`UPDATED ${stamp(opt.updated)}`), W / 2, 246);
    } else {
      ctx.fillText(spaced(`${stats}  •  UPDATED ${stamp(opt.updated)}`), W / 2, 214);
    }
    ctx.fillStyle = "#e0344a"; ctx.fillRect(0, TOP - 16, W, 5);

    // Team boxes
    let y = TOP + 6;
    rows.forEach((r, ri) => {
      r.forEach((g, ci) => {
        const x = PAD + ci * (boxW + GAP), h = rowH[ri];
        ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.fillRect(x + 4, y + 5, boxW, h);
        // A team whose players are all pulled gets the "done" look (opt.doneStyle).
        const D = g.got && g.got === g.total ? DONE[opt.doneStyle || "stamp"] : null;
        ctx.fillStyle = D ? D.body : "#f4f7fd"; ctx.fillRect(x, y, boxW, h);
        const hg = ctx.createLinearGradient(x, 0, x + boxW, 0);
        const hc = D && D.head ? D.head : [shade(g.color, -0.15), shade(g.color, 0.15)];
        hg.addColorStop(0, hc[0]); hg.addColorStop(1, hc[1]);
        ctx.fillStyle = hg; ctx.fillRect(x, y, boxW, HEAD);
        ctx.fillStyle = D && D.rule ? D.rule : "#e0344a"; ctx.fillRect(x, y + HEAD, boxW, 3);
        const cnt = `${g.total - g.got}/${g.total}`;   // still available / total
        // Count sits on a dark pill so it stays readable on light team colors (Brewers, Pirates…).
        ctx.font = `800 21px ${FONT}`;
        const cw = ctx.measureText(cnt).width, pw = cw + 18;
        ctx.fillStyle = D && D.pill ? D.pill : "rgba(10,14,30,0.78)";
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x + boxW - pw - 7, y + HEAD / 2 - 14, pw, 28, 14) : ctx.rect(x + boxW - pw - 7, y + HEAD / 2 - 14, pw, 28); ctx.fill();
        ctx.textAlign = "right"; ctx.fillStyle = D && D.pillText ? D.pillText : g.got ? "#ffd84d" : "#fff";
        ctx.fillText(cnt, x + boxW - 16, y + HEAD / 2 + 7);
        ctx.textAlign = "left"; ctx.fillStyle = (D && D.headText) || (isLight(g.color) ? "#141a2b" : "#fff");
        ctx.fillText(fitFont(ctx, g.team.toUpperCase(), boxW - pw - 22, 800, 19, 12), x + 10, y + HEAD / 2 + 7);

        g.players.forEach((p, pi) => {
          const ly = y + HEAD + BOXPAD + pi * LINE;
          if (pi % 2) { ctx.fillStyle = D ? "rgba(0,0,0,0.05)" : "#e6ecf8"; ctx.fillRect(x + 6, ly + 1, boxW - 12, LINE); }
          // Checkbox: empty square, with a red tick when pulled. Not drawn when pulled players are hidden.
          const bs = BS, bx = x + 10, by = ly + (LINE - bs) / 2, tx = hide ? x + 14 : bx + bs + 10;
          if (!hide) {
            ctx.fillStyle = "#fff"; ctx.fillRect(bx, by, bs, bs);
            ctx.strokeStyle = "#2a3247"; ctx.lineWidth = 2; ctx.strokeRect(bx + 1, by + 1, bs - 2, bs - 2);
          }
          if (p.pulled) {   // red tick that overshoots the box a little, like a pen mark
            ctx.strokeStyle = "#e0242f"; ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.lineJoin = "round";
            ctx.beginPath(); ctx.moveTo(bx + bs * 0.17, by + bs * 0.5); ctx.lineTo(bx + bs * 0.44, by + bs * 0.83); ctx.lineTo(bx + bs * 1.1, by - bs * 0.17); ctx.stroke();
            ctx.lineCap = "butt"; ctx.lineJoin = "miter";
          }
          ctx.fillStyle = D && D.nameText ? D.nameText : "#151a28";
          const name = fitFont(ctx, p.name, x + boxW - 10 - tx, 500, NAMEPX, Math.min(15, NAMEPX));
          ctx.fillText(name, tx, ly + LINE / 2 + NAMEPX * 0.36);
        });
        if (D && D.border) { ctx.strokeStyle = D.border; ctx.lineWidth = 4; ctx.strokeRect(x + 2, y + 2, boxW - 4, h - 4); }
        if (D && D.stamp) {   // rotated rubber-stamp label across the box
          ctx.save(); ctx.translate(x + boxW / 2, y + HEAD + (h - HEAD) / 2); ctx.rotate(-0.18);
          ctx.font = `900 ${Math.min(30, boxW / 7)}px ${FONT}`; ctx.textAlign = "center";
          const sw = ctx.measureText(D.stamp).width + 24;
          ctx.globalAlpha = 0.85; ctx.strokeStyle = D.stampColor; ctx.lineWidth = 4;
          ctx.strokeRect(-sw / 2, -24, sw, 48); ctx.fillStyle = D.stampColor; ctx.fillText(D.stamp, 0, 11);
          ctx.globalAlpha = 1; ctx.restore(); ctx.textAlign = "left";
        }
      });
      y += rowH[ri] + GAP;
    });

    // Strip with the fully pulled teams (hidePulled only)
    if (STRIP) {
      ctx.fillStyle = "rgba(10,14,30,0.55)"; ctx.fillRect(PAD, y, W - PAD * 2, STRIP);
      ctx.fillStyle = "#d4202c"; ctx.fillRect(PAD, y, 6, STRIP);
      ctx.textAlign = "left"; ctx.font = STRIPFONT;
      ctx.fillStyle = "#ffd84d"; ctx.fillText(`ALL PULLED (${plural(gone.length, "TEAM")})`, PAD + 20, y + 30);
      ctx.fillStyle = "#fff"; strip.forEach((t, i) => ctx.fillText(t, PAD + 20, y + 60 + i * 28));
    }

    // Footer
    ctx.textAlign = "left"; ctx.fillStyle = "#e8f0ff"; ctx.font = `500 18px ${FONT}`;
    const foot = [`Checklist last updated ${stamp(opt.updated)}.`, (hide ? "Pulled players are hidden." : "Checked players have been pulled.") + "  Players sorted alphabetically within each team."];
    if (tall) { ctx.fillText(foot[0], PAD, H - 56); ctx.fillText(foot[1], PAD, H - 28); }
    else ctx.fillText(foot.join("  "), PAD, H - 28);
    return cv;
  }

  const STRIPFONT = `700 19px ${FONT}`;
  function plural(n, word) { return `${n} ${word}${n === 1 ? "" : "S"}`; }

  // Join names with bullets, breaking into lines no wider than max.
  function wrapNames(names, max) {
    const ctx = document.createElement("canvas").getContext("2d"); ctx.font = STRIPFONT;
    const out = [];
    for (const n of names) {
      const t = out.length ? `${out[out.length - 1]}  •  ${n}` : n;
      if (out.length && ctx.measureText(t).width <= max) out[out.length - 1] = t; else out.push(n);
    }
    return out;
  }

  // Shrink the font (down to min px) until text fits; truncate only below that.
  function fitFont(ctx, text, max, weight, size, min) {
    for (let px = size; px >= min; px--) { ctx.font = `${weight} ${px}px ${FONT}`; if (ctx.measureText(text).width <= max) return text; }
    return fit(ctx, text, max);
  }

  // Last-modified label: a Date → "2026-12-10 14:32 (GMT+8)" in the viewer's time zone; a string is used as is.
  function stamp(v) {
    if (!v) return "—";
    if (!(v instanceof Date)) return String(v);
    const z = n => String(n).padStart(2, "0"), off = -v.getTimezoneOffset();
    const tz = "GMT" + (off >= 0 ? "+" : "-") + Math.floor(Math.abs(off) / 60) + (Math.abs(off) % 60 ? ":" + z(Math.abs(off) % 60) : "");
    return `${v.getFullYear()}-${z(v.getMonth() + 1)}-${z(v.getDate())} ${z(v.getHours())}:${z(v.getMinutes())} (${tz})`;
  }

  // Date of the last commit that touched a file, via the public GitHub API (null if unavailable).
  async function lastCommit(repo, path, headers) {
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/commits?per_page=1&path=${path.split("/").map(encodeURIComponent).join("/")}`, { headers: headers || {} });
      if (!r.ok) return null;
      const j = await r.json();
      return j[0] ? new Date(j[0].commit.committer.date) : null;
    } catch (e) { return null; }
  }

  function spaced(s) { return s.split("").join(" "); }

  function open(opt) {
    // Default: portrait on a phone-sized screen, landscape otherwise; remembered once chosen.
    let saved = null; try { saved = localStorage.getItem("bd-layout"); } catch (e) {}
    opt = { ...opt, layout: opt.layout || saved || (window.innerWidth < 700 ? "tall" : "wide") };
    const cv = draw(opt);
    const name = `${opt.set}`.replace(/[^\w-]+/g, "_") + (opt.hidePulled ? "_available" : "") + (opt.layout === "tall" ? "_portrait" : "") + ".png";
    let dlg = document.getElementById("bd-dlg");
    if (!dlg) {
      dlg = document.createElement("div");
      dlg.id = "bd-dlg";
      dlg.innerHTML = `<style>
        #bd-dlg{position:fixed;inset:0;z-index:9999;background:rgba(5,8,15,.88);display:flex;flex-direction:column;align-items:center;padding:12px;gap:10px}
        #bd-dlg .bd-bar{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
        #bd-dlg button,#bd-dlg a{font:600 15px system-ui,sans-serif;padding:9px 16px;border-radius:8px;border:1px solid #3a4560;background:#1d2435;color:#eef2fa;text-decoration:none;cursor:pointer}
        #bd-dlg .bd-pri{background:#2563eb;border-color:#2563eb}
        #bd-dlg .bd-seg{display:inline-flex}
        #bd-dlg .bd-seg button{border-radius:0}
        #bd-dlg .bd-seg button:first-child{border-radius:8px 0 0 8px}
        #bd-dlg .bd-seg button:last-child{border-radius:0 8px 8px 0;margin-left:-1px}
        #bd-dlg .bd-seg button.on{background:#334155;border-color:#64748b}
        #bd-dlg .bd-img{flex:1;overflow:auto;width:100%;display:flex;justify-content:center;align-items:flex-start}
        #bd-dlg img{max-width:100%;height:auto;box-shadow:0 6px 30px #000}
        #bd-dlg .bd-hint{color:#9aa6bd;font:13px system-ui,sans-serif}
      </style>
      <div class="bd-bar"><span class="bd-seg"><button data-l="wide">▭ 橫式</button><button data-l="tall">▯ 直式</button></span><span class="bd-seg"><button data-h="">全部顯示</button><button data-h="1">隱藏已抽出</button></span><a class="bd-pri" id="bd-dl">⬇ 下載圖片</a><button id="bd-share" hidden>分享</button><button id="bd-close">關閉</button></div>
      <div class="bd-hint">手機可以長按圖片存到相簿</div>
      <div class="bd-img"><img id="bd-img" alt=""></div>`;
      document.body.appendChild(dlg);
      dlg.querySelector("#bd-close").onclick = () => dlg.remove();
      dlg.addEventListener("click", e => { if (e.target === dlg) dlg.remove(); });
    }
    dlg.querySelectorAll("[data-l]").forEach(b => {
      b.classList.toggle("on", b.dataset.l === opt.layout);
      b.onclick = () => { try { localStorage.setItem("bd-layout", b.dataset.l); } catch (e) {} open({ ...opt, layout: b.dataset.l }); };
    });
    dlg.querySelectorAll("[data-h]").forEach(b => {
      b.classList.toggle("on", !!b.dataset.h === !!opt.hidePulled);
      b.onclick = () => open({ ...opt, hidePulled: !!b.dataset.h });
    });
    const job = dlg._job = {};   // encoding is slow: ignore results of an older click
    cv.toBlob(blob => {
      if (dlg._job !== job) return;
      const url = URL.createObjectURL(blob);
      dlg.querySelector("#bd-img").src = url;
      const a = dlg.querySelector("#bd-dl"); a.href = url; a.download = name;
      const file = new File([blob], name, { type: "image/png" });
      const sh = dlg.querySelector("#bd-share");
      sh.hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
      sh.onclick = () => navigator.share({ files: [file], title: opt.set }).catch(() => {});
    }, "image/png");
  }

  window.Breakdown = { open, draw, groupByTeam, lastCommit, stamp, DONE };
})();
