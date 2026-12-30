// Shader ve doku paketleri (Minecraft Java): Modrinth'ten bulur, kurar, odadakilerle eşitler.
// Odada yalnızca Modrinth kimlikleri taşınır; eşitleme eksikleri ekler, kimsenin paketini silmez.
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { downloadVerified } from './download.js';
import { moveFile, sumOf } from './disk.js';
import { CDN, MODRINTH, exists, safeFile, writeAtomic } from './mods.js';

export const LOOKS = {
  shader: { folder: 'shaderpacks', search: 'iris', loaders: ['iris', 'optifine', 'canvas', 'vanilla'] },
  doku: { folder: 'resourcepacks', search: 'minecraft', loaders: ['minecraft'] },
};
/** Shader'ı çalıştıran modlar: Iris (Fabric, NeoForge) ve Oculus (Forge). */
export const SHADER_MODS = { fabric: 'YL57xq9U', neoforge: 'YL57xq9U', forge: 'GchcoXML' };
export const MAX_LOOKS = 40;
const MAX_SIZE = 1024 ** 3;
const ID = /^[A-Za-z0-9]{8}$/;
export const isLook = (k) => typeof k === 'string' && Object.hasOwn(LOOKS, k);

/** Karşıdan gelen liste; uymazsa null. */
export function cleanLooks(list) {
  if (!Array.isArray(list) || !list.length || list.length > MAX_LOOKS) return null;
  if (!list.every((x) => isLook(x?.kind) && ID.test(x.project) && ID.test(x.version)) || new Set(list.map((x) => x.project)).size !== list.length) return null;
  return list.map(({ kind, project, version }) => ({ kind, project, version }));
}
export const looksKey = (list) => (list?.length ? createHash('sha256').update(list.map((x) => x.version).sort().join('|')).digest('hex').slice(0, 16) : null);

export class LookManager extends EventEmitter {
  /** mods: klasörü ve Minecraft sürümünü bilen ModManager */
  constructor({ dataDir, mods, fetcher = mods.fetcher, download = downloadVerified }) {
    super();
    Object.assign(this, { file: path.join(dataDir, 'gorunum.json'), mods, fetcher, download });
    this.all = []; // [{ dir, kind, project, version, title, number, file, sha512, size }]
    this.hand = []; // CurseForge'dan elle indirilenler: [{ dir, kind, title, file, sha512 }]. Kimlikleri olmadığı için odayla eşitlenmez.
    this.handFile = path.join(dataDir, 'gorunum-elle.json');
    this.busy = null;
    this.queue = Promise.resolve();
  }
  async load() {
    const s = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null);
    this.all = (Array.isArray(s) ? s : []).filter((x) => isLook(x?.kind) && ID.test(x.project) && ID.test(x.version) && safeFile(x.file, 'zip') && typeof x.sha512 === 'string' && typeof x.dir === 'string');
    const h = await fs.readFile(this.handFile, 'utf8').then(JSON.parse).catch(() => null);
    this.hand = (Array.isArray(h) ? h : []).filter((x) => isLook(x?.kind) && safeFile(x.file, 'zip') && typeof x.title === 'string' && typeof x.sha512 === 'string' && typeof x.dir === 'string');
    await this.tidy();
  }
  get handList() { return this.hand.filter((x) => x.dir === this.mods.dir); }
  saveHand() { return writeAtomic(this.handFile, JSON.stringify(this.hand, null, 2)); }
  async save() { await fs.mkdir(path.dirname(this.file), { recursive: true }); await writeAtomic(this.file, JSON.stringify(this.all, null, 2)); }
  get list() { return this.all.filter((x) => x.dir === this.mods.dir); }
  folder(kind) { return path.join(this.mods.dir, LOOKS[kind].folder); }
  /** Kullanıcının klasörden sildiği paket listede kalmasın. */
  async tidy() {
    const gone = [];
    for (const x of this.list) if (!(await exists(path.join(this.folder(x.kind), x.file)))) gone.push(x);
    if (gone.length) { this.all = this.all.filter((x) => !gone.includes(x)); await this.save(); this.emit('change'); }
    const lost = [];
    for (const x of this.handList) if (!(await exists(path.join(this.folder(x.kind), x.file)))) lost.push(x);
    if (lost.length) { this.hand = this.hand.filter((x) => !lost.includes(x)); await this.saveHand(); this.emit('change'); }
  }
  view() { return { busy: this.busy, key: looksKey(this.list), list: this.list.map(({ kind, project, title, number }) => ({ kind, project, title, number })), hand: this.handList.map(({ kind, title, file }) => ({ kind, title, file })) }; }
  has(sha512) { return [...this.list, ...this.handList].some((x) => x.sha512 === sha512); }
  share() { return cleanLooks(this.list); }
  /** Listedekilerin hepsi bizde aynı sürümle var mı? */
  covers(items) { const have = new Set(this.list.map((x) => x.version)); return items.every((x) => have.has(x.version)); }

  run(text, job) {
    const p = this.queue.then(async () => {
      this.step(text, 0);
      try { return await job(); } finally { this.busy = null; this.emit('change'); }
    });
    this.queue = p.catch(() => {});
    return p;
  }
  step(text, pct) { this.busy = { text, pct: Math.round(pct) }; this.emit('change'); }

  toLook(v, kind, title) {
    const f = v?.files?.find((x) => x.primary) ?? v?.files?.[0];
    if (!f || !safeFile(f.filename, 'zip') || !String(f.url).startsWith(CDN) || !/^[0-9a-f]{128}$/.test(f.hashes?.sha512) || !(f.size > 0 && f.size <= MAX_SIZE) || !v.loaders?.some((l) => LOOKS[kind].loaders.includes(l))) throw new Error('GORUNUM_BOZUK');
    return { kind, project: v.project_id, version: v.id, title: String(title ?? v.name).slice(0, 80), number: String(v.version_number).slice(0, 40), file: f.filename, url: f.url, sha512: f.hashes.sha512, size: f.size };
  }
  /** Seçili Minecraft sürümüne uygun olan; yoksa en yenisi (bu paketler çoğu zaman yine de çalışır). */
  async newest(kind, project) {
    for (const mc of [this.mods.state.mc, null]) {
      const q = new URLSearchParams({ loaders: JSON.stringify([LOOKS[kind].search]), include_changelog: 'false', ...(mc ? { game_versions: JSON.stringify([mc]) } : {}) });
      const list = await this.fetcher(`${MODRINTH}project/${project}/version?${q}`);
      const v = (list ?? []).find((x) => x.version_type === 'release') ?? list?.[0];
      if (v) return v;
    }
    throw new Error('MOD_SURUM_YOK');
  }
  add(kind, project) {
    return this.run('Paket aranıyor', async () => {
      if (!isLook(kind) || !ID.test(project)) throw new Error('GORUNUM_BOZUK');
      const v = await this.newest(kind, project);
      await this.install([this.toLook(v, kind, (await this.mods.titles([project])).get(project))]);
    });
  }
  remove(project) {
    return this.run('Paket kaldırılıyor', async () => {
      const x = this.list.find((i) => i.project === project);
      if (!x) return;
      await this.drop(x);
      this.all = this.all.filter((i) => i !== x);
      await this.save();
    });
  }

  /** Kişinin indirip onayladığı dosyayı klasörüne koyar. Paket çalıştırılmaz, oyun açar. it: found-zip.js'in okuduğu bilgi */
  addFile(it) {
    return this.run('Paket ekleniyor', async () => {
      if (!isLook(it.what) || !safeFile(it.file, 'zip')) throw new Error('GORUNUM_BOZUK');
      await this.mods.scan();
      if (!this.mods.info.found) throw new Error('MC_YOK');
      if (this.has(it.sha512)) throw new Error('GORUNUM_VAR');
      const folder = this.folder(it.what), tmp = path.join(folder, `${it.sha512.slice(0, 16)}.nearlan`);
      let { file } = it;
      await fs.mkdir(folder, { recursive: true });
      try {
        await fs.copyFile(it.full, tmp).catch((e) => { throw e.code === 'ENOENT' ? new Error('ELLE_YOK') : e; });
        if ((await sumOf(tmp, 'sha512')) !== it.sha512) throw new Error('HASH_UYUSMADI');
        while (await exists(path.join(folder, file))) file = file.replace(/\.zip$/i, '-2.zip');
        await moveFile(tmp, path.join(folder, file));
      } finally { await fs.rm(tmp, { force: true }).catch(() => {}); }
      this.hand = [...this.hand, { dir: this.mods.dir, kind: it.what, title: it.title, file, sha512: it.sha512 }];
      await this.saveHand();
    });
  }
  removeFile(kind, file) {
    return this.run('Paket kaldırılıyor', async () => {
      const x = this.handList.find((i) => i.kind === kind && i.file === file);
      if (!x) return;
      await this.drop(x);
      this.hand = this.hand.filter((i) => i !== x);
      await this.saveHand();
    });
  }

  /** Paylaşılan listenin içeriğini Modrinth'ten öğrenir. skipMissing: bulunamayanlar atlanır (mod paketinin içinden gelenler). */
  async lookup(items, { skipMissing = false } = {}) {
    const l = cleanLooks(items);
    if (!l) throw new Error('MOD_LISTE_BOZUK');
    const got = await this.mods.versionsOf(l.map((x) => x.version)), names = await this.mods.titles(l.map((x) => x.project));
    return l.flatMap((w) => {
      const v = got.find((x) => x.id === w.version && x.project_id === w.project);
      try { if (!v) throw new Error('MOD_LISTE_BOZUK'); return [this.toLook(v, w.kind, names.get(w.project))]; } catch (e) { if (skipMissing) return []; throw e; }
    });
  }
  missing(items) { const have = new Set(this.list.map((x) => x.version)); return items.filter((x) => !have.has(x.version)); }
  async preview(items) {
    const l = this.missing(await this.lookup(items));
    return { key: looksKey(items), mb: Math.round(l.reduce((s, x) => s + x.size, 0) / 1e5) / 10, add: l.map((x) => x.title), shader: l.some((x) => x.kind === 'shader') };
  }
  sync(items, options) { return this.run('Paketler alınıyor', async () => this.install(this.missing(await this.lookup(items, options)))); }

  async install(items) {
    await this.mods.scan();
    if (!this.mods.info.found) throw new Error('MC_YOK');
    const dir = this.mods.dir, total = items.reduce((s, x) => s + x.size, 0) || 1;
    let done = 0;
    for (const x of items) {
      const folder = this.folder(x.kind), old = this.list.find((i) => i.project === x.project);
      let file = x.file;
      if (old?.file !== file && await this.taken(folder, file, x.sha512)) file = file.replace(/\.zip$/i, '-nearlan.zip');
      const signal = AbortSignal.timeout(30000 + Math.ceil(x.size / 50));
      await this.download({ url: x.url, sha512: x.sha512, boyut: x.size, dest: path.join(folder, file), signal, onProgress: (p) => this.step(`İndiriliyor: ${x.title}`, (100 * (done + p * x.size)) / total) })
        .catch((e) => { throw signal.aborted ? new Error('INDIRME_BAGLANTI') : ['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? new Error('MC_ACIK') : e; });
      done += x.size;
      if (old && old.file !== file) await this.drop(old).catch(() => {}); // oyunda açık olan eski sürüm kalabilir
      this.all = [...this.all.filter((i) => i !== old), { dir, kind: x.kind, project: x.project, version: x.version, title: x.title, number: x.number, file, sha512: x.sha512, size: x.size }];
      await this.save();
    }
  }
  /** Aynı adda, içeriği farklı ve bizim olmayan bir dosya var mı? */
  async taken(folder, file, sha512) {
    const f = path.join(folder, file);
    return (await exists(f)) && (await sumOf(f, 'sha512')) !== sha512;
  }
  async drop({ kind, file, sha512 }) {
    const f = path.join(this.folder(kind), file);
    if (!(await exists(f)) || (await sumOf(f, 'sha512')) !== sha512) return; // kullanıcı değiştirmiş, dokunma
    try { await fs.rm(f); } catch (e) { throw new Error(['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? 'MC_ACIK' : e.message); }
  }
}
