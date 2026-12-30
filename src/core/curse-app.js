// CurseForge'un kendi uygulamasıyla kurulmuş mod paketleri. Modları o uygulama indirir; Nearlan klasörü yalnızca okur ve kopyasını alır.
// Klasördeki bilgiler güvenilmez sayılır: yalnız bilinen klasörler alınır, çalıştırılabilir dosya kopyalanmaz, modlar her zamanki gibi taranır.
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { sumOf } from './disk.js';
import { curseTitle } from './curse-names.js';
import { isLoaderVersion, isMcVersion, MAX_MODS, safeJar } from './mod-list.js';
import { overridePath, packDir } from './modpack.js';
import { MODRINTH } from './mods.js';

const INFO = 'minecraftinstance.json', MAX_INFO = 128 * 1024 * 1024, MAX_JAR = 300 * 1024 * 1024, MAX_FILES = 20000, MAX_TOTAL = 4 * 1024 ** 3, PARALLEL = 6;
const short = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const list = (x) => (Array.isArray(x) ? x : []);

/** minecraftinstance.json; okunamazsa null. */
export function readInstance(x, folder = '') {
  if (!x || typeof x !== 'object' || !x.baseModLoader) return null;
  const mc = [x.gameVersion, x.baseModLoader.minecraftVersion].find(isMcVersion) ?? null, m = /^(forge|neoforge|fabric)-(.+)$/.exec(String(x.baseModLoader.name ?? '')), loader = m?.[2].replace(`-${mc}`, '').replace(`${mc}-`, '');
  return {
    title: curseTitle(x.name) || curseTitle(folder) || 'Minecraft', number: curseTitle(x.manifest?.version).slice(0, 40), mc, type: m?.[1] ?? null, loader: m && isLoaderVersion(loader, m[1]) ? loader : null,
    files: list(x.installedAddons).map((a) => a?.installedFile?.fileNameOnDisk ?? a?.installedFile?.fileName).filter((f) => safeJar(f)),
  };
}

export class CurseApp {
  /** roots: uygulamanın paketleri koyduğu klasörler. ask: Modrinth "yavaşla" derse bekleyip yeniden soran iş (curse-pack.js) */
  constructor({ mods, roots, ask = (job) => job() }) { Object.assign(this, { mods, roots, ask, picked: [], seen: new Map() }); }

  has(key) { return this.seen.has(key); }
  /** Kişinin gösterdiği klasör: paketin kendisi, Instances ya da onun üstü olabilir. */
  async pick(dir) {
    for (const d of [dir, path.join(dir, 'Instances'), path.join(dir, 'minecraft', 'Instances'), path.dirname(dir)]) if ((await this.under(d)).length) { this.picked = [d]; return; }
    throw new Error('CF_KLASOR_YOK');
  }
  async under(root) {
    const one = await this.read(root);
    if (one) return [one];
    const dirs = (await fs.readdir(root, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory()).slice(0, 200);
    return (await Promise.all(dirs.map((e) => this.read(path.join(root, e.name))))).filter(Boolean);
  }
  async read(dir) {
    const file = path.join(dir, INFO), s = await fs.stat(file).catch(() => null);
    if (!s?.isFile() || s.size > MAX_INFO) return null;
    const x = await fs.readFile(file, 'utf8').then((t) => readInstance(JSON.parse(t.replace(/^\uFEFF/, '')), path.basename(dir))).catch(() => null);
    if (!x) return null;
    const names = (await fs.readdir(path.join(dir, 'mods')).catch(() => [])).map((n) => n.toLowerCase()), here = new Set(names.map((n) => n.replace(/\.disabled$/, '')));
    // Uygulama hâlâ indiriyorsa listede olup klasörde olmayan modlar vardır.
    return { ...x, dir, key: `app-${short(path.resolve(dir).toLowerCase())}`, at: s.mtimeMs, count: names.filter((n) => n.endsWith('.jar')).length, missing: x.files.filter((f) => !here.has(f.toLowerCase())).length };
  }
  /** Kurulu paketler, en son değişen başta. */
  async list() {
    const all = (await Promise.all([...new Set([...this.picked, ...this.roots])].map((r) => this.under(r)))).flat();
    this.seen = new Map(all.toSorted((a, b) => b.at - a.at).map((x) => [x.key, x]));
    return [...this.seen.values()].map(({ key, title, number, mc, type, count, missing }) => ({ key, title, number, mc, type, count, missing }));
  }

  /** Paketin alınacak ayar dosyaları. Kısayol ve bağlantıların peşinden gidilmez. */
  async walk(dir, rel, out) {
    for (const e of await fs.readdir(path.join(dir, ...rel), { withFileTypes: true }).catch(() => [])) {
      const r = [...rel, e.name];
      if (e.isDirectory()) { if (rel.length || packDir(e.name)) await this.walk(dir, r, out); } else if (e.isFile() && overridePath(['overrides', ...r].join('/'))) out.push(r.join('/'));
      if (out.length > MAX_FILES) throw new Error('PAKET_BOZUK');
    }
    return out;
  }
  async sums(dir, rels, step) {
    const out = Array(rels.length), left = [...rels.entries()];
    let done = 0, total = 0;
    await Promise.all(Array.from({ length: PARALLEL }, async () => {
      for (let x; (x = left.shift());) {
        const [i, rel] = x, src = path.join(dir, ...rel.split('/')), { size } = await fs.stat(src);
        if ((total += size) > MAX_TOTAL) throw new Error('PAKET_BOZUK');
        out[i] = { rel, src, size, file: path.basename(rel), sha512: await sumOf(src, 'sha512') };
        if (++done % 25 === 0) step(done / rels.length);
      }
    }));
    return out;
  }
  async prepare(key) {
    const { mods } = this, it = this.seen.get(key), say = 'CurseForge paketi okunuyor';
    if (!it) throw new Error('CF_KLASOR_YOK');
    if (!it.mc || !it.type) throw new Error('PAKET_YUKLEYICI');
    mods.step(say, null);
    const names = [];
    for (const n of (await fs.readdir(path.join(it.dir, 'mods')).catch(() => [])).toSorted()) if (safeJar(n) && (await fs.lstat(path.join(it.dir, 'mods', n)).then((s) => s.isFile() && s.size > 0 && s.size <= MAX_JAR, () => false))) names.push(`mods/${n}`);
    if (!names.length) throw new Error('CF_BOS');
    const rels = await this.walk(it.dir, [], []);
    const read = await this.sums(it.dir, [...names, ...rels], (p) => mods.step(say, 80 * p)).catch((e) => { throw e.code === 'ENOENT' ? new Error('CF_KLASOR_YOK', { cause: e }) : e; });
    const jars = read.slice(0, names.length), files = read.slice(names.length), known = new Map();
    // Modrinth'te birebir aynı dosyası olan modlar odada paylaşılabilir; ötekiler paketin kendi modu olarak kalır.
    for (let i = 0; i < jars.length; i += 200) {
      const got = await this.ask(() => mods.fetcher(`${MODRINTH}version_files`, { method: 'POST', body: { hashes: jars.slice(i, i + 200).map((j) => j.sha512), algorithm: 'sha512' } }));
      for (const [k, v] of Object.entries(got ?? {})) known.set(k, v);
    }
    const found = [], own = [], have = new Set();
    for (const j of jars) {
      const v = known.get(j.sha512), f = v?.files?.find((x) => x.hashes?.sha512 === j.sha512);
      let m = null;
      if (f && !have.has(v.project_id) && found.length < MAX_MODS) try { m = { ...mods.toMod({ ...v, files: [{ ...f, primary: true }] }, null, false, it.type), file: j.file, src: j.src }; } catch { /* listeye uymuyor, dosyası yine kurulur */ }
      if (m) { have.add(m.project); found.push(m); } else own.push(j);
    }
    const titles = found.length ? await this.ask(() => mods.titles(found.map((m) => m.project))) : new Map(), needed = new Set(found.flatMap((m) => m.needs));
    for (const m of found) { m.title = String(titles.get(m.project) ?? m.title).slice(0, 80); m.auto = needed.has(m.project); }
    return { it, mods: found, jars: own, files, version: `cf-${short([it.mc, it.type, it.loader, ...jars.map((j) => j.sha512).toSorted()].join('|'))}`, bytes: read.reduce((n, x) => n + x.size, 0) };
  }
  /** Kurmadan önce gösterilecek özet; hiçbir şeyi değiştirmez. */
  look(key) {
    return this.mods.run('Mod paketine bakılıyor', async () => {
      const k = await this.prepare(key), { it } = k, total = k.mods.length + k.jars.length;
      return { cf: key, app: true, project: null, version: k.version, title: it.title, number: it.number, versions: [], mc: it.mc, type: it.type, total, count: total, mb: Math.round(k.bytes / 1e6), drop: this.mods.compare({ key: null, mc: it.mc, type: it.type, mods: k.mods, other: [] }).drop, looks: 0, files: k.files.length, jars: [], other: [], lost: 0, rest: [], missing: it.missing };
    });
  }
  install(key) {
    return this.mods.run('Mod paketi kuruluyor', async () => {
      const k = await this.prepare(key), { it } = k;
      await this.mods.installPack({ mc: it.mc, type: it.type, id: { project: null, version: k.version, title: it.title, number: it.number, rest: [] }, jars: k.jars, files: k.files, looks: [] }, { mc: it.mc, type: it.type, loader: it.loader, mods: k.mods });
    });
  }
}
