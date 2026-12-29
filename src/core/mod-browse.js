// Modern mod sayfası: kategoriler, sıralama, "kimde olmalı" süzgeci ve aranan modun hangi sürümde olduğu. Hiçbir şey kurmaz.
import { CDN, MODRINTH } from './mods.js';
import { CATEGORIES, categoryFilter } from './mod-categories.js';
import { LOADERS } from './mod-list.js';
import { SHOWCASE, TOPICS, sortOf, topicOf } from './mod-topics.js';

export const PAGE = 24;
const BATCH = 100, MAX_BATCH = 4, KEEP = 15 * 60000, DAY = 864e5;
const STAMP = { downloads: 'downloads', follows: 'follows', updated: 'date_modified', newest: 'date_created' };
const cdn = (u) => (String(u ?? '').startsWith(CDN) ? u : null);
const plain = (s) => String(s ?? '').toLowerCase().replace(/^the /, '').replace(/[^\p{L}\p{N}]/gu, '');
const text = (h) => `${h.title} ${h.description}`;
const WHO = { ben: [['client_side:required', 'client_side:optional'], ['server_side:optional', 'server_side:unsupported']], herkes: [['client_side:required'], ['server_side:required']] };
const ANY = [['client_side:required', 'client_side:optional']];

/** Ekrana giden kısa bilgi. */
const brief = (h) => ({
  project: h.project_id, title: String(h.title).slice(0, 80), text: String(h.description ?? '').slice(0, 300), downloads: Number(h.downloads) || 0, icon: cdn(h.icon_url),
  pic: cdn(h.featured_gallery) ?? (h.gallery ?? []).map(cdn).find(Boolean) ?? null, sides: [h.client_side, h.server_side], cats: [],
});

export class ModBrowse {
  /** Karttaki etiket için: çok bilinen mi, kuruluysa taramada ne çıktı? */
  brief(h) { return { ...brief(h), safe: this.mods.safeOf?.(h.project_id, Number(h.downloads) || 0) ?? null }; }
  /** mods: ModManager. now testte değiştirilir. */
  constructor({ mods, now = Date.now }) { Object.assign(this, { mods, now, cache: new Map() }); }

  /** Aynı şey kısa sürede yeniden istenirse Modrinth'e bir daha sorulmaz. Hata saklanmaz. */
  keep(key, job) {
    const old = this.cache.get(key), at = this.now();
    if (old && at - old.at < KEEP) return old.value;
    for (const [k, x] of this.cache) if (at - x.at >= KEEP) this.cache.delete(k);
    const value = Promise.resolve().then(job);
    this.cache.set(key, { at, value });
    value.catch(() => { if (this.cache.get(key)?.value === value) this.cache.delete(key); });
    return value;
  }
  ask(facets, { query = '', index = 'downloads', offset = 0, limit = PAGE } = {}) {
    const q = new URLSearchParams({ query, facets: JSON.stringify(facets), limit: String(limit), offset: String(offset), index });
    return this.keep(`ara|${q}`, async () => { const r = await this.mods.fetcher(`${MODRINTH}search?${q}`); return { total: r?.total_hits ?? 0, hits: r?.hits ?? [] }; });
  }
  base({ mc, type }, who) { return [['project_type:mod'], [`categories:${type}`], [`versions:${mc}`], ...(Object.hasOwn(WHO, who ?? '') ? WHO[who] : ANY)]; }

  /** Sözlerle ayrılan kategorinin listesi; need kadar mod bulunana ya da kalmayana dek büyür. */
  async gather(key, at, { who, index, need = PAGE }) {
    const { tag, words, re } = topicOf(key), id = `konu|${at.type}|${at.mc}|${key}|${who ?? ''}|${index}`;
    const L = await this.keep(id, () => ({ all: new Map(), left: words, page: 0, turn: Promise.resolve() }));
    const facets = [...this.base(at, who), ...(tag ? [[`categories:${tag}`]] : []), ['categories!=library']];
    // Aynı liste iki yerden birden büyütülmesin.
    const grow = async () => {
      while (L.left.length && L.page < MAX_BATCH && L.all.size < need) {
        const got = await Promise.all(L.left.map((q) => this.ask(facets, { query: q, index, offset: L.page * BATCH, limit: BATCH })));
        for (const { hits } of got) for (const h of hits) if (re.test(text(h))) L.all.set(h.project_id, h);
        L.page++;
        L.left = L.left.filter((_, i) => got[i].total > L.page * BATCH);
      }
    };
    await (L.turn = L.turn.catch(() => {}).then(grow));
    const by = STAMP[index] ?? 'downloads', list = [...L.all.values()].sort((a, b) => (typeof a[by] === 'number' ? b[by] - a[by] : String(b[by]).localeCompare(String(a[by]))));
    return { list, more: L.left.length > 0 && L.page < MAX_BATCH };
  }

  /** Bir kategori, bütün modlar ya da arama. more: devamı var, other: aranan mod var ama bu sürümde yok. */
  async list({ kind = 'mod', topic = null, query = '', sort = null, who = null, offset = 0 } = {}, at = this.mods.state) {
    if (!at.mc) return { total: 0, more: false, hits: [], other: null };
    const q = String(query ?? '').slice(0, 80).trim(), from = Math.max(0, Math.min(5000, Math.trunc(Number(offset)) || 0));
    const index = sortOf(sort ?? (q ? 'ilgi' : 'indirme')), t = kind === 'mod' ? topicOf(topic) : null;
    if (t?.words) {
      // Arama sözü bu kategorinin içinde süzülür; o yüzden bütün liste gerekir.
      const need = q ? Infinity : from + PAGE + 1, { list, more } = await this.gather(topic, at, { who, index: index === 'relevance' ? 'downloads' : index, need });
      const parts = q.toLowerCase().split(/\s+/).filter(Boolean), found = q ? list.filter((h) => parts.every((p) => text(h).toLowerCase().includes(p))) : list;
      return { total: found.length, open: more, more: found.length > from + PAGE, hits: found.slice(from, from + PAGE).map((h) => this.brief(h)), other: null };
    }
    const cat = kind === 'mod' ? { facets: t ? [[`categories:${t.tag}`], ['categories!=library']] : [], words: '' } : categoryFilter(kind, topic);
    const facets = kind === 'mod' ? this.base(at, who) : {
      paket: [['project_type:modpack'], Object.keys(LOADERS).map((l) => `categories:${l}`), ...ANY], shader: [['project_type:shader'], ['categories:iris']], doku: [['project_type:resourcepack'], [`versions:${at.mc}`]],
    }[Object.hasOwn(CATEGORIES, kind) ? kind : 'doku'];
    const [r, other] = await Promise.all([this.ask([...facets, ...cat.facets], { query: [cat.words, q].filter(Boolean).join(' '), index, offset: from }), kind === 'mod' && !t && !who && !from && q.length > 2 ? this.wanted(q).catch(() => null) : null]);
    return { total: r.total, more: from + r.hits.length < r.total && r.hits.length > 0, hits: r.hits.map((h) => (kind === 'mod' ? this.brief(h) : brief(h))), other: other && await this.elsewhere(other, q, r.hits, at).catch(() => null) };
  }

  // ---- aranan mod bu sürümde yoksa ----
  /** Sürüme bakmadan, adı aranan söze uyan mod. */
  async wanted(q) {
    const { hits } = await this.ask([['project_type:mod']], { query: q, index: 'relevance', limit: 10 }), k = plain(q), named = (f) => hits.find((h) => f(plain(h.title)) || f(plain(h.slug)));
    return k ? named((n) => n === k) ?? named((n) => n.startsWith(k)) ?? null : null;
  }
  async elsewhere(mod, q, here, { mc, type }) {
    const k = plain(q), exact = [mod.title, mod.slug].some((x) => plain(x) === k);
    if (here.some((h) => h.project_id === mod.project_id) || (!exact && here.some((h) => plain(h.title).startsWith(k)))) return null;
    const versions = (o) => this.mods.fetcher(`${MODRINTH}project/${mod.project_id}/version?${new URLSearchParams({ include_changelog: 'false', ...Object.fromEntries(Object.entries(o).map(([x, v]) => [x, JSON.stringify([v])])) })}`).then((l) => (Array.isArray(l) ? l : []));
    const loaders = new Set((await versions({ game_versions: mc })).flatMap((v) => v.loaders ?? []));
    if (loaders.has(type)) return null; // var ama aramada öne çıkmamış
    // Forge ile NeoForge birbirine en yakın olanlar, önce onlar önerilir.
    const works = Object.keys(LOADERS).filter((l) => loaders.has(l)).sort((a, b) => (type !== 'fabric') * ((b !== 'fabric') - (a !== 'fabric'))).map((l) => ({ type: l, mc }));
    if (!works.length) {
      const games = new Set((await versions({ loaders: type })).flatMap((v) => v.game_versions ?? [])), known = await this.mods.supported(type), near = known.indexOf(mc);
      // En yakın sürüm önerilir; kişi oynadığından çok uzağa gitmesin.
      const best = known.map((v, i) => [v, Math.abs(i - near)]).filter(([v]) => games.has(v)).sort((a, b) => a[1] - b[1])[0];
      if (best) works.push({ type, mc: best[0] });
    }
    return { ...brief(mod), works };
  }

  // ---- açılış ve kategoriler sayfası ----
  /** Öne çıkanlar her gün değişir; resmi olmayan mod öne çıkmaz. */
  async discover(at = this.mods.state) {
    if (!at.mc) return { look: [], popular: [], fresh: [] };
    const base = [...this.base(at), ['categories!=library']], day = Math.floor(this.now() / DAY);
    const [popular, fresh, look] = await Promise.all([this.ask(base, { limit: 6 }), this.ask([...base, ['downloads>=50000']], { index: 'updated', limit: 12 }), this.showcase(at, day)]);
    const shown = new Set([...popular.hits.map((h) => h.project_id), ...look.map((h) => h.project)]);
    return { look, popular: popular.hits.map((h) => this.brief(h)), fresh: fresh.hits.filter((h) => !shown.has(h.project_id)).slice(0, 3).map((h) => this.brief(h)) };
  }
  async showcase(at, day) {
    const out = [], order = SHOWCASE.map((_, i) => SHOWCASE[(day * 3 + i) % SHOWCASE.length]);
    for (let i = 0; i < order.length && out.length < 3; i += 3) {
      const lists = await Promise.all(order.slice(i, i + 3).map((k) => this.top(k, at)));
      lists.forEach((list, n) => {
        const good = list.filter((h) => brief(h).pic && !out.some((x) => x.project === h.project_id)).slice(0, 5), h = good[day % (good.length || 1)];
        if (h && out.length < 3) out.push({ ...this.brief(h), topic: order[i + n] });
      });
    }
    return out;
  }
  async top(key, at) {
    const t = topicOf(key);
    return t.words ? (await this.gather(key, at, { index: 'downloads' })).list : (await this.ask([...this.base(at), [`categories:${t.tag}`], ['categories!=library']])).hits;
  }
  /** Kategorilerdeki mod sayısı ve ilk üçünün resmi. Biri alınamazsa diğerleri yine gösterilir. */
  async topics(keys, at = this.mods.state) {
    const left = (Array.isArray(keys) ? keys : Object.keys(TOPICS)).filter((k) => topicOf(k)), out = {};
    if (!at.mc) return out;
    let error = null;
    await Promise.all(Array.from({ length: 5 }, async () => {
      while (left.length) {
        const k = left.shift(), t = topicOf(k);
        try {
          const r = t.words ? await this.gather(k, at, { index: 'downloads' }).then(({ list, more }) => ({ n: list.length, more, hits: list })) : await this.ask([...this.base(at), [`categories:${t.tag}`], ['categories!=library']]).then((x) => ({ n: x.total, more: false, hits: x.hits }));
          out[k] = { n: r.n, more: r.more, icons: r.hits.map((h) => cdn(h.icon_url)).filter(Boolean).slice(0, 3) };
        } catch (e) { error = e; }
      }
    }));
    if (error && !Object.keys(out).length) throw error;
    return out;
  }
  /** Her yükleyicide bu Minecraft sürümü için kaç mod var. */
  async loaders({ mc } = this.mods.state) {
    if (!mc) return {};
    return Object.fromEntries(await Promise.all(Object.keys(LOADERS).map(async (type) => [type, (await this.ask(this.base({ mc, type }), { limit: 1 })).total])));
  }
}
