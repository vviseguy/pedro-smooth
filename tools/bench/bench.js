/**
 * Deterministic run: ?mode=original|patched&renderer=…&ruffle=0.7.1&frames=N
 * Clock, randomness and input are scripted, so two runs show the same moments.
 * bench.hashes[i] fingerprints frame i; bench.ms[i] is the real time it took.
 */
const q = new URLSearchParams(location.search), arg = (k, d) => q.get(k) ?? d;
const GAME = "https://media.boyslife.org/flashgames/pedrokick/pedrofu.swf";
const realNow = performance.now.bind(performance), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let clock = 1000, seed = 12345, pending = [], ids = 0;
Object.defineProperty(window, "devicePixelRatio", { get: () => 1 });
performance.now = () => clock;
Date.now = () => 1.7e12 + clock;
{ // The emulator seeds its randomness from `new Date()`, so pin that too.
  const RealDate = Date;
  window.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(1.7e12 + clock); } };
  window.Date.now = () => 1.7e12 + clock;
}
crypto.getRandomValues = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < b.length; i++) { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; b[i] = seed >>> 16; } return a; };
window.requestAnimationFrame = (f) => { pending.push([++ids, f]); return ids; };
window.cancelAnimationFrame = (id) => { pending = pending.filter((x) => x[0] !== id); };
HTMLCanvasElement.prototype.setPointerCapture = () => {};
localStorage.clear();
if (arg("mode") === "silly") localStorage.setItem("pedroSmoothTooMuch", "on");

if (arg("mode", "original") === "original") window.fetch = window.__serve; // no extension

const bench = (window.bench = { hashes: [], ms: [], snaps: {}, state: "loading", error: null });
const keys = { X: 88, C: 67, LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, SPACE: 32 };
const names = { X: ["x", "KeyX"], C: ["c", "KeyC"], LEFT: ["ArrowLeft", "ArrowLeft"], RIGHT: ["ArrowRight", "ArrowRight"], UP: ["ArrowUp", "ArrowUp"], DOWN: ["ArrowDown", "ArrowDown"], SPACE: [" ", "Space"] };
function key(type, k) { const p = bench.player; p.dispatchEvent(new FocusEvent("focusin", { bubbles: true, composed: true })); p.dispatchEvent(new KeyboardEvent(type, { key: names[k][0], code: names[k][1], keyCode: keys[k], which: keys[k], bubbles: true, composed: true, cancelable: true })); }
/** Offsets are set by hand: synthetic events mis-scale them on high-DPI displays. */
function mouse(type, x, y, buttons) { const e = new PointerEvent(type, { bubbles: true, composed: true, pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, buttons }); Object.defineProperties(e, { offsetX: { value: x }, offsetY: { value: y } }); bench.canvas.dispatchEvent(e); }

/** Frame-numbered input: start the game, skip talk, then walk and fight. */
function input(f) {
  if (f === 170) mouse("pointermove", 160, 420, 0);
  if (f === 180) mouse("pointerdown", 160, 420, 1);
  if (f === 186) mouse("pointerup", 160, 420, 0);
  const g = f - 1060; // Pedro has landed and started talking
  if (g < 0) return;
  if (g < 120) { if (g % 40 === 0) key("keydown", "X"); if (g % 40 === 5) key("keyup", "X"); return; }
  if (g === 120) key("keydown", "RIGHT");
  if (g % 70 === 0) key("keydown", "UP"); if (g % 70 === 24) key("keyup", "UP");
  if (g % 50 === 10) key("keydown", "X"); if (g % 50 === 16) key("keyup", "X");
  if (g % 90 === 40) key("keydown", "C"); if (g % 90 === 62) key("keyup", "C");
}

const grab = document.createElement("canvas"); grab.width = 640; grab.height = 480;
const g2d = grab.getContext("2d", { willReadFrequently: true });
function fingerprint() {
  g2d.drawImage(bench.canvas, 0, 0);
  const d = new Uint32Array(g2d.getImageData(0, 0, 640, 480).data.buffer);
  let h = 2166136261;
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619);
  return h >>> 0;
}
bench.tick = (snap) => {
  const f = bench.hashes.length;
  input(f);
  clock += 1000 / 60;
  const run = pending; pending = [];
  const t = realNow();
  for (const [, cb] of run) cb(clock);
  bench.ms.push(realNow() - t);
  bench.hashes.push(fingerprint());
  if (snap || f % 150 === 0) { const c = document.createElement("canvas"); c.width = 320; c.height = 240; c.getContext("2d").drawImage(grab, 0, 0, 320, 240); bench.snaps[f] = c; }
};
bench.sheet = (from = 0) => { document.getElementById("sheet")?.remove(); const w = document.createElement("div"); w.id = "sheet"; w.style.cssText = "position:fixed;inset:0;background:#fff;display:flex;flex-wrap:wrap;gap:4px;align-content:start;font:12px sans-serif;overflow:auto"; for (const [f, c] of Object.entries(bench.snaps)) if (+f >= from) { const e = document.createElement("div"); e.append(f, document.createElement("br"), c); c.style.width = "230px"; w.append(e); } document.body.append(w); };
bench.stats = (a, b) => { const m = bench.ms.slice(a, b).sort((x, y) => x - y); return { mean: +(m.reduce((x, y) => x + y, 0) / m.length).toFixed(1), p95: +m[Math.floor(m.length * 0.95)].toFixed(1) }; };

(async () => {
  await new Promise((ok, no) => { const s = document.createElement("script"); s.src = `https://unpkg.com/@ruffle-rs/ruffle@${arg("ruffle", "0.7.1")}/ruffle.js`; s.onload = ok; s.onerror = no; document.head.append(s); });
  const pl = window.RufflePlayer.newest().createPlayer();
  pl.style.cssText = "display:block;width:640px;height:480px"; document.getElementById("box").append(pl);
  pl.config = { autoplay: "on", splashScreen: false, unmuteOverlay: "hidden", quality: arg("quality", "high"), base: ".", letterbox: "off", maxScale: 1, ...(arg("renderer") ? { preferredRenderer: arg("renderer") } : {}) };
  pl.load(GAME);
  while (!pl.metadata) await sleep(50);
  await sleep(1500);
  bench.player = pl; bench.canvas = pl.shadowRoot.querySelector("canvas"); pl.focus();
  bench.info = pl.debugPlayerInfo?.();
  bench.state = "running";
  const total = +arg("frames", 1500);
  while (bench.hashes.length < total) { const until = realNow() + 100; while (realNow() < until && bench.hashes.length < total) bench.tick(); await sleep(0); }
  bench.state = "done";
})().catch((e) => { bench.state = "error"; bench.error = String(e); });

/** Results survive page loads, so runs can be compared: bench.compare("a", "b"). */
bench.save = (name) => sessionStorage.setItem(name, JSON.stringify([bench.hashes, bench.ms.map((x) => +x.toFixed(1))]));
bench.compare = (a, b) => {
  const [[ha, ma], [hb, mb]] = [a, b].map((n) => JSON.parse(sessionStorage.getItem(n)));
  const n = Math.min(ha.length, hb.length), diff = [];
  for (let i = 0; i < n; i++) if (ha[i] !== hb[i]) diff.push(i);
  const mean = (m, x, y) => +(m.slice(x, y).reduce((s, v) => s + v, 0) / (y - x)).toFixed(1);
  const rows = [];
  for (let x = 200; x < n; x += 200) { const y = Math.min(x + 200, n); rows.push([`${x}-${y}`, mean(ma, x, y), mean(mb, x, y)]); }
  return { frames: n, distinct: new Set(ha.slice(0, n)).size, different: diff.length, first: diff[0] ?? null, msPerFrame: rows };
};
bench.wait = async (name, ms = 40000) => { const t = realNow(); while (!["done", "error"].includes(bench.state) && realNow() - t < ms) await sleep(200); bench.save(name); return [bench.state, bench.error, bench.hashes.length]; };
