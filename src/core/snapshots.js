// Çalışan sunucunun ara yedekleri. Her yedek yalnızca bir öncekine göre değişen 4 KB'lık parçaları taşır (Minecraft bölge dosyaları da 4 KB'lıktır).
// Yama dosyası: [değişen parçalar][JSON özet][özetin uzunluğu, 4 bayt]
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { several } from './disk.js';
import { files } from './worlds.js';
import { MAX_PATCH } from './mc-room.js';

const BLOCK = 4096, KEEP = 50, MAX_FILE = 1024 ** 3, MAX_HEAD = 32 * 1024 * 1024;
/** Dünyanın yanında taşınan küçük sunucu dosyaları (yetkililer, yasaklar, ad listesi). */
const SIDE = ['ops.json', 'usercache.json', 'whitelist.json', 'banned-players.json', 'nearlan-oyuncu.json'];
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
const sha = (b) => createHash('sha256').update(b).digest('hex');

export function safeName(n) {
  if (typeof n !== 'string' || n.length > 240) return false;
  if (SIDE.includes(n)) return true;
  const p = n.split('/');
  return p.length > 1 && p[0] === 'world' && !/[\\:*?"<>|\x00-\x1f]/.test(n) && p.every((x) => x && x !== '.' && x !== '..' && !/[. ]$/.test(x) && !RESERVED.test(x));
}
/** Sunucu klasöründe yedeğe giren dosyalar. */
async function tree(dir) {
  // Okunamayan dünya boş sayılmaz: yoksa yedek, taşıyanlardaki bütün dünyayı sildirirdi.
  const out = (await files(path.join(dir, 'world')).catch((e) => { if (e.code === 'ENOENT') return []; throw e; })).map((f) => ({ ...f, name: `world/${f.name}` }));
  for (const n of SIDE) { const full = path.join(dir, n), s = await fs.stat(full).catch(() => null); if (s?.isFile()) out.push({ name: n, full, size: s.size, mtime: Math.round(s.mtimeMs) }); }
  return out.filter((f) => safeName(f.name));
}
/** Dosyanın değişip değişmediği bununla anlaşılır. Dosya saati art arda iki yazmayı ayıramayabilir; daha yeni yazılana bir sonraki yedekte yeniden bakılır. */
const keyOf = (f) => `${f.size}|${f.mtime}`, seenAs = (f) => (Math.abs(Date.now() - f.mtime) > 1000 ? keyOf(f) : '');
const at = (dir, name) => path.join(dir, ...name.split('/')), inWorld = (n) => n.startsWith('world/');
async function put(file, data) { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, data); }

/** Listelendikten sonra silinen dosya hata değildir. */
const gone = (e) => { if (e.code === 'ENOENT') return false; throw e; };

/** Farklı parçalar: [[ilk, adet]] */
export function changedBlocks(now, old) {
  const out = [];
  for (let i = 0; i * BLOCK < now.length; i++) {
    const a = now.subarray(i * BLOCK, (i + 1) * BLOCK), b = old?.subarray(i * BLOCK, (i + 1) * BLOCK);
    if (b && a.equals(b)) continue;
    const last = out.at(-1);
    if (last && last[0] + last[1] === i) last[1]++; else out.push([i, 1]);
  }
  return out;
}

class Writer {
  constructor(file) { this.file = file; this.h = createHash('sha256'); this.size = 0; }
  async open() { await fs.mkdir(path.dirname(this.file), { recursive: true }); this.fh = await fs.open(this.file, 'w'); return this; }
  async write(b) { if (!b.length) return; await this.fh.write(b); this.h.update(b); this.size += b.length; if (this.size > MAX_PATCH) throw new Error('DUNYA_BUYUK'); }
  async end(head) {
    const j = Buffer.from(JSON.stringify(head)), n = Buffer.alloc(4);
    n.writeUInt32LE(j.length);
    await this.write(j);
    await this.write(n);
    await this.fh.close();
    return { no: head.no, size: this.size, sha256: this.h.digest('hex') };
  }
}

/** Sunucunun tarafı: yedekleri çıkarır ve isteyene verir. */
export class Snapshots {
  constructor(dir) { this.dir = dir; this.home = path.join(dir, '.anlik'); this.copy = path.join(this.home, 'kopya'); this.index = new Map(); this.patches = []; this.no = 0; this.first = 0; this.at = 0; }
  /** Başlangıç: sunucu açılmadan önceki hâl. Yedeği taşıyanlar da aynı hâlden başlar. */
  async init(no = 0) {
    await fs.rm(this.home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    this.no = this.first = no;
    await this.base();
  }
  /** Dosyaların listesi. Var olan dünya birden yok olduysa bu bir silme değil, sorundur; taşıyanlardaki dünya silinmesin. */
  async look() {
    const all = await tree(this.dir), here = all.some((f) => inWorld(f.name));
    if (!here && this.had) throw new Error('YEDEK_BOZUK');
    this.had = here;
    return all;
  }
  async base(all) {
    all ??= await this.look();
    this.index.clear();
    await several(all, 8, async (f) => { const as = seenAs(f); await fs.mkdir(path.dirname(at(this.copy, f.name)), { recursive: true }); if (await fs.copyFile(f.full, at(this.copy, f.name)).then(() => true, gone)) this.index.set(f.name, as); });
  }
  file(no) { return path.join(this.home, `${no}.yama`); }
  view() { return { no: this.no, ilk: this.first, at: this.at, yamalar: this.patches }; }
  /** Değişenleri yeni bir yedek yapar. Dosyalar bu sırada değişmemelidir. */
  async take() {
    if (this.broken) return this.again();
    const no = this.no + 1, w = await new Writer(this.file(no)).open();
    try { return await this.write(no, w); } catch (e) {
      // Kopyanın bir kısmı ilerledi, yaması yok: bundan sonra ona göre fark alınırsa bozuk yedek çıkar.
      this.broken = true;
      await w.fh.close().catch(() => {});
      await fs.rm(w.file, { force: true }).catch(() => {});
      throw e;
    }
  }
  /** Yarım kalan yedekten sonra: kopya baştan alınır, taşıyanlar bütün dünyayı yeniden ister. */
  async again() {
    const all = await this.look(); // dünya hâlâ okunamıyorsa elimizdeki kopya silinmez
    await fs.rm(this.copy, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    await this.base(all);
    for (const p of this.patches.splice(0)) await fs.rm(this.file(p.no), { force: true });
    this.no += 1;
    this.first = this.no;
    this.at = Date.now();
    this.broken = false;
    return { no: this.no, size: 0 };
  }
  async write(no, w) {
    const list = [], seen = new Set();
    for (const f of await this.look()) {
      seen.add(f.name);
      if (this.index.get(f.name) === keyOf(f)) continue;
      const as = seenAs(f);
      const now = await fs.readFile(f.full).catch(gone);
      if (!now) { seen.delete(f.name); continue; }
      const old = await fs.readFile(at(this.copy, f.name)).catch(() => null), r = changedBlocks(now, old);
      this.index.set(f.name, as);
      if (!r.length && old?.length === now.length) continue;
      for (const [i, n] of r) await w.write(now.subarray(i * BLOCK, (i + n) * BLOCK));
      list.push({ n: f.name, s: now.length, r, h: sha(now) });
      await put(at(this.copy, f.name), now);
    }
    const del = [...this.index.keys()].filter((n) => !seen.has(n));
    for (const n of del) { this.index.delete(n); await fs.rm(at(this.copy, n), { force: true }); }
    const p = await w.end({ v: 1, no, files: list, del });
    this.no = no;
    this.at = Date.now();
    this.patches.push(p);
    for (const old of this.patches.splice(0, Math.max(0, this.patches.length - KEEP))) await fs.rm(this.file(old.no), { force: true });
    if (this.patches.length === KEEP) this.first = this.patches[0].no - 1;
    return p;
  }
  /** Sonradan katılan ya da yedeği bozulan için: bütün dünya tek dosyada. */
  async full() {
    const { no } = this, out = path.join(this.home, `tam-${no}.yama`);
    this.fulls ??= new Map();
    if (!this.fulls.has(no)) {
      const job = (async () => {
        if (this.broken) throw new Error('YOK'); // kopya yarım; bir sonraki yedekte tamamlanır
        const w = await new Writer(out).open(), list = [];
        for (const f of await tree(this.copy)) { const b = await fs.readFile(f.full); await w.write(b); list.push({ n: f.name, s: b.length, r: changedBlocks(b, null), h: sha(b) }); }
        return { ...(await w.end({ v: 1, no, full: true, files: list, del: [] })), file: out };
      })();
      this.fulls.set(no, job);
      job.catch(() => { if (this.fulls.get(no) === job) this.fulls.delete(no); }); // bir sonraki istek yeniden denesin
      for (const k of [...this.fulls.keys()]) if (k !== no) { this.fulls.delete(k); await fs.rm(path.join(this.home, `tam-${k}.yama`), { force: true }).catch(() => {}); }
    }
    return this.fulls.get(no);
  }
  clear() { return fs.rm(this.home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {}); }
}

/** Yedeği taşıyanın tarafı: yamayı kendi kopyasına uygular ve her dosyanın özetini denetler. Dönüş: yeni yedek numarası. */
export async function applyPatch(dir, file, { from }) {
  const fh = await fs.open(file, 'r');
  try {
    const { size } = await fh.stat(), n = Buffer.alloc(4);
    await fh.read(n, 0, 4, size - 4);
    const len = n.readUInt32LE();
    if (size < 4 || len > MAX_HEAD || len > size - 4) throw new Error('YEDEK_BOZUK');
    const j = Buffer.alloc(len);
    await fh.read(j, 0, len, size - 4 - len);
    const head = JSON.parse(j.toString('utf8'));
    if (head?.v !== 1 || !Number.isInteger(head.no) || !Array.isArray(head.files) || !Array.isArray(head.del) || (!head.full && head.no !== from + 1)) throw new Error('YEDEK_BOZUK');
    if (![...head.files.map((f) => f?.n), ...head.del].every(safeName)) throw new Error('YEDEK_BOZUK');
    if (head.full) await fs.rm(path.join(dir, 'world'), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    let pos = 0;
    for (const f of head.files) {
      if (!Number.isInteger(f.s) || f.s < 0 || f.s > MAX_FILE || !Array.isArray(f.r)) throw new Error('YEDEK_BOZUK');
      const old = head.full ? null : await fs.readFile(at(dir, f.n)).catch(() => null), out = Buffer.alloc(f.s);
      old?.copy(out, 0, 0, Math.min(old.length, f.s));
      for (const [i, c] of f.r) {
        const start = i * BLOCK, end = Math.min(f.s, (i + c) * BLOCK);
        if (!Number.isInteger(i) || !Number.isInteger(c) || i < 0 || c < 1 || start >= f.s || pos + end - start > size - 4 - len) throw new Error('YEDEK_BOZUK');
        await fh.read(out, start, end - start, pos);
        pos += end - start;
      }
      if (sha(out) !== f.h) throw new Error('YEDEK_BOZUK');
      await put(at(dir, f.n), out);
    }
    for (const d of head.del) await fs.rm(at(dir, d), { force: true });
    return head.no;
  } catch (e) { throw e instanceof SyntaxError ? new Error('YEDEK_BOZUK', { cause: e }) : e; } finally { await fh.close(); }
}
