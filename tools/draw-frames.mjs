// Profil çerçevelerini çizer: src/ui/frames/<ad>-<kare|daire>.svg. Çizimler değişirse yeniden çalıştırılır.
import fs from 'node:fs/promises';
import path from 'node:path';

const OUT = path.join(import.meta.dirname, '../src/ui/frames'), IN = 37.5; // resmin yarım kenarı; çerçeve onun dışındaki 12,5 birimlik şerittir
const f = (n) => String(Math.round(n * 10) / 10), dice = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

/** Resmin çevresinde eşit aralıklı n nokta ve dışarı bakan yönleri; off: resimden uzaklık. */
function around(shape, n, off = 0, turn = 0) {
  const r = shape === 'daire' ? IN : 8, side = 2 * (IN - r), arc = (Math.PI * (r + off)) / 2, total = 4 * (side + arc);
  return Array.from({ length: n }, (_, i) => {
    let d = ((((i + turn) / n) % 1) + 1) % 1 * total;
    const q = Math.floor(d / (side + arc)), a0 = (q * Math.PI) / 2;
    d -= q * (side + arc);
    // Üst kenar, sonra sağ üst köşe; öbür çeyrekler döndürülür.
    const [x, y, nx, ny] = d < side ? [-side / 2 + d, -(IN + off), 0, -1] : (() => { const a = (d - side) / (r + off); return [side / 2 + Math.sin(a) * (r + off), -side / 2 - Math.cos(a) * (r + off), Math.sin(a), -Math.cos(a)]; })();
    const c = Math.cos(a0), s = Math.sin(a0);
    return { x: 50 + x * c - y * s, y: 50 + x * s + y * c, nx: nx * c - ny * s, ny: nx * s + ny * c };
  });
}
const band = (shape, from, to, fill) => { const m = (from + to) / 2, w = to - from, h = IN + m, r = shape === 'daire' ? h : 8 + m; return `<rect x="${f(50 - h)}" y="${f(50 - h)}" width="${f(2 * h)}" height="${f(2 * h)}" rx="${f(r)}" fill="none" stroke="${fill}" stroke-width="${f(w)}"/>`; };
const tongue = (p, w, len, lean) => { const tx = -p.ny, ty = p.nx, at = (a, b) => `${f(p.x + tx * a + p.nx * b)} ${f(p.y + ty * a + p.ny * b)}`; return `M${at(-w / 2, 0)}Q${at(-w / 2, len * 0.5)} ${at(lean, len)}Q${at(w / 2, len * 0.55)} ${at(w / 2, 0)}z`; };
const star = (x, y, r) => `M${f(x)} ${f(y - r)}Q${f(x)} ${f(y)} ${f(x + r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y + r)}Q${f(x)} ${f(y)} ${f(x - r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y - r)}z`;

const DRAW = {
  alev: { frames: 3, draw: (shape, k) => {
    const r = dice(31 + k * 7), one = (n, w, lo, hi, turn) => around(shape, n, 0.5, turn).map((p) => tongue(p, w, lo + r() * (hi - lo), (r() - 0.5) * 5)).join('');
    return `${band(shape, -0.5, 4, '#d8321c')}<path fill="#d8321c" d="${one(24, 14, 7, 12, 0)}"/><path fill="#ff8a1f" d="${one(24, 9, 4.5, 8.5, 0.5)}"/><path fill="#ffd54a" d="${one(24, 6, 2.5, 5, 0)}"/>`;
  } },
  yildiz: { frames: 3, draw: (shape, k) => {
    const r = dice(77), pts = around(shape, 14, 6);
    return `${band(shape, -0.5, 12.5, '#232a63')}${band(shape, 10.5, 12.5, '#4350a0')}<path fill="#ffe9a3" d="${pts.map((p, i) => star(p.x + (r() - 0.5) * 3, p.y + (r() - 0.5) * 3, [7.4, 3.4, 5.2][(i + k) % 3])).join('')}"/>`;
  } },
  buz: { frames: 1, draw: (shape) => {
    const r = dice(19), base = around(shape, 26, 0), tip = base.map((p, i) => { const l = i % 2 ? 6 + r() * 2 : 10.5 + r() * 2; return { ...p, l }; });
    const half = (p, s) => { const tx = -p.ny * s, ty = p.nx * s; return `M${f(p.x)} ${f(p.y)}L${f(p.x + p.nx * p.l)} ${f(p.y + p.ny * p.l)}L${f(p.x + tx * 5.4 + p.nx * p.l * 0.35)} ${f(p.y + ty * 5.4 + p.ny * p.l * 0.35)}L${f(p.x + tx * 5)} ${f(p.y + ty * 5)}z`; };
    return `${band(shape, -0.5, 3.6, '#4aa3dc')}<path fill="#c9f0ff" d="${tip.map((p) => half(p, -1)).join('')}"/><path fill="#7cc8f0" d="${tip.map((p) => half(p, 1)).join('')}"/>`;
  } },
  cicek: { frames: 1, draw: (shape) => {
    const leaves = around(shape, 24, 2).map((p) => tongue(p, 7, 7, 2.5)).join(''), pts = around(shape, 12, 6, 0.5), colors = ['#ff8fb3', '#ffffff', '#ffc23d'];
    const bloom = (p, c, r) => Array.from({ length: 5 }, (_, i) => { const a = (i * 2 * Math.PI) / 5 + p.x; return `<circle cx="${f(p.x + Math.cos(a) * r * 0.62)}" cy="${f(p.y + Math.sin(a) * r * 0.62)}" r="${f(r * 0.52)}" fill="${c}"/>`; }).join('') + `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(r * 0.36)}" fill="${c === '#ffc23d' ? '#b8541a' : '#f2a900'}"/>`;
    return `${band(shape, -0.5, 5, '#3f7d46')}<path fill="#6db56a" d="${leaves}"/>${pts.map((p, i) => bloom(p, colors[i % 3], i % 3 === 1 ? 5.2 : 6)).join('')}`;
  } },
  piksel: { frames: 1, draw: (shape) => {
    const N = 16, s = 100 / N, colors = ['#5ac54f', '#3a8f3f', '#8be06a'], by = colors.map(() => '');
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const cx = Math.abs(x + 0.5 - N / 2), cy = Math.abs(y + 0.5 - N / 2), d = shape === 'daire' ? Math.hypot(cx, cy) : Math.max(cx, cy);
      if (d < N / 2 - 2.8 || d > (shape === 'daire' ? N / 2 + 0.1 : N) || (shape === 'kare' && cx > 7 && cy > 7)) continue;
      by[(x * 7 + y * 5 + ((x * y) % 3)) % 3] += `M${f(x * s)} ${f(y * s)}h${f(s + 0.1)}v${f(s + 0.1)}h-${f(s + 0.1)}z`;
    }
    return by.map((d, i) => `<path fill="${colors[i]}" d="${d}"/>`).join('');
  } },
};

await fs.mkdir(OUT, { recursive: true });
let total = 0;
for (const [name, { frames, draw }] of Object.entries(DRAW)) for (const shape of ['kare', 'daire']) {
  const body = Array.from({ length: frames }, (_, k) => (k ? `<g transform="translate(${k * 100})">${draw(shape, k)}</g>` : draw(shape, k))).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${frames * 100} 100" preserveAspectRatio="none"${name === 'piksel' ? ' shape-rendering="crispEdges"' : ''}>${body}</svg>\n`;
  total += svg.length;
  await fs.writeFile(path.join(OUT, `${name}-${shape}.svg`), svg);
}
console.log(`${Math.round(total / 1024)} KB`);
