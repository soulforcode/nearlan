// Sohbetteki resimler ve oyunun ekran görüntüleri. Önce küçük önizleme gelir, büyüğü ancak resme tıklanınca iner.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';

const MB = 1024 * 1024;
export const MAX_PIC = 25 * MB, MAX_THUMB = 600 * 1024;
export const isPic = (name) => typeof name === 'string' && /\.(png|jpe?g|webp|gif)$/i.test(name);
/** Dosyanın gerçekten resim olup olmadığı ilk baytlarından anlaşılır; adına güvenilmez. */
export function picType(b) {
  if (b.length < 12) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return /^GIF8[79]a/.test(b.toString('latin1', 0, 6)) ? 'image/gif' : null;
}

export class ChatPics {
  /** shrink(dosya): küçük JPEG ya da null; files: FileShare; fetch(peer, istek, seçenekler) */
  constructor({ dataDir, files, shrink, fetch }) {
    Object.assign(this, { root: path.join(dataDir, 'gecici', 'resim'), files, shrink, fetch });
    this.small = new Map(); // kimlik → önizleme sözü
    this.big = new Map(); // kimlik → inen dosya
    this.no = 0;
  }
  async thumb(file, size) {
    const b = await Promise.resolve(this.shrink(file)).catch(() => null);
    if (b?.length && b.length <= MAX_THUMB) return b;
    if (size > MAX_THUMB) throw new Error('YOK');
    const all = await fs.readFile(file);
    if (!picType(all)) throw new Error('YOK');
    return all;
  }
  /** Bizden önizleme isteyen kişi; yalnız sohbete gönderdiğimiz resmin. */
  async serve(id) {
    const f = this.files.mine.get(id);
    if (!f || !isPic(f.file)) throw new Error('YOK');
    const { size } = await this.files.serve(id), b = await this.thumb(f.file, size), file = path.join(this.root, `yanit-${++this.no}`);
    await fs.mkdir(this.root, { recursive: true });
    await fs.writeFile(file, b);
    return { file, size: b.length, done: () => fs.rm(file, { force: true }).catch(() => {}) };
  }
  /** Sohbetteki resmin baytları. peer null ise resim bizim. big: tam boyu. */
  async get(peer, { id, name, size }, big) {
    if (!isPic(name) || size > MAX_PIC || !/^[0-9a-f]{32}$/.test(id)) throw new Error('YOK');
    const own = this.files.mine.get(id);
    if (big) {
      const file = own?.file ?? this.big.get(id) ?? this.files.jobs.get(id)?.file;
      if (file) { const b = await fs.readFile(file).catch(() => null); if (b && picType(b)) return b; }
      return this.pull(peer, { t: 'dosya', id }, size, (f) => this.big.set(id, f));
    }
    if (!this.small.has(id)) {
      if (this.small.size > 80) this.small.delete(this.small.keys().next().value);
      const p = own ? this.thumb(own.file, own.size) : this.pull(peer, { t: 'resim', id }, MAX_THUMB);
      this.small.set(id, p);
      p.catch(() => { if (this.small.get(id) === p) this.small.delete(id); });
    }
    return this.small.get(id);
  }
  async pull(peer, req, maxSize, keep) {
    if (!peer) throw new Error('YOK');
    const dest = path.join(this.root, `gelen-${++this.no}`);
    await fs.mkdir(this.root, { recursive: true });
    let ok = false;
    try {
      await this.fetch(peer, req, { dest, maxSize });
      const b = await fs.readFile(dest);
      if (!picType(b)) throw new Error('RESIM_BOZUK');
      if (keep) { keep(dest); ok = true; }
      return b;
    } finally { if (!ok) await fs.rm(dest, { force: true }).catch(() => {}); }
  }
  async clear() { this.small.clear(); this.big.clear(); await fs.rm(this.root, { recursive: true, force: true }).catch(() => {}); }
}

/** Minecraft'ın ekran görüntüsü klasörü. Yeni görüntü yalnız haber verilir, kendiliğinden kimseye gönderilmez. */
export class Shots extends EventEmitter {
  constructor({ dir, on = () => true, everyMs = 2000, now = Date.now }) {
    super();
    Object.assign(this, { dir, on, now, last: null, seen: null, at: null });
    this.timer = setInterval(() => this.look().catch(() => {}), everyMs);
    this.timer.unref?.();
  }
  stop() { clearInterval(this.timer); }
  file(name) { if (!isPic(name) || path.basename(name) !== name) throw new Error('DOSYA_YOK'); return path.join(this.dir(), name); }
  async list(n = 12) {
    const out = [];
    for (const name of await fs.readdir(this.dir()).catch(() => [])) { if (!isPic(name)) continue; const s = await fs.stat(path.join(this.dir(), name)).catch(() => null); if (s?.isFile() && s.size > 0 && s.size <= MAX_PIC) out.push({ name, at: Math.round(s.mtimeMs), size: s.size }); }
    return out.sort((a, b) => b.at - a.at).slice(0, n);
  }
  /** Klasör değiştiyse en yenisine bakılır; oyun resmi yazarken yarım dosya haber verilmez. */
  async look() {
    if (this.looking) return;
    if (!this.on()) { this.seen = null; if (this.last) this.hide(); return; }
    this.looking = true;
    try {
      const dir = this.dir(), s = await fs.stat(dir).catch(() => null), at = `${dir}|${s?.mtimeMs ?? 0}`;
      if (this.seen !== null && at === this.at && !this.half) return;
      this.at = at;
      const [top] = await this.list(1);
      if (this.seen === null) { this.seen = top?.at ?? 0; return; } // odaya girmeden önce çekilenler sayılmaz
      if (!top || top.at <= this.seen) return;
      if (this.half !== `${top.name}|${top.size}`) { this.half = `${top.name}|${top.size}`; return; }
      this.half = null;
      this.seen = top.at;
      this.last = { name: top.name, at: this.now() };
      this.emit('shot', this.last);
      this.emit('change');
    } finally { this.looking = false; }
  }
  hide() { this.last = null; this.emit('change'); }
  /** Beş dakika sonra kendiliğinden kalkar. */
  view() { return this.last && this.now() - this.last.at < 300000 ? this.last : null; }
}
