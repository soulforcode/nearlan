// Kişinin kendi yaptığı arayüz: denetim, renk hesabı, kayıt ve sohbet kartı.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { MAX_THUMB, OPTIONS, PALETTES, PRESETS, RANGES, START, cleanLook, cleanLookCard, cleanThumb, contrast, fix, fromHsv, fromPixels, isClip, isPicture, lookData, lookVars, problems, randomLook, toHsv } from '../src/core/look.js';
import { Designs, MAX_DESIGNS } from '../src/core/designs.js';
import { RoomHost } from '../src/core/room-host.js';
import { tmp } from './helpers.js';

/** Yalnız başlığı doğru olan bir WebM. */
const webm = (length = 500) => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84]), Buffer.from('webm'), Buffer.alloc(length, 3)]);
/** Yalnız başlığı doğru olan küçük bir JPEG. */
const jpeg = (width, height, length = 400, fill = 7) => { const b = Buffer.alloc(length, fill); Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3]).copy(b); return b; };

test('başkasından gelen arayüzde yalnız bilinen alanlar ve değerler kalır', () => {
  const evil = cleanLook({ ...START, name: ' <b>Kötü\u202e ad</b> '.repeat(5), bg: 'url(http://x)', pic: '../../a', corner: 'x;} body{', dim: 1e9, size: NaN, title: '46px', hide: 'evet', css: 'body{}', __proto__: { a: 1 }, line: 'red', move: ['kar'] });
  assert.deepEqual(Object.keys(evil), Object.keys(START));
  assert.deepEqual([evil.bg, evil.pic, evil.corner, evil.dim, evil.size, evil.title, evil.hide, evil.line, evil.move], ['gece', null, 'yuvarlak', 90, 100, 46, false, null, 'yok']);
  assert.ok(evil.name.length <= 24 && !/[<>\u202e]/.test(evil.name));
  for (const bad of [null, 'x', {}, { ...START, z: '#fff' }, { ...START, v: 'url(a)' }, { ...START, t: '#12345g' }]) assert.equal(cleanLook(bad), null);
  assert.equal(cleanLook({ ...START, bg: 'resim' }).bg, 'duz', 'resmi olmayan "kendi resmin" düz renge döner');
  assert.deepEqual(cleanLook({ ...START, bg: 'resim', pic: 'a'.repeat(64), tone: ['#000000', 'x'] }).tone, null);
});

test('ekrana yazılan değerler yalnızca güvenli CSS parçalarıdır', () => {
  for (const look of Object.values(PRESETS)) {
    const v = lookVars(cleanLook(look));
    for (const [k, x] of Object.entries(v)) assert.ok(/^--[a-z0-9-]+$/.test(k) && typeof x === 'string' && !/[;{}<>\\]|url/.test(x), `${k}: ${x}`);
    for (const x of Object.values(lookData(look))) assert.match(x, /^[a-z]+$/);
  }
});

test('hazır arayüzlerin ve renklerin hepsinde yazılar okunur', () => {
  for (const look of [...Object.values(PRESETS), ...PALETTES.map(([z, y, v, t]) => ({ ...START, bg: 'duz', z, y, v, t }))]) {
    assert.deepEqual(problems(look), [], JSON.stringify([look.bg, look.z]));
    const v = lookVars(look), backs = ['--zemin', '--yuzey', '--yuzey-2'];
    for (const b of backs) for (const k of ['--yazi', '--yazi-2']) assert.ok(contrast(v[k], v[b]) >= 4.5, `${look.z} ${k} ${b} ${contrast(v[k], v[b])}`);
    for (const k of ['--iyi', '--kotu', '--orta', '--vurgu-ince']) for (const b of ['--zemin', '--yuzey']) assert.ok(contrast(v[k], v[b]) >= 4.5, `${look.z} ${k} ${b}`);
    for (const [a, b] of [['--vurgu-yazi', '--vurgu'], ['--uyari-yazi', '--uyari'], ['--hata-yazi', '--hata']]) assert.ok(contrast(v[a], v[b]) >= 4.3, `${look.z} ${a} ${contrast(v[a], v[b])}`);
  }
});

test('okunmayan renkler bulunur ve tek tuşla düzelir', () => {
  // Menü: saydamken de okunur ya da düzeltilir; alttaki hiç bütünüyle saydam olmaz.
  const nav = { ...START, bg: 'ada', dim: 0, z: '#101010', y: '#202020', t: '#c8c8c8', nav: 100 }, solved = fix(nav);
  assert.ok(problems(nav).length > 0);
  assert.deepEqual(problems(solved), []);
  assert.match(lookVars({ ...START, nav: 100 })['--menu'], / 0%, transparent/);
  assert.match(lookVars({ ...START, nav: 100, menu: 'alt' })['--menu'], / 30%, transparent/);
  assert.equal(lookVars(START)['--menu'], START.y);
  const grey = { ...START, bg: 'duz', z: '#808080', y: '#8a8a8a', t: '#909090' }, split = { ...START, bg: 'duz', z: '#000000', y: '#ffffff', t: '#888888' };
  const bright = { ...START, bg: 'ada', dim: 0, z: '#101010', y: '#202020', t: '#fff3b8' }, glass = { ...bright, dim: 30, box: 'cam', clear: 80 };
  assert.deepEqual(problems(grey), ['yazi']);
  assert.ok(problems(bright).includes('resim') && problems(glass).includes('kutu'));
  for (const x of [grey, split, bright, glass]) { assert.deepEqual(problems(fix(x)), []); assert.ok(cleanLook(fix(x))); }
  assert.deepEqual(fix(PRESETS.gece), PRESETS.gece, 'sorun yoksa hiçbir şey değişmez');
  // Rastgele olanlar hep okunur
  let n = 7;
  const random = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 300; i++) { const x = randomLook({ ...START, name: 'Benim', people: 'masa' }, random); assert.deepEqual([problems(x), x.name, x.people], [[], 'Benim', 'masa'], JSON.stringify(x)); }
});

test('renk dönüşümü ve resimden renk alma', () => {
  for (const c of ['#ffb84d', '#1f1638', '#000000', '#ffffff', '#00ff7f', '#d63d5e']) assert.equal(fromHsv(...toHsv(c)), c);
  const px = (c, n) => Array.from({ length: n }, () => [...c, 255]).flat();
  const night = fromPixels(new Uint8ClampedArray([...px([20, 16, 50], 900), ...px([255, 180, 60], 100)])), day = fromPixels(new Uint8ClampedArray([...px([235, 245, 250], 900), ...px([20, 120, 200], 100)]));
  assert.ok(toHsv(night.colors.v)[0] > 20 && toHsv(night.colors.v)[0] < 50, night.colors.v);
  assert.ok(toHsv(day.colors.v)[0] > 190 && toHsv(day.colors.v)[0] < 230, day.colors.v);
  for (const x of [night, day]) assert.deepEqual(problems({ ...START, bg: 'duz', ...x.colors }), []);
  assert.deepEqual(night.tone, ['#141032', '#ffb43c']);
  assert.equal(fromPixels(new Uint8ClampedArray(16)), null);
  const flat = fromPixels(new Uint8ClampedArray(px([128, 128, 128], 50)));
  assert.ok(cleanLook({ ...START, ...flat.colors }));
});

test('resim ve kart denetimi', () => {
  assert.ok(isPicture(jpeg(1600, 900)));
  for (const bad of [Buffer.alloc(500), jpeg(9000, 900), jpeg(10, 900), jpeg(1600, 900, 100), jpeg(1600, 900, 800 * 1024), 'x', null]) assert.ok(!isPicture(bad));
  const thumb = jpeg(160, 100, 600).toString('base64'), pic = 'a'.repeat(64), file = 'b'.repeat(32), own = { look: { ...START, bg: 'resim', pic }, thumb, file, size: 5000 };
  assert.equal(cleanThumb(thumb), thumb);
  assert.equal(cleanThumb('A'.repeat(MAX_THUMB + 4)), null);
  assert.equal(cleanThumb(jpeg(2000, 100, 600).toString('base64')), null);
  assert.deepEqual([cleanLookCard(own).file, cleanLookCard(own).size, cleanLookCard({ ...own, thumb: 'x' }).thumb], [file, 5000, null]);
  for (const bad of [null, { look: null }, { ...own, file: '../x' }, { ...own, size: 1e9 }, { ...own, size: '5' }]) assert.equal(cleanLookCard(bad), null);
  assert.deepEqual(cleanLookCard({ look: START, thumb, file, size: 5000, x: 1 }), { look: cleanLook(START), thumb: null, file: null, size: 0 }, 'resmi olmayanla dosya gelmez');
});

test('hareketli arka plan: denetim, kayıt ve sohbet kartı', async () => {
  assert.ok(isClip(webm()));
  for (const bad of [webm(5 << 20), jpeg(1600, 900), Buffer.alloc(500), Buffer.from('webm'.repeat(80)), null]) assert.ok(!isClip(bad));
  const pic = 'a'.repeat(64), own = { look: { ...START, bg: 'video', pic }, thumb: null, file: 'b'.repeat(32), size: 3 << 20 };
  assert.deepEqual([cleanLook(own.look).bg, cleanLook({ ...START, bg: 'video' }).bg], ['video', 'duz']);
  assert.equal(cleanLookCard(own).size, 3 << 20);
  assert.equal(cleanLookCard({ ...own, size: 5 << 20 }), null);
  assert.equal(cleanLookCard({ ...own, look: { ...own.look, bg: 'resim' } }), null, 'resim video kadar büyük olamaz');
  assert.equal(randomLook(own.look).pic, pic, 'şaşırt beni videoyu silmez');
  const dataDir = await tmp('klip'), d = new Designs({ dataDir }), key = await d.addPic(webm()), id = await d.put({ look: { ...START, bg: 'video', pic: key } });
  const b = new Designs({ dataDir });
  await b.load();
  assert.ok((await b.pic(key)).equals(webm()));
  assert.match(await b.picFile(key), /\.webm$/);
  await fs.appendFile(await b.picFile(key), 'x');
  assert.equal(await b.pic(key), null, 'değişmiş dosya oynatılmaz');
  await b.remove(id);
  assert.deepEqual(await fs.readdir(b.dir), []);
});

test('arayüzler kaydedilir, seçilir, silinir; kullanılmayan resim kalmaz', async () => {
  const dataDir = await tmp('arayuz'), d = new Designs({ dataDir }), files = () => fs.readdir(d.dir).catch(() => []);
  await d.load();
  assert.deepEqual([d.now, d.active()], ['hazir:gece', PRESETS.gece]);
  const pic = await d.addPic(jpeg(1600, 900)), id = await d.put({ look: { ...START, name: 'Bizim', bg: 'resim', pic } });
  await d.use(id);
  await assert.rejects(d.put({ look: { ...START, bg: 'resim', pic: 'c'.repeat(64) } }), /ARAYUZ_BOZUK/);
  await assert.rejects(d.put({ look: { z: 1 } }), /ARAYUZ_BOZUK/);
  await assert.rejects(d.use('yok'), /ARAYUZ_YOK/);
  await assert.rejects(d.addPic(Buffer.from('<svg onload=x>'.repeat(40))), /RESIM_BOZUK/);
  assert.equal(await d.put({ id, look: { ...d.find(id), name: 'Yeni ad' } }), id);
  const b = new Designs({ dataDir });
  await b.load();
  assert.deepEqual([b.now, b.list.length, b.active().name, b.active().pic], [id, 1, 'Yeni ad', pic]);
  assert.ok((await b.pic(pic)).equals(jpeg(1600, 900)));
  assert.equal(await b.pic('../arayuzler'), null);
  const from = await b.put({ look: START, by: 'Tera' });
  assert.equal(b.list.find((x) => x.id === from).by, 'Tera');
  await b.remove(id);
  assert.deepEqual([b.now, b.list.length, await files()], ['hazir:gece', 1, []]);
  while (b.list.length < MAX_DESIGNS) await b.put({ look: START });
  await assert.rejects(b.put({ look: START }), /ARAYUZ_COK/);
  // Bozulmuş dosya uygulamayı durdurmaz
  await fs.writeFile(path.join(dataDir, 'arayuzler.json'), '{"now":5,"list":[{"id":"x"},3,null]}');
  const c = new Designs({ dataDir });
  await c.load();
  assert.deepEqual([c.now, c.list], ['hazir:gece', []]);
});

test('oda: arayüz kartı denetlenip herkese gider; geçmişte birkaçı kalır', () => {
  const sent = [], h = Object.assign(Object.create(RoomHost.prototype), { chat: [], chatNo: 0, members: new Map([['1', { channel: { send: (m) => sent.push(m) } }]]) }), m = { id: '1', name: 'Ada', peer: 'p' };
  const say = (kart, who = m) => h.handle(who, { t: 'arayuz', kart }), own = { look: { ...START, bg: 'resim', pic: 'a'.repeat(64) }, thumb: null, file: 'b'.repeat(32), size: 5000 };
  say({ look: { ...START, name: 'Bizim', css: 'x' }, kod: 'y' });
  assert.deepEqual([sent[0].liste[0].text, sent[0].liste[0].look], ['🎨 Bizim', { look: { ...START, name: 'Bizim' }, thumb: null, file: null, size: 0 }]);
  say({ look: { ...START, z: 'red' } });
  say(own, { id: '2', name: 'Kimliksiz' });
  assert.equal(h.chat.length, 1, 'bozuk renk ve dosyasını veremeyecek kişinin kartı gitmez');
  for (let i = 0; i < 8; i++) say(own);
  assert.deepEqual([h.chat.length, h.chat.filter((x) => x.look).length, h.chat[0].text], [9, 5, '🎨 Bizim']);
});

test('seçeneklerin hepsi ekran için bir karşılık üretir', () => {
  for (const [k, list] of Object.entries(OPTIONS)) for (const v of list) { const x = cleanLook({ ...START, [k]: v, pic: 'a'.repeat(64) }); assert.equal(x[k], v); assert.ok(Object.values(lookVars(x)).every((s) => typeof s === 'string' && !/undefined|NaN/.test(s))); }
  for (const [k, [lo, hi]] of Object.entries(RANGES)) for (const v of [lo, hi]) assert.equal(cleanLook({ ...START, [k]: v })[k], v);
});
