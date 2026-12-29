// Kaydedilen arayüzler, arka plan resimleri ve videoları. Bunlar özetiyle adlandırılır; hiçbir arayüzün kullanmadığı silinir.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { writeAtomic } from './disk.js';
import { MAX_CLIP, PRESETS, cleanLook, isClip, isPicKey, isPicture, isPreset } from './look.js';

export const MAX_DESIGNS = 40;
const cleanBy = (s) => (typeof s === 'string' ? s.normalize('NFC').replace(/[\p{C}<>]/gu, '').trim().slice(0, 20) : '') || null;

export class Designs {
  constructor({ dataDir }) {
    this.file = path.join(dataDir, 'arayuzler.json');
    this.dir = path.join(dataDir, 'arayuz-resimleri');
    this.list = []; // { id, by: başkasınınsa adı, look }
    this.now = 'hazir:gece';
    this.trial = null; // denenen; kaydedilmez { look, by }
    this.fresh = new Set(); // eklenmiş ama henüz kaydedilmemiş resimler
  }
  async load() {
    const o = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null);
    const seen = new Set();
    this.list = (Array.isArray(o?.list) ? o.list : []).map((x) => ({ id: x?.id, by: cleanBy(x?.by), look: cleanLook(x?.look) })).filter((x) => x.look && typeof x.id === 'string' && /^[0-9a-f-]{36}$/.test(x.id) && !seen.has(x.id) && seen.add(x.id)).slice(0, MAX_DESIGNS);
    this.now = this.has(o?.now) ? o.now : 'hazir:gece';
    await this.prune();
  }
  has(id) { return isPreset(id) || this.list.some((x) => x.id === id); }
  find(id) { return isPreset(id) ? PRESETS[id.slice(6)] : this.list.find((x) => x.id === id)?.look ?? null; }
  /** Ekranda görünen: denenen varsa o. */
  active() { return this.trial?.look ?? this.find(this.now) ?? PRESETS.gece; }
  view() { return { list: this.list, now: this.now, trial: this.trial }; }
  save() { return writeAtomic(this.file, JSON.stringify({ now: this.now, list: this.list }, null, 1)); }

  /** id verilirse onun yerine geçer; dönüş: kimliği. */
  async put({ id = null, look, by = null }) {
    const l = cleanLook(look);
    if (!l || (l.pic && !(await this.hasPic(l.pic)))) throw new Error('ARAYUZ_BOZUK');
    const old = this.list.find((x) => x.id === id);
    if (old) Object.assign(old, { look: l });
    else {
      if (this.list.length >= MAX_DESIGNS) throw new Error('ARAYUZ_COK');
      this.list = [{ id: randomUUID(), by: cleanBy(by), look: l }, ...this.list];
    }
    await this.save();
    return old?.id ?? this.list[0].id;
  }
  async use(id) {
    if (!this.has(id)) throw new Error('ARAYUZ_YOK');
    this.now = id;
    this.trial = null;
    await this.save();
  }
  async remove(id) {
    this.list = this.list.filter((x) => x.id !== id);
    if (!this.has(this.now)) this.now = 'hazir:gece';
    await this.save();
    await this.prune();
  }

  // ---- resimler ----
  /** Resim .jpg, video .webm olarak durur; yoksa null. */
  async picFile(key) {
    if (isPicKey(key)) for (const end of ['jpg', 'webm']) { const f = path.join(this.dir, `${key}.${end}`); if (await fs.stat(f).catch(() => null)) return f; }
    return null;
  }
  async hasPic(key) { return Boolean(await this.picFile(key)); }
  async addPic(bytes) {
    const clip = isClip(bytes);
    if (!clip && !isPicture(bytes)) throw new Error('RESIM_BOZUK');
    const key = createHash('sha256').update(bytes).digest('hex');
    await fs.mkdir(this.dir, { recursive: true });
    if (!(await this.hasPic(key))) await fs.writeFile(path.join(this.dir, `${key}.${clip ? 'webm' : 'jpg'}`), bytes);
    this.fresh.add(key);
    return key;
  }
  /** Diskteki resim de değişmiş olabilir; içi yeniden denetlenir. */
  async pic(key) {
    const f = await this.picFile(key), s = f && await fs.stat(f).catch(() => null);
    if (!s || s.size > MAX_CLIP) return null;
    const b = await fs.readFile(f);
    return (isPicture(b) || isClip(b)) && createHash('sha256').update(b).digest('hex') === key ? b : null;
  }
  async prune() {
    const used = new Set([...this.list.map((x) => x.look.pic), this.trial?.look.pic, ...this.fresh]);
    for (const f of await fs.readdir(this.dir).catch(() => [])) if (/^[0-9a-f]{64}\.(jpg|webm)$/.test(f) && !used.has(f.slice(0, 64))) await fs.rm(path.join(this.dir, f), { force: true }).catch(() => {});
  }
}
