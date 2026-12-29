// Hareketli profil fotoğrafları. Her biri 36 karelik tek bir JPEG'dir; özetiyle adlandırılır ve kişinin kendisinden iner.
// Odadakilerinki burada durur, odadan çıkınca silinir. Kişinin kendininki kalır.
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { MAX_SHEET, isMoveKey, isSheet } from './photo.js';

const RETRY = 15000, TRIES = 3;

export class Moving {
  /** fetch(kişi, istek, {dest, maxSize}); mine(): kendi fotoğrafımızın özeti */
  constructor({ dataDir, fetch, mine = () => null, changed = () => {}, now = Date.now }) {
    Object.assign(this, { dir: path.join(dataDir, 'hareketli-fotograflar'), fetch, mine, changed, now });
    this.here = new Set();
    this.failed = new Map(); // özet → { n, at }
    this.busy = false;
  }
  file(key) { return path.join(this.dir, `${key}.jpg`); }
  async load() {
    for (const f of await fs.readdir(this.dir).catch(() => [])) if (/^[0-9a-f]{64}\.jpg$/.test(f)) this.here.add(f.slice(0, 64));
    await this.clear();
  }
  has(key) { return this.here.has(key); }
  async add(bytes) {
    if (!isSheet(bytes)) throw new Error('RESIM_BOZUK');
    const key = createHash('sha256').update(bytes).digest('hex');
    await fs.mkdir(this.dir, { recursive: true });
    await fs.writeFile(this.file(key), bytes);
    this.here.add(key);
    return key;
  }
  /** Diskteki dosya değişmiş olabilir; içi yeniden denetlenir. */
  async get(key) {
    if (!isMoveKey(key) || !this.has(key)) return null;
    const s = await fs.stat(this.file(key)).catch(() => null), b = s && s.size <= MAX_SHEET ? await fs.readFile(this.file(key)) : null;
    if (b && isSheet(b) && createHash('sha256').update(b).digest('hex') === key) return b;
    this.here.delete(key);
    return null;
  }
  /** Bizden isteyene yalnız kendi fotoğrafımız verilir. */
  async serve(key) {
    if (!key || key !== this.mine() || !(await this.get(key))) throw new Error('YOK');
    return { file: this.file(key), size: (await fs.stat(this.file(key))).size };
  }
  /** Odadakilerin eksik fotoğrafları sırayla iner. list: [{ key, peer }] */
  async want(list) {
    if (this.busy) return;
    this.busy = true;
    try {
      for (const { key, peer } of list) {
        const f = this.failed.get(key);
        if (!isMoveKey(key) || !peer || this.has(key) || (f && (f.n >= TRIES || this.now() - f.at < RETRY))) continue;
        const dest = path.join(this.dir, `${key}.parca`);
        try {
          await fs.mkdir(this.dir, { recursive: true });
          await this.fetch(peer, { t: 'hareket', ozet: key }, { dest, maxSize: MAX_SHEET });
          const b = await fs.readFile(dest);
          if (!isSheet(b) || createHash('sha256').update(b).digest('hex') !== key) throw new Error('RESIM_BOZUK');
          await fs.rename(dest, this.file(key));
          this.here.add(key);
          this.failed.delete(key);
          this.changed();
        } catch { this.failed.set(key, { n: (f?.n ?? 0) + 1, at: this.now() }); } finally { await fs.rm(dest, { force: true }).catch(() => {}); }
      }
    } finally { this.busy = false; }
  }
  /** Kendimizinki dışındakiler silinir. */
  async clear() {
    this.failed.clear();
    const keep = this.mine();
    for (const key of this.here) if (key !== keep) { this.here.delete(key); await fs.rm(this.file(key), { force: true }).catch(() => {}); }
  }
}
