// Kişinin kendi yaptığı mod paketleri: ad, Minecraft sürümü, yükleyici ve mod listesi.
// Kullanılan paket mod klasörüyle bağlıdır: modlarda yapılan değişiklik pakete de işlenir.
import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { isLoader, isLoaderVersion, isMcVersion } from './mod-list.js';
import { safeJar, writeAtomic } from './mods.js';

export const MAX_PACKS = 50;
const cleanName = (s) => String(s ?? '').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40);
const okMod = (m) => typeof m?.project === 'string' && typeof m.version === 'string' && typeof m.url === 'string' && typeof m.sha512 === 'string' && m.size > 0 && safeJar(m.file);

export class MyPacks extends EventEmitter {
  /** mods: ModManager */
  constructor({ dataDir, mods }) {
    super();
    Object.assign(this, { file: path.join(dataDir, 'paketlerim.json'), mods, list: [] });
    mods.on('change', () => this.follow().catch(() => {}));
  }
  async load() {
    const l = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null);
    this.list = (Array.isArray(l) ? l : []).filter((p) => /^[0-9a-f]{12}$/.test(p?.id) && cleanName(p.name) && isMcVersion(p.mc) && isLoader(p.type) && Array.isArray(p.mods)).slice(0, MAX_PACKS)
      .map((p) => ({ id: p.id, name: cleanName(p.name), mc: p.mc, type: p.type, loader: isLoaderVersion(p.loader, p.type) ? p.loader : null, mods: p.mods.filter(okMod).map((m) => ({ ...m, needs: Array.isArray(m.needs) ? m.needs : [] })) }));
  }
  /** Yazmalar sıraya girer; art arda değişiklikte dosya yarım kalmaz. */
  save() {
    this.writing = (this.writing ?? Promise.resolve()).catch(() => {}).then(async () => {
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      await writeAtomic(this.file, JSON.stringify(this.list, null, 2));
    });
    this.emit('change');
    return this.writing;
  }
  get(id) {
    const p = this.list.find((x) => x.id === id);
    if (!p) throw new Error('Bu mod paketi artık yok.');
    return p;
  }
  active(id) { return this.mods.state.own === id; }
  view() {
    return this.list.map(({ id, name, mc, type, mods }) => ({ id, name, mc, type, active: this.active(id), mods: mods.map((m) => this.mods.brief(m)) }));
  }
  /** Kullanılan paket, mod klasörünün son hâlini izler. */
  async follow() {
    const { own, mc, type, loader, mods } = this.mods.state, p = own && !this.mods.busy ? this.list.find((x) => x.id === own) : null;
    if (!p) return;
    const now = { mc, type, loader, mods: structuredClone(mods) };
    if (JSON.stringify(now) === JSON.stringify({ mc: p.mc, type: p.type, loader: p.loader, mods: p.mods })) return;
    Object.assign(p, now);
    await this.save();
  }

  /** fill: şu an kurulu modlar da pakete konur. */
  async create({ name, fill = false } = {}) {
    name = cleanName(name);
    if (!name) throw new Error('Önce pakete bir ad ver.');
    if (this.list.length >= MAX_PACKS) throw new Error(`En fazla ${MAX_PACKS} mod paketin olabilir.`);
    if (this.list.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw new Error('Bu adda bir paketin zaten var.');
    const { mc, type, loader, mods } = this.mods.state;
    if (!mc) throw new Error('MC_YOK');
    const p = { id: randomBytes(6).toString('hex'), name, mc, type, loader: fill ? loader : null, mods: fill ? structuredClone(mods) : [] };
    this.list.push(p);
    await this.save();
    return p.id;
  }
  /** Paketi siler; kurulu modlar yerinde kalır. */
  async remove(id) {
    this.get(id);
    this.list = this.list.filter((p) => p.id !== id);
    if (this.active(id)) { this.mods.state.own = null; await this.mods.save(); }
    await this.save();
  }
  add(id, project) {
    if (this.active(id)) return this.mods.add(project);
    return this.mods.run('Mod aranıyor', async () => { const p = this.get(id); p.mods = await this.mods.withMod(p, project); await this.save(); });
  }
  drop(id, project) {
    if (this.active(id)) return this.mods.remove(project);
    return this.mods.run('Mod kaldırılıyor', async () => { const p = this.get(id); p.mods = this.mods.withoutMod(p.mods, project); await this.save(); });
  }
  setVersion(id, mc, { type, force = false } = {}) {
    if (this.active(id)) return this.mods.setVersion(mc, { type, force });
    return this.mods.run('Modlar aranıyor', async () => {
      const p = this.get(id), to = await this.mods.target(mc, type ?? p.type, p.type), r = await this.mods.convert(p.mods, to.mc, to.type);
      if (r.missing.length && !force) return { mc: to.mc, missing: r.missing };
      Object.assign(p, { mc: to.mc, type: to.type, loader: null, mods: r.mods });
      await this.save();
      return { mc: to.mc };
    });
  }
  /** Mod klasörünü bu paketin listesine getirir. */
  use(id) {
    return this.mods.run('Mod paketi kuruluyor', async () => {
      const p = this.get(id), { mods } = this;
      if (!p.mods.length) throw new Error('Önce pakete en az bir mod ekle.');
      await mods.apply({ mc: p.mc, type: p.type, loader: p.loader, mods: structuredClone(p.mods), pack: null, extra: [], own: id });
      await mods.place([]);
      mods.versions = await mods.supported(p.type).catch(() => mods.versions);
    });
  }
  /** Paketin modlarını klasörden kaldırır; paket durur. */
  leave() {
    return this.mods.run('Modlar kaldırılıyor', () => this.mods.apply({ ...this.mods.state, mods: [], pack: null, extra: [], own: null }));
  }
}
