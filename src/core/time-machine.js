// Dünya zaman makinesi (Minecraft Java): dünyanın eski hâllerini tarihiyle saklar, istenince o ana döndürür.
// Her dosya içeriğine göre bir kez saklanır; iki yedek arasında değişmeyen bölgeler yer kaplamaz ve yeniden okunmaz.
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { deflateRaw, inflateRaw } from 'node:zlib';
import { moveFile, writeAtomic } from './disk.js';
import { readLevel } from './level-dat.js';
import { cleanWorldName } from './world-info.js';
import { files, isOpen, printOf } from './worlds.js';

const deflate = promisify(deflateRaw), inflate = promisify(inflateRaw);
const RECENT = 8, DAYS = 14, DAY = 86400000;
export const WHYS = ['cikis', 'oyunda', 'elle', 'geri'];
const exists = async (f) => Boolean(await fs.stat(f).catch(() => null));
const keyOf = (dir) => createHash('sha256').update(path.resolve(dir).toLowerCase()).digest('hex').slice(0, 16);

/** Hangileri kalsın: son 8 yedek ve ondan eskilerde 14 gün boyunca her günün sonuncusu. */
export function keepList(list, now) {
  const recent = new Set(list.slice(-RECENT)), days = new Map();
  for (const s of list) if (now - s.at < DAYS * DAY) days.set(new Date(s.at).toDateString(), s);
  return list.filter((s) => recent.has(s) || days.get(new Date(s.at).toDateString()) === s);
}

export class TimeMachine extends EventEmitter {
  /** worlds: WorldManager. İşler onun sırasına girer; aynı anda dünya alışverişi yapılmaz. */
  constructor({ dataDir, worlds, now = Date.now, tickMs = 60000, everyMs = 20 * 60000, maxBytes = 10 * 1024 ** 3, waitMs = 2000, rest = 1 }) {
    super();
    Object.assign(this, { root: path.join(dataDir, 'zaman'), worlds, now, everyMs, maxBytes, waitMs, rest });
    this.file = path.join(this.root, 'liste.json');
    this.list = []; // [{ key, dir, name, on, seen, snaps: [{ at, why, print, size }] }]
    this.bytes = 0;
    this.error = null;
    if (tickMs) this.timer = setInterval(() => this.tick().catch(() => {}), tickMs);
  }
  stop() { clearInterval(this.timer); this.stopped = true; }
  async load() {
    const s = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null);
    this.list = (Array.isArray(s) ? s : []).filter((w) => typeof w?.dir === 'string' && w.key === keyOf(w.dir) && Array.isArray(w.snaps))
      .map((w) => ({ key: w.key, dir: w.dir, name: cleanWorldName(w.name), on: w.on === true, seen: w.seen ?? null, snaps: w.snaps.filter((x) => Number.isInteger(x?.at) && typeof x.print === 'string') }));
    this.bytes = await this.measure();
  }
  async save() {
    await writeAtomic(this.file, JSON.stringify(this.list)); // elektrik kesilse de liste, dolayısıyla yedekler kaybolmaz
  }
  blob(h) { return path.join(this.root, 'parca', h.slice(0, 2), h); }
  manifest(w, at) { return path.join(this.root, w.key, `${at}.json`); }
  async measure() {
    let n = 0;
    for (const e of await fs.readdir(path.join(this.root, 'parca'), { recursive: true, withFileTypes: true }).catch(() => [])) if (e.isFile()) n += (await fs.stat(path.join(e.parentPath, e.name)).catch(() => ({ size: 0 }))).size;
    return n;
  }
  view() { return { bytes: this.bytes, error: this.error, worlds: this.list.filter((w) => w.on || w.snaps.length).map((w) => ({ key: w.key, folder: path.basename(w.dir), name: w.name, on: w.on, snaps: w.snaps.map(({ at, why, size, ok }) => ({ at, why, size, ok: ok ?? null })).reverse() })) }; }

  entry(dir, name) {
    let w = this.list.find((x) => x.key === keyOf(dir));
    if (!w) this.list.push(w = { key: keyOf(dir), dir: path.resolve(dir), name: cleanWorldName(name ?? path.basename(dir)), on: false, seen: null, snaps: [] });
    return w;
  }
  /** Arayüzden gelen ad yalnızca saves içindeki bir dünya olabilir. */
  async pick(folder) {
    const saves = path.resolve(this.worlds.savesDir()), dir = path.join(saves, String(folder ?? ''));
    if (typeof folder !== 'string' || path.dirname(dir) !== saves || path.basename(dir) !== folder || !(await exists(path.join(dir, 'level.dat')))) throw new Error('DUNYA_YOK');
    return this.entry(dir, this.worlds.saves.find((s) => s.folder === folder)?.name);
  }
  async protect(folder, on) {
    const w = await this.pick(folder);
    w.on = on === true;
    await this.save();
    this.emit('change');
    if (w.on) await this.take(w, 'elle');
  }
  async manual(folder) { return this.take(await this.pick(folder), 'elle'); }

  /** Dakikada bir: korunan dünyalarda oyundan çıkılınca, uzun oyunda da arada bir yedek alınır. */
  async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      // Odada paylaşılan dünya kendiliğinden korunur; istenirse listeden kapatılır.
      for (const k of this.worlds.list) if (!this.list.some((w) => w.key === keyOf(k.dir))) { this.entry(k.dir, k.name).on = true; await this.save(); }
      for (const w of this.list) {
        if (!w.on) continue;
        const s = await fs.stat(path.join(w.dir, 'level.dat')).catch(() => null);
        if (!s || Math.round(s.mtimeMs) === w.seen) continue; // son bakıştan beri kaydedilmemiş
        const open = await isOpen(w.dir);
        if (open && this.now() - (w.snaps.at(-1)?.at ?? 0) < this.everyMs) continue;
        await this.take(w, open ? 'oyunda' : 'cikis').then(() => { this.error = null; }, (e) => { this.error = e.message; });
        if (!open && !this.error) w.seen = Math.round(s.mtimeMs);
        this.emit('change');
      }
    } finally { this.ticking = false; }
    // Eski yedekler de sırayla denetlenir: bakış başına bir tane, en yeniden başlayarak.
    const left = this.list.flatMap((w) => w.snaps.filter((s) => s.ok === undefined).map((s) => ({ w, s }))).sort((a, b) => b.s.at - a.s.at)[0];
    if (left) await this.check(left.w, left.s);
  }
  /** Yedek gerçekten açılabiliyor mu? Her parça okunur ve içeriği adıyla karşılaştırılır. Sağlam yedeklerle ortak parçalar yeniden okunmaz. */
  check(w, s) {
    this.checking = (this.checking ?? Promise.resolve()).then(() => this.verify(w, s)).catch(() => {});
    return this.checking;
  }
  async verify(w, s) {
    if (s.ok !== undefined || this.stopped || !w.snaps.includes(s)) return;
    const good = new Set(), bad = [];
    for (const x of this.list) for (const y of x.snaps) if (y.ok === true) for (const f of await this.read(x, y.at).catch(() => [])) good.add(f.h);
    const list = await this.read(w, s.at).catch(() => null), read = async (h) => { const b = await fs.readFile(this.blob(h)).then((z) => inflate(z)); if (createHash('sha256').update(b).digest('hex') !== h) throw new Error('DUNYA_BOZUK'); return b; };
    for (const { h } of list ?? []) {
      if (good.has(h)) continue;
      const t0 = Date.now();
      try { await read(h); good.add(h); } catch (e) { if (['EBUSY', 'EPERM', 'EMFILE', 'ENOMEM'].includes(e.code)) return; bad.push(h); } // geçici engel: sonra yeniden bakılır
      if (this.stopped || !w.snaps.includes(s)) return;
      await new Promise((r) => setTimeout(r, (Date.now() - t0) * this.rest)); // oyun aynı bilgisayarda sürüyor olabilir
    }
    const level = list?.find((f) => f.n === 'level.dat');
    let ok = Boolean(level) && !bad.length;
    if (ok) try { readLevel(await read(level.h)); } catch { ok = false; }
    if (!w.snaps.includes(s)) return; // bu arada eskidi ve silindi
    s.ok = ok;
    // Bozuk parça kaldırılır ki bir sonraki yedek onu dünyanın kendisinden yeniden alsın.
    for (const h of bad) { this.bytes -= (await fs.stat(this.blob(h)).catch(() => null))?.size ?? 0; await fs.rm(this.blob(h), { force: true }).catch(() => {}); }
    await this.save();
    if (!ok) this.emit('bad', { name: w.name, at: s.at });
    this.emit('change');
  }
  /** Değişen bir şey yoksa yeni yedek oluşmaz. */
  /** Açık sunucudaki dünyanın yedeği; dir: dünyanın Minecraft'taki klasörü. */
  live(dir, name, from, why = 'elle') { return this.snap(this.entry(dir, name), why, from); }
  of(dir) { return this.list.find((x) => x.key === keyOf(dir)) ?? null; }
  take(w, why) { return this.worlds.run(why === 'elle' ? 'Dünya yedekleniyor' : null, () => this.snap(w, why)); }

  /** from: dünya o an sunucuda açıksa dosyaların okunacağı yer. */
  async snap(w, why, from = w.dir) {
    for (let i = 0; i < 4; i++) {
      if (i) await new Promise((r) => setTimeout(r, this.waitMs));
      const before = await files(from), print = printOf(before), last = w.snaps.at(-1);
      if (last?.print === print && last.ok !== false) return last;
      const size = before.reduce((s, f) => s + f.size, 0), disk = await fs.statfs(this.worlds.savesDir()).catch(() => null);
      if (disk && disk.bavail * disk.bsize < size + 2 * 1024 ** 3) throw new Error('DISK_DOLU');
      const old = new Map((last ? await this.read(w, last.at).catch(() => []) : []).map((f) => [f.n, f])), out = [];
      try {
        for (const f of before) {
          const p = old.get(f.name);
          out.push(p && p.s === f.size && p.m === f.mtime && await exists(this.blob(p.h)) ? p : { n: f.name, s: f.size, m: f.mtime, h: await this.put(f.full) });
        }
        // Oyun bu sırada yazdıysa dosyalar birbirini tutmayabilir; sakin bir anda yeniden denenir.
        if (printOf(await files(from)) !== print) continue;
      } catch (e) { if (['ENOENT', 'EBUSY'].includes(e.code)) continue; throw e; }
      const snap = { at: Math.max(this.now(), (last?.at ?? 0) + 1), why, print, size };
      await fs.mkdir(path.dirname(this.manifest(w, snap.at)), { recursive: true });
      await fs.writeFile(this.manifest(w, snap.at), JSON.stringify(out));
      w.snaps.push(snap);
      w.name = cleanWorldName(await fs.readFile(path.join(w.dir, 'level.dat')).then((b) => readLevel(b).name).catch(() => null) ?? w.name);
      await this.prune(w);
      await this.save();
      this.emit('change');
      this.check(w, snap);
      return snap;
    }
    throw new Error('DUNYA_ACIK');
  }
  /** Dosya meşgulse kısa aralıklarla yeniden dener; olmayan ya da bozuk liste boş sayılır. */
  async sureRead(w, at) {
    for (let i = 1; ; i++) {
      try { return await this.read(w, at); } catch (e) {
        if (e.code === 'ENOENT' || e instanceof SyntaxError) return [];
        if (i === 5) throw e;
        await new Promise((r) => setTimeout(r, 40 * i * i));
      }
    }
  }
  read(w, at) { return fs.readFile(this.manifest(w, at), 'utf8').then(JSON.parse); }
  async put(file) {
    const b = await fs.readFile(file), h = createHash('sha256').update(b).digest('hex'), dest = this.blob(h);
    if (await exists(dest)) return h;
    const z = await deflate(b, { level: 3 });
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(`${dest}.yeni`, z);
    await moveFile(`${dest}.yeni`, dest);
    this.bytes += z.length;
    return h;
  }

  /** Eskileri siler; toplam yer sınırı aşılırsa her dünyanın son iki yedeği kalana dek en eskilerden başlar. */
  async prune(w) {
    const wanted = keepList(w.snaps, this.now()), keep = w.snaps.filter((s) => s === this.hold || wanted.includes(s));
    let gone = w.snaps.filter((s) => !keep.includes(s)).map((s) => [w, s]);
    w.snaps = keep;
    if (gone.length) await this.sweep(gone);
    while (this.bytes > this.maxBytes) {
      const old = this.list.filter((x) => x.snaps.length > 2 && x.snaps[0] !== this.hold).sort((a, b) => a.snaps[0].at - b.snaps[0].at)[0];
      if (!old) break;
      gone = [[old, old.snaps.shift()]];
      await this.sweep(gone);
    }
  }
  /** Yedekleri ve artık hiçbir yedeğin kullanmadığı parçaları siler. */
  async sweep(gone) {
    const used = new Set();
    let sure = true; // kalan bir yedeğin listesi o an okunamıyorsa (virüs taraması gibi) hiçbir parça silinmez: ona ait olabilir
    for (const w of this.list) for (const s of w.snaps) for (const f of await this.sureRead(w, s.at).catch(() => { sure = false; return []; })) used.add(f.h);
    for (const [w, s] of gone) {
      const l = await this.read(w, s.at).catch(() => []);
      await fs.rm(this.manifest(w, s.at), { force: true });
      if (sure) for (const { h } of l) if (!used.has(h)) { used.add(h); const n = (await fs.stat(this.blob(h)).catch(() => null))?.size ?? 0; await fs.rm(this.blob(h), { force: true }); this.bytes -= n; }
    }
  }
  /** Dünyanın yalnız son n yedeği kalır. */
  thin(dir, n) {
    return this.worlds.run('Yedekler siliniyor', async () => {
      const w = this.of(dir);
      if (!w || w.snaps.length <= n) return;
      const gone = w.snaps.slice(0, -n).map((s) => [w, s]);
      w.snaps = w.snaps.slice(-n);
      await this.sweep(gone);
      await this.save();
    }).finally(() => this.emit('change'));
  }
  forget(key) {
    return this.worlds.run('Yedekler siliniyor', async () => {
      const w = this.list.find((x) => x.key === key);
      if (!w) return;
      const gone = w.snaps.map((s) => [w, s]);
      Object.assign(w, { snaps: [], on: false });
      await this.sweep(gone);
      await this.save();
    }).finally(() => this.emit('change'));
  }

  /** Dünyayı o ana döndürür. Şimdiki hâli önce yedeklenir; dünya silinmiş olsa da geri gelir. */
  restore(key, at) {
    return this.worlds.run('Dünya o ana döndürülüyor', async () => {
      const w = this.list.find((x) => x.key === key), s = w?.snaps.find((x) => x.at === at);
      if (!s) throw new Error('YEDEK_YOK');
      const here = await exists(path.join(w.dir, 'level.dat')), root = path.dirname(path.dirname(w.dir)), fresh = path.join(root, `.nearlan-yeni-${key}`), old = path.join(root, `.nearlan-eski-${key}`);
      if (await isOpen(w.dir)) throw new Error('DUNYA_ACIK');
      const list = await this.read(w, at).catch(() => { throw new Error('YEDEK_YOK'); });
      this.hold = s; // dönülecek yedek, şimdiki hâl saklanırken silinmesin
      await fs.rm(fresh, { recursive: true, force: true });
      try {
        if (here) await this.snap(w, 'geri');
        for (const [i, f] of list.entries()) {
          const dest = path.join(fresh, ...f.n.split('/'));
          if (!dest.startsWith(fresh + path.sep)) throw new Error('DUNYA_BOZUK');
          const b = await fs.readFile(this.blob(f.h)).then((z) => inflate(z)).catch(() => { throw new Error('DUNYA_BOZUK'); });
          if (createHash('sha256').update(b).digest('hex') !== f.h) throw new Error('DUNYA_BOZUK');
          await fs.mkdir(path.dirname(dest), { recursive: true });
          await fs.writeFile(dest, b);
          this.worlds.step('Dünya o ana döndürülüyor', (i + 1) / list.length);
        }
        readLevel(await fs.readFile(path.join(fresh, 'level.dat')).catch(() => { throw new Error('DUNYA_BOZUK'); }));
        await this.worlds.swapIn(w.dir, fresh, old);
        w.seen = Math.round((await fs.stat(path.join(w.dir, 'level.dat'))).mtimeMs); // oynanana dek yeniden yedeklenmesin
      } finally { this.hold = null; await fs.rm(fresh, { recursive: true, force: true }).catch(() => {}); }
      await this.worlds.save();
      await fs.rm(old, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
      await this.save();
      await this.worlds.scan();
    }).finally(() => this.emit('change'));
  }
}
