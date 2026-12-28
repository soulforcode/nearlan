// Eşya resimleri kişinin kendi Minecraft ve mod dosyalarından okunur; Nearlan'la birlikte oyun resmi dağıtılmaz.
import fs from 'node:fs/promises';
import path from 'node:path';
import { readZipEntries, readZipFile } from './download.js';
import { safeJar } from './mods.js';
import { isItemId } from './mc-items.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), MAX = 256 * 1024, OPEN = 1500;
const WANT = /^assets\/([a-z0-9_.-]+)\/(textures\/(?:item|items|block|blocks)\/.+\.png|models\/(?:item|block)\/.+\.json|items\/.+\.json|lang\/[a-z]{2,3}_[a-z]{2}\.json)$/;
/** Blok modelinde yandan görünen yüz önce gelir. */
const FACES = ['layer0', 'all', 'side', 'front', 'top', 'texture', 'cross', 'end', 'wall', 'pane', 'plant', 'crop', 'particle'];

export class ItemIcons {
  /** jars(): önce modlar, en sonda oyunun kendi dosyası. */
  constructor({ jars, assets = null }) { Object.assign(this, { jars, assets, index: null, key: null, done: new Map(), langs: new Map() }); }
  async open() {
    const list = [];
    for (const f of (await this.jars()).slice(0, OPEN)) { const s = await fs.stat(f).catch(() => null); if (s?.isFile()) list.push({ f, k: `${f}|${s.size}|${s.mtimeMs}` }); }
    const key = list.map((x) => x.k).join('\n');
    if (key === this.key && this.index) return;
    const index = new Map();
    for (const { f } of list) {
      const fh = await fs.open(f, 'r').catch(() => null);
      if (!fh) continue;
      try { for (const e of await readZipEntries(fh)) if (WANT.test(e.name) && !index.has(e.name)) index.set(e.name, { f, e }); } catch { /* bozuk dosya */ } finally { await fh.close(); }
    }
    Object.assign(this, { index, key, done: new Map(), langs: new Map() });
  }
  async read(name, max = MAX) {
    const x = this.index.get(name);
    if (!x) return null;
    const fh = await fs.open(x.f, 'r').catch(() => null);
    try { return fh && await readZipFile(fh, x.e, max); } catch { return null; } finally { await fh?.close(); }
  }
  async json(name) { try { return JSON.parse((await this.read(name)) ?? 'null'); } catch { return null; } }
  at(ref, kind, ext) { const m = /^(?:([a-z0-9_.-]+):)?([a-z0-9_./-]+)$/.exec(ref ?? ''); return m && `assets/${m[1] ?? 'minecraft'}/${kind}/${m[2]}.${ext}`; }
  /** Modelden resmin adı; modeller birbirine dayanır. */
  async texture(model) {
    const got = {};
    for (let i = 0, ref = model; ref && i < 12; i++) {
      const j = await this.json(this.at(ref, 'models', 'json'));
      if (!j) break;
      for (const [k, v] of Object.entries(j.textures ?? {})) { const s = typeof v === 'string' ? v : v?.sprite; if (typeof s === 'string') got[k] ??= s; }
      ref = typeof j.parent === 'string' ? j.parent : null;
    }
    for (const k of [...FACES, ...Object.keys(got)]) {
      let v = got[k];
      for (let i = 0; v?.startsWith('#') && i < 5; i++) v = got[v.slice(1)];
      const n = v && !v.startsWith('#') && this.at(v, 'textures', 'png');
      if (n && this.index.has(n)) return n;
    }
    return null;
  }
  /** 1.21.4'ten beri eşyanın hangi modeli kullandığı ayrı dosyada yazar. */
  model(j, d = 0) {
    if (!j || typeof j !== 'object' || d > 8) return null;
    if (typeof j.model === 'string') return j.model;
    if (typeof j.base === 'string') return j.base;
    for (const v of [j.model, j.fallback, ...(Array.isArray(j.entries) ? j.entries : []), ...(Array.isArray(j.cases) ? j.cases : []), ...(Array.isArray(j.models) ? j.models : []), j.on_false, j.on_true]) { const m = this.model(v, d + 1); if (m) return m; }
    return null;
  }
  /** Bir ad alanının yazıları. Oyunun kendi çevirileri .jar'da değil, indirilen dosyalarının arasında durur. */
  words(ns, code) {
    const key = `${ns}|${code}`;
    if (!this.langs.has(key)) this.langs.set(key, (async () => {
      try {
        const own = await this.read(`assets/${ns}/lang/${code}.json`, 8 * 1024 * 1024);
        if (own) return JSON.parse(own);
        if (ns !== 'minecraft' || !this.assets) return {};
        const dir = this.assets(), lists = [];
        for (const n of (await fs.readdir(path.join(dir, 'indexes')).catch(() => [])).filter((x) => /^[\w.-]+\.json$/.test(x))) lists.push({ n, at: (await fs.stat(path.join(dir, 'indexes', n))).mtimeMs });
        for (const { n } of lists.sort((a, b) => b.at - a.at).slice(0, 4)) {
          const { hash } = JSON.parse(await fs.readFile(path.join(dir, 'indexes', n), 'utf8')).objects?.[`minecraft/lang/${code}.json`] ?? {};
          const b = /^[0-9a-f]{40}$/.test(hash ?? '') && await fs.readFile(path.join(dir, 'objects', hash.slice(0, 2), hash), 'utf8').catch(() => null);
          if (b) return JSON.parse(b);
        }
      } catch { /* yazılar okunamadı */ }
      return {};
    })());
    return this.langs.get(key);
  }
  /** Eşyaların oyundaki adları: kimlik → ad. Seçili dilde yoksa İngilizcesi. */
  async names(ids, code, kinds = ['item', 'block']) {
    await this.ready();
    const out = {};
    for (const id of (Array.isArray(ids) ? ids : []).filter(isItemId).slice(0, 400)) {
      const [ns, name] = id.split(':'), k = name.replaceAll('/', '.');
      for (const c of [code, 'en_us']) { const w = await this.words(ns, c), x = kinds.map((kind) => w[`${kind}.${ns}.${k}`]).find(Boolean); if (typeof x === 'string') { out[id] = x.replace(/§./g, '').slice(0, 80); break; } }
    }
    return out;
  }
  async ready() {
    this.opening = (this.opening ?? Promise.resolve()).then(() => (this.index && Date.now() - (this.checked ?? 0) < 30000 ? null : this.open().then(() => { this.checked = Date.now(); }))).catch(() => { this.index ??= new Map(); });
    await this.opening;
  }
  /** Eşyanın resmi (PNG) ya da null. */
  async get(id) {
    if (!isItemId(id)) return null;
    await this.ready();
    if (!this.done.has(id)) {
      if (this.done.size > 3000) this.done.clear();
      this.done.set(id, this.find(id).catch(() => null));
    }
    return this.done.get(id);
  }
  async find(id) {
    const [ns, name] = id.split(':'), model = this.model(await this.json(`assets/${ns}/items/${name}.json`)) ?? `${ns}:item/${name}`;
    let t = await this.texture(model);
    for (const k of ['item', 'items', 'block', 'blocks']) t ??= this.index.has(`assets/${ns}/textures/${k}/${name}.png`) ? `assets/${ns}/textures/${k}/${name}.png` : null;
    const b = t && await this.read(t);
    return b && b.subarray(0, 8).equals(PNG) ? b : null;
  }
}
const CLIENT = 100; // boş ya da yarım inmiş dosya sayılmaz
/** Bakılacak dosyalar: sunucudaki ve kişinin kurulu modları, sonra oyunun kendisi. */
export async function iconJars({ dirs, versions, mc }) {
  const out = [], seen = new Set();
  for (const d of dirs) for (const n of (await fs.readdir(d).catch(() => [])).filter(safeJar)) if (!seen.has(n)) { seen.add(n); out.push(path.join(d, n)); }
  // Mod yükleyicinin klasöründe de oyunun dosyası durur ("1.20.1-forge-47.4.32"); yalnız o varsa ondan okunur.
  const have = [];
  for (const n of (await fs.readdir(versions).catch(() => [])).slice(0, 200)) { const f = path.join(versions, n, `${n}.jar`), s = await fs.stat(f).catch(() => null); if (s?.isFile() && s.size > CLIENT) have.push({ f, at: s.mtimeMs, rank: !mc ? 2 : n === mc ? 0 : n.split(/[-_ ]/).includes(mc) ? 1 : 2 }); }
  return [...out, ...have.sort((a, b) => a.rank - b.rank || b.at - a.at).slice(0, 1).map((x) => x.f)];
}
