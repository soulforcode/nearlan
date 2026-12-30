// Dünyanın dosyalarına bakan işler: nerede ne kadar durulmuş, nerede kaç canlı var, hangi modun izi geçiyor. Yalnız okur; ayrı iş parçacığında çalışır.
import fs from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import zlib from 'node:zlib';
import { readNbt } from './region.js';
import { regions } from './world-map.js';

const MAX_CHUNK = 64 * 1024 * 1024;
/** Bölgedeki parçaların açılmış verisi: see(veri, sıra) false dönerse durur. */
export function eachChunk(buf, external, see, max = MAX_CHUNK) {
  if (buf.length < 8192) return;
  for (let i = 0; i < 1024; i++) {
    const at = buf.readUIntBE(i * 4, 3) * 4096;
    if (!at || at + 5 > buf.length) continue;
    let raw = null;
    try {
      const len = buf.readUInt32BE(at), type = buf[at + 4], src = type & 128 ? external(i) : buf.subarray(at + 5, at + 4 + len), o = { maxOutputLength: max };
      if (src) raw = (type & 127) === 1 ? zlib.gunzipSync(src, o) : (type & 127) === 2 ? zlib.inflateSync(src, o) : (type & 127) === 3 ? src : null;
    } catch { /* bozuk ya da yazılmakta olan parça */ }
    if (see(raw, i) === false) return;
  }
}
const LIVED = new Set(['Level', 'InhabitedTime']);
/** Bölgede en çok durulan parçada geçen süre (tik). limit aşılınca bakmayı bırakır. Okunamayan parça varsa sonsuz sayılır: bilinmeyen yere dokunulmaz. */
export function livedIn(buf, external = () => null, limit = Infinity) {
  let max = 0;
  eachChunk(buf, external, (raw) => {
    try { const r = readNbt(raw, LIVED), n = r.InhabitedTime ?? r.Level?.InhabitedTime; max = Math.max(max, Number.isFinite(n) ? n : 0); } catch { max = Infinity; }
    return max < limit;
  });
  return max;
}
const CROWD = new Set(['Entities', 'entities', 'Level', 'id']);
/** Parça başına canlı ve eşya sayısı: [{ x, z, n, types: { kimlik: sayı } }]; x, z parça numarası. */
export function crowdIn(buf, rx, rz, external = () => null) {
  const out = [];
  eachChunk(buf, external, (raw, i) => {
    try {
      const r = readNbt(raw, CROWD, 1e6), list = r.Entities ?? r.Level?.Entities ?? r.entities;
      if (!Array.isArray(list) || !list.length) return;
      const types = {};
      for (const e of list) if (typeof e?.id === 'string') types[e.id] = (types[e.id] ?? 0) + 1;
      out.push({ x: rx * 32 + (i & 31), z: rz * 32 + (i >> 5), n: list.length, types });
    } catch { /* bozuk parça */ }
  });
  return out;
}
/** Verinin içinde geçen "ad:" ön ekleri: modların blokları, eşyaları ve canlıları kimliklerinden tanınır. */
export function namesIn(raw, out = new Set()) {
  const ok = (c) => (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 || c === 45 || c === 46;
  for (let i = raw.indexOf(58); i >= 0; i = raw.indexOf(58, i + 1)) {
    let a = i;
    while (a > 0 && i - a < 64 && ok(raw[a - 1])) a--;
    if (i - a >= 2 && ok(raw[i + 1])) out.add(raw.latin1Slice(a, i));
  }
  return out;
}

/** En kalabalık yerler: yan yana parçalar tek yer sayılır. chunks: [{ d, x, z, n, types }] */
export function hotspots(chunks, { least = 60, most = 5 } = {}) {
  const by = new Map(chunks.map((c) => [`${c.d}.${c.x}.${c.z}`, c])), used = new Set(), out = [];
  for (const c of [...chunks].sort((a, b) => b.n - a.n)) {
    if (out.length >= most) break;
    if (used.has(c)) continue;
    const near = [];
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) { const k = by.get(`${c.d}.${c.x + x}.${c.z + z}`); if (k && !used.has(k)) near.push(k); }
    const n = near.reduce((s, k) => s + k.n, 0);
    if (n < least) continue;
    const types = {};
    for (const k of near) { used.add(k); for (const [t, v] of Object.entries(k.types)) types[t] = (types[t] ?? 0) + v; }
    const mid = (a) => Math.round(near.reduce((s, k) => s + (k[a] * 16 + 8) * k.n, 0) / n);
    out.push({ d: c.d, x: mid('x'), z: mid('z'), n, top: Object.entries(types).sort((a, b) => b[1] - a[1]).slice(0, 3) });
  }
  return out.sort((a, b) => b.n - a.n);
}

/** Bölge dosyasının yanındaki aynı numaralı dosya: "entities" ya da "poi". */
export const beside = (file, kind) => path.join(path.dirname(path.dirname(file)), kind, path.basename(file));

/** Dosyaları sırayla ayrı iş parçacığına baktırır; oyun aynı bilgisayarda sürdüğü için aralarda dinlenir. */
export class WorldScan {
  constructor({ rest = 0.5 } = {}) { Object.assign(this, { rest, no: 0 }); }
  /** jobs: [{ kind, file, ... }]; sonuç aynı sırada. on(bitti, toplam): false dönerse bırakılır. */
  async run(jobs, on = () => {}) {
    const w = new Worker(new URL('./scan-worker.js', import.meta.url)), wait = new Map(), out = [];
    const fail = (e) => { for (const j of wait.values()) j.rej(e); wait.clear(); };
    w.on('message', (m) => { const j = wait.get(m.no); wait.delete(m.no); if (m.error) j?.rej(new Error(m.error)); else j?.res(m.value); });
    w.on('error', fail);
    w.on('exit', () => fail(new Error('DURDU')));
    try {
      for (const [i, job] of jobs.entries()) {
        const t0 = Date.now(), no = ++this.no;
        out.push(await new Promise((res, rej) => { wait.set(no, { res, rej }); w.postMessage({ ...job, no }); }));
        if (on(i + 1, jobs.length) === false) throw new Error('DURDU');
        await new Promise((r) => setTimeout(r, (Date.now() - t0) * this.rest));
      }
      return out;
    } finally { await w.terminate(); }
  }
  /** Dünyadaki en kalabalık yerler. */
  async crowds(world, on) {
    const jobs = [], now = Date.now();
    for (const r of await regions(world)) {
      const own = beside(r.file, 'entities'), s = await fs.stat(own).catch(() => null), old = !s;
      if (now - (s?.mtimeMs ?? r.m) < 3 * 86400000) jobs.push({ kind: 'kalabalik', file: old ? r.file : own, d: r.d, x: r.x, z: r.z, m: s?.mtimeMs ?? r.m });
    }
    const pick = jobs.sort((a, b) => b.m - a.m).slice(0, 60), got = await this.run(pick, on);
    return hotspots(got.flatMap((l, i) => l.map((c) => ({ ...c, d: pick[i].d }))));
  }
}
