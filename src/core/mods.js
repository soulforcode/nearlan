// Minecraft (Java) modları: Modrinth'ten arar, indirir, yükleyiciyi (Fabric, NeoForge, Forge) ekler ve odadaki listeyle eşitler.
// Oyunun kendisini indirmez: eksik sürümü kişinin kendi Minecraft Launcher'ı ilk açılışta tamamlar.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { downloadVerified, hashFile } from './download.js';
import { LoaderInstaller, loaderVersions, versionId } from './mod-loaders.js';
import { LOADERS, MAX_MODS, cleanShare, isLoader, isLoaderVersion, isMcVersion, joinLoader, shareKey, splitLoader } from './mod-list.js';

const MODRINTH = 'https://api.modrinth.com/v2/';
const FABRIC = 'https://meta.fabricmc.net/v2/versions/loader/';
const CDN = 'https://cdn.modrinth.com/';
const LIBRARIES = ['https://maven.fabricmc.net/', 'https://libraries.minecraft.net/'];
const PROFILE_FILES = ['launcher_profiles.json', 'launcher_profiles_microsoft_store.json'];
const PROFILE_KEY = 'nearlan';
const MAX_JAR = 300 * 1024 * 1024;

const readJson = async (f) => JSON.parse(await fs.readFile(f, 'utf8'));
const exists = async (f) => Boolean(await fs.stat(f).catch(() => null));
async function writeAtomic(file, data) {
  const tmp = `${file}.nearlan`;
  await fs.writeFile(tmp, data);
  await fs.rename(tmp, file);
}
/** Dosya adı dışarıdan gelir; mods klasörünün dışına çıkamaz. */
export function safeJar(name) {
  return typeof name === 'string' && name.length <= 180 && /^[^\\/:*?"<>|\x00-\x1f]+\.jar$/i.test(name) && !name.startsWith('.') && !/^(con|prn|aux|nul|com\d|lpt\d)\./i.test(name);
}

export async function fetchJson(url, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(url, { method, body: body && JSON.stringify(body), headers: { 'User-Agent': 'Nearlan', ...(body ? { 'Content-Type': 'application/json' } : {}) }, signal: AbortSignal.timeout(20000) });
  } catch (e) { throw new Error('MOD_BAGLANTI', { cause: e }); }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(res.status === 429 ? 'MOD_YOGUN' : 'MOD_BAGLANTI');
  return res.json();
}

export class ModManager extends EventEmitter {
  /** fetcher ve download testte değiştirilir. */
  constructor({ dataDir, defaultDir, fetcher = fetchJson, download = downloadVerified, javaRoots, installer = new LoaderInstaller({ dataDir, fetcher, javaRoots }) }) {
    super();
    Object.assign(this, { file: path.join(dataDir, 'modlar.json'), defaultDir, fetcher, download, installer });
    this.state = { dir: null, mc: null, type: 'fabric', loader: null, mods: [], installed: [] };
    this.info = { found: false, launcher: false, local: [], foreign: [] };
    this.games = null; // bütün Minecraft sürümleri
    this.versions = null; // seçili yükleyicinin desteklediği sürümler
    this.loaders = {}; // yükleyici -> (Minecraft sürümü -> yükleyici sürümü)
    this.busy = null;
    this.queue = Promise.resolve();
  }
  get dir() { return this.state.dir ?? this.defaultDir; }
  get modsDir() { return path.join(this.dir, 'mods'); }

  async load() {
    const s = await readJson(this.file).catch(() => null);
    if (s && typeof s === 'object') {
      const ok = (l) => (Array.isArray(l) ? l : []).filter((m) => m && safeJar(m.file) && typeof m.sha512 === 'string');
      const type = isLoader(s.type) ? s.type : 'fabric';
      this.state = {
        dir: typeof s.dir === 'string' ? s.dir : null, mc: isMcVersion(s.mc) ? s.mc : null, type, loader: isLoaderVersion(s.loader, type) ? s.loader : null,
        mods: ok(s.mods).map((m) => ({ ...m, needs: Array.isArray(m.needs) ? m.needs : [] })), installed: ok(s.installed),
      };
    }
    await this.scan();
  }
  async save() {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await writeAtomic(this.file, JSON.stringify(this.state, null, 2));
  }

  view() {
    const { mc, type, loader, mods } = this.state;
    return {
      dir: this.dir, ...this.info, mc, type, loader, versionId: loader && versionId(type, mc, loader), versions: this.versions, busy: this.busy, key: this.key(),
      mods: mods.map(({ project, title, number, auto }) => ({ project, title, number, auto })),
    };
  }
  key() { const { mc, type, loader, mods } = this.state; return shareKey({ mc, mods, loader: joinLoader(type, loader) }); }
  share() {
    const { mc, type, loader, mods } = this.state;
    return cleanShare({ mc, loader: joinLoader(type, loader), mods, other: this.info.foreign });
  }

  /** İşler sırayla yapılır; iki tıklama aynı klasörde çakışmaz. */
  run(text, job) {
    const p = this.queue.then(async () => {
      this.step(text, 0);
      try { return await job(); } finally {
        this.busy = null;
        await this.scan().catch(() => {});
        this.emit('change');
      }
    });
    this.queue = p.catch(() => {});
    return p;
  }
  step(text, pct) { this.busy = { text, pct: pct === null ? null : Math.round(pct) }; this.emit('change'); }

  // ---- bu bilgisayar ----
  async scan() {
    const has = await Promise.all(['launcher_profiles.json', 'launcher_profiles_microsoft_store.json', 'versions', 'options.txt', 'saves', 'mods', 'minecraftinstance.json'].map((f) => exists(path.join(this.dir, f))));
    const local = [];
    for (const n of await fs.readdir(path.join(this.dir, 'versions')).catch(() => [])) if (isMcVersion(n) && await exists(path.join(this.dir, 'versions', n, `${n}.json`))) local.push(n);
    const mine = new Set(this.state.installed.map((m) => m.file.toLowerCase()));
    const files = await fs.readdir(this.modsDir).catch(() => []);
    this.info = { found: has.some(Boolean), launcher: has[0] || has[1] || has[2], local, foreign: files.filter((f) => /\.jar$/i.test(f) && !mine.has(f.toLowerCase())).slice(0, 300) };
  }
  async setDir(dir) {
    return this.run('Klasör okunuyor', async () => {
      const old = this.state;
      if (dir && path.resolve(dir) === path.resolve(this.dir)) return;
      if (path.basename(dir ?? '').toLowerCase() === 'mods') dir = path.dirname(dir);
      // Eski klasördeki modlar yerinde kalır; onları artık Nearlan yönetmez.
      this.state = { ...old, dir, installed: [], mods: [] };
      await this.scan();
      if (!this.info.found) { this.state = old; throw new Error('MC_YOK'); }
      await this.save();
    });
  }

  // ---- sürümler ----
  async open() {
    await this.scan();
    this.versions = await this.supported(this.state.type);
    if (!this.state.mc) this.state.mc = this.pickVersion(this.versions);
    this.emit('change');
  }
  pickVersion(versions) { return versions.find((v) => this.info.local.includes(v)) ?? versions[0] ?? null; }
  /** Yükleyicinin çalıştığı Minecraft sürümleri, yeniden eskiye. */
  async supported(type) {
    if (!this.games) {
      const list = await this.fetcher(`${MODRINTH}tag/game_version`);
      this.games = (list ?? []).filter((v) => v.version_type === 'release' && isMcVersion(v.version) && v.date >= '2019-04-23').map((v) => v.version);
    }
    if (type === 'fabric') return this.games;
    const map = await this.loaderMap(type);
    return this.games.filter((v) => map.has(v));
  }
  async loaderMap(type, fresh = false) {
    if (fresh || !this.loaders[type]?.size) this.loaders[type] = await loaderVersions(type, this.fetcher);
    return this.loaders[type];
  }
  async latestLoader(mc, type) {
    if (type !== 'fabric') {
      const v = (await this.loaderMap(type, true)).get(mc);
      if (!v) throw new Error('YUKLEYICI_YOK');
      return v;
    }
    const list = await this.fetcher(FABRIC + mc);
    const v = (list ?? []).map((x) => x.loader).filter((l) => isLoaderVersion(l?.version));
    const pick = v.find((l) => l.stable) ?? v[0];
    if (!pick) throw new Error('FABRIC_YOK');
    return pick.version;
  }

  // ---- arama ----
  async search(query, offset = 0) {
    const { mc, type } = this.state;
    if (!mc) return { total: 0, hits: [] };
    const facets = JSON.stringify([['project_type:mod'], [`categories:${type}`], [`versions:${mc}`], ['client_side:required', 'client_side:optional']]);
    const r = await this.fetcher(`${MODRINTH}search?${new URLSearchParams({ query: String(query ?? '').slice(0, 80), facets, limit: '20', offset: String(Math.max(0, Math.min(1000, Number(offset) || 0))), index: query ? 'relevance' : 'downloads' })}`);
    return {
      total: r?.total_hits ?? 0,
      hits: (r?.hits ?? []).map((h) => ({ project: h.project_id, title: String(h.title), text: String(h.description), downloads: h.downloads, icon: String(h.icon_url ?? '').startsWith(CDN) ? h.icon_url : null })),
    };
  }

  // ---- çözümleme ----
  toMod(v, title, auto, type) {
    const f = v.files?.find((x) => x.primary) ?? v.files?.[0];
    if (!f || !safeJar(f.filename) || !String(f.url).startsWith(CDN) || !/^[0-9a-f]{128}$/.test(f.hashes?.sha512) || !(f.size > 0 && f.size <= MAX_JAR)) throw new Error('MOD_BOZUK');
    if (!v.loaders?.includes(type)) throw new Error('MOD_BOZUK');
    return {
      project: v.project_id, version: v.id, title: String(title ?? v.name).slice(0, 80), number: String(v.version_number).slice(0, 40), auto,
      file: f.filename, url: f.url, sha512: f.hashes.sha512, size: f.size, needs: (v.dependencies ?? []).filter((d) => d.dependency_type === 'required' && d.project_id).map((d) => d.project_id),
    };
  }
  async newest(project, mc, type) {
    const list = await this.fetcher(`${MODRINTH}project/${encodeURIComponent(project)}/version?${new URLSearchParams({ loaders: JSON.stringify([type]), game_versions: JSON.stringify([mc]), include_changelog: 'false' })}`);
    return (list ?? []).find((v) => v.version_type === 'release') ?? list?.[0] ?? null;
  }
  async titles(ids) {
    if (!ids.length) return new Map();
    const l = await this.fetcher(`${MODRINTH}projects?${new URLSearchParams({ ids: JSON.stringify(ids) })}`);
    return new Map((l ?? []).map((p) => [p.id, p.title]));
  }
  /** Seçilen modları ve gerektirdiklerini bulur. keep: sürümü değişmeyecek olanlar. */
  async resolve(wanted, mc, type, keep = []) {
    const out = new Map(keep.map((m) => [m.project, m])), missing = [];
    let level = wanted.filter((p) => !out.has(p)).map((p) => [p, false]);
    for (let depth = 0; level.length && depth < 12; depth++) {
      const found = await Promise.all(level.map(async ([p, auto]) => [p, auto, await this.newest(p, mc, type)]));
      const next = new Set();
      for (const [p, auto, v] of found) {
        if (!v) { missing.push(p); continue; }
        const m = this.toMod(v, null, auto, type);
        out.set(m.project, m);
        for (const n of m.needs) next.add(n);
      }
      if (out.size > MAX_MODS) throw new Error('MOD_COK');
      level = [...next].filter((p) => !out.has(p) && !missing.includes(p)).map((p) => [p, true]);
    }
    const names = await this.titles([...out.values()].filter((m) => !keep.includes(m)).map((m) => m.project).concat(missing));
    for (const m of out.values()) if (names.has(m.project)) m.title = String(names.get(m.project)).slice(0, 80);
    return { mods: [...out.values()], missing, names };
  }

  // ---- komutlar ----
  add(project) {
    return this.run('Mod aranıyor', async () => {
      if (!/^[A-Za-z0-9]{8}$/.test(project)) throw new Error('MOD_BOZUK');
      const { mc, type, mods } = this.state;
      const have = mods.find((m) => m.project === project);
      if (have) { have.auto = false; return this.save(); }
      const r = await this.resolve([project], mc, type, mods);
      if (r.missing.includes(project)) throw new Error('MOD_SURUM_YOK');
      if (r.missing.length) throw new Error(`Bu mod “${r.names.get(r.missing[0]) ?? 'başka bir mod'}” istiyor ama onun ${mc} için ${LOADERS[type]} sürümü yok.`);
      await this.apply({ mc, type, loader: this.state.loader, mods: r.mods });
    });
  }
  remove(project) {
    return this.run('Mod kaldırılıyor', async () => {
      const left = this.state.mods.filter((m) => m.project !== project);
      const user = left.find((m) => m.needs.includes(project));
      if (user) throw new Error(`Önce “${user.title}” modunu kaldır, o buna ihtiyaç duyuyor.`);
      await this.apply({ ...this.state, mods: prune(left) });
    });
  }
  /** Sürümü ya da yükleyiciyi değiştirir; ikisi de aynıysa modları günceller. Bulunamayan varsa önce sorar. */
  setVersion(mc, { type = this.state.type, force = false } = {}) {
    return this.run(`${LOADERS[type] ?? ''} modları aranıyor`, async () => {
      if (!isLoader(type)) throw new Error('YUKLEYICI_YOK');
      const versions = await this.supported(type);
      // Yükleyici değişirken seçili Minecraft sürümünü desteklemiyorsa uygun olana geçilir.
      if (type !== this.state.type && !versions.includes(mc)) mc = this.pickVersion(versions);
      if (!isMcVersion(mc) || !versions.includes(mc)) throw new Error('YUKLEYICI_YOK');
      const wanted = this.state.mods.filter((m) => !m.auto);
      if (!wanted.length) {
        this.state = { ...this.state, mc, type, loader: null };
        this.versions = versions;
        await this.save();
        return { mc };
      }
      const r = await this.resolve(wanted.map((m) => m.project), mc, type);
      // Gerektirdiği mod bulunamayan da çalışmaz.
      const bad = new Set(r.missing);
      for (let n = -1; n !== bad.size;) { n = bad.size; for (const m of r.mods) if (m.needs.some((x) => bad.has(x))) bad.add(m.project); }
      const missing = wanted.filter((m) => bad.has(m.project)).map((m) => m.title);
      if (missing.length && !force) return { mc, missing };
      await this.apply({ mc, type, loader: null, mods: prune(r.mods.filter((m) => !bad.has(m.project))) });
      this.versions = versions;
      return { mc };
    });
  }
  /** Paylaşılan listenin içeriğini Modrinth'ten öğrenir; hiçbir şey kurmaz. */
  async lookup(share) {
    const p = cleanShare(share);
    if (!p) throw new Error('MOD_LISTE_BOZUK');
    const by = splitLoader(p.loader), got = [];
    for (let i = 0; i < p.mods.length; i += 100) got.push(...((await this.fetcher(`${MODRINTH}versions?${new URLSearchParams({ ids: JSON.stringify(p.mods.slice(i, i + 100).map((m) => m.version)), include_changelog: 'false' })}`)) ?? []));
    const names = await this.titles(p.mods.map((m) => m.project));
    const mods = p.mods.map((w) => {
      const v = got.find((x) => x.id === w.version && x.project_id === w.project);
      if (!v) throw new Error('MOD_LISTE_BOZUK');
      return this.toMod(v, names.get(w.project), false, by.type);
    });
    const needed = new Set(mods.flatMap((m) => m.needs));
    for (const m of mods) m.auto = needed.has(m.project);
    return { ...p, ...by, mods, key: shareKey(p) };
  }
  async preview(share) {
    const p = await this.lookup(share);
    const now = new Map(this.state.mods.map((m) => [m.project, m]));
    const next = new Set(p.mods.map((m) => m.project));
    return {
      key: p.key, mc: p.mc, type: p.type, mb: Math.round(p.mods.filter((m) => now.get(m.project)?.version !== m.version).reduce((t, m) => t + m.size, 0) / 1e5) / 10, other: p.other,
      add: p.mods.filter((m) => !now.has(m.project)).map((m) => m.title),
      change: p.mods.filter((m) => now.has(m.project) && now.get(m.project).version !== m.version).map((m) => m.title),
      drop: this.state.mods.filter((m) => !next.has(m.project)).map((m) => m.title),
    };
  }
  sync(share) {
    return this.run('Odanın modları alınıyor', async () => { const p = await this.lookup(share); await this.apply({ mc: p.mc, type: p.type, loader: p.loader, mods: p.mods }); this.versions = await this.supported(p.type).catch(() => this.versions); });
  }
  /** Klasöre elle konmuş modlardan Modrinth'te bulunanları listeye alır. */
  adopt() {
    return this.run('Klasördeki modlara bakılıyor', async () => {
      await this.scan();
      const files = [];
      for (const f of this.info.foreign) if (safeJar(f)) files.push({ file: f, sha512: await hashFile(path.join(this.modsDir, f), 'sha512') });
      if (!files.length) return { added: 0, other: 0 };
      const found = (await this.fetcher(`${MODRINTH}version_files`, { method: 'POST', body: { hashes: files.map((f) => f.sha512), algorithm: 'sha512' } })) ?? {};
      const have = new Set(this.state.mods.map((m) => m.project)), fresh = [];
      for (const f of files) {
        const v = found[f.sha512];
        if (!v || have.has(v.project_id) || !v.loaders?.includes(this.state.type) || !v.game_versions?.includes(this.state.mc)) continue;
        const src = v.files.find((x) => x.hashes.sha512 === f.sha512);
        have.add(v.project_id);
        fresh.push({ ...this.toMod({ ...v, files: [{ ...src, primary: true }] }, null, false, this.state.type), file: f.file });
      }
      if (!fresh.length) return { added: 0, other: files.length };
      const names = await this.titles(fresh.map((m) => m.project));
      for (const m of fresh) m.title = String(names.get(m.project) ?? m.title).slice(0, 80);
      const missing = [...new Set(fresh.flatMap((m) => m.needs))].filter((p) => !have.has(p));
      const base = [...this.state.mods, ...fresh];
      const r = missing.length ? await this.resolve(missing, this.state.mc, this.state.type, base) : { mods: base };
      for (const m of r.mods) if (missing.includes(m.project)) m.auto = true;
      this.state.installed.push(...fresh.map(({ file, sha512 }) => ({ file, sha512 })));
      await this.apply({ ...this.state, mods: r.mods });
      return { added: fresh.length, other: files.length - fresh.length };
    });
  }

  // ---- kurulum ----
  /** Klasörü istenen listeye getirir. Yalnızca Nearlan'ın koyduğu ve değişmemiş dosyalar silinir. */
  async apply({ mc, type, loader, mods }) {
    await this.scan();
    if (!this.info.found) throw new Error('MC_YOK');
    if (mods.length) loader ??= await this.latestLoader(mc, type);
    // Yükleyici modlardan önce kurulur: kurulamazsa eski modlar yerinde kalır.
    let ready = null;
    if (mods.length && this.info.launcher) {
      if (type === 'fabric') ready = await this.writeFabric(await this.fabricProfile(mc, loader));
      else ready = await this.installer.ensure({ dir: this.dir, type, mc, loader, name: LOADERS[type], step: (t, p) => this.step(t, p) });
    }
    await fs.mkdir(this.modsDir, { recursive: true });
    const installed = this.state.installed;
    const total = mods.reduce((t, m) => t + m.size, 0) || 1;
    let done = 0;
    try {
      const next = [];
      for (const m of mods) {
        const old = installed.find((i) => i.sha512 === m.sha512 && !next.some((n) => n.file === i.file));
        let file = old?.file ?? m.file;
        if (!old && await this.taken(file, m.sha512)) file = file.replace(/\.jar$/i, '-nearlan.jar');
        // Bağlantı donarsa sıradaki işler sonsuza dek beklemesin (en yavaş kabul edilen hız: 50 KB/sn).
        const signal = AbortSignal.timeout(30000 + Math.ceil(m.size / 50));
        await this.download({ url: m.url, sha512: m.sha512, boyut: m.size, dest: path.join(this.modsDir, file), signal, onProgress: (p) => this.step(`İndiriliyor: ${m.title}`, (100 * (done + p * m.size)) / total) })
          .catch((e) => { throw signal.aborted ? new Error('INDIRME_BAGLANTI') : e; });
        done += m.size;
        next.push({ file, sha512: m.sha512 });
        if (!old) installed.push({ file, sha512: m.sha512 });
      }
      for (const i of [...installed]) {
        if (next.some((n) => n.file === i.file)) continue;
        await this.drop(i);
        installed.splice(installed.indexOf(i), 1);
      }
      if (ready) await this.selectProfile(ready);
      this.state = { ...this.state, mc, type, loader, mods, installed: next };
    } finally { await this.save(); }
  }
  /** Aynı adda, içeriği farklı ve bizim olmayan bir dosya var mı? */
  async taken(file, sha512) {
    if (this.state.installed.some((i) => i.file === file)) return false;
    const f = path.join(this.modsDir, file);
    return (await exists(f)) && (await hashFile(f, 'sha512')) !== sha512;
  }
  async drop({ file, sha512 }) {
    const f = path.join(this.modsDir, file);
    if (!(await exists(f)) || (await hashFile(f, 'sha512')) !== sha512) return; // kullanıcı değiştirmiş, dokunma
    try { await fs.rm(f); } catch (e) { throw new Error(['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? 'MC_ACIK' : e.message); }
  }
  async fabricProfile(mc, loader) {
    if (!isMcVersion(mc) || !isLoaderVersion(loader)) throw new Error('FABRIC_YOK');
    const p = await this.fetcher(`${FABRIC}${mc}/${loader}/profile/json`);
    const ok = p && p.id === `fabric-loader-${loader}-${mc}` && p.inheritsFrom === mc && /^net\.fabricmc\.loader\.[\w.]+$/.test(p.mainClass)
      && Array.isArray(p.libraries) && p.libraries.every((l) => typeof l.name === 'string' && LIBRARIES.includes(l.url));
    if (!ok) throw new Error('FABRIC_YOK');
    return p;
  }
  async writeFabric(profile) {
    const dir = path.join(this.dir, 'versions', profile.id), file = path.join(dir, `${profile.id}.json`);
    if (!(await exists(file))) { await fs.mkdir(dir, { recursive: true }); await writeAtomic(file, JSON.stringify(profile, null, 2)); }
    return profile.id;
  }
  /** Launcher'daki "Nearlan" profilini bu sürüme çevirir; diğer profillere dokunmaz. */
  async selectProfile(id) {
    for (const n of PROFILE_FILES) {
      const f = path.join(this.dir, n);
      const j = await readJson(f).catch(() => null);
      if (!j || typeof j.profiles !== 'object' || !j.profiles) continue; // başka launcher; sürüm yine listesinde görünür
      const old = j.profiles[PROFILE_KEY];
      if (old?.lastVersionId === id) continue;
      const now = new Date().toISOString();
      if (!(await exists(`${f}.nearlan-yedek`))) await fs.copyFile(f, `${f}.nearlan-yedek`);
      j.profiles[PROFILE_KEY] = { created: now, icon: 'Crafting_Table', type: 'custom', ...old, lastUsed: now, lastVersionId: id, name: 'Nearlan' };
      await writeAtomic(f, JSON.stringify(j, null, 2));
    }
  }
}

/** Kendiliğinden gelmiş ama artık kimsenin istemediği modları çıkarır. */
export function prune(mods) {
  const by = new Map(mods.map((m) => [m.project, m])), keep = new Set();
  const visit = (p) => { if (!keep.has(p) && by.has(p)) { keep.add(p); by.get(p).needs.forEach(visit); } };
  for (const m of mods) if (!m.auto) visit(m.project);
  return mods.filter((m) => keep.has(m.project));
}
