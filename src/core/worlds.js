// Dünya devri (Minecraft Java): seçilen dünyayı oda üyeleri arasında eşitler.
// Oyun açıkken dünyaya dokunulmaz. Değiştirilen her dünya önce saklanır, hiçbir kayıt sessizce silinmez.
import { EventEmitter } from 'node:events';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { moveFile, writeAtomic } from './disk.js';
import { hashFile, unzip } from './download.js';
import { readLevel, withoutPlayer } from './level-dat.js';
import { HISTORY, MAP_MARK, MAX_WORLD, cleanWorldName, compareWorld, isRev } from './world-info.js';
import { HALF, writeZip } from './zip-write.js';

const KEEP = 3; // her dünya için saklanan sürüm sayısı
const SKIP = new Set(['session.lock']);
const QUIET = new Set(['session.lock', 'level.dat_old', 'icon.png']); // değişmesi "oynandı" sayılmayanlar
const exists = async (f) => Boolean(await fs.stat(f).catch(() => null));

/** Dünya adından klasör adı: Windows'ta geçerli, mods/saves dışına çıkamaz. */
export function folderName(name) {
  const n = cleanWorldName(name).replace(/[\\/:*?"<>|]/g, '_').replace(/[. ]+$/, '').replace(/^\.+/, '');
  return !n || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n) ? `Dunya ${n}`.trim() : n;
}
/** Klasörün içindekiler. Gezerken silinen bir alt klasör, dünyanın kendisi yokmuş gibi görünmesin diye yeniden denenir. */
async function everything(dir) {
  for (let i = 1; ; i++) {
    try { return await fs.readdir(dir, { recursive: true, withFileTypes: true }); } catch (e) {
      if (e.code !== 'ENOENT' || !(await exists(dir))) throw e;
      if (i === 5) throw Object.assign(new Error('DUNYA_ACIK', { cause: e }), { code: 'EBUSY' });
      await new Promise((r) => setTimeout(r, 50 * i));
    }
  }
}
export async function files(dir) {
  const out = [];
  for (const e of await everything(dir)) {
    if (!e.isFile()) continue; // bağlantılar izlenmez
    const full = path.join(e.parentPath, e.name), rel = path.relative(dir, full).replaceAll('\\', '/');
    if (SKIP.has(rel)) continue;
    // Açık dünyada oyun ya da bir mod dosyayı tam bu sırada silebilir; o dosya artık yoktur.
    const s = await fs.stat(full).catch((x) => { if (x.code === 'ENOENT') return null; throw x; });
    if (s) out.push({ name: rel, full, size: s.size, mtime: Math.round(s.mtimeMs) });
  }
  return out.sort((a, b) => (a.name < b.name ? -1 : 1));
}
export const printOf = (list) => createHash('sha256').update(list.filter((f) => !QUIET.has(f.name)).map((f) => `${f.name}|${f.size}|${f.mtime}`).join('\n')).digest('hex');

/** Minecraft dünyayı açık tutarken session.lock kilitlidir. */
export async function isOpen(dir) {
  let fh;
  try {
    fh = await fs.open(path.join(dir, 'session.lock'), 'r+');
    await fh.read(Buffer.alloc(3), 0, 3, 0);
    return false;
  } catch (e) { return e.code !== 'ENOENT'; } finally { await fh?.close(); }
}

export class WorldManager extends EventEmitter {
  /** savesDir(): Minecraft'ın saves klasörü */
  constructor({ dataDir, savesDir }) {
    super();
    Object.assign(this, { file: path.join(dataDir, 'dunyalar.json'), store: path.join(dataDir, 'dunyalar'), savesDir });
    this.list = []; // [{ id, name, dir, rev, no, hist, size, sha256, mc, print, auto }]
    this.saves = [];
    this.busy = null;
    this.queue = Promise.resolve();
  }
  async load() {
    const s = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null);
    this.list = (Array.isArray(s?.list) ? s.list : []).filter((w) => isRev(w?.id) && isRev(w.rev) && typeof w.dir === 'string' && Array.isArray(w.hist) && Number.isInteger(w.no));
    // Değiştirme sırasında uygulama ya da bilgisayar kapandıysa eski dünya yerine konur.
    if (s?.swap && !(await exists(s.swap.dir)) && await exists(s.swap.old)) await fs.rename(s.swap.old, s.swap.dir).catch(() => {});
    // Yazılırken yarıda kalan paketler
    for (const id of await fs.readdir(this.store).catch(() => [])) for (const n of await fs.readdir(path.join(this.store, id)).catch(() => [])) if (n.endsWith(HALF)) await fs.rm(path.join(this.store, id, n), { force: true }).catch(() => {});
  }
  async save(swap) {
    await writeAtomic(this.file, JSON.stringify({ list: this.list, swap }, null, 2));
  }
  zipOf(id, rev) { return path.join(this.store, id, `${rev}.zip`); }
  /** Dünyayı Nearlan'ın listesinden çıkarır; Minecraft'taki klasörü durur. */
  async forget(id) { this.list = this.list.filter((w) => w.id !== id); await this.save(); await this.scan(); }
  entry(id) { return this.list.find((w) => w.id === id) ?? null; }
  view() { return { saves: this.saves, known: this.list.map(({ id, name, no, dir, auto }) => ({ id, name, no, folder: path.basename(dir), auto: auto !== false })), busy: this.busy, found: this.found ?? true }; }

  /** text null ise iş arka planda, ekranda gösterilmeden yapılır. */
  run(text, job) {
    const p = this.queue.then(async () => {
      if (text === null) return job();
      this.step(text, null);
      try { return await job(); } finally { this.busy = null; this.emit('change'); }
    });
    this.queue = p.catch(() => {});
    return p;
  }
  step(text, pct) {
    const v = { text, pct: pct === null ? null : Math.floor(pct * 100) };
    if (this.busy?.text === v.text && this.busy.pct === v.pct) return;
    this.busy = v;
    this.emit('change');
  }

  /** Bilgisayardaki dünyalar, en son oynanan başta. */
  async scan() {
    const dir = this.savesDir(), out = [];
    this.found = await exists(dir);
    for (const n of await fs.readdir(dir).catch(() => [])) {
      const f = path.join(dir, n, 'level.dat');
      const s = await fs.stat(f).catch(() => null);
      if (!s?.isFile()) continue;
      const info = await fs.readFile(f).then(readLevel).catch(() => null);
      if (!info) continue;
      const mark = await fs.readFile(path.join(dir, n, MAP_MARK), 'utf8').then(JSON.parse).catch(() => null);
      out.push({ folder: n, name: cleanWorldName(info.name ?? n), mc: info.mc, played: Math.round(s.mtimeMs), id: this.list.find((w) => path.resolve(w.dir) === path.resolve(dir, n))?.id ?? null, ...(mark && typeof mark === 'object' ? { map: true, at: Number(mark.at) || 0, size: Number(mark.size) || 0, art: await exists(path.join(dir, n, 'resources.zip')) } : {}) });
    }
    this.saves = out.sort((a, b) => b.played - a.played).slice(0, 200);
    this.emit('change');
    return this.saves;
  }

  async status(R) {
    const L = this.entry(R.id);
    if (!L || !(await exists(path.join(L.dir, 'level.dat')))) return { state: 'yok', open: false };
    const open = await isOpen(L.dir), changed = open || printOf(await files(L.dir)) !== L.print;
    return { state: compareWorld(L, R, changed), open, changed };
  }

  /** Dünyayı paketler ve odaya verilecek tanımı döndürür. Değişmediyse eldeki paketi kullanır. */
  /** over: odadaki sürüm; iki tarafta ayrı oynanmışken bizimkinin seçildiğini belirtir, diğerleri bunu devam sayar. */
  share({ folder, id, over = null }) {
    return this.run('Dünya paketleniyor', async () => {
      let L = id ? this.entry(id) : null;
      const dir = L ? L.dir : path.join(this.savesDir(), folder ?? '');
      if (!L && (typeof folder !== 'string' || path.basename(dir) !== folder || path.dirname(dir) !== path.resolve(this.savesDir()))) throw new Error('DUNYA_YOK');
      if (!(await exists(path.join(dir, 'level.dat')))) throw new Error('DUNYA_YOK');
      L ??= this.list.find((w) => path.resolve(w.dir) === path.resolve(dir)) ?? null;
      if (await isOpen(dir)) throw new Error('DUNYA_ACIK');
      const before = await files(dir), print = printOf(before);
      if (L && !over && L.print === print && await exists(this.zipOf(L.id, L.rev))) return this.describe(L);
      const info = readLevel(await fs.readFile(path.join(dir, 'level.dat')));
      const next = { id: L?.id ?? randomUUID(), rev: randomUUID(), no: Math.max(L?.no ?? 0, over?.no ?? 0) + 1, hist: [...new Set([...(L ? [L.rev] : []), ...(over && L && over.id === L.id ? [over.rev, ...over.hist] : []), ...(L?.hist ?? [])])].slice(0, HISTORY), name: cleanWorldName(info.name ?? path.basename(dir)), mc: info.mc, dir, print, auto: L?.auto ?? true };
      const zip = this.zipOf(next.id, next.rev);
      await fs.mkdir(path.dirname(zip), { recursive: true });
      try {
        Object.assign(next, await this.pack(dir, before, zip, (p) => this.step('Dünya paketleniyor', p)));
        // Paketlerken oyun açıldıysa yarım bir kayıt gönderilmesin.
        if (await isOpen(dir) || printOf(await files(dir)) !== print) throw new Error('DUNYA_ACIK');
      } catch (e) { await fs.rm(zip, { force: true }); throw e; }
      this.put(next);
      await this.save();
      await this.prune(next);
      return this.describe(next);
    });
  }
  pack(dir, list, dest, onProgress) {
    if (list.reduce((s, f) => s + f.size, 0) > 8 * 1024 ** 3) throw new Error('DUNYA_BUYUK');
    return writeZip(list.map((f) => ({ name: f.name, size: f.size, read: async () => { const b = await fs.readFile(f.full); return f.name === 'level.dat' ? withoutPlayer(b) : b; } })), dest, { onProgress, maxTotal: MAX_WORLD });
  }
  describe({ id, rev, no, hist, name, mc, size, sha256 }) { return { id, rev, no, hist, name, mc, size, sha256 }; }
  put(w) { this.list = [...this.list.filter((x) => x.id !== w.id), w]; }
  /** Son birkaç sürüm ve yedek saklanır. */
  async prune(w) {
    const dir = path.join(this.store, w.id), all = [];
    for (const n of await fs.readdir(dir)) if (n !== `${w.rev}.zip` && !n.endsWith(HALF)) all.push({ n, t: (await fs.stat(path.join(dir, n))).mtimeMs });
    for (const { n } of all.sort((a, b) => b.t - a.t).slice(KEEP - 1)) await fs.rm(path.join(dir, n), { force: true });
  }

  /** Bizden istenen sürümün paketi. */
  async offer(id, rev) {
    const f = isRev(id) && isRev(rev) ? this.zipOf(id, rev) : null;
    const s = f && await fs.stat(f).catch(() => null);
    if (!s) throw new Error('DUNYA_YOK');
    return { file: f, size: s.size };
  }
  has(R) { return this.entry(R.id)?.rev === R.rev; }

  /** Odadaki sürümü alır. fetch(dest, onProgress): paketi bir üyeden indirir. */
  receive(R, fetch) {
    return this.run('Dünya indiriliyor', async () => {
      const zip = this.zipOf(R.id, R.rev), part = `${zip}.parca`;
      await fs.mkdir(path.dirname(zip), { recursive: true });
      if (!(await exists(zip)) || (await hashFile(zip, 'sha256')) !== R.sha256) {
        await fetch(part, (p) => this.step('Dünya indiriliyor', p));
        if ((await hashFile(part, 'sha256')) !== R.sha256) { await fs.rm(part, { force: true }); throw new Error('HASH_UYUSMADI'); }
        await moveFile(part, zip);
      }
      this.step('Dünya yerine konuyor', null);
      const saves = this.savesDir(), L = this.entry(R.id), here = L && await exists(L.dir);
      await fs.mkdir(saves, { recursive: true });
      let dir = L?.dir;
      if (!dir || (!here && !(await exists(path.dirname(dir))))) {
        const base = folderName(R.name);
        dir = path.join(saves, base);
        for (let i = 2; await exists(dir); i++) dir = path.join(saves, `${base} (${i})`);
      }
      if (here) {
        if (await isOpen(dir)) throw new Error('DUNYA_ACIK');
        const list = await files(dir);
        // Üstüne oynanmışsa ya da paketi elde yoksa şimdiki hâli yedeklenir.
        if (printOf(list) !== L.print || !(await exists(this.zipOf(L.id, L.rev)))) await this.pack(dir, list, path.join(this.store, L.id, `yedek-${Date.now()}.zip`));
      }
      // saves içine yarım klasör konmasın diye yanında açılır.
      const root = path.dirname(saves), fresh = path.join(root, `.nearlan-yeni-${R.rev}`), old = path.join(root, `.nearlan-eski-${R.rev}`);
      await fs.rm(fresh, { recursive: true, force: true });
      try {
        await unzip(zip, fresh, { maxTotal: 8 * 1024 ** 3 });
        readLevel(await fs.readFile(path.join(fresh, 'level.dat')).catch(() => { throw new Error('DUNYA_BOZUK'); }));
        await this.swapIn(dir, fresh, old);
      } finally { await fs.rm(fresh, { recursive: true, force: true }).catch(() => {}); }
      const next = { ...R, dir, print: printOf(await files(dir)), auto: L?.auto ?? true };
      this.put(this.pick(next));
      await this.save();
      if (here) await fs.rm(old, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
      await this.prune(next);
      await this.scan();
      return path.basename(dir);
    });
  }
  /** Hazırlanmış klasörü dünyanın yerine koyar. Yarıda kalırsa load() eskisini geri getirir. */
  async swapIn(dir, fresh, old) {
    const here = await exists(dir);
    if (here) {
      if (await isOpen(dir)) throw new Error('DUNYA_ACIK');
      await fs.rm(old, { recursive: true, force: true });
      await this.save({ dir, old });
      await fs.rename(dir, old).catch(() => { throw new Error('DUNYA_ACIK'); });
    }
    try { await moveFile(fresh, dir); } catch (e) { if (here) await moveFile(old, dir); throw e; }
  }
  pick({ id, rev, no, hist, name, mc, size, sha256, dir, print, auto }) { return { id, rev, no, hist, name, mc, size, sha256, dir, print, auto }; }
  async setAuto(id, on) {
    const L = this.entry(id);
    if (L) { L.auto = on === true; await this.save(); this.emit('change'); }
  }
}
