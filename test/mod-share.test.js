// Sohbetten gönderilen CurseForge modları: kartın doğrulanması, sırayla inip eklenmesi, uymayan ve bozuk dosyalar.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { FileShare } from '../src/core/file-share.js';
import { HandMods } from '../src/core/hand-mods.js';
import { MAX_CARDS, cleanCard, makeCards } from '../src/core/mod-list.js';
import { ModShare } from '../src/core/mod-share.js';
import { ModManager } from '../src/core/mods.js';
import { RoomHost } from '../src/core/room-host.js';
import { makeZip, tmp } from './helpers.js';

const fabric = (id, mc, needs = {}) => makeZip([['fabric.mod.json', JSON.stringify({ schemaVersion: 1, id, name: id.toUpperCase(), version: '1.0', depends: { minecraft: mc, ...needs } })]]);
const item = (i, o = {}) => ({ id: i.toString(16).padStart(32, '0'), title: `Mod ${i}`, file: `mod-${i}.jar`, size: 1000, sha512: 'a'.repeat(128), ...o });
const card = (list, o = {}) => ({ mc: '1.21.1', type: 'fabric', list, ...o });

/** İnternetsiz bir bilgisayar: sahte Modrinth, ayrı Minecraft klasörü. */
async function pc(fetch) {
  const base = await tmp('kart'), mc = path.join(base, '.minecraft'), dataDir = path.join(base, 'veri');
  for (const v of ['1.21.1', '1.21.4']) { await fs.mkdir(path.join(mc, 'versions', v), { recursive: true }); await fs.writeFile(path.join(mc, 'versions', v, `${v}.json`), '{}'); }
  await fs.writeFile(path.join(mc, 'launcher_profiles.json'), JSON.stringify({ version: 3, profiles: {} }));
  const fetcher = async (url) => {
    const p = new URL(url).pathname, m = p.match(/loader\/([\d.]+)(?:\/([\d.]+)\/profile)?/);
    if (p.endsWith('/tag/game_version')) return ['1.21.4', '1.21.1'].map((version) => ({ version, version_type: 'release', date: '2025-01-01' }));
    if (p === '/v2/version_files') return {};
    if (m?.[2]) return { id: `fabric-loader-${m[2]}-${m[1]}`, inheritsFrom: m[1], mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient', libraries: [{ name: 'a:b:1', url: 'https://maven.fabricmc.net/' }] };
    if (m) return [{ loader: { version: '0.20.1', stable: true } }];
    throw new Error('beklenmeyen ' + url);
  };
  const mods = new ModManager({ dataDir, defaultDir: mc, fetcher, download: async () => {} });
  await mods.load();
  await mods.open();
  const hand = new HandMods({ mods, downloads: () => base, origin: async () => null }), files = new FileShare({ saveDir: () => base }), share = new ModShare({ dataDir, mods, hand, files, fetch });
  const put = async (n, b) => { const f = path.join(base, n); await fs.writeFile(f, b); await hand.pick(f); await hand.add(hand.view().found[0].key, true); };
  return { base, dataDir, mods, hand, files, share, put, names: async () => (await fs.readdir(mods.modsDir).catch(() => [])).sort() };
}
async function pair() {
  const net = { asked: [], bad: null, fail: null, hold: null }, a = await pc();
  const b = await pc(async (peer, q, o) => {
    net.asked.push(q.id);
    if (net.fail) throw new Error(net.fail);
    const f = await a.files.serve(q.id);
    o.onProgress(0.5);
    if (net.hold) await net.hold(o.signal);
    if (o.signal.aborted) throw new Error('IPTAL');
    await fs.writeFile(o.dest, net.bad ?? await fs.readFile(f.file));
    return { size: f.size };
  });
  a.mods.state.mc = '1.21.1';
  return { a, b, net };
}
const states = (s, c) => { const j = s.view()[c.list[0].id]; return c.list.map((m) => j.rows[m.id]?.state ?? null); };

test('kart: tek bozuk satır hepsini geçersiz yapar, uzun liste sığacak kadar bölünür', () => {
  assert.deepEqual(cleanCard(card([item(1, { kotu: 1 })], { x: 1 })), card([item(1)]));
  for (const o of [{ file: '..\\kotu.jar' }, { file: 'a.exe' }, { file: 'a\u202erj.jar' }, { id: 'x' }, { id: [item(1).id] }, { sha512: 'z'.repeat(128) }, { size: 0 }, { size: 4e9 }, { size: 1.5 }, { title: ' ' }, { title: {} }]) assert.equal(cleanCard(card([item(2), item(1, o)])), null, JSON.stringify(o));
  assert.equal(cleanCard(card([item(1), item(1)])), null, 'aynı kimlik iki kez');
  for (const o of [{ mc: '../1' }, { type: 'constructor' }, { list: [] }, { list: {} }]) assert.equal(cleanCard(card([item(1)], o)), null);
  assert.equal(cleanCard(card([item(1, { title: 'A <b>\u202e' })])).list[0].title, 'A  b');
  for (const big of [Array.from({ length: 120 }, (_, i) => item(i)), Array.from({ length: 120 }, (_, i) => item(i, { title: '模'.repeat(80), file: `${'模'.repeat(170)}${i}.jar` }))]) {
    const cards = makeCards(card(big));
    assert.ok(cards.length >= 3 && cards.every((c) => cleanCard(c)), 'her kart odadan geçer');
    assert.deepEqual(cards.flatMap((c) => c.list), big);
  }
});

test('oda: kart herkese gider, bozuk kart gitmez, geçmişte sığacak kadar kart kalır', () => {
  const sent = [], h = Object.assign(Object.create(RoomHost.prototype), { chat: [], chatNo: 0, members: new Map([['1', { channel: { send: (m) => sent.push(m) } }]]) }), m = { id: '1', name: 'Ada', peer: 'p' };
  const say = (kart, who = m) => h.handle(who, { t: 'modKart', kart, metin: 'CurseForge (1): Mod 1' });
  say(card([item(1)]));
  assert.deepEqual([sent[0].liste[0].mods, sent[0].liste[0].text], [card([item(1)]), 'CurseForge (1): Mod 1'], 'eski sürüm yazıyı görür');
  say(card([item(1, { file: 'a.exe' })]));
  say(card([item(1)]), { id: '2', name: 'Kimliksiz' });
  assert.equal(h.chat.length, 1);
  for (let i = 2; i < 8; i++) say(card([item(i)]));
  assert.deepEqual([h.chat.length, h.chat.filter((x) => x.mods).length, h.chat.at(-1).mods.list[0].title, h.chat[0].text], [7, MAX_CARDS, 'Mod 7', 'CurseForge (1): Mod 1']);
  assert.ok(sent.every((x) => x.liste[0].mods), 'gönderilmiş kart geriye dönük değişmez');
});

test('modlar sırayla iner ve eklenir; olan atlanır, uymayan eklenmez, gereken söylenir', async () => {
  const { a, b, net } = await pair();
  await assert.rejects(a.share.offer(), /CF_YOK/);
  await a.put('jade.jar', fabric('jade', '1.21.1', { geckolib: '*', ortak: '*' }));
  await a.put('ortak.jar', fabric('ortak', '~1.21.1'));
  await a.put('eski.jar', fabric('eski', '1.20.1'));
  await a.put('kapali.jar', fabric('kapali', '1.21.1'));
  await a.mods.disableFile('kapali.jar');
  await a.put('degisen.jar', fabric('degisen', '1.21.1'));
  await fs.appendFile(path.join(a.mods.modsDir, 'degisen.jar'), 'x');
  const [c] = await a.share.offer();
  assert.deepEqual(c.list.map((m) => m.file), ['jade.jar', 'ortak.jar', 'eski.jar'], 'kapalı ve sonradan değişmiş dosya gönderilmez');
  assert.ok(cleanCard(c));
  assert.equal(b.mods.state.mc, '1.21.4');
  await b.share.take('p', c);
  assert.equal(b.mods.state.mc, '1.21.1', 'hiç modu olmayanın sürümü karta göre ayarlanır');
  assert.deepEqual([states(b.share, c), await b.names()], [['eklendi', 'eklendi', 'uymaz'], ['jade.jar', 'ortak.jar']]);
  assert.deepEqual(b.share.view()[c.list[0].id].needs, ['geckolib'], 'karttaki öbür mod istenmez');
  assert.deepEqual(net.asked, c.list.map((m) => m.id), 'sırayla');
  assert.deepEqual(await fs.readdir(path.join(b.dataDir, 'gelen-modlar')), [], 'geçici dosya kalmaz');
  await b.mods.removeFile('jade.jar');
  assert.equal(states(b.share, c)[0], null, 'kaldırılan yeniden indirilebilir');
  net.asked.length = 0;
  await b.share.take('p', c);
  assert.deepEqual([states(b.share, c), net.asked], [['eklendi', 'var', 'uymaz'], [c.list[0].id, c.list[2].id]], 'olan yeniden inmez');
});

test('başka modu olanın sürümüne dokunulmaz', async () => {
  const { a, b } = await pair();
  await a.put('jade.jar', fabric('jade', '1.21.1'));
  b.mods.state.mc = '1.21.4';
  await b.put('benim.jar', fabric('benim', '1.21.4'));
  const [c] = await a.share.offer();
  await b.share.take('p', c);
  assert.deepEqual([b.mods.state.mc, states(b.share, c), await b.names()], ['1.21.4', ['uymaz'], ['benim.jar']]);
});

test('özeti tutmayan dosya eklenmez, kişi gidince durur, vazgeçince iz kalmaz', async () => {
  const { a, b, net } = await pair();
  for (const n of ['bir', 'iki', 'uc']) await a.put(`${n}.jar`, fabric(n, '1.21.1'));
  const [c] = await a.share.offer();
  net.bad = fabric('kotu', '1.21.1');
  await assert.rejects(b.share.take('p', c), /HASH_UYUSMADI/);
  assert.deepEqual([states(b.share, c), await b.names()], [['hata', 'hata', 'hata'], []], 'biri olmazsa sıradaki yine denenir');
  Object.assign(net, { bad: null, fail: 'KISI_YOK', asked: [] });
  await assert.rejects(b.share.take('p', c), /KISI_YOK/);
  assert.deepEqual([states(b.share, c), net.asked.length], [['hata', null, null], 1]);
  let n = 0;
  Object.assign(net, { fail: null, hold: async () => { if (++n === 2) b.share.cancel(c.list[0].id); } });
  await b.share.take('p', c);
  assert.deepEqual([states(b.share, c), await b.names(), b.share.view()[c.list[0].id].running], [['eklendi', null, null], ['bir.jar'], false]);
  net.hold = null;
  await Promise.all([b.share.take('p', c), b.share.take('p', c)]);
  assert.deepEqual([states(b.share, c), await b.names()], [['var', 'eklendi', 'eklendi'], ['bir.jar', 'iki.jar', 'uc.jar']], 'iki kez basmak bozmaz');
  b.share.clear();
  assert.deepEqual(b.share.view(), {});
});
