// Sunucu açıldığı anda bir kez oynayan kutlama. Ekranın üstünde çizilir, tıklamayı engellemez, bitince kalkar.
const LONG = 2600, REST = ['#ff6b8b', '#ffd24a', '#5ad1a4', '#6ab7ff', '#b98bff'];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const rand = (a, b) => a + Math.random() * (b - a);
let on = null;

const KINDS = {
  /** İki alt köşeden fırlar, süzülerek iner. */
  konfeti: (w, h, colors) => {
    const bits = Array.from({ length: 150 }, (_, i) => ({ x: i % 2 ? -10 : w + 10, y: h * 0.86, vx: (i % 2 ? 1 : -1) * rand(0.18, 0.95) * w, vy: -rand(0.75, 1.65) * h, s: rand(6, 11), c: colors[i % colors.length], a: rand(0, 6), v: rand(-9, 9), wait: rand(0, 0.25) }));
    return (g, t) => { for (const b of bits) { const s = t - b.wait; if (s < 0) continue; const drag = (1 - Math.exp(-2.4 * s)) / 2.4; g.save(); g.translate(b.x + b.vx * drag, b.y + b.vy * drag + 0.42 * h * s * s * 0.55); g.rotate(b.a + b.v * s); g.scale(1, Math.cos(b.a + s * 8)); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 3, b.s, b.s * 0.66); g.restore(); } };
  },
  havai: (w, h, colors) => {
    const shots = Array.from({ length: 6 }, (_, i) => ({ x: w * (0.14 + 0.145 * i + rand(-0.04, 0.04)), y: h * rand(0.16, 0.42), at: [0, 0.5, 0.2, 0.75, 0.35, 0.95][i], c: colors[i % colors.length], c2: colors[(i + 2) % colors.length], r: Math.min(w, h) * rand(0.16, 0.25), n: 34 }));
    return (g, t) => { for (const f of shots) {
      const up = (t - f.at) / 0.4, s = t - f.at - 0.4;
      if (up > 0 && up < 1) { const y = h - (h - f.y) * (1 - (1 - up) ** 2); g.globalAlpha = 0.8; g.strokeStyle = f.c; g.lineWidth = 2.5; g.beginPath(); g.moveTo(f.x, y); g.lineTo(f.x, y + 26 * (1 - up) + 6); g.stroke(); }
      if (s < 0 || s > 1.25) continue;
      const out = 1 - Math.exp(-4 * s);
      g.globalAlpha = Math.max(0, 1 - s / 1.25);
      for (let i = 0; i < f.n; i++) { const a = (i / f.n) * 6.283, r = f.r * out * (i % 2 ? 1 : 0.62), x = f.x + Math.cos(a) * r, y = f.y + Math.sin(a) * r + 60 * s * s, tail = r * 0.3 * (1 - s * 0.6); g.strokeStyle = i % 2 ? f.c : f.c2; g.lineWidth = 3.6 * (1 - s * 0.5); g.lineCap = 'round'; g.beginPath(); g.moveTo(x - Math.cos(a) * tail, y - Math.sin(a) * tail - 14 * s); g.lineTo(x, y); g.stroke(); }
    } g.globalAlpha = 1; };
  },
  /** Alttan yükselen sakin ışık. */
  isik: (w, h, [c]) => (g, t) => {
    const k = Math.sin(Math.min(1, t / (LONG / 1000)) * Math.PI), r = Math.hypot(w, h);
    const glow = g.createRadialGradient(w / 2, h, 0, w / 2, h, r * 0.75);
    glow.addColorStop(0, c); glow.addColorStop(1, 'transparent');
    g.fillStyle = glow;
    g.globalAlpha = 0.32 * k;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.17 * k;
    for (let i = 0; i < 9; i++) { const a = -Math.PI + ((i + 0.5) / 9) * Math.PI + Math.sin(t * 0.9 + i) * 0.09; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2 + Math.cos(a - 0.075) * r, h + Math.sin(a - 0.075) * r); g.lineTo(w / 2 + Math.cos(a + 0.075) * r, h + Math.sin(a + 0.075) * r); g.fill(); }
    g.globalAlpha = 1;
  },
};

export function celebrate(kind) {
  if (!KINDS[kind] || calm.matches || document.hidden) return;
  on?.remove();
  const cv = Object.assign(document.createElement('canvas'), { className: 'kutlama', width: innerWidth, height: innerHeight }), css = getComputedStyle(document.documentElement);
  cv.setAttribute('aria-hidden', 'true');
  document.body.append(cv);
  on = cv;
  const colors = [css.getPropertyValue('--vurgu').trim() || REST[0], ...REST], draw = KINDS[kind](cv.width, cv.height, colors), g = cv.getContext('2d'), start = performance.now();
  const tick = (now) => {
    const ms = Math.max(0, now - start);
    if (!cv.isConnected) return;
    if (ms > LONG) { cv.remove(); if (on === cv) on = null; return; }
    g.clearRect(0, 0, cv.width, cv.height);
    cv.style.opacity = String(Math.min(1, (LONG - ms) / 500));
    draw(g, ms / 1000);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  setTimeout(() => cv.remove(), LONG + 1500); // pencere bu arada gizlenirse ekranda takılı kalmasın
}
