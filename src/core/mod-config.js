// Mod ayarları: sunucunun ayar dosyalarını listeler, değiştirir ve eski hâline döndürür. Herkeste aynı olması gereken değişiklikler odadakilere önerilir.
// Odadan yalnız "şu dosyadaki şu ayar şu değer olsun" bilgisi gelir; dosya gelmez. Kişi onaylamadan uygulanmaz ve yalnız onda da bulunan ayar değişir.
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { changeConfig, kindOf, parseConfig } from './config-file.js';
import { writeAtomic } from './disk.js';
import { isRev } from './world-info.js';
import { isOpen } from './worlds.js';

const MAX = 512 * 1024, FILES = 800, KEEP = 5, SHARED = 200, PART = /^[\w .()+,'&!-]{1,100}$/;
/** Yalnız ayar klasörlerindeki, adı düzgün yazı dosyaları. */
export function safeRel(rel) {
  const p = String(rel ?? '').split('/');
  return p.length >= 2 && p.length <= 7 && ['config', 'serverconfig'].includes(p[0]) && p.every((x) => PART.test(x) && !/^\.+$|[. ]$/.test(x)) && /\.(toml|json|json5|jsonc|cfg|properties|txt|ini|ya?ml)$/i.test(p.at(-1)) ? p : null;
}
const ownOnly = (rel) => rel.startsWith('serverconfig/') || /[-_./]client\b|client\.\w+$/i.test(rel); // sunucu ayarını oyun kendisi gönderir, istemci ayarı kişiye özeldir
export function cleanEdits(x) {
  const out = [];
  for (const e of (Array.isArray(x) ? x : []).slice(0, SHARED)) if (safeRel(e?.rel) && !ownOnly(e.rel) && Array.isArray(e.path) && e.path.length <= 20 && e.path.every((k) => typeof k === 'string' && k.length <= 200) && ['string', 'number', 'boolean'].includes(typeof e.value) && String(e.value).length <= 1000) out.push({ rel: e.rel, path: e.path, value: e.value });
  return out;
}
const keyOf = (l) => createHash('sha256').update(JSON.stringify(l)).digest('hex').slice(0, 16);

export class ModConfig extends EventEmitter {
  /** target(): { id, dir, world } ayarları düzenlenecek sunucu; host(): sunucuyu açan arkadaş; ask(peer): ondan gelen yanıt. */
  constructor({ dataDir, mods, target, host = () => null, ask = async () => null, note = () => {}, now = Date.now, everyMs = 20000 }) {
    super();
    Object.assign(this, { file: path.join(dataDir, 'mod-ayar.json'), old: path.join(dataDir, 'yedekler', 'mod-ayar'), root: path.join(dataDir, 'mod-ayar'), mods, target, host, ask, note, now, edits: {}, seen: [], offer: null, answers: 0 });
    if (everyMs) { this.timer = setInterval(() => this.look().catch(() => {}), everyMs); this.timer.unref?.(); }
  }
  stop() { clearInterval(this.timer); }
  async load() {
    const j = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null);
    for (const [id, l] of Object.entries(j?.edits ?? {})) if (isRev(id)) this.edits[id] = cleanEdits(l);
    this.seen = (Array.isArray(j?.seen) ? j.seen : []).filter((x) => typeof x === 'string').slice(-50);
  }
  save() { return writeAtomic(this.file, JSON.stringify({ edits: this.edits, seen: this.seen.slice(-50) })); }

  // ---- düzenleme ----
  full(t, rel) {
    const p = safeRel(rel);
    if (!p) throw new Error('AYAR_YOK');
    if (p[0] === 'serverconfig') { if (!t.world) throw new Error('AYAR_YOK'); return path.join(t.world, ...p); }
    return path.join(t.dir, ...p);
  }
  async list() {
    const t = await this.target();
    if (!t) return { world: null, files: [] };
    const out = [], walk = async (dir, rel, depth) => {
      for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
        const r = `${rel}/${e.name}`;
        if (e.isDirectory()) { if (depth < 5 && PART.test(e.name)) await walk(path.join(dir, e.name), r, depth + 1); } else if (e.isFile() && safeRel(r) && out.length < FILES) { const s = await fs.stat(path.join(dir, e.name)).catch(() => null); if (s && s.size > 0 && s.size <= MAX) out.push({ rel: r, at: s.mtimeMs }); }
      }
    };
    await walk(path.join(t.dir, 'config'), 'config', 0);
    if (t.world) await walk(path.join(t.world, 'serverconfig'), 'serverconfig', 0);
    const mine = new Set((this.edits[t.id] ?? []).map((e) => e.rel));
    return { world: t.name, live: t.live === true, files: out.map(({ rel }) => ({ rel, edited: mine.has(rel) })).sort((a, b) => a.rel.localeCompare(b.rel)) };
  }
  async text(t, rel) {
    const f = this.full(t, rel), s = await fs.lstat(f).catch(() => null);
    if (!s?.isFile() || s.size > MAX) throw new Error('AYAR_YOK');
    const b = await fs.readFile(f), text = b.toString('utf8');
    if (text.includes('\0')) throw new Error('AYAR_OKUNAMADI');
    return text;
  }
  async open(rel) {
    const t = await this.target();
    if (!t) throw new Error('AYAR_YOK');
    const text = await this.text(t, rel);
    let items = null;
    if (kindOf(rel)) try { items = parseConfig(text, rel).map(({ path: p, key, group, type, value, note, min, max, options }) => ({ path: p, key, group, type, value, note, min, max, options })); } catch { /* yalnız metin olarak düzenlenir */ }
    return { rel, items: items?.length ? items : null, text, sum: keyOf(text), back: (await this.backups(t.id, rel)).length > 0 };
  }
  backupDir(id, rel) { return path.join(this.old, id, ...safeRel(rel)); }
  async backups(id, rel) { return (await fs.readdir(this.backupDir(id, rel)).catch(() => [])).filter((n) => /^\d+$/.test(n)).sort((a, b) => a - b); }
  async keep(id, rel, text) {
    const dir = this.backupDir(id, rel);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, String(this.now())), text);
    for (const n of (await this.backups(id, rel)).slice(0, -KEEP)) await fs.rm(path.join(dir, n), { force: true });
  }
  async write(t, rel, text) {
    if (rel.startsWith('serverconfig/') && !t.live && await isOpen(t.world)) throw new Error('DUNYA_ACIK');
    await writeAtomic(this.full(t, rel), text);
  }
  /** o: { rel, sum, edits: [{ path, value }] } ya da { rel, sum, text }. sum: ekranda görülen hâl; dosya arada değiştiyse yazılmaz. */
  async change(o) {
    const t = await this.target(), rel = String(o?.rel ?? '');
    if (!t) throw new Error('AYAR_YOK');
    const was = await this.text(t, rel);
    if (keyOf(was) !== o.sum) throw new Error('AYAR_DEGISTI');
    let next, edits = null;
    if (typeof o.text === 'string') {
      if (o.text.length > MAX || o.text.includes('\0')) throw new Error('AYAR_DEGER');
      next = o.text;
      if (/\.json$/i.test(rel)) { let ok = true; try { JSON.parse(was); } catch { ok = false; } if (ok) try { JSON.parse(next); } catch { throw new Error('AYAR_JSON'); } } // düzgün dosya bozuk hâle getirilmez
    } else {
      edits = (Array.isArray(o.edits) ? o.edits : []).slice(0, SHARED).map((e) => ({ rel, path: e?.path, value: e?.value }));
      next = changeConfig(was, rel, edits).text;
    }
    if (next === was) return this.open(rel);
    await this.keep(t.id, rel, was);
    await this.write(t, rel, next);
    if (edits) await this.share(t.id, rel, edits);
    return this.open(rel);
  }
  /** Kendi oyunumuzdaki aynı ayar da değişir ve odadakilere önerilir. */
  async share(id, rel, edits) {
    if (ownOnly(rel)) return;
    const l = cleanEdits(edits), k = (e) => JSON.stringify([e.rel, e.path]), fresh = new Set(l.map(k));
    this.edits[id] = [...(this.edits[id] ?? []).filter((e) => !fresh.has(k(e))), ...l].slice(-SHARED);
    await this.save();
    await this.toGame(l).catch((e) => this.note(`mod ayari: ${e.message}`));
  }
  async restore(rel) {
    const t = await this.target(), l = t && await this.backups(t.id, rel);
    if (!l?.length) throw new Error('YEDEK_YOK');
    const f = path.join(this.backupDir(t.id, rel), l.at(-1)), text = await fs.readFile(f, 'utf8');
    await this.write(t, rel, text);
    await fs.rm(f, { force: true });
    // Geri alınan ayarlar odadaki öneride de eski değerine döner.
    const mine = (this.edits[t.id] ?? []).filter((e) => e.rel === rel);
    if (mine.length && kindOf(rel)) try { const at = new Map(parseConfig(text, rel).map((e) => [JSON.stringify(e.path), e.value])); await this.share(t.id, rel, mine.filter((e) => at.has(JSON.stringify(e.path))).map((e) => ({ ...e, value: at.get(JSON.stringify(e.path)) }))); } catch { /* metin dosyası */ }
    return this.open(rel);
  }
  /** Değişiklikler bu bilgisayardaki oyunun kendi ayarlarına işlenir. Yalnız var olan dosya ve ayar. Dönüş: değişen sayısı. */
  async toGame(list) {
    const t = { dir: this.mods.dir, world: null }, by = Map.groupBy(cleanEdits(list), (e) => e.rel);
    let n = 0;
    for (const [rel, edits] of by) {
      const was = await this.text(t, rel).catch(() => null);
      if (was === null || !kindOf(rel)) continue;
      let r;
      try { r = changeConfig(was, rel, edits); } catch { continue; }
      if (r.text === was) continue;
      await this.keep('oyun', rel, was);
      await writeAtomic(this.full(t, rel), r.text);
      n += r.done;
    }
    return n;
  }

  // ---- oda ----
  /** Sunucuyu açanın yanıtı. */
  async serve(id) {
    const file = path.join(this.root, `.yanit-${++this.answers}.json`), b = Buffer.from(JSON.stringify({ edits: this.edits[id] ?? [] }));
    await fs.mkdir(this.root, { recursive: true });
    await fs.writeFile(file, b);
    return { file, size: b.length, done: () => fs.rm(file, { force: true }).catch(() => {}) };
  }
  /** Arada bir sorulur; bizde farklı olan ayar varsa ekranda önerilir. */
  async look() {
    const h = this.host();
    if (!h) { if (this.offer) { this.offer = null; this.emit('change'); } return; }
    if (this.oldHost === h.key) return;
    let r;
    try { r = await this.ask(h.peer); } catch (e) { if (e.message === 'YOK') this.oldHost = h.key; return; }
    const all = cleanEdits(r?.edits), key = keyOf(all), diff = [];
    if (all.length && !this.seen.includes(key)) for (const [rel, l] of Map.groupBy(all, (e) => e.rel)) {
      const text = await this.text({ dir: this.mods.dir, world: null }, rel).catch(() => null);
      if (text === null) continue;
      try { const by = new Map(parseConfig(text, rel).map((e) => [JSON.stringify(e.path), e])); for (const e of l) { const mine = by.get(JSON.stringify(e.path)); if (mine && mine.value !== e.value && typeof mine.value === typeof e.value) diff.push({ ...e, was: mine.value }); } } catch { /* okunamadı */ }
    }
    const next = diff.length ? { key, name: h.name, list: diff } : null;
    if (JSON.stringify(next) !== JSON.stringify(this.offer)) { this.offer = next; this.emit('change'); }
  }
  /** yes: önerilenler uygulanır; değilse bu öneri bir daha gösterilmez. */
  async answer({ key, yes } = {}) {
    const { offer } = this;
    if (!offer || offer.key !== key) throw new Error('AYAR_DEGISTI');
    const n = yes === true ? await this.toGame(offer.list) : 0;
    this.seen.push(key);
    this.offer = null;
    await this.save();
    this.emit('change');
    return n;
  }
  view() { return { offer: this.offer && { key: this.offer.key, name: this.offer.name, list: this.offer.list.slice(0, 30).map(({ rel, path: p, value, was }) => ({ rel, key: p.at(-1), value, was })), n: this.offer.list.length } }; }
}
