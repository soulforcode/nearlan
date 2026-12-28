// Dünyayı küçültme: neredeyse hiç durulmamış uzak bölgeler silinir, bir daha gidilince oyun onları yeniden oluşturur.
// Önce yalnız bakılır ve kişiye gösterilir. Onaylanınca dünya yedeklenir; silme, sunucu bir sonraki açılışında başlamadan önce yapılır.
import fs from 'node:fs/promises';
import path from 'node:path';
import { SIDE } from './region.js';
import { regions } from './world-map.js';
import { beside } from './world-scan.js';

export const SHORT = 3 * 60 * 20; // üç dakikadan az durulmuş
const keyOf = (d, x, z) => `${d}.${x}.${z}`, reg = (n) => Math.floor(n / SIDE);
/** Korunan noktaların bölgesi ve çevresindekiler. keep: [{ d, x, z }] blok olarak. */
export function safeAround(keep) {
  const out = new Set();
  for (const p of [...keep, { d: 0, x: 0, z: 0 }, { d: 1, x: 0, z: 0 }, { d: 2, x: 0, z: 0 }]) for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) out.add(keyOf(p.d, reg(p.x) + x, reg(p.z) + z));
  return out;
}
/** Bölgenin bütün dosyaları: arazi, canlılar, ilgi noktaları ve ayrı duran büyük parçalar. */
async function filesOf({ file, x, z }) {
  const out = [];
  for (const kind of ['region', 'entities', 'poi']) {
    const dir = path.dirname(beside(file, kind)), names = kind === 'poi' ? [] : (await fs.readdir(dir).catch(() => [])).filter((n) => { const m = /^c\.(-?\d+)\.(-?\d+)\.mcc$/.exec(n); return m && m[1] >> 5 === x && m[2] >> 5 === z; });
    for (const n of [path.basename(file), ...names]) { const f = path.join(dir, n), s = await fs.stat(f).catch(() => null); if (s?.isFile()) out.push({ f, size: s.size }); }
  }
  return out;
}
/** Silinebilecek bölgeler: { list: [[d, x, z]], size, all } */
export async function planShrink({ world, keep, scan, skip = () => false, on }) {
  const safe = safeAround(keep), all = await regions(world), jobs = all.filter((r) => !safe.has(keyOf(r.d, r.x, r.z)) && !skip(r));
  const got = await scan.run(jobs.map((r) => ({ kind: 'bos', file: r.file, poi: beside(r.file, 'poi'), x: r.x, z: r.z, limit: SHORT })), on), list = [];
  let size = 0;
  for (const [i, r] of jobs.entries()) if (got[i] < SHORT) { list.push([r.d, r.x, r.z]); size += (await filesOf(r)).reduce((n, f) => n + f.size, 0); }
  return { list, size, all: all.length };
}
/** Onaylanan bölgelerden hâlâ boş olanları siler. Dönüş: { n, size } */
export async function applyShrink({ world, list, keep, scan, on }) {
  const want = new Set(list.map(([d, x, z]) => keyOf(d, x, z))), { list: still } = await planShrink({ world, keep, scan, on, skip: (r) => !want.has(keyOf(r.d, r.x, r.z)) }), now = new Set(still.map(([d, x, z]) => keyOf(d, x, z)));
  let n = 0, size = 0;
  for (const r of await regions(world)) {
    if (!now.has(keyOf(r.d, r.x, r.z))) continue;
    for (const { f, size: s } of await filesOf(r)) { await fs.rm(f, { force: true }); size += s; }
    n++;
  }
  return { n, size };
}
