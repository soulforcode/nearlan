// Tarif kitabı: eşyaların nasıl yapıldığı kişinin kendi oyun ve mod dosyalarından okunur. İnternete sorulmaz.
import fs from 'node:fs/promises';
import { readZipEntries, readZipFile } from './download.js';
import { isItemId } from './mc-items.js';

const RECIPE = /^data\/([a-z0-9_.-]+)\/recipes?\/(.+)\.json$/, TAG = /^data\/([a-z0-9_.-]+)\/tags\/items?\/(.+)\.json$/, MAX = 60000, IDLE = 10 * 60000;
const full = (s) => (s.includes(':') ? s : `minecraft:${s}`);
/** Malzeme: seçeneklerin listesi. Yazılışı sürümden sürüme değişir: { item }, { tag }, "ad", "#etiket", liste ya da { ingredient }. */
export function choices(x, tags, d = 0) {
  if (!x || d > 6) return [];
  if (typeof x === 'string') return x.startsWith('#') ? tags(full(x.slice(1))) : [full(x)];
  if (Array.isArray(x)) return x.flatMap((y) => choices(y, tags, d + 1));
  if (typeof x.tag === 'string') return tags(full(x.tag));
  for (const k of ['item', 'id', 'items', 'ingredient', 'base', 'value', 'children', 'ingredients']) if (x[k] !== undefined) return choices(x[k], tags, d + 1);
  return [];
}
const amount = (x) => { const n = Number(x?.count ?? x?.amount ?? 1); return Number.isInteger(n) && n > 0 && n < 10000 ? n : 1; };
function outputs(j) {
  const out = [], add = (x, k) => {
    if (typeof x === 'string') { if (isItemId(full(x))) out.push({ id: full(x), n: k ?? 1 }); } else if (Array.isArray(x)) x.forEach((y) => add(y)); else if (x && typeof x === 'object') { const id = x.item ?? x.id ?? x.result ?? x.stack; if (typeof id === 'string' && !x.fluid) add(id, amount(x)); else if (id && typeof id === 'object') add(id); }
  };
  for (const k of ['result', 'results', 'output', 'outputs', 'result_item']) if (j[k] !== undefined) add(j[k], typeof j[k] === 'string' ? amount(j) : undefined);
  return out;
}
/** Tarifin ekranda gösterilecek hâli ya da null. */
export function readRecipe(j, tags) {
  if (!j || typeof j !== 'object' || typeof j.type !== 'string') return null;
  const out = outputs(j), type = full(j.type), slim = (l) => [...new Set(l.filter(isItemId))].slice(0, 30);
  if (!out.length) return null;
  if (Array.isArray(j.pattern) && j.key) {
    const rows = j.pattern.slice(0, 9).map((r) => String(r).slice(0, 9)), w = Math.max(...rows.map((r) => r.length));
    return { type, w, cells: rows.flatMap((r) => [...r.padEnd(w)].map((c) => (c === ' ' || !j.key[c] ? [] : slim(choices(j.key[c], tags))))), out: out[0] };
  }
  const list = [], put = (x) => { const l = slim(choices(x, tags)), n = Math.min(amount(x), 64); if (l.length) list.push(n > 1 ? Object.assign(l, { n }) : l); };
  for (const k of ['template', 'base', 'addition', 'ingredient', 'input', 'ingredients', 'inputs', 'item_inputs']) if (j[k] !== undefined) if (Array.isArray(j[k]) && /s$/.test(k)) j[k].slice(0, 16).forEach(put); else put(j[k]);
  if (!list.length) return null;
  return { type, w: Math.min(3, list.length), cells: list, counts: list.map((l) => l.n ?? 1), out: out[0], more: out.slice(1, 5) };
}

export class RecipeBook {
  /** icons: ItemIcons; aynı dosyalara bakar, eşya adlarını da o verir. */
  constructor({ icons, note = () => {} }) { Object.assign(this, { icons, note, data: null, key: null }); }
  async open() {
    await this.icons.ready();
    clearTimeout(this.idle);
    this.idle = setTimeout(() => { this.data = null; this.items = null; }, IDLE);
    this.idle.unref?.();
    if (this.data && this.key === this.icons.key) return this.data;
    if (!this.reading) this.reading = this.read().finally(() => { this.reading = null; });
    return this.reading;
  }
  async read() {
    const key = this.icons.key, recipes = [], tags = new Map(), seen = new Set();
    for (const f of (key ?? '').split('\n').map((x) => x.split('|')[0]).filter(Boolean)) {
      const fh = await fs.open(f, 'r').catch(() => null);
      if (!fh) continue;
      try {
        const todo = (await readZipEntries(fh)).filter((e) => RECIPE.test(e.name) || TAG.test(e.name));
        for (let i = 0; i < todo.length; i += 32) await Promise.all(todo.slice(i, i + 32).map(async (e) => {
          let j;
          try { j = JSON.parse(await readZipFile(fh, e, 256 * 1024)); } catch { return; }
          const t = TAG.exec(e.name);
          if (t) { const id = `${t[1]}:${t[2]}`; if (!Array.isArray(j.values)) return; if (!tags.has(id)) tags.set(id, []); tags.get(id).push(...j.values.map((v) => (typeof v === 'string' ? v : v?.id)).filter((v) => typeof v === 'string')); } else if (!seen.has(e.name) && recipes.length < MAX) { seen.add(e.name); recipes.push(j); }
        }));
      } catch { /* bozuk dosya */ } finally { await fh.close(); }
    }
    const flat = new Map(), tag = (id, d = 0) => {
      if (flat.has(id)) return flat.get(id);
      if (d > 8) return [];
      const l = [...new Set((tags.get(id) ?? []).flatMap((v) => (v.startsWith('#') ? tag(full(v.slice(1)), d + 1) : [full(v)])))];
      if (!d) flat.set(id, l);
      return l;
    };
    const by = new Map();
    for (const j of recipes) { let r = null; try { r = readRecipe(j, tag); } catch { /* tanınmayan biçim */ } if (r) for (const o of [r.out, ...(r.more ?? [])]) { if (!by.has(o.id)) by.set(o.id, []); by.get(o.id).push(r); } }
    this.items = null;
    this.key = key;
    this.data = by;
    return by;
  }
  /** Bütün eşyaların adları: [{ id, name, low }]; hem seçili dilde hem İngilizce aranır. */
  async all(code) {
    await this.open();
    if (this.items?.code === code) return this.items.list;
    const list = [], spaces = new Set([...this.icons.index.keys()].map((n) => /^assets\/([^/]+)\/lang\//.exec(n)?.[1]).filter(Boolean));
    spaces.add('minecraft');
    const has = (ns, k) => ['items/', 'models/item/', 'textures/item/', 'textures/block/'].some((d) => this.icons.index.has(`assets/${ns}/${d}${k}.${d.startsWith('t') ? 'png' : 'json'}`));
    for (const ns of spaces) {
      const en = await this.icons.words(ns, 'en_us'), own = code === 'en_us' ? en : await this.icons.words(ns, code), re = new RegExp(`^(?:item|block)\\.${ns.replaceAll('.', '\\.')}\\.([a-z0-9_-]+)$`), got = new Set();
      for (const k of new Set([...Object.keys(en), ...Object.keys(own)])) {
        const m = re.exec(k)?.[1];
        if (!m || got.has(m) || !(has(ns, m) || this.data.has(`${ns}:${m}`))) continue;
        got.add(m);
        const name = String(own[k] ?? en[k]).replace(/§./g, '').slice(0, 80);
        list.push({ id: `${ns}:${m}`, name, low: `${name}\n${en[k] ?? ''}\n${m.replaceAll('_', ' ')}`.toLocaleLowerCase('en') });
      }
    }
    this.items = { code, list };
    return list;
  }
  /** Adında aranan geçen eşyalar; tarifi olanlar ve adı arananla başlayanlar önce gelir. */
  async search(q, code) {
    const w = String(q ?? '').trim().slice(0, 60).toLocaleLowerCase('en').split(/\s+/).filter(Boolean), list = await this.all(code);
    if (!w.length) return { hits: [], total: list.length };
    const rank = (x) => (this.data.has(x.id) ? 0 : 4) + (x.low.startsWith(w[0]) ? 0 : 2) + x.name.length / 200, hits = list.filter((x) => w.every((k) => x.low.includes(k))).sort((a, b) => rank(a) - rank(b));
    return { hits: hits.slice(0, 48).map(({ id, name }) => ({ id, name, made: this.data.has(id) })), total: hits.length };
  }
  /** Bir eşyanın tarifleri ve geçen bütün eşyaların adları. */
  async of(id, code) {
    if (!isItemId(id)) throw new Error('Geçersiz istek.');
    const list = ((await this.open()).get(id) ?? []).slice(0, 24).map(({ type, w, cells, counts, out }) => ({ type, w, cells: cells.map((c) => c.slice(0, 12)), counts: counts ?? null, out }));
    return { id, list, names: await this.icons.names([id, ...new Set(list.flatMap((r) => [r.out.id, ...r.cells.flatMap((c) => c.slice(0, 4))]))], code) };
  }
}
