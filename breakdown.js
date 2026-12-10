/* Team breakdown image: draws one set's checklist grouped by team on a canvas.
 * Each team box shows "pulled/total" in the header, and pulled players are struck through.
 * Self-contained (no dependencies), shared by the public site and the mobile admin.
 *
 *   Breakdown.open({ product, set, cards, teams, updated })
 *     product: product name     set: set name
 *     cards:   [{player, team, pulled, no}]   (already limited to the set)
 *     teams:   teams.json object ({teams, legacy}); used for colors and legacy → franchise
 */
(function () {
  const W = 1800, PAD = 44, GAP = 18, COLS = 6;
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

  function draw(opt) {
    const groups = groupByTeam(opt.cards, opt.teams);
    const boxW = (W - PAD * 2 - GAP * (COLS - 1)) / COLS;
    const HEAD = 44, LINE = 30, BOXPAD = 12, MINROWS = 4;
    const rows = [];
    for (let i = 0; i < groups.length; i += COLS) rows.push(groups.slice(i, i + COLS));
    const rowH = rows.map(r => HEAD + BOXPAD * 2 + LINE * Math.max(MINROWS, ...r.map(g => g.players.length)));
    const TOP = 250, FOOT = 70;
    const H = TOP + rowH.reduce((a, b) => a + b, 0) + GAP * Math.max(0, rows.length - 1) + FOOT;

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
    const total = groups.reduce((n, g) => n + g.players.length, 0);
    const pulled = groups.reduce((n, g) => n + g.players.filter(p => p.pulled).length, 0);
    ctx.textAlign = "center"; ctx.fillStyle = "#cfe0ff";
    ctx.font = `600 26px ${FONT}`; ctx.fillText(spaced(opt.product.toUpperCase()), W / 2, 62);
    ctx.fillStyle = "#fff"; ctx.font = `800 58px ${FONT}`;
    ctx.fillText(fit(ctx, opt.set.toUpperCase(), W - 200), W / 2, 130);
    ctx.fillStyle = "#dbe7ff"; ctx.font = `500 26px ${FONT}`; ctx.fillText(spaced("PLAYER / TEAM BREAKDOWN"), W / 2, 176);
    ctx.fillStyle = "#b9ccf5"; ctx.font = `600 20px ${FONT}`;
    ctx.fillText(spaced(`${total} PLAYERS  •  ${groups.length} TEAMS  •  ${pulled} PULLED  •  UPDATED ${stamp(opt.updated)}`), W / 2, 214);
    ctx.fillStyle = "#e0344a"; ctx.fillRect(0, TOP - 16, W, 5);

    // Team boxes
    let y = TOP + 6;
    rows.forEach((r, ri) => {
      r.forEach((g, ci) => {
        const x = PAD + ci * (boxW + GAP), h = rowH[ri];
        ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.fillRect(x + 4, y + 5, boxW, h);
        ctx.fillStyle = "#f4f7fd"; ctx.fillRect(x, y, boxW, h);
        const hg = ctx.createLinearGradient(x, 0, x + boxW, 0);
        hg.addColorStop(0, shade(g.color, -0.15)); hg.addColorStop(1, shade(g.color, 0.15));
        ctx.fillStyle = hg; ctx.fillRect(x, y, boxW, HEAD);
        ctx.fillStyle = "#e0344a"; ctx.fillRect(x, y + HEAD, boxW, 3);
        const got = g.players.filter(p => p.pulled).length;
        const cnt = `${got}/${g.players.length}`;
        // Count sits on a dark pill so it stays readable on light team colors (Brewers, Pirates…).
        ctx.font = `800 21px ${FONT}`;
        const cw = ctx.measureText(cnt).width, pw = cw + 18;
        ctx.fillStyle = "rgba(10,14,30,0.78)";
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x + boxW - pw - 7, y + 8, pw, 28, 14) : ctx.rect(x + boxW - pw - 7, y + 8, pw, 28); ctx.fill();
        ctx.textAlign = "right"; ctx.fillStyle = got ? "#ffd84d" : "#fff";
        ctx.fillText(cnt, x + boxW - 16, y + 29);
        ctx.textAlign = "left"; ctx.fillStyle = isLight(g.color) ? "#141a2b" : "#fff";
        ctx.fillText(fitFont(ctx, g.team.toUpperCase(), boxW - pw - 26, 800, 19, 13), x + 12, y + 29);

        g.players.forEach((p, pi) => {
          const ly = y + HEAD + BOXPAD + pi * LINE;
          if (pi % 2) { ctx.fillStyle = "#e6ecf8"; ctx.fillRect(x + 6, ly + 1, boxW - 12, LINE); }
          // Checkbox: empty square, with a red tick when pulled.
          const bx = x + 12, by = ly + 6, bs = 18;
          ctx.fillStyle = "#fff"; ctx.fillRect(bx, by, bs, bs);
          ctx.strokeStyle = "#2a3247"; ctx.lineWidth = 2; ctx.strokeRect(bx + 1, by + 1, bs - 2, bs - 2);
          if (p.pulled) {   // red tick that overshoots the box a little, like a pen mark
            ctx.strokeStyle = "#e0242f"; ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.lineJoin = "round";
            ctx.beginPath(); ctx.moveTo(bx + 3, by + 9); ctx.lineTo(bx + 8, by + 15); ctx.lineTo(bx + 20, by - 3); ctx.stroke();
            ctx.lineCap = "butt"; ctx.lineJoin = "miter";
          }
          ctx.fillStyle = "#151a28";
          const name = fitFont(ctx, p.name, boxW - 50, 500, 20, 15);
          ctx.fillText(name, x + 38, ly + 22);
        });
      });
      y += rowH[ri] + GAP;
    });

    // Footer
    ctx.textAlign = "left"; ctx.fillStyle = "#e8f0ff"; ctx.font = `500 18px ${FONT}`;
    ctx.fillText(`Checklist last updated ${stamp(opt.updated)}.  Checked players have been pulled.  Players sorted alphabetically within each team.`, PAD, H - 28);
    return cv;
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
    const cv = draw(opt);
    const name = `${opt.set}`.replace(/[^\w-]+/g, "_") + ".png";
    let dlg = document.getElementById("bd-dlg");
    if (!dlg) {
      dlg = document.createElement("div");
      dlg.id = "bd-dlg";
      dlg.innerHTML = `<style>
        #bd-dlg{position:fixed;inset:0;z-index:9999;background:rgba(5,8,15,.88);display:flex;flex-direction:column;align-items:center;padding:12px;gap:10px}
        #bd-dlg .bd-bar{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
        #bd-dlg button,#bd-dlg a{font:600 15px system-ui,sans-serif;padding:9px 16px;border-radius:8px;border:1px solid #3a4560;background:#1d2435;color:#eef2fa;text-decoration:none;cursor:pointer}
        #bd-dlg .bd-pri{background:#2563eb;border-color:#2563eb}
        #bd-dlg .bd-img{flex:1;overflow:auto;width:100%;display:flex;justify-content:center;align-items:flex-start}
        #bd-dlg img{max-width:100%;height:auto;box-shadow:0 6px 30px #000}
        #bd-dlg .bd-hint{color:#9aa6bd;font:13px system-ui,sans-serif}
      </style>
      <div class="bd-bar"><a class="bd-pri" id="bd-dl">⬇ 下載圖片</a><button id="bd-share" hidden>分享</button><button id="bd-close">關閉</button></div>
      <div class="bd-hint">手機可以長按圖片存到相簿</div>
      <div class="bd-img"><img id="bd-img" alt=""></div>`;
      document.body.appendChild(dlg);
      dlg.querySelector("#bd-close").onclick = () => dlg.remove();
      dlg.addEventListener("click", e => { if (e.target === dlg) dlg.remove(); });
    }
    cv.toBlob(blob => {
      const url = URL.createObjectURL(blob);
      dlg.querySelector("#bd-img").src = url;
      const a = dlg.querySelector("#bd-dl"); a.href = url; a.download = name;
      const file = new File([blob], name, { type: "image/png" });
      const sh = dlg.querySelector("#bd-share");
      sh.hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
      sh.onclick = () => navigator.share({ files: [file], title: opt.set }).catch(() => {});
    }, "image/png");
  }

  window.Breakdown = { open, draw, groupByTeam, lastCommit, stamp };
})();
