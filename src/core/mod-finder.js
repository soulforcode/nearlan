// Eksik modu bulur: oyunun ya da sunucunun istediği kimliğin (ör. "kotlinforforge") Modrinth'teki sahibini arar.
// Ada güvenilmez. Bulunan dosyanın yalnız içindekiler bölümü okunur; içinde istenen kimlik yazmıyorsa o mod önerilmez.
// Hiçbir şey kendiliğinden kurulmaz.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { readZipEntries, readZipFile } from './download.js';
import { readModFrom } from './crash.js';
import { several } from './disk.js';
import { readModInfo, whole } from './mod-file.js';
import { findClashes } from './mod-clash.js';
import { CDN, MODRINTH, safeJar, writeAtomic } from './mods.js';

const BLOCK = 32 * 1024, MAX_PART = 24 * 1024 * 1024, MAX_INSIDE = 64 * 1024 * 1024, MAX_TRY = 10, MAX_LOST = 20;
const NESTED = /^META-INF\/(jars|jarjar)\/[^/]+\.jar$/i;
/** Kimliği sayfasının adından anlaşılmayan, çok istenen kitaplıklar. */
const KNOWN = {
  kotlinforforge: 'kotlin-for-forge', 'fabric-api': 'fabric-api', forgeconfigapiport: 'forge-config-api-port', architectury: 'architectury-api', 'cloth-config2': 'cloth-config',
  yet_another_config_lib_v3: 'yacl', 'yet-another-config-lib': 'yacl', owo: 'owo-lib', puzzleslib: 'puzzles-lib', resourcefullib: 'resourceful-lib', resourcefulconfig: 'resourceful-config', athena: 'athena-ctm',
  supermartijn642corelib: 'supermartijn642s-core-lib', supermartijn642configlib: 'supermartijn642s-config-lib', bookshelf: 'bookshelf-lib', 'player-animator': 'playeranimator', yungsapi: 'yungs-api', lionfishapi: 'lionfish-api',
  libraryferret: 'library-ferret', structure_gel: 'structure-gel-api', cristellib: 'cristel-lib', satin: 'satin-api', codechickenlib: 'codechicken-lib', sophisticatedcore: 'sophisticated-core', cyclopscore: 'cyclops-core',
  commoncapabilities: 'common-capabilities', 'cardinal-components': 'cardinal-components-api', 'cardinal-components-base': 'cardinal-components-api', 'cardinal-components-entity': 'cardinal-components-api', attributeslib: 'apothic-attributes', featurerecycler: 'feature-recycler', xaeroworldmap: 'xaeros-world-map', xaerominimap: 'xaeros-minimap',
};

/** İnternetteki dosyanın yalnız istenen parçalarını okur. */
export class RemoteFile {
  constructor(url, size, ask = fetch) { Object.assign(this, { url, size, ask, parts: [] }); }
  async stat() { return { size: this.size }; }
  async close() { this.parts = []; }
  async read(to, off, len, pos) {
    if (!len) return;
    if (len > MAX_PART || pos < 0 || pos + len > this.size) throw new Error('ZIP_BOZUK');
    let p = this.parts.find((x) => pos >= x.pos && pos + len <= x.pos + x.data.length);
    if (!p) {
      const end = Math.min(this.size, pos + Math.max(len, BLOCK));
      let res;
      try {
        res = await this.ask(this.url, { headers: { 'User-Agent': 'Nearlan', Range: `bytes=${pos}-${end - 1}` }, signal: AbortSignal.timeout(60000) });
        if (res.status !== 206) { await res.body?.cancel(); throw new Error(`durum ${res.status}`); }
        p = { pos, data: Buffer.from(await res.arrayBuffer()) };
              if (p.data.length !== end - pos) throw new Error('yarim');
      } catch (e) { this.error = new Error('MOD_BAGLANTI', { cause: e }); throw this.error; }
      this.parts.push(p);
    }
    p.data.copy(to, off, pos - p.pos, pos - p.pos + len);
  }
}
const inMemory = (b) => ({ stat: async () => ({ size: b.length }), read: async (to, off, len, pos) => { b.copy(to, off, pos, pos + len); } });

/** Dosyanın getirdiği bütün mod kimlikleri; içine gömülü kitaplıklar da sayılır. want bulununca aramaz. */
export async function idsIn(fh, { want = null, depth = 2, room = { left: MAX_INSIDE } } = {}) {
  const ids = new Set([...(await readModFrom(fh)).ids].map(whole));
  if (!depth || (want && ids.has(want))) return ids;
  for (const en of await readZipEntries(fh)) {
    if (!NESTED.test(en.name) || en.size > room.left || Math.max(en.size, en.csize) > MAX_PART) continue;
    room.left -= en.size;
    let inner;
    try { inner = await idsIn(inMemory(await readZipFile(fh, en, MAX_PART)), { want, depth: depth - 1, room }); } catch { continue; }
    for (const id of inner) ids.add(id);
    if (want && ids.has(want)) break;
  }
  return ids;
}

export class ModFinder {
  /** open testte değiştirilir. */
  constructor({ mods, open = (m) => new RemoteFile(m.url, m.size) }) { Object.assign(this, { mods, open, seen: new Map(), found: new Map() }); }
  ask(rest) { return this.mods.fetcher(MODRINTH + rest); }

  /** Aday projeler, en olası olandan başlayarak. from: modu isteyenlerin Modrinth projeleri. */
  async *guesses(id, { mc, type, from = [] }) {
    const words = id.replace(/[-_.]+/g, ' ').trim(), dash = words.replaceAll(' ', '-');
    const names = [...new Set([KNOWN[id], id, dash, id.replaceAll('-', '_'), `${dash}-api`, `${dash}-lib`].filter((x) => x && /^[\w-]{3,64}$/.test(x)))];
    const direct = (await this.ask(`projects?${new URLSearchParams({ ids: JSON.stringify(names) })}`)) ?? [];
    yield* direct.toSorted((a, b) => names.indexOf(a.slug) - names.indexOf(b.slug));
    for (const p of from.slice(0, 3)) yield* ((await this.ask(`project/${encodeURIComponent(p)}/dependencies`))?.projects ?? []).filter((x) => like(x, id));
    for (const query of new Set([words, id])) yield* ((await this.ask(`search?${new URLSearchParams({ query, limit: '5', facets: JSON.stringify([['project_type:mod'], [`categories:${type}`], [`versions:${mc}`]]) })}`))?.hits ?? []).map((x) => ({ ...x, id: x.project_id }));
  }
  /** İstenen kimliği taşıyan, bu sürüme uyan mod; yoksa null. Hiçbir şey kurmaz. */
  async find(id, o) {
    const key = `${id} ${o.type} ${o.mc}`;
    if (this.found.has(key)) return this.found.get(key);
    const tried = new Set();
    let hit = null;
    for await (const p of this.guesses(id, o)) {
      if (!/^[A-Za-z0-9]{8}$/.test(p?.id) || tried.has(p.id)) continue;
      if (tried.size >= MAX_TRY) break;
      tried.add(p.id);
      const v = await this.mods.newest(p.id, o.mc, o.type);
      if (!v) continue;
      let m;
      try { m = this.mods.toMod(v, p.title, false, o.type); } catch { continue; }
      if (m.project !== p.id || !(await this.has(m, id))) continue;
      hit = { project: m.project, title: m.title, size: m.size, client: p.client_side !== 'unsupported' };
      break;
    }
    if (this.found.size > 300) this.found.clear();
    if (hit) this.found.set(key, hit);
    return hit;
  }
  async has(m, id) {
    if (!m.url.startsWith(CDN)) return false;
    const key = `${m.sha512} ${id}`;
    if (!this.seen.has(key)) {
      const fh = this.open(m);
      let ok = false;
      try { ok = (await idsIn(fh, { want: id })).has(id); } catch { /* okunamayan dosya önerilmez */ } finally { await fh.close?.(); }
      if (!ok && fh.error) throw fh.error; // yarım okunan dosyaya "yok" denmez
      this.seen.set(key, ok);
    }
    return this.seen.get(key);
  }

  /**
   * Eksikleri ekranda gösterilecek listeye çevirir ve arka planda arar.
   * state: araniyor, var (tek tıkla kurulabilir), yok (Modrinth'te uyanı yok), hata (bakılamadı); on: kuruldu
   */
  track(list, o, changed) {
    const items = list.slice(0, MAX_LOST).map(({ id, by = [], from = [] }) => ({ id: String(id).slice(0, 64), by: by.slice(0, 3), from, state: 'araniyor' })), left = [...items];
    const worker = async () => {
      for (let x; (x = left.shift());) {
        try { const m = await this.find(x.id, { ...o, from: x.from }); Object.assign(x, m ? { ...m, state: 'var' } : { state: 'yok' }); } catch { x.state = 'hata'; }
        changed();
      }
    };
    Object.defineProperty(items, 'done', { value: Promise.all([worker(), worker(), worker()]) }); // ekrana gitmez
    return items;
  }
}
/** Bir modun bütün bağımlılıkları yerine yalnız adı benzeyenler denenir. */
const bare = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const like = (p, id) => { const a = bare(id), names = [bare(p.slug), bare(p.title)]; return names.some((n) => n && (n.includes(a) || a.includes(n) || (a.length > 5 && n.startsWith(a.slice(0, 5))))); };

/** Bulunanları kişinin kendi listesine kurar. Dönüş: kurulan var mı? */
export async function installLost(mods, items) {
  const list = (items ?? []).filter((x) => x.state === 'var' && !x.on);
  if (!list.length) throw new Error('COKME_ESKI');
  const done = await mods.addAll([...new Set(list.map((x) => x.project))]);
  for (const x of list) if (done.has(x.project)) x.on = true; else x.state = 'yok';
}

/** Oyun açılmadan önce: kurulu modların istediği ama klasörde olmayan modlar. Yalnız seçili yükleyicinin modlarına bakılır. */
export async function lackingIn(dir, { mc, type }, cache = new Map()) {
  const all = [], have = new Set(), lost = new Map(), fresh = new Map();
  const got = await several((await fs.readdir(dir).catch(() => [])).filter(safeJar), 8, async (f) => {
    const full = path.join(dir, f), s = await fs.stat(full).catch(() => null);
    if (!s?.isFile()) return null;
    const key = `${full}|${s.size}|${s.mtimeMs}`;
    return [key, cache.get(key) ?? await look(full).catch(() => ({ ids: new Set(), needs: {}, title: f }))];
  });
  for (const x of got) if (x) { fresh.set(...x); all.push(x[1]); }
  cache.clear();
  for (const [k, v] of fresh) cache.set(k, v);
  for (const x of all) for (const id of x.ids) have.add(id);
  for (const x of all) for (const id of x.needs[type] ?? (type === 'neoforge' && mc === '1.20.1' ? x.needs.forge : null) ?? []) if (!have.has(id)) lost.set(id, [...lost.get(id) ?? [], x.title]);
  return [...lost].map(([id, by]) => ({ id, by }));
}
async function look(file) {
  const fh = await fs.open(file, 'r');
  try { const m = await readModInfo(fh); return { ids: await idsIn(fh), needs: m?.needs ?? {}, breaks: m?.breaks ?? {}, number: m?.number ?? '', title: m?.title ?? path.basename(file), file: path.basename(file) }; } finally { await fh.close(); }
}

/** Modlar her değiştiğinde eksik kalan var mı diye bakar. */
export class ModCheck extends EventEmitter {
  constructor({ mods, finder, wait = 1500, dataDir = null }) {
    super();
    Object.assign(this, { mods, finder, wait, quietFile: dataDir && path.join(dataDir, 'uyarilar.json'), quiet: new Set(), clashes: [], lost: [], mark: null, hidden: null, cache: new Map() });
    mods.on('change', () => this.later());
  }
  sign() { const { state: S, info, handOn, dir } = this.mods; return JSON.stringify([dir, S.mc, S.type, S.installed.map((x) => x.file), [...handOn], info.foreign]); }
  later() { clearTimeout(this.timer); this.timer = setTimeout(() => this.check().catch(() => {}), this.wait); this.timer.unref?.(); }
  stop() { clearTimeout(this.timer); }
  async check() {
    const { mods } = this, { mc, type } = mods.state, mark = this.sign();
    if (mods.busy) return this.later();
    if (this.running || mark === this.mark) return undefined;
    this.running = true;
    try {
      const list = mc ? await lackingIn(mods.modsDir, { mc, type }, this.cache) : [];
      if (mods.busy || mark !== this.sign()) return this.later(); // bu arada değişti
      this.mark = mark;
      const S = mods.state, had = this.lost.length + this.clashes.length;
      if (this.quietFile && !this.quietRead) { this.quietRead = true; for (const k of await fs.readFile(this.quietFile, 'utf8').then(JSON.parse).catch(() => [])) if (typeof k === 'string') this.quiet.add(k); }
      this.clashes = findClashes([...this.cache.values()].map((x) => { const sum = S.installed.find((i) => i.file === x.file)?.sha512, m = sum && S.mods.find((y) => y.sha512 === sum); return { ...x, title: m?.title ?? x.title, project: m?.project ?? null, against: m?.against, breaks: x.breaks[type] ?? [] }; }));
      this.lost = list.length ? this.finder.track(list, { mc, type }, () => this.emit('change')) : [];
      if (had || list.length || this.clashes.length) this.emit('change');
    } finally { this.running = false; }
    return undefined;
  }
  view() { return this.hidden === this.mark ? [] : this.lost; }
  hide() { this.hidden = this.mark; this.emit('change'); }
  clashView() { return this.clashes.filter((c) => !this.quiet.has(c.key)); }
  /** Kişinin "biliyorum" dediği çakışma bir daha sorulmaz. */
  async hush(key) { if (!this.clashes.some((c) => c.key === key)) return; this.quiet.add(key); this.emit('change'); if (this.quietFile) await writeAtomic(this.quietFile, JSON.stringify([...this.quiet].slice(-500))); }
  /** İnternet yokken bakılamayanlar yeniden aranır. */
  again() { this.mark = null; return this.check(); }
  async install() { await installLost(this.mods, this.lost); this.emit('change'); }
}
