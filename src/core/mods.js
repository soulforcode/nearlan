// Minecraft (Java) modları: Modrinth'ten arar, indirir, yükleyiciyi (Fabric, NeoForge, Forge) ekler ve odadaki listeyle eşitler.
// Oyunun kendisini indirmez: eksik sürümü kişinin kendi Minecraft Launcher'ı ilk açılışta tamamlar.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { downloadVerified } from './download.js';
import { moveFile, sumOf, writeAtomic } from './disk.js';
import { categoriesOf, categoryFilter } from './mod-categories.js';
import { restLeft } from './curse-names.js';
import { openPack } from './modpack.js';
import { misfit } from './mod-file.js';
import { plainText } from './mod-text.js';
import { LoaderInstaller, loaderVersions, versionId } from './mod-loaders.js';
import { dotlessI, withEnglish } from './jvm-args.js';
import { ModLog, listOf } from './mod-log.js';
import { findClashes } from './mod-clash.js';
import { LOADERS, MAX_MODS, cleanShare, isLoader, isLoaderVersion, isMcVersion, joinLoader, safeFile, safeJar, shareKey, splitLoader } from './mod-list.js';

export const MODRINTH = 'https://api.modrinth.com/v2/';
const FABRIC = 'https://meta.fabricmc.net/v2/versions/loader/';
export const CDN = 'https://cdn.modrinth.com/';
const LIBRARIES = ['https://maven.fabricmc.net/', 'https://libraries.minecraft.net/'];
const PROFILE_FILES = ['launcher_profiles.json', 'launcher_profiles_microsoft_store.json'];
const PROFILE_KEY = 'nearlan';
const MAX_JAR = 300 * 1024 * 1024, MAX_PACK = 500 * 1024 * 1024;
const PARALLEL = 6;
const OFF = '.kapali', WAIT = '.nearlan-tara'; // WAIT: taraması bitmemiş dosya; oyun bu adı yüklemez

const readJson = async (f) => JSON.parse(await fs.readFile(f, 'utf8'));
export const exists = async (f) => Boolean(await fs.stat(f).catch(() => null));
export { safeFile, safeJar, writeAtomic };
/** İşleri aynı anda en çok n tane yürütür. İlk hatada yenisi başlamaz, sürenler bitince hata verilir. */
async function pool(items, n, job, stop) {
  const left = [...items];
  let error = null;
  await Promise.all(Array.from({ length: n }, async () => {
    while (left.length && !error) await job(left.shift()).catch((e) => { error ??= e; stop(); });
  }));
  if (error) throw error;
}

export async function fetchJson(url, o = {}) {
  const at = Date.now();
  try { return await askJson(url, o); } catch (e) {
    // Bir anlık kopma bütün işi bozmasın; uzun süren zaman aşımında tekrar bekletilmez.
    if (e.message !== 'MOD_BAGLANTI' || Date.now() - at > 8000) throw e;
    await new Promise((r) => setTimeout(r, 700));
    return askJson(url, o);
  }
}
async function askJson(url, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(url, { method, body: body && JSON.stringify(body), headers: { 'User-Agent': 'Nearlan', ...(body ? { 'Content-Type': 'application/json' } : {}) }, signal: AbortSignal.timeout(20000) });
  } catch (e) { throw new Error('MOD_BAGLANTI', { cause: e }); }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(res.status === 429 ? 'MOD_YOGUN' : 'MOD_BAGLANTI');
  return res.json().catch((e) => { throw new Error('MOD_BAGLANTI', { cause: e }); });
}

const cdn = (u) => (String(u ?? '').startsWith(CDN) ? u : null); // ekrana yalnız Modrinth'in resimleri girer
const gallery = (p, max) => (Array.isArray(p.gallery) ? p.gallery : []).toSorted((a, b) => (b.featured === true) - (a.featured === true) || (a.ordering || 0) - (b.ordering || 0)).map((g) => ({ small: cdn(g.url), big: cdn(g.raw_url) ?? cdn(g.url), title: String(g.title ?? '').slice(0, 100) })).filter((g) => g.small && g.big).slice(0, max);

export class ModManager extends EventEmitter {
  /** fetcher ve download testte değiştirilir. */
  constructor({ dataDir, defaultDir, fetcher = fetchJson, download = downloadVerified, javaRoots, locales = [Intl.DateTimeFormat().resolvedOptions().locale], guard = null, judge = null, installer = new LoaderInstaller({ dataDir, fetcher, javaRoots }) }) {
    super();
    Object.assign(this, { file: path.join(dataDir, 'modlar.json'), work: path.join(dataDir, 'paket'), backups: path.join(dataDir, 'yedekler', 'minecraft-ayar'), defaultDir, fetcher, download, installer, guard, english: dotlessI(locales) });
    // pack: kurulu mod paketi, extra: paketin içinden gelen modlar, placed: paketin koyduğu ayar dosyaları
    // own: kullanılan kendi paketimizin kimliği (my-packs.js)
    // hand: CurseForge'dan elle indirilip Nearlan ile eklenen modlar (hand-mods.js). Seçili sürüme uymayan kapatılır, silinmez.
    this.state = { dir: null, mc: null, type: 'fabric', loader: null, mods: [], installed: [], pack: null, extra: [], placed: [], own: null, hand: [], jvm: null };
    this.handOn = new Set(); // elle eklenenlerden şu an açık olanlar
    this.icons = new Map(); // mod -> resim adresi
    this.texts = new Map(); // mod -> kısa açıklama
    this.info = { found: false, launcher: false, local: [], foreign: [] };
    this.games = null; // bütün Minecraft sürümleri
    this.versions = null; // seçili yükleyicinin desteklediği sürümler
    this.loaders = {}; // yükleyici -> (Minecraft sürümü -> yükleyici sürümü)
    this.busy = null;
    this.queue = Promise.resolve();
    this.log = new ModLog({ dataDir });
    this.doubt = null; // taramada iz bulunan dosyalar: { list, bad }; ekranda sorulur
    if (judge) this.judge = judge;
  }
  /** Windows'un dilleri; Türkçe varsa oyunun Java'sı İngilizce çalıştırılır. */
  setLocales(locales) { this.english = dotlessI(locales); }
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
        pack: s.pack && typeof s.pack.version === 'string' ? s.pack : null, extra: ok(s.extra), placed: (Array.isArray(s.placed) ? s.placed : []).filter((p) => typeof p?.path === 'string' && typeof p.sha512 === 'string'),
        own: typeof s.own === 'string' ? s.own : null, jvm: typeof s.jvm === 'string' ? s.jvm : null, // launcher profiline en son yazdığımız Java seçenekleri
        hand: ok(s.hand).filter((h) => typeof h.id === 'string' && typeof h.title === 'string' && Array.isArray(h.types)),
      };
    }
    await fs.rm(this.work, { recursive: true, force: true }).catch(() => {});
    await this.guard?.load();
    for (const f of await fs.readdir(this.modsDir).catch(() => [])) if (f.endsWith(`.jar${WAIT}`) || /\.jar(\.[\w-]+)?\.[0-9a-f]{8}\.parca$/i.test(f)) await fs.rm(path.join(this.modsDir, f), { force: true }).catch(() => {});
    await this.scan();
    await this.log.load();
    if (this.english && await this.selectProfile(null).catch(() => false)) await this.save(); // önceki sürümlerin eklediği profil
  }
  async save() {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await writeAtomic(this.file, JSON.stringify(this.state, null, 2));
  }

  view() {
    const { mc, type, loader, mods, pack, extra } = this.state;
    return {
      pack: pack && { project: pack.project, version: pack.version, title: pack.title, number: pack.number, rest: restLeft(pack.rest, this.state) }, extra: extra.map((x) => x.file),
      dir: this.dir, ...this.info, mc, type, loader, versionId: loader && versionId(type, mc, loader), versions: this.versions, busy: this.busy, key: this.key(),
      mods: mods.map((m) => this.brief(m)),
      doubt: this.doubt, danger: this.danger(),
      hand: this.state.hand.map((h) => ({ safe: this.guard?.badge(h) ?? null, file: h.file, title: h.title, number: h.number, on: this.handOn.has(h.file), paused: h.paused === true })),
    };
  }
  brief(m) { const { project, title, number, auto } = m; return { project, title, number, auto, icon: this.icons.get(project) ?? null, safe: this.guard?.badge(m) ?? null }; }

  // ---- tarama ----
  /** Klasörde duran ve taramada iz bulunan modlar; güvenilenler sayılmaz. */
  danger() {
    if (!this.guard) return [];
    const by = this.bySum(), hand = new Map(this.state.hand.map((h) => [h.sha512, h])), title = (i) => by.get(i.sha512)?.title ?? hand.get(i.sha512)?.title ?? i.file;
    return [...this.state.installed.map((i) => ({ i, project: by.get(i.sha512)?.project ?? null })), ...this.state.hand.filter((h) => this.handOn.has(h.file)).map((i) => ({ i })), ...(this.strange ?? []).filter((x) => this.info.foreign.includes(x.file)).map((i) => ({ i }))]
      .map(({ i, project = null }) => ({ file: i.file, sha512: i.sha512, title: title(i), ...(this.guard.badge({ sha512: i.sha512, project }) ?? { k: null }) })).filter((x) => this.guard.doubtful(x, x.sha512));
  }
  bySum() { return new Map(this.state.mods.map((m) => [m.sha512, m])); }
  /** Kurulu modlara arka planda bakar. Nearlan'ın kurmadığı dosyalar da taranır. */
  async sweep() {
    if (!this.guard || this.sweeping || this.busy) return;
    this.sweeping = true;
    try {
      const at = (file) => path.join(this.modsDir, file), strange = [];
      for (const f of this.info.foreign) { const sha512 = await sumOf(at(f), 'sha512').catch(() => null); if (sha512) strange.push({ file: f, sha512 }); }
      this.strange = strange;
      const need = this.state.mods.map((m) => m.project).filter((p) => !this.guard.counts.has(p));
      if (need.length) await this.titles(need).catch(() => {});
      const by = this.bySum(), list = [...this.state.installed.map((i) => ({ file: at(i.file), sha512: i.sha512, project: by.get(i.sha512)?.project })), ...this.state.hand.filter((h) => this.handOn.has(h.file)).map((h) => ({ file: at(h.file), sha512: h.sha512 })), ...strange.map((x) => ({ file: at(x.file), sha512: x.sha512 }))];
      await this.guard.sweep(list);
      this.emit('change');
    } finally { this.sweeping = false; }
  }
  /** İz bulunan dosyalar için kişiye sorar. Zararlı görünen hiç sorulmadan geri çevrilir. */
  async judge(list) {
    const was = this.busy;
    try { return await new Promise((res) => { this.answer = res; this.doubt = { list, bad: false }; this.step('Cevabın bekleniyor', null); }); } finally { this.busy = was; }
  }
  decide(yes) { const f = this.answer; this.answer = null; this.doubt = null; this.emit('change'); f?.(yes); }
  /** list: [{ title, sha512, r }]; r taramanın sonucu. Kişi vazgeçerse ya da dosya zararlıysa hata verir. */
  async vet(list) {
    const odd = list.filter((x) => this.guard?.doubtful(x.r, x.sha512)), show = odd.map(({ title, r }) => ({ title, k: r.k, why: r.why }));
    if (!odd.length) return;
    if (odd.some((x) => x.r.k === 'zararli')) { this.doubt = { list: show.filter((x) => x.k === 'zararli'), bad: true }; throw new Error('MOD_ZARARLI'); }
    if (!(await this.judge(show))) throw new Error('MOD_ISTENMEDI');
    this.guard.trust(odd.map((x) => x.sha512));
  }
  /** İnen dosyaya bakılması gerekiyor mu? Çok bilinenlere bakılmaz. */
  async look(m, file) { return this.guard && !this.guard.known(m.project) ? this.guard.check(file, m.sha512) : { k: 'temiz', why: [] }; }
  key() { const { mc, type, loader, mods } = this.state; return shareKey({ mc, mods, loader: joinLoader(type, loader) }); }
  share() {
    const { mc, type, loader, mods, pack } = this.state;
    return cleanShare({ mc, loader: joinLoader(type, loader), mods, other: [...this.state.hand.map((h) => h.file).filter((f) => this.handOn.has(f)), ...(pack && !pack.project ? this.state.extra.map((x) => x.file) : []), ...this.info.foreign], pack });
  }

  /** İşler sırayla yapılır; iki tıklama aynı klasörde çakışmaz. */
  run(text, job, { back = false } = {}) {
    const p = this.queue.then(async () => {
      this.step(text, 0);
      const before = listOf(this.state, this.handOn), { dir } = this;
      try { return await job(); } finally {
        this.busy = null;
        await this.scan().catch(() => {});
        if (this.dir === dir) await this.log.record(before, listOf(this.state, this.handOn), { mc: this.state.mc, back }).catch(() => {});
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
    const mine = new Set([...this.state.installed, ...this.state.hand].map((m) => m.file.toLowerCase()));
    const files = await fs.readdir(this.modsDir).catch(() => []), low = new Set(files.map((f) => f.toLowerCase()));
    this.handOn = new Set(this.state.hand.map((h) => h.file).filter((f) => low.has(f.toLowerCase())));
    this.off = new Set([...low].filter((f) => f.endsWith(OFF)).map((f) => f.slice(0, -OFF.length)));
    this.info = { found: has.some(Boolean), launcher: has[0] || has[1] || has[2], local, foreign: files.filter((f) => /\.jar$/i.test(f) && !mine.has(f.toLowerCase())).slice(0, 300) };
  }
  async setDir(dir) {
    return this.run('Klasör okunuyor', async () => {
      const old = this.state;
      if (dir && path.resolve(dir) === path.resolve(this.dir)) return;
      if (path.basename(dir ?? '').toLowerCase() === 'mods') dir = path.dirname(dir);
      // Eski klasördeki modlar yerinde kalır; onları artık Nearlan yönetmez.
      this.state = { ...old, dir, installed: [], mods: [], pack: null, extra: [], placed: [], own: null, hand: [] };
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
  /** kind: mod, paket (hazır mod paketi), shader ya da doku */
  async search(query, offset = 0, kind = 'mod', category = null, { mc, type } = this.state) {
    if (!mc) return { total: 0, hits: [] };
    const cat = categoryFilter(kind, category);
    const text = [cat.words, String(query ?? '').slice(0, 80).trim()].filter(Boolean).join(' ');
    const base = {
      paket: [['project_type:modpack'], Object.keys(LOADERS).map((l) => `categories:${l}`), ['client_side:required', 'client_side:optional']],
      shader: [['project_type:shader'], ['categories:iris']],
      doku: [['project_type:resourcepack'], [`versions:${mc}`]],
    }[kind] ?? [['project_type:mod'], [`categories:${type}`], [`versions:${mc}`], ['client_side:required', 'client_side:optional']];
    const facets = JSON.stringify([...base, ...cat.facets]);
    const r = await this.fetcher(`${MODRINTH}search?${new URLSearchParams({ query: text, facets, limit: '20', offset: String(Math.max(0, Math.min(1000, Number(offset) || 0))), index: text ? 'relevance' : 'downloads' })}`);
    return {
      total: r?.total_hits ?? 0,
      hits: (r?.hits ?? []).map((h) => ({ safe: this.safeOf(h.project_id, h.downloads), project: h.project_id, title: String(h.title), text: String(h.description), downloads: h.downloads, icon: String(h.icon_url ?? '').startsWith(CDN) ? h.icon_url : null, cats: categoriesOf(kind, h.display_categories ?? h.categories) })),
    };
  }

  /** Listedeki mod henüz inmediyse indirme sayısına bakılır; kuruluysa taramanın sonucu gösterilir. */
  safeOf(project, n) { this.guard?.learn(project, n); return this.guard?.badge({ project, sha512: this.state.mods.find((m) => m.project === project)?.sha512 }) ?? null; }
  /** Bir modun simgesi ve resimleri, büyük hâlleriyle. Aynı mod için bir kez sorulur. */
  async pictures(project) {
    if (!/^[A-Za-z0-9]{8}$/.test(project)) throw new Error('MOD_BOZUK');
    this.photos ??= new Map();
    if (!this.photos.has(project)) {
      const p = await this.fetcher(`${MODRINTH}project/${project}`);
      if (!p) throw new Error('MOD_SAYFA_YOK');
      if (this.photos.size >= 200) this.photos.delete(this.photos.keys().next().value);
      this.photos.set(project, { icon: cdn(p.raw_icon_url) ?? cdn(p.icon_url), gallery: gallery(p, 20) });
    }
    return this.photos.get(project);
  }

  // ---- mod sayfası ----
  /** Bir modun ya da paketin sayfasında gösterilecekler; hiçbir şey kurmaz. find: kurulacak sürümü bulur, list: needs() ile aynı. */
  async details(project, { kind = 'mod', list = this.state, find = null } = {}) {
    if (!/^[A-Za-z0-9]{8}$/.test(project)) throw new Error('MOD_BOZUK');
    const newest = find ?? (kind === 'paket' ? () => this.fetcher(`${MODRINTH}project/${project}/version?include_changelog=false`).then((l) => l?.find((v) => v.version_type === 'release') ?? l?.[0]) : () => this.newest(project, list.mc, list.type));
    // Yalnız sayfanın kendisi şart; diğerlerinden gelmeyen olursa o bölüm gösterilmez.
    const [p, team, v, more] = await Promise.all([this.fetcher(`${MODRINTH}project/${project}`), ...[this.fetcher(`${MODRINTH}project/${project}/members`), newest(), kind === 'mod' ? this.needs(project, list) : null].map((x) => Promise.resolve(x).catch(() => null))]);
    if (!p) throw new Error('MOD_SAYFA_YOK');
    const side = (x) => ['required', 'optional', 'unsupported'].includes(x);
    const f = v?.files?.find((x) => x.primary) ?? v?.files?.[0];
    return {
      safe: kind === 'mod' ? this.safeOf(project, p.downloads) : null, clash: more?.clash ?? [], project, title: String(p.title).slice(0, 80), text: String(p.description ?? '').slice(0, 300), icon: cdn(p.icon_url), downloads: Number(p.downloads) || 0, cats: categoriesOf(kind, p.categories),
      author: String((team?.find((m) => /owner/i.test(m.role)) ?? team?.[0])?.user?.username ?? '').slice(0, 40) || null,
      gallery: gallery(p, 8),
      body: plainText(p.body), sides: kind === 'mod' && side(p.client_side) && side(p.server_side) ? [p.client_side, p.server_side] : null,
      version: v ? { number: String(v.version_number).slice(0, 40), date: String(v.date_published ?? ''), size: f?.size > 0 ? f.size : null } : null, needs: more?.needs ?? [],
    };
  }

  // ---- çözümleme ----
  /** type null: mod paketi başka yükleyicinin modunu bilerek koymuş olabilir, paketin kendi seçimi korunur. */
  toMod(v, title, auto, type) {
    const f = v.files?.find((x) => x.primary) ?? v.files?.[0];
    if (!f || !safeJar(f.filename) || !String(f.url).startsWith(CDN) || !/^[0-9a-f]{128}$/.test(f.hashes?.sha512) || !(f.size > 0 && f.size <= MAX_JAR)) throw new Error('MOD_BOZUK');
    if (type && !v.loaders?.includes(type)) throw new Error('MOD_BOZUK');
    return {
      project: v.project_id, version: v.id, title: String(title ?? v.name).slice(0, 80), number: String(v.version_number).slice(0, 40), auto,
      file: f.filename, url: f.url, sha512: f.hashes.sha512, size: f.size, needs: (v.dependencies ?? []).filter((d) => d.dependency_type === 'required' && d.project_id).map((d) => d.project_id),
      against: (v.dependencies ?? []).filter((d) => d.dependency_type === 'incompatible' && d.project_id).map((d) => d.project_id).slice(0, 50),
    };
  }
  async newest(project, mc, type) {
    const list = await this.fetcher(`${MODRINTH}project/${encodeURIComponent(project)}/version?${new URLSearchParams({ loaders: JSON.stringify([type]), game_versions: JSON.stringify([mc]), include_changelog: 'false' })}`);
    return (list ?? []).find((v) => v.version_type === 'release') ?? list?.[0] ?? null;
  }
  async titles(ids) {
    const out = new Map();
    for (let i = 0; i < ids.length; i += 100) for (const p of (await this.fetcher(`${MODRINTH}projects?${new URLSearchParams({ ids: JSON.stringify(ids.slice(i, i + 100)) })}`)) ?? []) { out.set(p.id, p.title); this.guard?.learn(p.id, p.downloads); this.texts.set(p.id, String(p.description ?? '').slice(0, 200)); this.icons.set(p.id, String(p.icon_url ?? '').startsWith(CDN) ? p.icon_url : null); }
    return out;
  }
  /** Listelerde gösterilecek resimler. Yalnızca bilinmeyenler sorulur. */
  async loadIcons(ids) {
    const want = [...new Set(ids)].filter((p) => !this.icons.has(p));
    if (!want.length) return;
    await this.titles(want);
    for (const p of want) if (!this.icons.has(p)) this.icons.set(p, null);
    this.emit('change');
  }
  async versionsOf(ids) {
    const got = [];
    for (let i = 0; i < ids.length; i += 100) got.push(...((await this.fetcher(`${MODRINTH}versions?${new URLSearchParams({ ids: JSON.stringify(ids.slice(i, i + 100)), include_changelog: 'false' })}`)) ?? []));
    return got;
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
      const { mc, type, loader, mods } = this.state, next = await this.withMod(this.state, project);
      if (next.length !== mods.length) return this.apply({ mc, type, loader, mods: next });
      this.state.mods = next; // zaten kuruluydu; artık kişinin kendi seçimi
      await this.save();
    });
  }
  /** Eksik çıkan modları tek işte kurar. Biri kurulamazsa diğerleri yine kurulur. Dönüş: kurulanlar. */
  addAll(projects) {
    return this.run('Mod aranıyor', async () => {
      const { mc, type, loader } = this.state, done = new Set();
      let next = this.state.mods, error = null;
      for (const p of projects) try { next = await this.withMod({ mc, type, mods: next }, p); done.add(p); } catch (e) { error = e; }
      if (!done.size) throw error;
      await this.apply({ mc, type, loader, mods: next });
      return done;
    });
  }
  /** Mod eklenirse birlikte neler ineceğini söyler; hiçbir şey kurmaz. list: kendi paketimiz ya da kurulu modlar. */
  async needs(project, list = this.state) {
    const next = await this.withMod(list, project), have = new Set(list.mods.map((m) => m.project)), fresh = next.filter((m) => !have.has(m.project));
    if (fresh.length) await this.titles(fresh.map((m) => m.project)).catch(() => {});
    // Yalnız yeni gelenlerin karıştığı çakışmalar söylenir; eskileri Modlarım'da duruyor.
    const clash = findClashes([...next, ...(list === this.state ? this.state.hand : [])]).filter((c) => c.mods.some((x) => fresh.some((m) => m.project === x.project)));
    return {
      clash, project, title: next.find((m) => m.project === project).title, size: fresh.reduce((n, m) => n + m.size, 0),
      needs: fresh.filter((m) => m.project !== project).map((m) => ({ ...this.brief(m), text: this.texts.get(m.project) ?? '', size: m.size })),
    };
  }
  /** Listeye modu gerektirdikleriyle birlikte ekler; hiçbir şey indirmez. */
  async withMod({ mc, type, mods }, project) {
    if (!/^[A-Za-z0-9]{8}$/.test(project)) throw new Error('MOD_BOZUK');
    if (mods.some((m) => m.project === project)) return mods.map((m) => (m.project === project ? { ...m, auto: false } : m));
    // Ekranda sorulan ile kurulan aynı olsun: az önce bulunan sonuç yeniden aranmaz.
    const key = JSON.stringify([project, mc, type, mods.map((m) => [m.version, m.auto])]);
    if (this.found?.key !== key || Date.now() - this.found.at > 5 * 60000) this.found = { key, at: Date.now(), mods: await this.withNew(mc, type, mods, project) };
    return structuredClone(this.found.mods);
  }
  async withNew(mc, type, mods, project) {
    const r = await this.resolve([project], mc, type, mods);
    if (r.missing.includes(project)) throw new Error('MOD_SURUM_YOK');
    if (r.missing.length) throw new Error(`Bu mod “${r.names.get(r.missing[0]) ?? 'başka bir mod'}” istiyor ama onun ${mc} için ${LOADERS[type]} sürümü yok.`);
    return r.mods;
  }
  withoutMod(mods, project) {
    const left = mods.filter((m) => m.project !== project), user = left.find((m) => m.needs.includes(project));
    if (user) throw new Error(`Önce “${user.title}” modunu kaldır, o buna ihtiyaç duyuyor.`);
    return prune(left);
  }
  remove(project) {
    return this.run('Mod kaldırılıyor', async () => this.apply({ ...this.state, mods: this.withoutMod(this.state.mods, project) }));
  }
  /**
   * Seçilenleri tek işte kaldırır. Kalan bir modun ihtiyacı olan silinmez, yardımcı olarak durur.
   * projects: Modrinth kimlikleri, files: CurseForge'dan eklenenlerin dosyaları. Dönüş: { gone, kept: [ad] }
   */
  removeMany({ projects = [], files = [] }) {
    return this.run('Seçilen modlar kaldırılıyor', async () => {
      const ids = new Set(projects), names = new Set(files), { mods, hand } = this.state, picked = mods.filter((m) => ids.has(m.project)), out = hand.filter((x) => names.has(x.file));
      const left = prune(mods.map((m) => (ids.has(m.project) ? { ...m, auto: true } : m))), kept = left.filter((m) => ids.has(m.project)).map((m) => m.title);
      for (const x of out) {
        for (const f of [x.file, x.file + OFF]) await this.drop({ file: f, sha512: x.sha512 });
        this.state.hand = this.state.hand.filter((y) => y !== x);
      }
      if (picked.length) {
        // Paketten hiç mod kalmadıysa içinden gelenler ve ayarları da gider.
        const end = !left.length && this.state.pack;
        await this.apply({ ...this.state, mods: left, ...(end ? { pack: null, extra: [], own: null } : {}) });
        if (end) await this.place([]);
      } else await this.save();
      return { gone: picked.length - kept.length + out.length, kept };
    });
  }
  /** Çöken modu, onsuz çalışmayanlarla birlikte listeden çıkarır. Dönüş: kişinin kendi seçtiklerinden kapananlar. */
  turnOff(project) {
    return this.run('Mod kapatılıyor', async () => {
      const it = this.state.mods.find((m) => m.project === project);
      if (!it) throw new Error('COKME_ESKI');
      const gone = [it, ...dependants(this.state.mods, project)], ids = new Set(gone.map((m) => m.project));
      await this.apply({ ...this.state, mods: prune(this.state.mods.filter((m) => !ids.has(m.project))) });
      const own = gone.filter((m) => !m.auto);
      return own.length ? own : [it];
    });
  }
  /** Nearlan'ın yönetmediği mod dosyası: silinmez, adı değişir ve oyun onu yüklemez. */
  disableFile(file) { return this.run('Mod kapatılıyor', () => this.swapName(file, file + OFF)); }
  enableFile(file) { return this.run('Mod açılıyor', () => this.swapName(file + OFF, file)); }
  async swapName(from, to) {
    if (!safeJar(from.replace(OFF, '')) || !safeJar(to.replace(OFF, ''))) throw new Error('MOD_BOZUK');
    if (!(await exists(path.join(this.modsDir, from))) || await exists(path.join(this.modsDir, to))) throw new Error('COKME_ESKI');
    await fs.rename(path.join(this.modsDir, from), path.join(this.modsDir, to)).catch((e) => { throw ['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? new Error('MC_ACIK', { cause: e }) : e; });
    // Paketin içinden gelen mod da kapatılabilir; listede kalırsa bir sonraki işte yanlış sayılır.
    for (const k of ['installed', 'extra']) this.state[k] = this.state[k].filter((x) => x.file !== from);
    for (const x of this.state.hand) if (x.file === from.replace(OFF, '')) x.paused = to.endsWith(OFF);
    await this.save();
  }
  /** Sürümü ya da yükleyiciyi değiştirir; ikisi de aynıysa modları günceller. Bulunamayan varsa önce sorar. */
  setVersion(mc, { type = this.state.type, force = false } = {}) {
    return this.run(`${LOADERS[type] ?? ''} modları aranıyor`, async () => {
      if (this.state.pack) throw new Error('PAKET_VAR');
      const to = await this.target(mc, type, this.state.type), { versions } = to;
      mc = to.mc;
      if (!this.state.mods.some((m) => !m.auto) && !this.state.hand.length) {
        this.state = { ...this.state, mc, type, loader: null };
        this.versions = versions;
        await this.save();
        return { mc };
      }
      const r = await this.convert(this.state.mods, mc, type);
      if (r.missing.length && !force) return { mc, missing: r.missing };
      await this.apply({ mc, type, loader: null, mods: r.mods });
      this.versions = versions;
      return { mc };
    });
  }
  /** Bütün modları seçili sürümün en yenisine geçirir. Yeni sürümü bulunamayan mod, gerektirdikleriyle birlikte olduğu gibi kalır. Dönüş: değişen mod sayısı. */
  updateAll() {
    return this.run('Mod güncellemeleri aranıyor', async () => {
      if (this.state.pack) throw new Error('PAKET_VAR');
      const { mc, type, mods } = this.state, was = new Map(mods.map((m) => [m.project, m]));
      if (!mods.length) return 0;
      const next = new Map((await this.convert(mods, mc, type)).mods.map((m) => [m.project, m]));
      const keep = (p) => { if (next.has(p) || !was.has(p)) return; next.set(p, was.get(p)); was.get(p).needs.forEach(keep); };
      for (const m of mods) if (!m.auto) keep(m.project);
      const list = [...next.values()], n = list.filter((m) => was.get(m.project)?.version !== m.version).length;
      if (n) await this.apply({ mc, type, loader: null, mods: list });
      return n;
    });
  }
  /** Güncellemeden önceki listeye döner. */
  restoreList({ mc, type, loader, mods }) { return this.run('Eski modlara dönülüyor', () => this.apply({ mc, type, loader, mods }), { back: true }); }
  /** Geçilecek sürüm. Yükleyici değişirken seçili Minecraft sürümünü desteklemiyorsa uygun olana geçilir. */
  async target(mc, type, was) {
    if (!isLoader(type)) throw new Error('YUKLEYICI_YOK');
    const versions = await this.supported(type);
    if (type !== was && !versions.includes(mc)) mc = this.pickVersion(versions);
    if (!isMcVersion(mc) || !versions.includes(mc)) throw new Error('YUKLEYICI_YOK');
    return { mc, type, versions };
  }
  /** Listeyi başka sürüme taşır. missing: orada olmayan ya da gerektirdiği bulunamayan modlar. */
  async convert(list, mc, type) {
    const wanted = list.filter((m) => !m.auto), r = await this.resolve(wanted.map((m) => m.project), mc, type), bad = new Set(r.missing);
    for (let n = -1; n !== bad.size;) { n = bad.size; for (const m of r.mods) if (m.needs.some((x) => bad.has(x))) bad.add(m.project); }
    return { missing: wanted.filter((m) => bad.has(m.project)).map((m) => m.title), mods: prune(r.mods.filter((m) => !bad.has(m.project))) };
  }
  /** Paylaşılan listenin içeriğini Modrinth'ten öğrenir; hiçbir şey kurmaz. */
  async lookup(share) {
    const p = cleanShare(share);
    if (!p) throw new Error('MOD_LISTE_BOZUK');
    const by = splitLoader(p.loader), got = await this.versionsOf(p.mods.map((m) => m.version));
    const names = await this.titles(p.mods.map((m) => m.project));
    const mods = p.mods.map((w) => {
      const v = got.find((x) => x.id === w.version && x.project_id === w.project);
      if (!v) throw new Error('MOD_LISTE_BOZUK');
      return this.toMod(v, names.get(w.project), false, p.pack ? null : by.type);
    });
    const needed = new Set(mods.flatMap((m) => m.needs));
    for (const m of mods) m.auto = needed.has(m.project);
    return { ...p, ...by, mods, key: shareKey(p) };
  }
  async preview(share) { return this.compare(await this.lookup(share)); }
  compare(p) {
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
    return this.run('Odanın modları alınıyor', async () => {
      const p = await this.lookup(share);
      if (p.pack) { const k = await this.readPack(p.pack.version, p.pack.project); return this.installPack(k, p); }
      await this.apply({ mc: p.mc, type: p.type, loader: p.loader, mods: p.mods, pack: null, extra: [], own: null });
      await this.place([]);
      this.versions = await this.supported(p.type).catch(() => this.versions);
      return { looks: [] };
    });
  }

  // ---- hazır mod paketleri ----
  /** Paketin kurulabilir sürümleri, yeniden eskiye. */
  async packVersions(project) {
    if (!/^[A-Za-z0-9]{8}$/.test(project)) throw new Error('PAKET_BOZUK');
    const list = await this.fetcher(`${MODRINTH}project/${project}/version?include_changelog=false`);
    return (list ?? []).flatMap((v) => {
      const type = Object.keys(LOADERS).find((l) => v.loaders?.includes(l)), mc = v.game_versions?.filter(isMcVersion).at(-1);
      return type && mc ? [{ id: v.id, number: String(v.version_number).slice(0, 40), mc, type, stable: v.version_type === 'release' }] : [];
    }).slice(0, 40);
  }
  /** Paketi indirir, doğrular ve içindekileri Modrinth'ten öğrenir; Minecraft klasöründe hiçbir şeyi değiştirmez. */
  async readPack(version, project = null) {
    if (!/^[A-Za-z0-9]{8}$/.test(version)) throw new Error('PAKET_BOZUK');
    const [v] = await this.versionsOf([version]), f = v?.files?.find((x) => x.primary) ?? v?.files?.[0];
    if (!f || (project && v.project_id !== project) || !safeFile(f.filename, 'mrpack') || !String(f.url).startsWith(CDN) || !/^[0-9a-f]{128}$/.test(f.hashes?.sha512) || !(f.size > 0 && f.size <= MAX_PACK)) throw new Error('PAKET_BOZUK');
    const file = path.join(this.work, `${v.id}.mrpack`);
    await this.download({ url: f.url, sha512: f.hashes.sha512, boyut: f.size, dest: file, signal: AbortSignal.timeout(30000 + Math.ceil(f.size / 50)), onProgress: (p) => this.step('Mod paketi indiriliyor', p * 100) });
    this.step('Mod paketi okunuyor', null);
    const k = await openPack(file, path.join(this.work, 'ac'));
    const got = new Set((await this.versionsOf(k.mods.map((m) => m.version))).map((x) => x.id)), mods = k.mods.filter((m) => got.has(m.version));
    const title = (await this.titles([v.project_id])).get(v.project_id) ?? v.name;
    return { ...k, mods, lost: k.mods.length - mods.length, id: { project: v.project_id, version: v.id, title: String(title).slice(0, 80), number: String(v.version_number).slice(0, 40) } };
  }
  shareOfPack(k) { return { mc: k.mc, loader: joinLoader(k.type, k.loader), mods: k.mods, other: [], pack: k.id }; }
  /** Kurulmadan önce ekranda gösterilecek özet. version boşsa en yeni kararlı sürüm. */
  previewPack(project, version = null) {
    return this.run('Mod paketine bakılıyor', async () => {
      const versions = await this.packVersions(project), pick = versions.find((v) => v.id === version) ?? versions.find((v) => v.stable) ?? versions[0];
      if (!pick) throw new Error('PAKET_YUKLEYICI');
      const k = await this.readPack(pick.id, project), p = await this.lookup(this.shareOfPack(k)), c = this.compare(p);
      return { ...k.id, versions: versions.map(({ id, number, mc, type }) => ({ id, number, mc, type })), mc: k.mc, type: k.type, count: k.mods.length, mb: c.mb, drop: c.drop, looks: k.looks.length, files: k.files.length, jars: k.jars.map((j) => j.file).filter(safeJar), other: k.other, lost: k.lost };
    });
  }
  addPack(version) {
    return this.run('Mod paketi kuruluyor', async () => { const k = await this.readPack(version); return this.installPack(k, await this.lookup(this.shareOfPack(k))); });
  }
  async installPack(k, p) {
    if (k.mc !== p.mc || k.type !== p.type) throw new Error('MOD_LISTE_BOZUK');
    await this.apply({ mc: p.mc, type: p.type, loader: p.loader, mods: p.mods, pack: k.id, extra: k.jars.filter((j) => safeJar(j.file)), own: null });
    this.step('Paketin ayar dosyaları yerleştiriliyor', null);
    await this.place(k.files);
    this.versions = await this.supported(p.type).catch(() => this.versions);
    await fs.rm(this.work, { recursive: true, force: true }).catch(() => {});
    return { looks: k.looks };
  }
  /** CurseForge paketinin eksik mod listesi; kişi istemezse bir daha gösterilmez. */
  async dropRest() { if (this.state.pack?.rest) { this.state.pack.rest = []; await this.save(); this.emit('change'); } }
  removePack() {
    return this.run('Mod paketi kaldırılıyor', async () => {
      await this.apply({ ...this.state, mods: [], pack: null, extra: [], own: null });
      await this.place([]);
    });
  }
  /** Paketin ayar dosyalarını koyar. Kullanıcının aynı adlı dosyası önce yedeklenir; eski paketinkiler, değişmediyse geri alınır. */
  async place(list) {
    const sum = async (f) => ((await exists(f)) ? sumOf(f, 'sha512') : null), at = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
    const old = new Map(this.state.placed.map((p) => [p.path.toLowerCase(), p])), next = new Map();
    try {
      await pool(list, PARALLEL, async (f) => {
        const dest = path.join(this.dir, ...f.rel.split('/')), now = await sum(dest), prev = old.get(f.rel.toLowerCase());
        if (now === f.sha512 && !prev) return;
        let backup = prev?.backup ?? null;
        if (now !== null && now !== f.sha512 && now !== prev?.sha512) {
          backup = `${at}/${f.rel}`;
          await fs.mkdir(path.dirname(path.join(this.backups, backup)), { recursive: true });
          await fs.copyFile(dest, path.join(this.backups, backup));
        }
        if (now !== f.sha512) {
          await fs.mkdir(path.dirname(dest), { recursive: true });
          await fs.copyFile(f.src, `${dest}.nearlan`);
          await moveFile(`${dest}.nearlan`, dest);
        }
        next.set(f.rel.toLowerCase(), { path: f.rel, sha512: f.sha512, backup });
      }, () => {});
      await pool([...old], PARALLEL, async ([k, p]) => {
        if (next.has(k)) return;
        const dest = path.join(this.dir, ...p.path.split('/'));
        if ((await sum(dest)) === p.sha512) {
          await fs.rm(dest, { force: true });
          if (p.backup) await fs.copyFile(path.join(this.backups, p.backup), dest).catch(() => {});
        }
        old.delete(k);
      }, () => {});
    } catch (e) { throw ['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? new Error('MC_ACIK', { cause: e }) : e; } finally {
      this.state.placed = [...new Map([...old, ...next]).values()];
      await this.save();
    }
  }
  /** Klasöre elle konmuş modlardan Modrinth'te bulunanları listeye alır. */
  adopt() {
    return this.run('Klasördeki modlara bakılıyor', async () => {
      await this.scan();
      const files = [];
      for (const f of this.info.foreign) if (safeJar(f)) files.push({ file: f, sha512: await sumOf(path.join(this.modsDir, f), 'sha512') });
      if (!files.length) return { added: 0, other: 0 };
      const found = await this.known(files.map((f) => f.sha512)), have = new Set(this.state.mods.map((m) => m.project)), fresh = [];
      for (const f of files) {
        const v = found.get(f.sha512);
        if (!v || have.has(v.project_id)) continue;
        have.add(v.project_id);
        fresh.push(this.fromFile(v, f));
      }
      if (!fresh.length) return { added: 0, other: files.length };
      await this.take(fresh);
      return { added: fresh.length, other: files.length - fresh.length };
    });
  }
  /** Dosyası elimizde olan modlardan Modrinth'te bulunan ve seçili sürüme uyanlar: özet -> sürüm */
  async known(hashes) {
    const got = (await this.fetcher(`${MODRINTH}version_files`, { method: 'POST', body: { hashes, algorithm: 'sha512' } })) ?? {};
    return new Map(hashes.filter((x) => got[x]?.loaders?.includes(this.state.type) && got[x].game_versions?.includes(this.state.mc) && got[x].files?.some((f) => f.hashes?.sha512 === x)).map((x) => [x, got[x]]));
  }
  fromFile(v, { file, sha512 }) { return { ...this.toMod({ ...v, files: [{ ...v.files.find((x) => x.hashes.sha512 === sha512), primary: true }] }, null, false, this.state.type), file }; }
  /** Klasörde duran dosyaları gerektirdikleriyle birlikte listeye alır. */
  async take(fresh) {
    const have = new Set([...this.state.mods, ...fresh].map((m) => m.project));
    const names = await this.titles(fresh.map((m) => m.project));
    for (const m of fresh) m.title = String(names.get(m.project) ?? m.title).slice(0, 80);
    const missing = [...new Set(fresh.flatMap((m) => m.needs))].filter((p) => !have.has(p));
    const base = [...this.state.mods, ...fresh];
    const r = missing.length ? await this.resolve(missing, this.state.mc, this.state.type, base) : { mods: base };
    for (const m of r.mods) if (missing.includes(m.project)) m.auto = true;
    this.state.installed.push(...fresh.map(({ file, sha512 }) => ({ file, sha512 })));
    await this.apply({ ...this.state, mods: r.mods });
  }

  // ---- elle indirilenler ----
  /** Kişinin indirip onayladığı dosyayı ekler. it: hand-mods.js'in okuduğu bilgi, force: "yine de ekle" */
  addFile(it, force = false) {
    return this.run('Mod ekleniyor', async () => {
      if (!this.info.found) throw new Error('MC_YOK');
      if (!safeJar(it.file)) throw new Error('MOD_BOZUK');
      await this.vet([{ title: it.title, sha512: it.sha512, r: this.guard ? await this.guard.check(it.full, it.sha512) : { k: 'temiz', why: [] } }]);
      const { mc, type } = this.state, at = (f) => path.join(this.modsDir, f), busy = (e) => { throw ['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? new Error('MC_ACIK', { cause: e }) : e; };
      const v = (await this.known([it.sha512]).catch(() => new Map())).get(it.sha512), old = this.state.hand.find((h) => h.id === it.id);
      await fs.mkdir(this.modsDir, { recursive: true });
      // Onaylanan dosya ile konulan dosya aynı olmalı: önce kopyalanır, sonra özeti denetlenir.
      const tmp = at(`${it.sha512.slice(0, 16)}.nearlan`), was = old && at(old.file + (this.handOn.has(old.file) ? '' : OFF)), aside = old && at(`${old.file}.nearlan-eski`);
      let file = it.file, moved = false, placed = false;
      const before = this.state.hand;
      try {
        await fs.copyFile(it.full, tmp).catch((e) => { throw e.code === 'ENOENT' ? new Error('ELLE_YOK') : e; });
        if ((await sumOf(tmp, 'sha512')) !== it.sha512) throw new Error('HASH_UYUSMADI');
        if (old && await exists(was)) { await fs.rename(was, aside).catch(busy); moved = true; }
        while (await exists(at(file)) || await exists(at(file + OFF))) file = file.replace(/\.jar$/i, '-2.jar');
        await moveFile(tmp, at(file));
        placed = true;
        this.state.hand = this.state.hand.filter((h) => h !== old);
        if (v) {
          if (this.state.mods.some((m) => m.project === v.project_id)) throw new Error('ELLE_VAR');
          await this.take([this.fromFile(v, { file, sha512: it.sha512 })]);
        } else {
          this.state.hand = [...this.state.hand, { file, sha512: it.sha512, id: it.id, title: it.title, number: it.number, types: it.types, ranges: it.ranges, ...(force ? { forced: `${type} ${mc}` } : {}) }];
          await this.apply({ ...this.state });
        }
        if (moved) await fs.rm(aside, { force: true }).catch(() => {});
      } catch (e) {
        // Yarım kalırsa klasör eski hâline döner.
        Object.assign(this.state, { hand: before, installed: this.state.installed.filter((x) => x.file !== file || !placed) });
        if (placed) await fs.rm(at(file), { force: true }).catch(() => {});
        if (moved) await moveFile(aside, was).catch(() => {});
        await this.save();
        throw e;
      } finally { await fs.rm(tmp, { force: true }).catch(() => {}); }
    });
  }
  removeFile(file) {
    return this.run('Mod kaldırılıyor', async () => {
      const h = this.state.hand.find((x) => x.file === file);
      if (!h) return;
      for (const f of [h.file, h.file + OFF]) await this.drop({ file: f, sha512: h.sha512 });
      this.state.hand = this.state.hand.filter((x) => x !== h);
      await this.save();
    });
  }
  handFits(h, mc, type) { return !h.paused && (h.forced === `${type} ${mc}` || misfit(h, mc, type) === null); }
  /** Seçili sürüme uymayan elle eklenmiş modu kapatır, uyanı yeniden açar. */
  async fitHand(mc, type) {
    for (const h of this.state.hand) {
      const on = path.join(this.modsDir, h.file), off = on + OFF, [from, to] = this.handFits(h, mc, type) ? [off, on] : [on, off];
      if (await exists(from) && !(await exists(to))) await fs.rename(from, to).catch((e) => { throw ['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? new Error('MC_ACIK', { cause: e }) : e; });
    }
  }

  // ---- kurulum ----
  /** Klasörü istenen listeye getirir. Yalnızca Nearlan'ın koyduğu ve değişmemiş dosyalar silinir. */
  async apply({ mc, type, loader, mods, pack = this.state.pack, extra = null, own = this.state.own }) {
    await this.scan();
    if (!this.info.found) throw new Error('MC_YOK');
    const any = mods.length > 0 || (extra ?? this.state.extra).length > 0 || this.state.hand.some((h) => this.handFits(h, mc, type));
    if (any) loader ??= await this.latestLoader(mc, type);
    // Yükleyici modlardan önce kurulur: kurulamazsa eski modlar yerinde kalır.
    let ready = null;
    if (any && this.info.launcher) {
      if (type === 'fabric') ready = await this.writeFabric(await this.fabricProfile(mc, loader));
      else ready = await this.installer.ensure({ dir: this.dir, type, mc, loader, name: LOADERS[type], step: (t, p) => this.step(t, p) });
    }
    await fs.mkdir(this.modsDir, { recursive: true });
    const installed = this.state.installed;
    const total = mods.reduce((t, m) => t + m.size, 0) || 1;
    try {
      // Dosya adları önce belirlenir, sonra birkaçı aynı anda iner.
      const next = [], used = new Set(), plan = [];
      const nameFor = async (m) => {
        const old = installed.find((i) => i.sha512 === m.sha512 && !used.has(i.file.toLowerCase()));
        let file = old?.file ?? m.file;
        if (!old && await this.taken(file, m.sha512)) file = file.replace(/\.jar$/i, '-nearlan.jar');
        while (used.has(file.toLowerCase())) file = file.replace(/\.jar$/i, '-2.jar');
        used.add(file.toLowerCase());
        return { m, file, old };
      };
      for (const m of mods) plan.push(await nameFor(m));
      const got = new Map(), stop = new AbortController(), held = [], fresh = [];
      await pool(plan, PARALLEL, async ({ m, file, old }) => {
        // Bağlantı donarsa sıradaki işler sonsuza dek beklemesin (en yavaş kabul edilen hız: 50 KB/sn, sıradakiler hattı paylaşır).
        const slow = AbortSignal.timeout(60000 + Math.ceil((PARALLEL * m.size) / 50));
        // Taranmamış dosya oyunun yükleyeceği adla durmaz.
        const full = path.join(this.modsDir, file), dest = !this.guard || old || await exists(full) ? full : full + WAIT;
        // CurseForge uygulamasından alınan modun dosyası bu bilgisayarda vardır; değişmişse yeniden iner.
        if (m.src && !old && !(await exists(dest))) {
          this.step(`Kopyalanıyor: ${m.title}`, (100 * [...got.values()].reduce((a, b) => a + b, 0)) / total);
          await fs.copyFile(m.src, dest).catch(() => {});
          if (await exists(dest) && (await sumOf(dest, 'sha512')) !== m.sha512) await fs.rm(dest, { force: true });
        }
        await this.download({ url: m.url, sha512: m.sha512, boyut: m.size, dest, signal: AbortSignal.any([slow, stop.signal]), onProgress: (p) => { got.set(file, p * m.size); this.step(`İndiriliyor: ${m.title}`, (100 * [...got.values()].reduce((a, b) => a + b, 0)) / total); } })
          .catch((e) => { throw slow.aborted ? new Error('INDIRME_BAGLANTI') : e; });
        got.set(file, m.size);
        if (old) return;
        if (dest !== full && !this.guard.known(m.project)) this.step(`Taranıyor: ${m.title}`, (100 * [...got.values()].reduce((a, b) => a + b, 0)) / total);
        const r = await this.look(m, dest);
        if (this.guard?.doubtful(r, m.sha512)) held.push({ title: m.title, sha512: m.sha512, r, file, dest, full });
        else { if (dest !== full) await moveFile(dest, full); installed.push({ file, sha512: m.sha512 }); fresh.push({ file, sha512: m.sha512 }); }
      }, () => stop.abort()).catch(async (e) => { for (const x of held) if (x.dest !== x.full) await fs.rm(x.dest, { force: true }).catch(() => {}); throw e; });
      const packed = [];
      if (this.guard) for (const j of extra ?? []) if (j.src && !installed.some((i) => i.sha512 === j.sha512)) packed.push({ title: j.file, sha512: j.sha512, r: await this.guard.check(j.src, j.sha512) });
      try { await this.vet([...held, ...packed]); } catch (e) {
        // Vazgeçilirse bu işte inenler de kalmaz; klasör önceki hâline döner.
        for (const x of held) if (x.dest !== x.full) await fs.rm(x.dest, { force: true }).catch(() => {});
        for (const x of fresh) { await this.drop(x).catch(() => {}); installed.splice(installed.findIndex((i) => i.file === x.file), 1); }
        throw e;
      }
      for (const x of held) { if (x.dest !== x.full) await moveFile(x.dest, x.full); installed.push({ file: x.file, sha512: x.sha512 }); }
      next.push(...plan.map(({ m, file }) => ({ file, sha512: m.sha512 })));
      // Paketin kendi içinden gelen modlar: extra verilmediyse kurulu paketinkiler kalır.
      const bundled = [];
      for (const j of extra ?? this.state.extra) {
        if (next.some((n) => n.sha512 === j.sha512)) continue;
        const { file, old } = await nameFor(j);
        if (!old && j.src) { await fs.copyFile(j.src, path.join(this.modsDir, file)); installed.push({ file, sha512: j.sha512 }); }
        bundled.push({ file, sha512: j.sha512 });
      }
      next.push(...bundled);
      for (const i of [...installed]) {
        if (next.some((n) => n.file === i.file)) continue;
        await this.drop(i);
        installed.splice(installed.indexOf(i), 1);
      }
      await this.fitHand(mc, type);
      if (ready) await this.selectProfile(ready);
      this.state = { ...this.state, mc, type, loader, mods: mods.map(({ src, ...m }) => m), installed: next, pack: mods.length || bundled.length ? pack : null, extra: bundled, own };
    } finally { await this.save(); }
  }
  /** Aynı adda, içeriği farklı ve bizim olmayan bir dosya var mı? */
  async taken(file, sha512) {
    if (this.state.installed.some((i) => i.file === file)) return false;
    const f = path.join(this.modsDir, file);
    return (await exists(f)) && (await sumOf(f, 'sha512')) !== sha512;
  }
  async drop({ file, sha512 }) {
    const f = path.join(this.modsDir, file);
    if (!(await exists(f)) || (await sumOf(f, 'sha512')) !== sha512) return; // kullanıcı değiştirmiş, dokunma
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
  /** Launcher'daki "Nearlan" profilini bu sürüme çevirir; diğer profillere dokunmaz. id null ise sürüm kalır, yalnız Java seçenekleri tamamlanır. */
  async selectProfile(id) {
    const mine = this.state.jvm;
    let changed = false;
    for (const n of PROFILE_FILES) {
      const f = path.join(this.dir, n);
      const j = await readJson(f).catch(() => null);
      if (!j || typeof j.profiles !== 'object' || !j.profiles) continue; // başka launcher; sürüm yine listesinde görünür
      const old = j.profiles[PROFILE_KEY];
      const use = id ?? old?.lastVersionId;
      if (typeof use !== 'string') continue;
      const args = this.english ? await withEnglish(this.dir, use, old?.javaArgs, mine) : old?.javaArgs;
      if (old?.lastVersionId === use && old.javaArgs === args) continue;
      const now = new Date().toISOString();
      if (!(await exists(`${f}.nearlan-yedek`))) await fs.copyFile(f, `${f}.nearlan-yedek`);
      j.profiles[PROFILE_KEY] = { created: now, icon: 'Crafting_Table', type: 'custom', ...old, lastUsed: id ? now : old.lastUsed ?? now, lastVersionId: use, name: 'Nearlan', ...(args === undefined ? {} : { javaArgs: args }) };
      await writeAtomic(f, JSON.stringify(j, null, 2));
      if (this.english && (!old?.javaArgs || old.javaArgs === mine)) this.state.jvm = args;
      changed = true;
    }
    return changed;
  }
}

/** Kendiliğinden gelmiş ama artık kimsenin istemediği modları çıkarır. */
export function prune(mods) {
  const by = new Map(mods.map((m) => [m.project, m])), keep = new Set();
  const visit = (p) => { if (!keep.has(p) && by.has(p)) { keep.add(p); by.get(p).needs.forEach(visit); } };
  for (const m of mods) if (!m.auto) visit(m.project);
  return mods.filter((m) => keep.has(m.project));
}
/** Bu moda ihtiyaç duyan modlar (onlara ihtiyaç duyanlarla birlikte). */
export function dependants(mods, project) {
  const out = new Set([project]);
  for (let n = 0; n !== out.size;) { n = out.size; for (const m of mods) if (m.needs?.some((x) => out.has(x))) out.add(m.project); }
  return mods.filter((m) => out.has(m.project) && m.project !== project);
}
