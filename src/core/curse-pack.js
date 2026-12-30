// CurseForge'dan indirilen mod paketi. CurseForge uygulamalara izinsiz mod indirtmez; bu yüzden paketteki modlar
// Modrinth'te aranır ve oradan kurulur. Orada olmayanlar kişiye listelenir, hepsi sitede tek tek açılabilir.
import fs from 'node:fs/promises';
import path from 'node:path';
import { hashFile, unzip } from './download.js';
import { sumOf } from './disk.js';
import { bare, norm, sameMod } from './curse-names.js';
import { readModFile } from './mod-file.js';
import { overridePath } from './modpack.js';
import { MODRINTH, safeJar } from './mods.js';

const SEARCHES = 400, PARALLEL = 5;

export class CursePacks {
  /** calm: Modrinth "çok istek" deyince beklenecek süre (ms) */
  constructor({ mods, calm = 12000 }) { Object.assign(this, { mods, calm, ready: null }); }

  /** Büyük pakette yüzlerce soru sorulur; Modrinth "yavaşla" derse beklenip sürdürülür. */
  async ask(job) {
    for (let i = 0; ; i++) try { return await job(); } catch (e) {
      if (e.message !== 'MOD_YOGUN' || i >= 6) throw e;
      await new Promise((r) => setTimeout(r, this.calm));
    }
  }
  async each(list, job, step = () => {}) {
    const out = Array(list.length), left = [...list.entries()];
    let done = 0;
    await Promise.all(Array.from({ length: PARALLEL }, async () => { for (let x; (x = left.shift());) { out[x[0]] = await this.ask(() => job(x[1])); step(++done / list.length); } }));
    return out;
  }
  /** Paketteki modların Modrinth'teki karşılıkları: { found: [[pakettekiler, proje]], rest } */
  async match(list, mc, type, step) {
    const { fetcher } = this.mods, fits = (p) => p && p.project_type === 'mod' && p.loaders?.includes(type) && p.game_versions?.includes(mc);
    const by = new Map(), found = [], left = [];
    for (let i = 0; i < list.length; i += 100) for (const p of (await this.ask(() => fetcher(`${MODRINTH}projects?${new URLSearchParams({ ids: JSON.stringify(list.slice(i, i + 100).map((x) => x.slug)) })}`))) ?? []) { by.set(String(p.slug).toLowerCase(), p); this.mods.guard?.learn(p.id, p.downloads); }
    for (const c of list) { const p = by.get(c.slug); if (fits(p) && sameMod(c, p)) found.push([c, p]); else left.push(c); }
    const facets = JSON.stringify([['project_type:mod'], [`categories:${type}`], [`versions:${mc}`]]);
    const got = await this.each(left.slice(0, SEARCHES), async (c) => {
      const r = await fetcher(`${MODRINTH}search?${new URLSearchParams({ query: (bare(c.title) || c.title).slice(0, 80), facets, limit: '6' })}`);
      return (r?.hits ?? []).find((h) => sameMod(c, h));
    }, step);
    const used = new Set(found.map(([, p]) => p.id)), rest = [];
    left.forEach((c, i) => { const p = got[i]; if (!p) rest.push(c); else if (!used.has(p.project_id)) { used.add(p.project_id); found.push([c, { ...p, id: p.project_id }]); } });
    return { found, rest };
  }
  /** Paketin kendi içinden gelen modlar ve ayarlar. Çalıştırılabilir dosya ve bilinmeyen klasör alınmaz. */
  async open(it) {
    const { mods } = this, dir = path.join(mods.work, 'cf'), root = `${it.over}/`, rel = (n) => (n.startsWith(root) ? overridePath(`overrides/${n.slice(root.length)}`) : null), all = [];
    if ((await sumOf(it.full, 'sha512').catch(() => null)) !== it.sha512) throw new Error('ELLE_YOK');
    await fs.rm(dir, { recursive: true, force: true });
    try { await unzip(it.full, dir, { maxTotal: 2 * 1024 ** 3, maxFiles: 20000, select: rel }); } catch (e) { throw /^ZIP_/.test(e.message) ? new Error('PAKET_BOZUK', { cause: e }) : e; }
    for (const e of await fs.readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])) {
      if (!e.isFile()) continue;
      const src = path.join(e.parentPath, e.name);
      all.push({ rel: path.relative(dir, src).replaceAll('\\', '/'), src, sha512: await hashFile(src, 'sha512'), size: (await fs.stat(src)).size });
    }
    const jars = [];
    for (const f of all) if (f.rel.startsWith('mods/') && safeJar(path.basename(f.rel))) jars.push({ ...f, file: path.basename(f.rel), meta: await readModFile(f.src).catch(() => null) });
    return { files: all.filter((f) => !f.rel.startsWith('mods/')), jars };
  }
  async prepare(it) {
    const { mods } = this;
    if (!it.mc || !it.type) throw new Error('PAKET_YUKLEYICI');
    mods.step('Mod paketi okunuyor', null);
    const k = await this.open(it), inside = new Set(k.jars.flatMap(({ meta }) => (meta ? [norm(meta.id), norm(meta.title)] : [])));
    if (this.ready?.sha512 !== it.sha512) {
      const list = it.list.filter((x) => x.kind === 'mod');
      if (!list.length) throw new Error('PAKET_LISTESIZ');
      const say = 'Paketteki modlar Modrinth\'te aranıyor', { found, rest } = await this.match(list, it.mc, it.type, (p) => mods.step(say, 40 * p));
      const got = await this.each(found, async ([c, p]) => ({ c, p, v: await mods.newest(p.id, it.mc, it.type) }), (p) => mods.step(say, 40 + 50 * p)), base = [];
      for (const { c, p, v } of got) {
        if (inside.has(norm(c.title)) || inside.has(norm(p.slug))) continue; // paket bunu kendi içinde getiriyor
        if (v && base.some((m) => m.project === v.project_id)) continue; // başka adla zaten alındı
        try { if (!v) throw new Error('MOD_BOZUK'); base.push(mods.toMod(v, p.title, false, it.type)); } catch { rest.push(c); }
      }
      if (!base.length) throw new Error('PAKET_LISTESIZ');
      const have = new Set(base.map((m) => m.project)), need = [...new Set(base.flatMap((m) => m.needs))].filter((p) => !have.has(p));
      const r = need.length ? await this.ask(() => mods.resolve(need, it.mc, it.type, base)) : { mods: base }; // birlikte gerekenler
      for (const m of r.mods) if (!have.has(m.project)) m.auto = true;
      const extra = it.list.filter((x) => x.kind !== 'mod' && x.kind !== 'paket');
      this.ready = { sha512: it.sha512, mods: r.mods.filter((m) => !m.auto || !inside.has(norm(m.title))), rest: [...rest, ...extra].slice(0, 400) };
    }
    return { ...k, ...structuredClone(this.ready) };
  }
  /** Kurmadan önce gösterilecek özet; hiçbir şeyi değiştirmez. */
  look(it) {
    return this.mods.run('Mod paketine bakılıyor', async () => {
      const k = await this.prepare(it), { mods } = this, c = mods.compare({ key: null, mc: it.mc, type: it.type, mods: k.mods, other: [] });
      return { cf: it.key, project: null, version: `cf-${it.key}`, title: it.title, number: it.number, versions: [], mc: it.mc, type: it.type, total: Math.max(it.count, it.list.length), count: k.mods.filter((m) => !m.auto).length, mb: c.mb, drop: c.drop, looks: 0, files: k.files.length, jars: k.jars.map((j) => j.file), other: [], lost: 0, rest: k.rest.map((x) => x.title) };
    });
  }
  install(it) {
    return this.mods.run('Mod paketi kuruluyor', async () => {
      const k = await this.prepare(it), id = { project: null, version: `cf-${it.key}`, title: it.title, number: it.number, rest: k.rest };
      // Modların en yenisi kurulduğu için yükleyicinin de en yenisi alınır.
      await this.mods.installPack({ mc: it.mc, type: it.type, id, jars: k.jars, files: k.files, looks: [] }, { mc: it.mc, type: it.type, loader: null, mods: k.mods });
      this.ready = null;
    });
  }
}
