// Odada dosya gönderme: paylaşan yalnızca duyurur, isteyen "İndir"e basınca dosya doğrudan ondan gelir.
import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { cleanFileName } from './room-host.js';

export const MAX_SHARED = 4 * 1024 ** 3;
/** Çift tıklayınca program çalıştırabilen türler; arayüz ayrıca uyarır. */
export const isRisky = (name) => /\.(exe|msi|msix|appx|bat|cmd|com|scr|pif|ps1|psm1|vbs|vbe|js|jse|wsf|hta|jar|lnk|url|reg|dll|cpl|iso|img|vhdx?)$/i.test(name);

export class FileShare extends EventEmitter {
  /** saveDir(): indirilenlerin konacağı klasör; fetch(peer, istek, seçenekler): PeerNode.fetch */
  constructor({ saveDir, fetch }) {
    super();
    Object.assign(this, { saveDir, fetch });
    this.mine = new Map(); // kimlik -> { file, size, mtime }
    this.jobs = new Map(); // kimlik -> { pct, state: 'iniyor'|'bitti'|'hata', file, error }
  }
  async offer(file) {
    const s = await fs.stat(file).catch(() => null);
    if (!s?.isFile()) throw new Error('DOSYA_YOK');
    if (s.size > MAX_SHARED) throw new Error('DOSYA_BUYUK');
    const id = randomBytes(16).toString('hex');
    this.mine.set(id, { file, size: s.size, mtime: s.mtimeMs });
    return { id, name: cleanFileName(path.basename(file)), size: s.size };
  }
  /** Paylaşıldıktan sonra değişen dosya gönderilmez. */
  async serve(id) {
    const f = this.mine.get(id), s = f && await fs.stat(f.file).catch(() => null);
    if (!s || s.size !== f.size || s.mtimeMs !== f.mtime) throw new Error('DOSYA_YOK');
    return { file: f.file, size: f.size };
  }
  async download(peer, { id, name, size }) {
    if (this.jobs.get(id)?.state === 'iniyor') return;
    const abort = new AbortController(), job = { pct: 0, state: 'iniyor', file: null, error: null, abort };
    this.jobs.set(id, job);
    this.emit('change');
    const dir = this.saveDir(), clean = cleanFileName(name), part = path.join(dir, `${id}.parca`);
    try {
      await fs.mkdir(dir, { recursive: true });
      const r = await this.fetch(peer, { t: 'dosya', id }, { dest: part, maxSize: size, signal: abort.signal, onProgress: (p) => { const v = Math.floor(p * 100); if (v !== job.pct) { job.pct = v; this.emit('change'); } } });
      if (r.size !== size) throw new Error('BOYUT_UYUSMADI');
      const ext = path.extname(clean), base = clean.slice(0, clean.length - ext.length);
      let to = path.join(dir, clean);
      // Var olan dosyanın üstüne yazılmaz.
      for (let i = 2; ; i++) { try { await fs.link(part, to); break; } catch (e) { if (e.code !== 'EEXIST') { if (await fs.stat(to).catch(() => null)) throw e; await fs.rename(part, to); break; } to = path.join(dir, `${base} (${i})${ext}`); } }
      await fs.rm(part, { force: true });
      // Windows bu dosyayı internetten inmiş saysın; SmartScreen ve antivirüs ona göre davransın.
      await fs.writeFile(`${to}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n').catch(() => {});
      Object.assign(job, { state: 'bitti', pct: 100, file: to });
      return to;
    } catch (e) {
      await fs.rm(part, { force: true }).catch(() => {});
      if (abort.signal.aborted) this.jobs.delete(id); else Object.assign(job, { state: 'hata', error: e.message });
      throw e;
    } finally { this.emit('change'); }
  }
  cancel(id) { this.jobs.get(id)?.abort.abort(); }
  /** Odadan çıkınca paylaşımlar biter. */
  clear() {
    for (const j of this.jobs.values()) if (j.state === 'iniyor') j.abort.abort();
    this.mine.clear();
    this.jobs.clear();
  }
  view() { return Object.fromEntries([...this.jobs].map(([id, { pct, state, error }]) => [id, { pct, state, error }])); }
}
