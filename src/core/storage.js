// Nearlan'ın diskte tuttukları: nereye ne kadar yer gittiği ve güvenle silinebilenlerin temizlenmesi.
// Minecraft'ın kendi dünya klasörüne hiç dokunulmaz; açık ya da kaydı bitmemiş dünyanın dosyaları listede olsa da silinmez.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { exists } from './mods.js';
import { isRev } from './world-info.js';

const wipe = (p) => fs.rm(p, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
/** Klasörün boyu; sabit bağlı dosya (aynı dosyanın iki adı) bir kez sayılır. */
export async function sizeOf(p, seen = new Set()) {
  const s = await fs.lstat(p, { bigint: true }).catch(() => null);
  if (!s || s.isSymbolicLink()) return 0;
  if (s.isFile()) { if (s.nlink > 1n) { const k = `${s.dev}|${s.ino}`; if (seen.has(k)) return 0; seen.add(k); } return Number(s.size); }
  let n = 0;
  for (const x of await fs.readdir(p).catch(() => [])) n += await sizeOf(path.join(p, x), seen);
  return n;
}

export class Storage extends EventEmitter {
  /** cache: { size(), clear() } — pencerenin kendi resim önbelleği */
  constructor({ dataDir, mc, worlds, time, current = () => null, cache = null, note = () => {} }) {
    super();
    Object.assign(this, { dataDir, mc, worlds, time, current, cache, note, last: null, busy: false });
  }
  view() { return { busy: this.busy, data: this.last }; }
  at(...n) { return path.join(this.dataDir, ...n); }
  servers() { return this.at('sunucular', 'minecraft'); }
  /** Şu an kullanılan ya da kaydı yerine konmamış sunucu klasörü. */
  async held(id) { const { now, passed, prefetched } = this.mc; return [now?.dir, passed?.dir].includes(this.mc.dir(id)) || prefetched === id || (await this.mc.readMark(this.mc.dir(id)))?.dirty === true; }
  /** Silinince zarar vermeyenler: ad → yollar. */
  async junk() {
    const out = { artik: [], modlar: [], inen: [], gecici: [] }, add = async (k, p) => { if (await exists(p)) out[k].push(p); };
    for (const id of await fs.readdir(this.servers()).catch(() => [])) {
      if (!isRev(id) || await this.held(id)) continue;
      await add('artik', path.join(this.servers(), id, '.anlik'));
      await add('modlar', path.join(this.servers(), id, 'mods'));
      await add('gecici', path.join(this.servers(), id, 'crash-reports'));
      await add('gecici', path.join(this.servers(), id, 'logs'));
    }
    // Sunucu açılırken inenler kullanılıyor olabilir.
    if (!this.mc.active && !this.mc.prefetched && !this.mc.mods?.busy) { await add('inen', this.at('indirilen')); await add('inen', this.at('sunucular', '.kurulum')); }
    for (const n of await fs.readdir(this.at('panel')).catch(() => [])) if (/^(olcum-\d+\.jfr|\.(yanit|gelen)-\d+\.json)$/.test(n) && !this.mc.active) await add('gecici', this.at('panel', n));
    return out;
  }
  async measure() {
    if (this.busy) return this.last;
    this.busy = true;
    this.emit('change');
    try {
      const seen = new Set(), sum = async (l) => { let n = 0; for (const p of l) n += await sizeOf(p, seen); return n; };
      const total = await sizeOf(this.dataDir), junk = [], cur = this.current();
      for (const [k, l] of Object.entries(await this.junk())) { const n = await sum(l); if (n > 100 * 1024) junk.push({ k, n }); }
      const c = await this.cache?.size().catch(() => 0) ?? 0;
      if (c > 1024 * 1024) junk.push({ k: 'onbellek', n: c });
      const ids = new Set([...this.worlds.list.map((w) => w.id), ...(await fs.readdir(this.at('dunyalar')).catch(() => [])).filter(isRev)]), worlds = [];
      for (const id of ids) {
        const w = this.worlds.entry(id), dir = this.at('dunyalar', id), zips = (await fs.readdir(dir).catch(() => [])).filter((n) => n.endsWith('.zip')), snap = w && this.time.of(w.dir);
        const old = await this.oldOnes(id, w), blobs = snap ? snap.snaps.length : 0;
        const n = await sum([dir, this.at('harita', id), path.join(this.servers(), id, 'world')]);
        if (!n && !blobs) continue;
        worlds.push({ id, name: w?.name ?? null, n, old: (await sum0(old)), zips: zips.length, snaps: blobs, here: w ? await exists(path.join(w.dir, 'level.dat')) : false, at: await newest(dir), current: id === cur || this.mc.now?.m?.id === id, held: await this.held(id) });
      }
      worlds.sort((a, b) => Number(b.current) - Number(a.current) || b.at - a.at);
      const disk = await fs.statfs(this.dataDir).catch(() => null);
      const backups = await sizeOf(this.at('zaman')), needed = Math.max(0, total - backups - [...junk.filter((x) => x.k !== 'onbellek'), ...worlds].reduce((s, x) => s + x.n, 0));
      this.last = { total, junk, worlds, backups, needed, free: disk ? disk.bavail * disk.bsize : null };
      return this.last;
    } finally { this.busy = false; this.emit('change'); }
  }
  /** Dünyanın şimdiki hâli dışındaki eski paketleri. */
  async oldOnes(id, w = this.worlds.entry(id)) {
    if (!w) return [];
    const dir = this.at('dunyalar', id);
    if (!(await exists(path.join(dir, `${w.rev}.zip`)))) return []; // şimdiki hâli yoksa eskiler tek kopya olabilir
    return (await fs.readdir(dir)).filter((n) => n.endsWith('.zip') && n !== `${w.rev}.zip`).map((n) => path.join(dir, n));
  }
  async clean(k) {
    if (this.busy) throw new Error('MESGUL');
    const j = await this.junk(), which = k === 'hepsi' ? [...Object.keys(j), 'onbellek'] : [k];
    if (!which.every((x) => x === 'onbellek' || Object.hasOwn(j, x))) throw new Error('Geçersiz istek.');
    for (const x of which) { if (x === 'onbellek') await this.cache?.clear(); else for (const p of j[x]) await wipe(p).catch((e) => this.note(`depolama: ${e.message}`)); }
    return this.measure();
  }
  /** Eski sürümler ve son ikisi dışındaki yedekler gider; dünyanın şimdiki hâli kalır. */
  async trim(id) {
    if (!isRev(id) || await this.held(id)) throw new Error('DUNYA_ACIK');
    const w = this.worlds.entry(id);
    if (!w) throw new Error('DUNYA_YOK');
    for (const p of await this.oldOnes(id, w)) await fs.rm(p, { force: true });
    await this.time.thin(w.dir, 2);
    return this.measure();
  }
  /** Dünyanın Nearlan'daki bütün kopyaları. Minecraft'taki dünya klasörü durur. */
  async drop(id) {
    if (!isRev(id) || await this.held(id)) throw new Error('DUNYA_ACIK');
    if (id === this.current()) throw new Error('DUNYA_ODADA');
    const w = this.worlds.entry(id);
    for (const p of [this.at('dunyalar', id), this.at('harita', id), path.join(this.servers(), id), this.at('panel', `${id}.json`), this.at('panel', 'silinen', id)]) await wipe(p);
    if (w) { const t = this.time.of(w.dir); if (t) await this.time.forget(t.key); await this.worlds.forget(id); }
    return this.measure();
  }
}
async function sum0(l) { let n = 0; for (const p of l) n += await sizeOf(p); return n; }
async function newest(dir) { let t = 0; for (const n of await fs.readdir(dir).catch(() => [])) t = Math.max(t, (await fs.stat(path.join(dir, n)).catch(() => null))?.mtimeMs ?? 0); return Math.round(t); }
