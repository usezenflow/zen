// Currents: shared pieces for currents*.html. Icons, the animal marks, the animated current, and a phone builder.
"use strict";

// Task-kind hues per world: ink water mutes them toward indigo, night current lifts them toward light.
const KIND = {
  ink:   { lecture: "#2f6f5e", assignment: "#9a3b6e", plan: "#2f4fa8", clay: "#b0573a", exam: "#c0452a", prep: "#a6741c", night: "#5b45b8" },
  night: { lecture: "#35e0b0", assignment: "#ff5ac8", plan: "#4f8dff", clay: "#ff8a5c", exam: "#ff6a3d", prep: "#ffc14d", night: "#9b7bff" },
};
const INK = "#13213a", KOI = "#ff8a5c", NIGHT_INK = "#d6e4ff";
const REDUCE = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- icons: one 1.6 stroke set ----------
const P = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4L18 18M6 18l1.6-1.6M16.4 7.6L18 6"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
  image: '<rect x="4" y="5" width="16" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M5 17l4.5-4.5 3 3L15 13l4 4"/>',
  doc: '<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z"/><path d="M14 3.5V8h4M9.5 12.5h5M9.5 15.5h5"/>',
  type: '<path d="M6 7V5.5h12V7M12 5.5v13M9.5 18.5h5"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  back: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  chev: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  down: '<path d="M5.5 9.5L12 16l6.5-6.5"/>',
  sync: '<path d="M19 12a7 7 0 0 1-12.2 4.7M5 12a7 7 0 0 1 12.2-4.7"/><path d="M17.5 3.8v3.7h-3.7M6.5 20.2v-3.7h3.7"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  cal: '<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M8 3.5v4M16 3.5v4M4 10h16"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  trash: '<path d="M4.5 7h15M9.5 7V5h5v2M6.5 7l1 13h9l1-13"/>',
  up: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 15v4.5h14V15"/>',
  dl: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 15v4.5h14V15"/>',
  shield: '<path d="M12 3.5l7 2.7v5.3c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6.2z"/>',
  info: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8v.01"/>',
  alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.01"/>',
  book: '<path d="M5 5.5A2 2 0 0 1 7 3.5h12v14H7a2 2 0 0 0-2 2z"/><path d="M5 19.5a2 2 0 0 0 2 2h12"/>',
  school: '<path d="M3 9l9-4.5L21 9l-9 4.5z"/><path d="M7 11v5c3 2 7 2 10 0v-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  sys: '<rect x="3.5" y="5" width="17" height="11.5" rx="2"/><path d="M9 20h6M12 16.5V20"/>',
  scale: '<path d="M12 4v16M7 20h10M5 8h14"/><path d="M5 8l-2.5 6a3 3 0 0 0 5 0zM19 8l-2.5 6a3 3 0 0 0 5 0z"/>',
  rule: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  note: '<path d="M5 4.5h14v15H5z"/><path d="M8.5 9h7M8.5 12.5h7M8.5 16h4"/>',
  more: '<circle cx="6" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18" cy="12" r="1.2" fill="currentColor"/>',
  wallet: '<rect x="3.5" y="6" width="17" height="13" rx="2.5"/><path d="M16 12.5h4.5M3.5 9.5h17"/>',
  chart: '<path d="M5 19.5V11M10 19.5V6M15 19.5v-6M20 19.5V9"/>',
  undo: '<path d="M8 8.5H15a4.5 4.5 0 0 1 0 9H9"/><path d="M11 5L7.5 8.5 11 12"/>',
  arrowL: '<path d="M19 12H5M11 6l-6 6 6 6"/>', arrowR: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  edit: '<path d="M5 19l1-4 10-10 3 3-10 10z"/>',
};
const icon = (n, s = 22, w = 1.6) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

// ---------- the animal marks ----------
// Each is drawn in a 100 box. `dark` swaps ink for night light and adds a soft glow; the koi orange is the one warm thing.
function arc(cx, cy, r, a0, a1) {
  const p = (a) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
}
function rng(seed) { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); }
const MARKS = {
  swallow: {
    name: "Swallow", animal: "bird",
    why: "Two wings and a koi body make a tick: a bird taking off is a task done. The mark is the gesture you swipe a hundred times a week.",
    draw: (c, k, g) => `<g class="flap" ${g}><path d="M12 38 C 24 36, 34 46, 42 62" stroke="${c}" stroke-width="7" stroke-linecap="round" fill="none"/><path d="M42 62 C 52 40, 68 26, 89 19" stroke="${c}" stroke-width="7" stroke-linecap="round" fill="none"/></g><circle cx="42" cy="61" r="7" fill="${k}"/>`,
  },
  serpent: {
    name: "Z serpent", animal: "snake",
    why: "The z of zen is one unbroken body with a koi-orange head. It reads as the letter first and the animal second, and nobody else can own it.",
    draw: (c, k, g) => `<path class="draw" d="M26 30 C 46 25, 68 25, 73 31 C 79 39, 31 59, 27 68 C 24 76, 52 77, 80 71" stroke="${c}" stroke-width="7.5" stroke-linecap="round" fill="none" ${g}/><circle cx="24" cy="30.5" r="7.5" fill="${k}"/>`,
  },
  wake: {
    name: "Wake", animal: "fish",
    why: "The koi is a single dot; you only know it swims from the ripples it drags behind. Calm, and the ripples animate as the listening state.",
    draw: (c, k, g) => `<g ${g}><path class="wv" d="M14 40 q 7 -6 14 0 t 14 0 t 14 0" stroke="${c}" stroke-width="5" stroke-linecap="round" fill="none"/><path class="wv" d="M24 56 q 7 -6 14 0 t 14 0" stroke="${c}" stroke-width="3.6" stroke-linecap="round" fill="none" opacity=".7"/><path class="wv" d="M34 70 q 6 -5 12 0" stroke="${c}" stroke-width="2.6" stroke-linecap="round" fill="none" opacity=".45"/></g><circle cx="74" cy="40" r="9" fill="${k}"/>`,
  },
  surface: {
    name: "Surfacing", animal: "fish",
    why: "A koi's back breaking the waterline. The orange arc is the whole fish; the gap in the line is the pond. Bold at 16px.",
    draw: (c, k, g) => `<path d="M12 64 H 30 M70 64 H 88" stroke="${c}" stroke-width="4" stroke-linecap="round" ${g}/><path class="rise" d="M28 70 C 34 34, 66 34, 72 70" stroke="${k}" stroke-width="10" stroke-linecap="round" fill="none"/>`,
  },
  flock: {
    name: "Murmuration", animal: "bird",
    why: "Forty specks become one bird, the same particles as the night current. Many small tasks, one shape. Best at large sizes; the icon keeps only the core.",
    draw: (c, k, g) => {
      const r = rng(4); let s = "";
      for (let i = 0; i < 46; i++) { // a gull's V: the short wing to the left, the long one sweeping up, thicker near the body
        const u = r(), left = u < .34, t = left ? u / .34 : (u - .34) / .66;
        const x = left ? 12 + t * 26 : 38 + t * 52, y = left ? 40 + t * 20 : 60 - t * 38;
        const j = 3 + 6 * (left ? 1 - t : t);
        s += `<circle class="p" cx="${(x + (r() - .5) * j).toFixed(1)}" cy="${(y + (r() - .5) * j).toFixed(1)}" r="${(1.2 + r() * 2.4 * (left ? .6 + t * .4 : 1 - t * .5)).toFixed(1)}" fill="${c}" style="--dx:${((r() - .5) * 5).toFixed(1)}px;--dy:${((r() - .5) * 5).toFixed(1)}px;animation-delay:${(-r() * 4).toFixed(2)}s"/>`;
      }
      return `<g ${g}>${s}</g><circle cx="38" cy="60" r="5.5" fill="${k}"/>`;
    },
  },
  coil: {
    name: "Coil", animal: "snake",
    why: "A snake at rest, coiled into the day's clock; the head is the koi dot at now. Stillness with energy stored in it.",
    draw: (c, k, g) => {
      let d = "";
      for (let i = 0; i <= 120; i++) { const a = (i / 120) * Math.PI * 4.2, r = 6 + (i / 120) * 32; d += `${i ? "L" : "M"}${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)} `; }
      const a = Math.PI * 4.2, hx = 50 + 38 * Math.cos(a), hy = 50 + 38 * Math.sin(a);
      return `<g class="turn"><path d="${d}" stroke="${c}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none" ${g}/><circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="7" fill="${k}"/></g>`;
    },
  },
};
// The logo is the Z serpent. The other five animals are app states, each animating only while that state lasts.
const STATES = {
  coil: { state: "Loading", vi: "Đang lấy lịch thi…", where: "Syncing the school, opening a large PDF. The coil turns slowly; it never spins fast." },
  wake: { state: "Thinking", vi: "zen đang xếp…", where: "After you let go of the mic, before the card lands. The ripples trail the koi." },
  swallow: { state: "All done", vi: "Xong hết rồi. Nghỉ thôi.", where: "The day's last task ticked off, and the done toast. The wings lift once." },
  surface: { state: "Empty", vi: "Nói việc đầu tiên của bạn", where: "First launch and a day with nothing planned. The koi rises and sinks, breathing." },
  flock: { state: "Offline or failed", vi: "Chưa nghe rõ. Thử lại nhé?", where: "No network, a failed read, a campus error. The specks drift apart from the bird." },
};
let markId = 0;
function mark(kind, { size = 64, dark = false, mono = false, color, anim = false } = {}) {
  const id = `m${markId++}`, c = color || (dark ? NIGHT_INK : INK), k = mono ? c : KOI;
  const g = dark ? `filter="url(#${id})"` : "";
  const defs = dark ? `<defs><filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><feGaussianBlur stdDeviation="1.8" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>` : "";
  return `<svg class="mk${anim ? " anim" : ""}" width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="zen">${defs}${MARKS[kind].draw(c, k, g)}</svg>`;
}

// ---------- the current ----------
// A seeded set of lines along one slow river. Each frame shifts the phases a little: ink marbles, light drifts downstream.
function gauss(r) { return (r() + r() + r() + r() - 2) / 2; }
const ARTS = [];
function art(cv, world, kind, seed, mode) {
  const w = cv.clientWidth, h = cv.clientHeight, dpr = 2;
  if (!w || !h) return;
  cv.width = w * dpr; cv.height = h * dpr;
  const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const r = rng(seed), hue = KIND[world][kind] || KIND[world].plan;
  const cfg = {
    now: { mid: .72, amp: .16, lines: 120, spread: .15, lit: .75, drop: true, scrim: true },
    tile: { mid: .72, amp: .2, lines: 50, spread: .22, lit: .75, scrim: true },
    wave: { mid: .5, amp: .18, lines: 170, spread: .16, lit: .5, voice: true },
    wall: { mid: .5, amp: .22, lines: 170, spread: .22, lit: .5, drop: true },
    band: { mid: .5, amp: .25, lines: 80, spread: .26, lit: .6 },
    toast: { mid: .55, amp: .22, lines: 60, spread: .28, lit: .8 },
    head: { mid: .78, amp: .14, lines: 110, spread: .16, lit: .7, scrim: true },
    stat: { mid: .84, amp: .1, lines: 90, spread: .14, lit: .7, scrim: "side" }, // a number card: the current keeps to the right, the number sits on a clean left
  }[mode] || { mid: .5, amp: .2, lines: 100, spread: .2, lit: .6 };
  const spread = h * cfg.spread;
  const lines = [];
  for (let i = 0; i < cfg.lines; i++) {
    const o = gauss(r) * spread, core = Math.exp(-(o * o) / (2 * (spread * .45) ** 2));
    const L = { o, ph: r() * 6.28, wob: 2 + r() * 8, fr: .01 + r() * .03, core, inkLine: r() < .12, a: .05 + .22 * core * r(), lw: .5 + 1.4 * core * r(), dots: [] };
    if (world === "night") {
      const n = Math.floor((5 + 26 * core) * cfg.lit);
      for (let j = 0; j < n; j++) L.dots.push({ u: r(), sp: .015 + r() * .03, rad: .4 + r() * 1.4 * (.4 + core), a: (.2 + .5 * r() * core) * cfg.lit, white: r() < .06 });
    }
    lines.push(L);
  }
  const st = { cv, c, w, h, world, hue, seed, cfg, lines, vis: false };
  ARTS.push(st);
  paint(st, 0);
  return st;
}
function paint(st, t) {
  const { c, w, h, world, hue, seed, cfg, lines } = st;
  c.globalCompositeOperation = "source-over"; c.globalAlpha = 1; c.clearRect(0, 0, w, h);
  const amp = cfg.amp * (cfg.voice ? 1 + .35 * Math.sin(t * 2.1) * Math.sin(t * .7) : 1);
  const base = (x) => h * (cfg.mid + amp * Math.sin((x / w) * Math.PI * 1.15 + seed + t * .12) + .08 * Math.sin((x / w) * Math.PI * 3.1 + seed * 2 - t * .2));
  const yAt = (L, x) => base(x) + L.o * (1 + .5 * Math.sin(x * .012 + L.ph + t * .25)) + L.wob * Math.sin(x * L.fr + L.ph + t * .6);
  if (world === "night") c.globalCompositeOperation = "lighter";
  for (const L of lines) {
    c.beginPath();
    for (let x = -12; x <= w + 12; x += 4) { const y = yAt(L, x); x < -11 ? c.moveTo(x, y) : c.lineTo(x, y); }
    if (world === "ink") { c.strokeStyle = L.inkLine ? INK : hue; c.globalAlpha = L.a; c.lineWidth = L.lw; c.stroke(); continue; }
    c.strokeStyle = hue; c.globalAlpha = .04 + .07 * L.core; c.lineWidth = .6; c.stroke();
    for (const d of L.dots) {
      const x = (((d.u + t * d.sp) % 1.2) - .1) * w, y = yAt(L, x);
      c.fillStyle = d.white ? "#dff0ff" : hue;
      c.globalAlpha = d.a * .14; c.beginPath(); c.arc(x, y, d.rad * 3.2, 0, 6.28); c.fill();
      c.globalAlpha = d.a; c.beginPath(); c.arc(x, y, d.rad, 0, 6.28); c.fill();
    }
  }
  c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
  if (cfg.drop) {
    const x = w * .8, y = base(x);
    if (world === "ink") {
      c.fillStyle = INK; c.beginPath(); c.ellipse(x, y, 8, 6.5, -.3, 0, 6.28); c.fill();
      c.strokeStyle = INK; c.globalAlpha = .22; c.lineWidth = 1; c.beginPath(); c.ellipse(x, y, 14 + 3 * Math.sin(t * 1.3), 11 + 2 * Math.sin(t * 1.3), -.3, 0, 6.28); c.stroke();
    } else {
      c.fillStyle = KOI; c.globalAlpha = .25; c.beginPath(); c.arc(x, y, 12, 0, 6.28); c.fill();
      c.globalAlpha = 1; c.beginPath(); c.arc(x, y, 4.2, 0, 6.28); c.fill();
      c.strokeStyle = "#9fc2ff"; c.globalAlpha = .45; c.lineWidth = 1.1; c.beginPath(); c.arc(x, y, 13 + 2 * Math.sin(t * 1.3), 0, 6.28); c.stroke();
    }
    c.globalAlpha = 1;
  }
  if (cfg.scrim === "side") {
    const bg = world === "ink" ? "248,247,243" : "7,12,21", g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, `rgba(${bg},1)`); g.addColorStop(.58, `rgba(${bg},.96)`); g.addColorStop(.85, `rgba(${bg},0)`);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  } else if (cfg.scrim) { // keep the text readable: the surface washes back over the top and the foot
    const bg = world === "ink" ? "248,247,243" : "7,12,21";
    const g = c.createLinearGradient(0, 0, w * .9, h * .7);
    g.addColorStop(0, `rgba(${bg},.97)`); g.addColorStop(.55, `rgba(${bg},.8)`); g.addColorStop(1, `rgba(${bg},0)`);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const f = c.createLinearGradient(0, h, 0, h * .55);
    f.addColorStop(0, `rgba(${bg},.88)`); f.addColorStop(1, `rgba(${bg},0)`);
    c.fillStyle = f; c.fillRect(0, h * .55, w, h * .45);
  }
}
// One loop for every visible canvas, ~30 fps; Reduce Motion draws each once and stops.
const seen = new IntersectionObserver((es) => es.forEach((e) => { const s = ARTS.find((a) => a.cv === e.target); if (s) s.vis = e.isIntersecting; }));
let last = 0;
function loop(ts) {
  if (ts - last > 33) { last = ts; const t = ts / 1000; for (const s of ARTS) if (s.vis && s.cv.isConnected) paint(s, t); }
  requestAnimationFrame(loop);
}
if (!REDUCE) requestAnimationFrame(loop);

// ---------- building phones ----------
// html: the screen's inner markup. Attributes hydrate: data-i (icon), data-mark (mark kind), data-art (canvas), svg.trail (day path).
function phone(world, html, label) {
  const wrap = document.createElement("div"); wrap.className = "ph";
  wrap.innerHTML = `<div class="phone ${world}"><div class="scr">${html}</div></div>${label ? `<div class="label">${label}</div>` : ""}`;
  return wrap;
}
function hydrate(root) {
  root.querySelectorAll(".phone").forEach((p) => {
    const world = p.classList.contains("night") ? "night" : "ink";
    for (const [k, v] of Object.entries(KIND[world])) p.style.setProperty(`--k-${k}`, v);
    p.querySelectorAll("[data-i]").forEach((e) => { if (!e.dataset.done) { e.insertAdjacentHTML("afterbegin", icon(e.dataset.i, +(e.dataset.s || 22), +(e.dataset.w || 1.6))); e.dataset.done = 1; } });
    p.querySelectorAll("[data-mark]").forEach((e) => (e.innerHTML = mark(e.dataset.mark, { size: +(e.dataset.s || 18), dark: world === "night", color: e.dataset.c === "current" ? "currentColor" : undefined })));
  });
  requestAnimationFrame(() => {
    root.querySelectorAll(".phone").forEach((p) => {
      const world = p.classList.contains("night") ? "night" : "ink";
      p.querySelectorAll("canvas[data-art]").forEach((cv) => { const s = art(cv, world, cv.dataset.kind, +cv.dataset.seed, cv.dataset.art); if (s) seen.observe(cv); });
      p.querySelectorAll("svg.trail").forEach((s) => {
        const items = [...s.parentElement.querySelectorAll(".it")]; if (!items.length) return;
        let d = "", y = 0;
        items.forEach((e, i) => { const cy = y + e.offsetHeight / 2; d += i ? ` C ${i % 2 ? 4 : 18} ${cy - 30}, ${i % 2 ? 18 : 4} ${cy - 22}, 11 ${cy}` : `M11 ${cy}`; y += e.offsetHeight; });
        s.setAttribute("height", y); s.setAttribute("width", 22);
        const col = world === "ink" ? "rgba(19,33,58,.28)" : "rgba(79,141,255,.55)";
        s.innerHTML = `<path d="${d}" stroke="${col}" stroke-width="1.4" fill="none" ${world === "night" ? 'style="filter:drop-shadow(0 0 4px #4f8dff)"' : ""}/>`;
      });
    });
  });
}
// A gallery page: screens = [{ html, label }], rendered in the chosen world with a switch at the top.
function gallery(el, screens) {
  const key = "zen-currents-world";
  let world = new URLSearchParams(location.search).get("w") || localStorage.getItem(key) || "ink"; // ?w=night opens a world directly
  const sw = document.querySelector(".switch");
  const render = () => {
    ARTS.length = 0; el.innerHTML = "";
    document.body.classList.toggle("dark-wall", world === "night");
    sw?.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.w === world));
    for (const s of screens) el.append(phone(world, s.html, s.label));
    hydrate(el);
  };
  sw?.querySelectorAll("button").forEach((b) => (b.onclick = () => { world = b.dataset.w; localStorage.setItem(key, world); render(); }));
  document.fonts.ready.then(render);
}
const SB = `<div class="sb"><span>9:41</span><i></i></div>`;
