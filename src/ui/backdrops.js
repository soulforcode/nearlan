// Kendi arayüzünün arka planı: hazır resimler (hepsi burada çizilir), kişinin kendi resmi ve üstünde yavaşça hareket edenler.
import { isOwn, isPicKey } from '../core/look.js';

const W = 960, H = 600;
const dice = (seed) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
function hills(y, a, b, fill, p) {
  let d = `M0 ${H}`;
  for (let x = 0; x <= W; x += 12) d += `L${x} ${(y + Math.sin(x / a + p) * b + Math.sin(x / (a * 0.37) + p * 2) * b * 0.3).toFixed(1)}`;
  return `<path d="${d}V${H}z" fill="${fill}"/>`;
}
function stars(n, to, seed) {
  const r = dice(seed);
  return many(n, () => { const b = r(); return `<circle cx="${(r() * W).toFixed(1)}" cy="${(r() * to).toFixed(1)}" r="${(b * b * 1.7 + 0.4).toFixed(2)}" fill="#fff" opacity="${(0.25 + r() * 0.6).toFixed(2)}"/>`; });
}
const DRAW = {
  gece: () => `<defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#1a1236"/><stop offset=".7" stop-color="#5a3a8c"/><stop offset="1" stop-color="#b0609a"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#a)"/>${stars(150, 380, 11)}<path d="M790 70a50 50 0 1 1-55 70 45 45 0 0 0 55-70z" fill="#ffe6b8"/>${hills(470, 120, 26, '#2c1d52', 1)}${hills(520, 80, 16, '#1a1236', 3)}`,
  ada: () => `<rect width="${W}" height="${H}" fill="#8fd3e8"/><circle cx="800" cy="110" r="54" fill="#fff3b8"/><rect y="330" width="${W}" height="270" fill="#2a8fb5"/><path d="M0 376q80-18 160 0t160 0 160 0 160 0 160 0 160 0v18H0z" fill="#48a9ca"/><g transform="translate(120 5) scale(1.24)"><path d="M120 330q180-130 400 0z" fill="#f1dca4"/><path d="M300 262q-6-90 26-140l10 4q-26 60-18 138z" fill="#8a5a34"/><path d="M332 124q-70-34-104 22 50-24 104-14zM332 124q70-40 112 14-56-18-112-6zM332 124q-60 10-62 76 22-48 64-68zM332 124q58 18 54 82-14-50-58-74zM332 124q10-58 74-54-46 16-70 58z" fill="#2f8f4f"/></g>`,
  cilek: () => `<rect width="${W}" height="${H}" fill="#ffd9e2"/>${many(66, (i) => `<g transform="translate(${(i % 11) * 92 + (Math.floor(i / 11) % 2) * 46} ${Math.floor(i / 11) * 104 + 36}) rotate(${((i * 37) % 50) - 25})"><path d="M0 26C-24 8-18-14 0-12 18-14 24 8 0 26z" fill="#f2738c"/><path d="M-10-12L0-7 10-12 4-19h-8z" fill="#6fae6a"/></g>`)}`,
  orman: () => `<defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#2c5a50"/><stop offset=".75" stop-color="#7fa98a"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#a)"/>${hills(270, 150, 30, '#5b8a70', 1)}${many(17, (i) => `<path d="M${i * 62 - 20} ${430 + (i % 3) * 18}l42-170 42 170z" fill="#2f6350"/>`)}<rect y="440" width="${W}" height="160" fill="#2f6350"/>${many(12, (i) => `<path d="M${i * 92 - 40} 640l62-240 62 240z" fill="#173a30"/>`)}`,
  taksi: () => `<rect width="${W}" height="${H}" fill="#17181a"/>${many(32, (i) => `<rect x="${i * 30}" y="${i % 2 ? 0 : 24}" width="30" height="24" fill="#f7c600"/><rect x="${i * 30}" y="${i % 2 ? 576 : 552}" width="30" height="24" fill="#f7c600"/>`)}`,
  dag: () => `<defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#43346f"/><stop offset=".45" stop-color="#a85a78"/><stop offset=".75" stop-color="#d98a62"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#a)"/><circle cx="680" cy="250" r="58" fill="#e8a56c"/><g transform="scale(1.34 1.25)"><path d="M0 400L190 150l110 130 90-90 330 260v80H0z" fill="#5d4a78"/><path d="M190 150l-46 60 34-8 20 16 22-14 22 10z" fill="#d9b7b8"/><path d="M0 480V390l170-90 180 100 170-80 200 100v60z" fill="#2f2750"/></g>`,
};
const made = new Map();
/** Hazır resmin adresi (data:); düz renkte null. */
export function backUrl(bg) {
  if (!DRAW[bg]) return null;
  if (!made.has(bg)) made.set(bg, `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice">${DRAW[bg]()}</svg>`)}`);
  return made.get(bg);
}

// ---- kişinin kendi resmi ----
const pics = new Map(); // özet → data: adresi, 'bekle' ya da başarısız olduğu an
export const toUrl = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
export function picUrl(key, done) {
  if (!isPicKey(key)) return null;
  const now = pics.get(key);
  if (typeof now === 'string') return now === 'bekle' ? null : now;
  if (now && Date.now() - now < 8000) return null;
  pics.set(key, 'bekle');
  if (pics.size > 24) pics.delete(pics.keys().next().value);
  window.nearlan.yap('arayuzResim', key).then((r) => { if (!r.value) throw new Error('YOK'); return toUrl(new Blob([r.value], { type: 'image/jpeg' })); }).then((u) => pics.set(key, u), () => pics.set(key, Date.now())).then(done);
  return null;
}
export const keepPic = (key, url) => pics.set(key, url);

// ---- kişinin kendi videosu ----
const clips = new Map(); // özet → blob: adresi, 'bekle' ya da başarısız olduğu an
export function keepClip(key, blob) {
  if (typeof clips.get(key) === 'string' && clips.get(key) !== 'bekle') return clips.get(key);
  // Ekranda duran bırakılmaz; ötekilerin belleği geri verilir.
  if (clips.size > 5) for (const [k, u] of clips) if (typeof u === 'string' && u !== 'bekle' && ![...document.querySelectorAll('video')].some((v) => v.src === u)) { URL.revokeObjectURL(u); clips.delete(k); break; }
  const url = URL.createObjectURL(blob);
  clips.set(key, url);
  return url;
}
export function clipUrl(key, done) {
  if (!isPicKey(key)) return null;
  const now = clips.get(key);
  if (typeof now === 'string') return now === 'bekle' ? null : now;
  if (now && Date.now() - now < 8000) return null;
  clips.set(key, 'bekle');
  window.nearlan.yap('arayuzResim', key).then((r) => { if (!r.value) throw new Error('YOK'); clips.delete(key); keepClip(key, new Blob([r.value], { type: 'video/webm' })); }).catch(() => clips.set(key, Date.now())).then(done);
  return null;
}
const playing = new Map(); // video → oynasın mı
/** Oyuna ya da başka pencereye geçilince video durur, kaldığı karede bekler. */
function run() {
  const on = !document.hidden && document.hasFocus() && !calm.matches;
  for (const [v, want] of playing) { if (!v.isConnected) { v.pause(); playing.delete(v); } else if (on && want) v.play().catch(() => {}); else v.pause(); }
}
function film(src) {
  const v = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, preload: 'auto', disablePictureInPicture: true });
  // Başkasından gelen dev bir görüntü ekranı yormasın.
  v.onloadedmetadata = () => { if (Math.max(v.videoWidth, v.videoHeight) > 2560) { v.removeAttribute('src'); v.load(); } };
  v.src = src;
  return v;
}

// ---- hareket ----
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const MOVE = {
  yildiz: { n: 46, make: (r) => ({ x: r(), y: r() * 0.7, s: 0.6 + r() * 1.5, p: r() * 6.3, v: 0.5 + r() }), draw: (g, o, t, w, h, c) => { g.globalAlpha = 0.25 + 0.6 * (0.5 + 0.5 * Math.sin(t * o.v + o.p)); g.fillStyle = c; g.beginPath(); g.arc(o.x * w, o.y * h, o.s, 0, 7); g.fill(); } },
  kar: { n: 70, make: (r) => ({ x: r(), y: r(), s: 1 + r() * 2.6, p: r() * 6.3, v: 0.03 + r() * 0.04 }), draw: (g, o, t, w, h, c) => { g.globalAlpha = 0.75; g.fillStyle = c; g.beginPath(); g.arc(o.x * w + Math.sin(t * 0.7 + o.p) * 16, ((o.y + t * o.v) % 1.05) * h, o.s, 0, 7); g.fill(); } },
  yagmur: { n: 70, make: (r) => ({ x: r() * 1.1, y: r(), s: 12 + r() * 14, p: 0, v: 0.7 + r() * 0.5 }), draw: (g, o, t, w, h, c) => { const y = ((o.y + t * o.v) % 1.1) * h, x = o.x * w - y * 0.12; g.globalAlpha = 0.35; g.strokeStyle = c; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x - o.s * 0.12, y + o.s); g.stroke(); } },
  yaprak: { n: 22, make: (r) => ({ x: r(), y: r(), s: 5 + r() * 5, p: r() * 6.3, v: 0.035 + r() * 0.03 }), draw: (g, o, t, w, h, c) => { g.save(); g.globalAlpha = 0.7; g.fillStyle = c; g.translate(o.x * w + Math.sin(t * 0.6 + o.p) * 40, ((o.y + t * o.v) % 1.1) * h - 10); g.rotate(Math.sin(t + o.p) * 1.2 + o.p); g.beginPath(); g.ellipse(0, 0, o.s, o.s * 0.45, 0, 0, 7); g.fill(); g.restore(); } },
};
const running = new Set();
let loop = 0, last = 0;
function paint(e, t) {
  const { cv, move, dots } = e, w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const g = cv.getContext('2d'), c = getComputedStyle(cv).color;
  g.clearRect(0, 0, w, h);
  for (const o of dots) MOVE[move].draw(g, o, t, w, h, c);
}
/** Oyuna ya da başka pencereye geçilince durur; bilgisayarı boşuna yormaz. */
function frame(now) {
  loop = 0;
  for (const e of running) if (!e.cv.isConnected) running.delete(e);
  if (!running.size || document.hidden || !document.hasFocus() || calm.matches) return;
  if (now - last > 38) { last = now; for (const e of running) paint(e, now / 1000); }
  loop = requestAnimationFrame(frame);
}
calm.addEventListener('change', run);
for (const e of ['focus', 'blur']) addEventListener(e, run);
document.addEventListener('visibilitychange', run);
const wake = () => { if (!loop && running.size) loop = requestAnimationFrame(frame); };
for (const e of ['focus', 'visibilitychange', 'resize']) addEventListener(e, wake);

/** Arka plan kutularını doldurur: [kutu, arayüz, hareket etsin mi, küçük resim, video oynasın mı]. Değişmeyen kutuya dokunulmaz. */
export function fillBacks(list, done) {
  for (const [el, look, moving, thumb, play] of list) {
    const clip = look?.bg === 'video' && !thumb, url = look && (isOwn(look.bg) ? (thumb ? `data:image/jpeg;base64,${thumb}` : clip ? clipUrl(look.pic, done) : picUrl(look.pic, done)) : backUrl(look.bg)), sig = look ? `${look.bg}|${look.pic}|${Boolean(url)}` : '', move = look && moving && look.bg !== null ? look.move : 'yok';
    if (el._for !== sig) {
      el._for = sig;
      const img = url && (clip ? film(url) : Object.assign(document.createElement('img'), { src: url, alt: '', draggable: false })), veil = document.createElement('i');
      const old = el.querySelector('canvas');
      el.replaceChildren(...[img, old, veil].filter(Boolean));
    }
    const v = el.querySelector('video');
    if (v) playing.set(v, Boolean(play));
    if ((el._move ?? 'yok') !== move) {
      el._move = move;
      el.querySelector('canvas')?.remove();
      for (const e of running) if (e.el === el) running.delete(e);
      if (MOVE[move]) {
        const cv = document.createElement('canvas'), r = dice(97), e = { el, cv, move, dots: Array.from({ length: MOVE[move].n }, () => MOVE[move].make(r)) };
        cv.className = move;
        el.append(cv);
        running.add(e);
        paint(e, 1);
        wake();
      }
    }
  }
  run();
}
