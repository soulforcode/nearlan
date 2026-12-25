// Modern mod sayfasının araması: kategoriler, sıralama, süzgeçler, önbellek ve başka sürümde olan mod.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { ModBrowse, PAGE } from '../src/core/mod-browse.js';
import { GROUPS, SHOWCASE, SORTS, TOPICS, sortOf, topicOf } from '../src/core/mod-topics.js';

const hit = (id, o = {}) => ({ project_id: id, slug: id, title: id, description: '', downloads: 1, icon_url: `https://cdn.modrinth.com/${id}.png`, gallery: [], client_side: 'required', server_side: 'required', date_modified: '2026-01-01', ...o });
/** search: (adres sorgusu) -> { total_hits, hits }; versions: (mod, sorgu) -> liste */
function setup({ search = () => ({ total_hits: 0, hits: [] }), versions = () => [], state = { mc: '1.21.1', type: 'forge' } } = {}) {
  const urls = [], clock = { at: 1e12 };
  const mods = { state, supported: async () => ['1.21.4', '1.21.1', '1.20.4', '1.20.1', '1.19.2'], fetcher: async (url) => {
    const u = new URL(url), q = u.searchParams;
    urls.push(u);
    if (u.pathname === '/v2/search') return search({ query: q.get('query'), index: q.get('index'), offset: Number(q.get('offset')), limit: Number(q.get('limit')), facets: JSON.parse(q.get('facets')) });
    return versions(u.pathname.split('/')[3], Object.fromEntries(['game_versions', 'loaders'].filter((k) => q.has(k)).map((k) => [k, JSON.parse(q.get(k))[0]])));
  } };
  return { b: new ModBrowse({ mods, now: () => clock.at }), urls, clock, mods, last: () => urls.at(-1).searchParams };
}

test('kategoriler: her biri bir grupta, adı ve simgesi var', async () => {
  const all = Object.values(GROUPS).flat();
  assert.equal(all.length, 24);
  assert.deepEqual([...all].sort(), Object.keys(TOPICS).sort());
  const ui = await fs.readFile(new URL('../src/ui/mods-modern.js', import.meta.url), 'utf8'), icons = await fs.readFile(new URL('../src/ui/icons.js', import.meta.url), 'utf8');
  const names = ui.slice(ui.indexOf('topicNames = '), ui.indexOf('groupNames = ')), pics = ui.slice(ui.indexOf('PICS = '), ui.indexOf('const GROUP_PICS'));
  for (const k of all) {
    assert.match(names, new RegExp(`\\b${k}: t\``), k);
    const pic = new RegExp(`\\b${k}: '(\\w+)'`).exec(pics)?.[1];
    assert.match(icons, new RegExp(`\\n  ${pic}: '`), `${k} simgesi ${pic}`);
  }
  for (const k of SHOWCASE) assert.ok(topicOf(k), k);
  for (const [k, x] of Object.entries(TOPICS)) assert.ok(x.words ? x.re && !x.re.global : x.tag, k);
  for (const k of [...Object.keys(SORTS)].filter((x) => x !== 'ilgi')) assert.equal(sortOf(k), SORTS[k]);
  for (const bad of ['constructor', '__proto__', null, {}, ['indirme'], 'x']) { assert.equal(topicOf(bad), null); assert.equal(sortOf(bad), 'downloads'); }
});

test('bütün modlar: sıralama ve "kimde olmalı" süzgeci Modrinth\'e geçer, tanınmayan değer etkisizdir', async () => {
  const s = setup({ search: () => ({ total_hits: 100, hits: [hit('a')] }) });
  for (const [k, v] of Object.entries(SORTS)) { await s.b.list({ sort: k }); assert.equal(s.last().get('index'), v); }
  await s.b.list({ query: '' });
  assert.equal(s.last().get('index'), 'relevance', 'aynı istek yeniden sorulmadı'); // indirme sıralaması önbellekten geldi
  await s.b.list({ sort: 'constructor', who: '__proto__', topic: 'toString', offset: -5 });
  assert.equal(s.urls.length, 5, 'geçersiz değerler varsayılana döner, o da önbellekte');
  await s.b.list({ who: 'herkes' });
  assert.ok(s.last().get('facets').includes('[["project_type:mod"],["categories:forge"],["versions:1.21.1"],["client_side:required"],["server_side:required"]]'));
  await s.b.list({ who: 'ben', offset: 'çok' });
  assert.match(s.last().get('facets'), /server_side:optional","server_side:unsupported/);
  assert.equal(s.last().get('offset'), '0');
  await s.b.list({ query: 'x'.repeat(500), offset: 1e9 });
  assert.deepEqual([s.last().get('query').length, s.last().get('offset')], [80, '5000']);
});

test('sonuç: resimler yalnızca Modrinth\'in resim adresinden gelir, uzun yazı kısalır', async () => {
  const s = setup({ search: () => ({ total_hits: 1, hits: [hit('a', { title: 'T'.repeat(300), description: 'd'.repeat(900), downloads: 'kötü', icon_url: 'https://kotu.example/a.png', featured_gallery: 'javascript:alert(1)', gallery: ['http://cdn.modrinth.com/x', 'https://cdn.modrinth.com/iyi.webp'] })] }) });
  const [h] = (await s.b.list()).hits;
  assert.deepEqual([h.icon, h.pic, h.title.length, h.text.length, h.downloads], [null, 'https://cdn.modrinth.com/iyi.webp', 80, 300, 0]);
  s.b.cache.clear();
  s.mods.fetcher = async () => null;
  assert.deepEqual(await s.b.list(), { total: 0, more: false, hits: [], other: null });
  assert.deepEqual((await setup({ state: { mc: null, type: 'fabric' } }).b.list()).hits, []);
});

test('kategori: yalnızca konusu geçen modlar, tekrarsız ve seçilen sırayla', async () => {
  const s = setup({ search: ({ query, index }) => ({ total_hits: 3, hits: query === 'dungeon' ? [hit('Küçük Dungeon', { downloads: 5, date_modified: '2026-05-01' }), hit('Başka'), hit('b', { description: 'Adds dungeons', downloads: 90, date_modified: '2026-03-01' })] : [hit('yanlış ' + index)] }) });
  const r = await s.b.list({ topic: 'zindan' });
  assert.deepEqual([r.hits.map((h) => h.title), r.total, r.more, r.open], [['b', 'Küçük Dungeon'], 2, false, false]);
  assert.match(s.last().get('facets'), /categories!=library/);
  assert.deepEqual((await s.b.list({ topic: 'zindan', sort: 'guncel' })).hits.map((h) => h.title), ['Küçük Dungeon', 'b']);
  assert.deepEqual((await s.b.list({ topic: 'zindan', query: 'KÜÇÜK dun' })).hits.map((h) => h.title), ['Küçük Dungeon']);
  assert.deepEqual((await s.b.list({ topic: 'zindan', query: 'yok böyle' })).total, 0);
  // Modrinth etiketi yeten kategori doğrudan sorulur.
  await s.b.list({ topic: 'hiz', query: 'a' });
  assert.match(s.last().get('facets'), /categories:optimization/);
  assert.equal(s.last().get('query'), 'a');
});

test('kategori: uzun liste sayfa sayfa büyür, aynı mod iki kez gelmez', async () => {
  const s = setup({ search: ({ offset, limit }) => ({ total_hits: 1000, hits: Array.from({ length: limit }, (_, i) => hit(`dungeon-${offset + i}`, { title: i % 10 ? 'başka' : `Dungeon ${offset + i}`, downloads: 5000 - offset - i })) }) });
  const seen = [];
  let r, from = 0;
  do { r = await s.b.list({ topic: 'zindan', offset: from }); from += r.hits.length; seen.push(...r.hits.map((h) => h.project)); } while (r.more && seen.length < 500);
  assert.equal(new Set(seen).size, seen.length);
  assert.ok(seen.length > PAGE && seen.length <= 40, `${seen.length}`);
  assert.ok(s.urls.length <= 4, 'kelime başına en çok 4 istek');
  const both = await Promise.all([s.b.list({ topic: 'zindan', who: 'ben' }), s.b.list({ topic: 'zindan', who: 'ben' })]);
  assert.deepEqual(both[0], both[1]);
});

test('önbellek: süre dolunca yenilenir, hata saklanmaz, sürüm değişince karışmaz', async () => {
  let fail = true;
  const s = setup({ search: () => { if (fail) throw new Error('MOD_BAGLANTI'); return { total_hits: 1, hits: [hit('a')] }; } });
  await assert.rejects(s.b.list(), /MOD_BAGLANTI/);
  await assert.rejects(s.b.list({ topic: 'zindan' }), /MOD_BAGLANTI/);
  await assert.rejects(s.b.topics(['zindan', 'hiz']), /MOD_BAGLANTI/);
  fail = false;
  assert.equal((await s.b.list()).hits.length, 1);
  assert.equal((await s.b.list({ topic: 'zindan' })).total, 0);
  const n = s.urls.length;
  await s.b.list();
  assert.equal(s.urls.length, n);
  s.clock.at += 16 * 60000;
  await s.b.list();
  assert.equal(s.urls.length, n + 1);
  assert.equal(s.b.cache.size, 1, 'eskiyenler atılır');
  s.mods.state = { mc: '1.20.1', type: 'forge' };
  await s.b.list();
  assert.match(s.last().get('facets'), /1\.20\.1/);
});

test('aranan mod bu sürümde yoksa nerede olduğu söylenir', async () => {
  const mods = { sodium: hit('sodium', { title: 'Sodium' }), botania: hit('botania', { title: 'Botania' }), jei: hit('jei', { title: 'Just Enough Items' }) };
  const search = ({ query, facets }) => { const h = Object.values(mods).filter((m) => m.slug === query), all = facets.length === 1; return all || query === 'jei' ? { total_hits: h.length, hits: h } : { total_hits: 1, hits: [hit('z', { title: 'Alakasız' })] }; };
  const versions = (id, { game_versions: g, loaders: l }) => (id === 'sodium' && g ? [{ loaders: ['fabric', 'neoforge', 'quilt'] }] : id === 'botania' && l ? [{ game_versions: ['1.19.2', '1.20.1'] }, { game_versions: ['1.20.1', 'x'] }] : []);
  const s = setup({ search, versions });
  assert.deepEqual((await s.b.list({ query: 'sodium' })).other, { ...(await s.b.list({ query: 'sodium' })).other, title: 'Sodium', works: [{ type: 'neoforge', mc: '1.21.1' }, { type: 'fabric', mc: '1.21.1' }] });
  assert.deepEqual((await s.b.list({ query: 'botania' })).other.works, [{ type: 'forge', mc: '1.20.1' }], 'en yakın sürüm');
  assert.equal((await s.b.list({ query: 'jei' })).other, null, 'listede zaten var');
  assert.equal((await s.b.list({ query: 'bulunmaz' })).other, null);
  assert.equal((await s.b.list({ query: '!!!' })).other, null);
  assert.equal((await s.b.list({ query: 'sodium', who: 'ben' })).other, null, 'süzgeç açıkken önerilmez');
});

test('keşfet ve kategori sayıları: resimsiz öne çıkmaz, biri alınamazsa diğerleri gelir', async () => {
  const s = setup({ search: ({ query, index, facets }) => {
    if (JSON.stringify(facets).includes('categories:food')) throw new Error('MOD_YOGUN');
    if (query) return { total_hits: 2, hits: [hit(`${query}-1`, { description: `new ${query}`, downloads: 9 }), hit(`${query}-2`, { description: `new ${query}`, gallery: ['https://cdn.modrinth.com/g.webp'] })] };
    return { total_hits: 50, hits: index === 'updated' ? [hit('pop'), hit('n1'), hit('n2'), hit('n3'), hit('n4')] : [hit('pop')] };
  } });
  s.clock.at = 0;
  const d = await s.b.discover();
  assert.equal(d.look.length, 3);
  assert.equal(new Set(d.look.map((h) => h.project)).size, 3);
  for (const h of d.look) { assert.ok(h.pic); assert.ok(topicOf(h.topic)); }
  assert.deepEqual([d.popular.map((h) => h.project), d.fresh.map((h) => h.project)], [['pop'], ['n1', 'n2', 'n3']]);
  const n = await s.b.topics();
  assert.equal(Object.keys(n).length, 23);
  assert.ok(!n.yemek && n.hiz.n === 50 && n.mobilya.n === 2 && n.mobilya.icons.length === 2);
  assert.deepEqual(Object.keys(await s.b.topics(['hiz', 'constructor', null])), ['hiz']);
  assert.deepEqual(await s.b.loaders(), { fabric: 50, neoforge: 50, forge: 50 });
});

test('mod paketi, shader ve doku paketi aynı listeden gelir', async () => {
  const s = setup({ search: () => ({ total_hits: 30, hits: [hit('a')] }) });
  for (const [kind, want] of [['paket', /modpack/], ['shader', /project_type:shader.*categories:iris/], ['doku', /resourcepack.*1\.21\.1/]]) {
    const r = await s.b.list({ kind, sort: 'begeni' });
    assert.match(s.last().get('facets'), want);
    assert.equal(s.last().get('index'), 'follows');
    assert.deepEqual([r.more, r.other], [true, null]);
  }
  await s.b.list({ kind: 'paket', topic: 'buyu' });
  assert.match(s.last().get('facets'), /categories:magic/);
});
