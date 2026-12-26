// Dünyanın haritası: değişen bölgeler ayrı iş parçacığında çizilir ve bu bilgisayarda saklanır. Dünyanın dosyalarına yalnızca bakılır.
import { EventEmitter } from 'node:events';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import zlib from 'node:zlib';
import { moveFile } from './disk.js';
import { NONE, SIDE, loadArea, readNbt } from './region.js';
import { isRev } from './world-info.js';

export const DIMS = ['overworld', 'the_nether', 'the_end'];
/** 26.1'den beri bütün boyutlar "dimensions" altındadır. */
const PLACES = [['region', 'DIM-1/region', 'DIM1/region'], DIMS.map((d) => `dimensions/minecraft/${d}/region`)];
export const MAX_TILES = 4000, MAX_FILE = 2 * 1024 * 1024;
const KEEP_WORLDS = 4, REGION = 600 * 1024 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const tileKey = (d, x, z) => `${d}.${x}.${z}`;
/** Klasörü bilinen ama kimliği olmayan dünya için hep aynı kalan kimlik. */
export const idOf = (dir) => { const h = createHash('sha256').update(path.resolve(dir).toLowerCase()).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };

/** Bölge dosyaları: [{ d, x, z, file, m }] */
export async function regions(world) {
  const out = [];
  for (const place of PLACES) for (const [d, sub] of place.entries()) {
    const dir = path.join(world, ...sub.split('/'));
    for (const n of await fs.readdir(dir).catch(() => [])) {
      const m = /^r\.(-?\d{1,6})\.(-?\d{1,6})\.mca$/.exec(n), s = m && await fs.stat(path.join(dir, n)).catch(() => null);
      if (s?.isFile() && s.size >= 8192 && s.size < REGION) out.push({ d, x: Number(m[1]), z: Number(m[2]), file: path.join(dir, n), m: Math.round(s.mtimeMs) });
    }
  }
  return out;
}
/** Dünyanın kaçıncı günü. */
export async function worldDay(world) {
  const want = new Set(['Data', 'DayTime', 'data', 'minecraft:overworld', 'total_ticks']);
  const open = async (f) => readNbt(zlib.gunzipSync(await fs.readFile(path.join(world, ...f.split('/'))), { maxOutputLength: 64 * 1024 * 1024 }), want);
  const t = await open('data/minecraft/world_clocks.dat').then((r) => r.data?.['minecraft:overworld']?.total_ticks).catch(() => null) ?? await open('level.dat').then((r) => r.Data?.DayTime).catch(() => null);
  return Number.isFinite(t) && t >= 0 ? Math.floor(t / 24000) + 1 : null;
}

export class WorldMap extends EventEmitter {
  constructor({ dataDir, note = () => {}, idleMs = 60000, rest = 1 }) {
    super();
    Object.assign(this, { root: path.join(dataDir, 'harita'), note, idleMs, rest });
    this.index = null; // { id, kok, no, tiles: { anahtar: { m, no } } }
    this.busy = null; // { done, total }
    this.jobs = new Map();
    this.jobNo = 0;
  }
  dir(id) { if (!isRev(id)) throw new Error('HARITA_YOK'); return path.join(this.root, id); }
  /** Aynı anda iki yerden açılırsa ikisi de aynı listeyi alır. */
  open(id) {
    if (this.index?.id === id) return Promise.resolve(this.index);
    if (this.opening?.id !== id) this.opening = { id, done: this.read(id).finally(() => { this.opening = null; }) };
    return this.opening.done;
  }
  async read(id) {
    const s = await fs.readFile(path.join(this.dir(id), 'liste.json'), 'utf8').then(JSON.parse).catch(() => null);
    // kok: bu bilgisayarın çizdiklerinin imzası; başkasının çizdiği aynı numaralı karoyla karışmaz.
    this.index = { id, kok: /^[0-9a-f]{12}$/.test(s?.kok) ? s.kok : randomBytes(6).toString('hex'), no: Math.max(Number(s?.no) || 0, 0), tiles: s?.tiles && typeof s.tiles === 'object' ? s.tiles : {} };
    return this.index;
  }
  async save(index) {
    const f = path.join(this.dir(index.id), 'liste.json');
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(`${f}.yeni`, JSON.stringify(index));
    await moveFile(`${f}.yeni`, f);
  }
  /** Çizilmiş karolar: [[d, x, z, no]] */
  list(id) { return this.index?.id === id ? Object.entries(this.index.tiles).filter(([, t]) => t.no).map(([k, t]) => [...k.split('.').map(Number), t.no]) : []; }
  file(id, d, x, z, small = false) { return path.join(this.dir(id), `${tileKey(d, x, z)}${small ? '.k' : ''}.png`); }

  /** Değişen bölgeleri çizer. near: önce buralar çizilir [{ d, x, z }]. Aynı anda tek tarama sürer. */
  scan({ id, world, near = [] }) {
    if (this.scanning) return this.scanning;
    this.scanning = this.run({ id, world, near }).finally(() => { this.scanning = null; this.busy = null; this.emit('change'); });
    return this.scanning;
  }
  async run({ id, world, near }) {
    const I = await this.open(id), all = await regions(world), dist = (r) => Math.min(...[{ d: 0, x: 0, z: 0 }, ...near].map((p) => (p.d === r.d ? 0 : 1e6) + Math.hypot(r.x + 0.5 - p.x / SIDE, r.z + 0.5 - p.z / SIDE)));
    const todo = all.filter((r) => I.tiles[tileKey(r.d, r.x, r.z)]?.m !== r.m).map((r) => ({ ...r, far: dist(r) })).sort((a, b) => a.far - b.far).slice(0, MAX_TILES);
    if (!todo.length) return 0;
    const dir = this.dir(id);
    await fs.mkdir(dir, { recursive: true });
    this.busy = { done: 0, total: todo.length };
    let n = 0, saved = Date.now();
    for (const r of todo) {
      if (this.stopped) break;
      const key = tileKey(r.d, r.x, r.z), t0 = Date.now();
      const res = await this.draw({ file: r.file, x: r.x, z: r.z, nether: r.d === 1, fresh: !I.tiles[key]?.no, out: path.join(dir, key), north: I.tiles[tileKey(r.d, r.x, r.z - 1)]?.no ? path.join(dir, tileKey(r.d, r.x, r.z - 1)) : null }).catch((e) => { this.note(`harita ${key}: ${e.message}`); return null; });
      const old = I.tiles[key];
      if (res) I.tiles[key] = { m: r.m, no: res.done ? ++I.no : old?.no ?? 0 };
      if (res?.done) { n++; this.emit('tile'); }
      this.busy = { done: this.busy.done + 1, total: todo.length };
      if (Date.now() - saved > 5000) { saved = Date.now(); await this.save(I); }
      await sleep((Date.now() - t0) * this.rest); // oyun aynı bilgisayarda sürüyor
    }
    await this.save(I);
    return n;
  }
  draw(job) {
    if (!this.worker) {
      const w = this.worker = new Worker(new URL('./map-worker.js', import.meta.url));
      const fail = (e) => { if (this.worker === w) this.worker = null; for (const [no, j] of this.jobs) if (j.w === w) { this.jobs.delete(no); j.rej(e); } };
      w.on('message', (m) => { const j = this.jobs.get(m.no); this.jobs.delete(m.no); if (m.error) j?.rej(new Error(m.error)); else j?.res(m); });
      w.on('error', fail);
      w.on('exit', () => fail(new Error('DURDU')));
      w.unref();
    }
    clearTimeout(this.idle);
    this.idle = setTimeout(() => { if (!this.jobs.size) { this.worker?.terminate(); this.worker = null; } }, this.idleMs);
    this.idle.unref?.();
    const no = ++this.jobNo;
    return new Promise((res, rej) => { this.jobs.set(no, { res, rej, w: this.worker }); this.worker.postMessage({ ...job, no }); });
  }
  /** Haritadaki bir noktanın yüksekliği (en üst blok). */
  async height(id, d, x, z) {
    const rx = Math.floor(x / SIDE), rz = Math.floor(z / SIDE);
    try { const h = loadArea(await fs.readFile(path.join(this.dir(id), `${tileKey(d, rx, rz)}.ham`))).y[(z - rz * SIDE) * SIDE + x - rx * SIDE]; return h === NONE ? null : h; } catch { return null; }
  }
  /** En son bakılan birkaç dünyanın haritası kalır. */
  async prune(keep) {
    const all = [];
    for (const n of await fs.readdir(this.root).catch(() => [])) if (n !== keep && isRev(n.replace(/^g-/, ''))) all.push({ n, t: (await fs.stat(path.join(this.root, n, n.startsWith('g-') ? 'son.json' : 'liste.json')).catch(() => null))?.mtimeMs ?? 0 });
    for (const { n } of all.sort((a, b) => b.t - a.t).slice(KEEP_WORLDS * 2)) await fs.rm(path.join(this.root, n), { recursive: true, force: true }).catch(() => {});
  }
  stop() { this.stopped = true; clearTimeout(this.idle); this.worker?.terminate(); this.worker = null; }
}
