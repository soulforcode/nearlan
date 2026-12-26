// Minecraft yüzleri ve mod sayfası. İnternete çıkmaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FACES, cleanFace, faceFrom } from '../src/core/face.js';
import { findSkin, readSkin } from '../src/core/skin.js';
import { plainText } from '../src/core/mod-text.js';
import { ModManager } from '../src/core/mods.js';
import { crowd } from './mc-helpers.js';
import { makePlayer, tmp, until } from './helpers.js';

const RED = [200, 10, 10, 255], BLUE = [10, 10, 200, 255], NONE = [0, 0, 0, 0];
/** Yüz bölgesi kırmızı, şapka bölgesi hat(x, y) olan görünüş resmi. */
function skin({ width = 64, height = width, hat = () => NONE } = {}) {
  const rgba = new Uint8Array(width * height * 4), n = width / 64;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = Math.floor(x / n), v = Math.floor(y / n), face = v >= 8 && v < 16;
    rgba.set(face && u >= 8 && u < 16 ? RED : face && u >= 40 && u < 48 ? hat(u - 40, v - 8) : NONE, (y * width + x) * 4);
  }
  return { width, height, rgba };
}
const red = 'c80a0a', blue = '0a0ac8';

test('yüz: yalnız 64 renk kabul edilir; hazır yüzlerin hepsi geçerli', () => {
  assert.equal(FACES.length, 8);
  assert.equal(new Set(FACES).size, 8);
  for (const f of FACES) assert.equal(cleanFace(f), f);
  for (const bad of [null, undefined, 5, {}, [FACES[0]], '', 'https://x.y/z.png', FACES[0].slice(1), `${FACES[0]}0`, FACES[0].toUpperCase().replace(/\d/g, 'A'), `${FACES[0].slice(0, -1)}\n`, `${FACES[0]}\n`]) assert.equal(cleanFace(bad), null);
});

test('yüz: şapka katmanı üste gelir, eski ve büyük resimler okunur, bozuk resim reddedilir', () => {
  assert.equal(faceFrom(skin()), red.repeat(64));
  assert.equal(faceFrom(skin({ hat: (x, y) => (y === 0 ? BLUE : NONE) })), blue.repeat(8) + red.repeat(56));
  assert.equal(faceFrom(skin({ width: 128, hat: (x, y) => (y === 0 ? BLUE : NONE) })), blue.repeat(8) + red.repeat(56));
  assert.equal(faceFrom(skin({ height: 32 })), red.repeat(64));
  assert.equal(faceFrom(skin({ height: 32, hat: () => [0, 0, 0, 255] })), red.repeat(64), 'eski resimde dolu şapka katmanı çizilmez');
  for (const bad of [{ width: 63, height: 63 }, { width: 64, height: 48 }, { width: 2048, height: 2048 }, { width: 0, height: 0 }]) assert.throws(() => faceFrom({ ...bad, rgba: new Uint8Array(bad.width * bad.height * 4) }), /SKIN_BOZUK/);
  assert.throws(() => faceFrom({ width: 64, height: 64, rgba: new Uint8Array(10) }), /SKIN_BOZUK/);
  assert.throws(() => readSkin(Buffer.alloc(0), () => skin()), /SKIN_BOZUK/);
  assert.throws(() => readSkin(Buffer.alloc(1024 * 1024 + 1), () => skin()), /SKIN_BOZUK/);
  assert.throws(() => readSkin(Buffer.from('x'), () => null), /SKIN_BOZUK/);
});

test('yüz: adla bulunur; hatalar ayrı ayrı söylenir, yabancı adrese gidilmez', async () => {
  const ID = 'a'.repeat(32), asked = [];
  const make = ({ who = { id: ID, name: 'Kueii' }, url = 'http://textures.minecraft.net/texture/abc123', status = 200, props } = {}) => async (u) => {
    asked.push(u);
    if (u.includes('api.mojang.com')) return who ? Response.json(who, { status }) : new Response(null, { status: 404 });
    if (u.includes('sessionserver')) return Response.json({ properties: props ?? [{ name: 'textures', value: Buffer.from(JSON.stringify({ textures: url ? { SKIN: { url } } : {} })).toString('base64') }] });
    return new Response('png');
  };
  const find = (o, name = 'kueii') => findSkin(name, { decode: () => skin(), fetcher: make(o) });
  assert.deepEqual(await find(), { name: 'Kueii', face: red.repeat(64) });
  assert.equal(asked.at(-1), 'https://textures.minecraft.net/texture/abc123');
  asked.length = 0;
  for (const bad of ['', 'a b', '../x', 'ş', 'a'.repeat(17), null]) await assert.rejects(find({}, bad), /SKIN_AD/);
  assert.equal(asked.length, 0, 'geçersiz ad hiç sorulmaz');
  await assert.rejects(find({ who: null }), /SKIN_YOK/);
  await assert.rejects(find({ who: { id: '../..', name: 'x' } }), /SKIN_YOK/);
  await assert.rejects(find({ status: 500 }), /SKIN_BAGLANTI/);
  await assert.rejects(find({ url: null }), /SKIN_HAZIR/);
  await assert.rejects(find({ props: [] }), /SKIN_HAZIR/);
  asked.length = 0;
  for (const url of ['http://kotu.example/texture/abc', 'http://textures.minecraft.net/../x', 'http://textures.minecraft.net.kotu.example/texture/abc']) await assert.rejects(find({ url }), /SKIN_BOZUK/);
  assert.ok(asked.every((u) => u.includes('mojang.com')), 'yabancı adres sorulmaz');
  await assert.rejects(findSkin('kueii', { decode: () => skin(), fetcher: async () => { throw new Error('yok'); } }), /SKIN_BAGLANTI/);
});

test('yüz: odadakiler görür, odadayken değişir, bozuk yüz yayılmaz, oda devredilince kalır', async (t) => {
  const faces = { Ada: FACES[0], Bora: FACES[1], Can: 'https://kotu.example/a.png' };
  const { all: [a, b, c] } = await crowd(t, ['Ada', 'Bora', 'Can'], (n, o) => makePlayer(n, { ...o, getFace: () => faces[n] }));
  const seen = (p) => Object.fromEntries(p.state.members.map((m) => [m.name, m.face]));
  assert.deepEqual(seen(c), { Ada: FACES[0], Bora: FACES[1], Can: null });
  faces.Can = FACES[2];
  c.session.agent.reportFace();
  await until(() => seen(a).Can === FACES[2] && seen(b).Can === FACES[2], 'yeni yüz görüldü');
  faces.Bora = 'x'.repeat(384);
  b.session.agent.reportFace();
  await until(() => seen(a).Bora === null && seen(c).Bora === null, 'bozuk yüz yerine harf');
  const next = a.state.heirs[0] === b.me().id ? b : c, other = next === b ? c : b;
  await a.session.leave();
  await until(() => next.session.host && other.session.stage === 'odada' && other.state.members.filter((m) => m.online).length === 2, 'oda sürüyor');
  assert.deepEqual(seen(other), { Bora: null, Can: FACES[2] });
});

test('mod sayfası: açıklama düz yazıya çevrilir; kod, resim ve bağlantı taşınmaz', () => {
  const r = plainText('# Başlık\n\nBir **kalın** ve [bağlantı](https://kotu.example) yazı.\n![resim](https://kotu.example/a.png)\n\n<script>alert(1)</script>\n<iframe src="x">z</iframe>\n\n- bir\n- iki &amp; üç\n\n```js\ngizli()\n```\n## Boş başlık\n### Son\n<p align="center">Orta <b>yazı</b></p>');
  assert.deepEqual(r, { parts: [{ k: 'h', text: 'Başlık' }, { k: 'p', text: 'Bir kalın ve bağlantı yazı.' }, { k: 'li', text: 'bir' }, { k: 'li', text: 'iki & üç' }, { k: 'h', text: 'Son' }, { k: 'p', text: 'Orta yazı' }], cut: false });
  assert.ok(!/alert|gizli|kotu|</.test(JSON.stringify(r)));
  const long = plainText(Array.from({ length: 200 }, (_, i) => `Paragraf ${i} biraz uzunca.`).join('\n\n'), { chars: 300 });
  assert.equal(long.cut, true);
  assert.ok(long.parts.reduce((n, p) => n + p.text.length, 0) <= 310);
  assert.equal(plainText('a\n\n'.repeat(80)).parts.length, 50);
  for (const x of [null, undefined, '', '<!-- hiç kapanmayan', '```\nkapanmayan']) assert.deepEqual(plainText(x), { parts: [], cut: false });
  const at = Date.now();
  for (const x of ['<', '[', '*', '_ _', '# ', '![', '`', '\\', '<h1 ', '<li ', '[](', '![](', '[a][', '<!--', '&a', '<script', '- - ', '\n[', '<br ']) plainText(x.repeat(60000));
  assert.ok(Date.now() - at < 15000, 'kötü niyetli yazı uygulamayı kilitlemez');
});

test('mod sayfası: bilgiler süzülür, gelmeyen bölüm sayfayı bozmaz', async () => {
  const P = 'waystone', CDN = 'https://cdn.modrinth.com/', dir = await tmp('sayfa');
  const project = { title: 'Waystones', description: 'Işınlanma taşları', icon_url: `${CDN}i.png`, downloads: 42, categories: ['adventure'], client_side: 'required', server_side: 'optional', body: 'Merhaba',
    gallery: [{ url: `${CDN}2.webp`, raw_url: `${CDN}2.png`, featured: false, ordering: 2 }, { url: 'https://kotu.example/x.png', raw_url: 'https://kotu.example/x.png' }, { url: `${CDN}1.webp`, raw_url: 'https://kotu.example/y.png', featured: true, title: 'Ana', ordering: 5 }] };
  const file = { primary: true, filename: 'w.jar', url: `${CDN}w.jar`, size: 1234, hashes: { sha512: 'a'.repeat(128) } };
  const version = { id: 'v'.repeat(8), project_id: P, name: 'w', version_number: '1.2', version_type: 'release', loaders: ['fabric'], game_versions: ['26.4.1'], date_published: '2026-12-01T00:00:00Z', dependencies: [], files: [file] };
  let only = false;
  const fetcher = async (url) => {
    const p = new URL(url).pathname;
    if (p === `/v2/project/${P}`) return structuredClone(project);
    if (only) throw new Error('kopuk');
    if (p.endsWith('/members')) return [{ role: 'Member', user: { username: 'yardimci' } }, { role: 'Owner', user: { username: 'sahip' } }];
    if (p.endsWith('/version')) return [version];
    if (p === '/v2/projects') return [{ id: P, title: 'Waystones' }];
    return null;
  };
  const m = new ModManager({ dataDir: dir, defaultDir: dir, fetcher, download: async () => assert.fail('sayfa hiçbir şey indirmez') });
  await m.load();
  const list = { mc: '26.4.1', type: 'fabric', mods: [] };
  const d = await m.details(P, { list });
  assert.deepEqual([d.title, d.author, d.downloads, d.sides, d.version, d.needs], ['Waystones', 'sahip', 42, ['required', 'optional'], { number: '1.2', date: '2026-12-01T00:00:00Z', size: 1234 }, []]);
  assert.deepEqual(d.gallery, [{ small: `${CDN}1.webp`, big: `${CDN}1.webp`, title: 'Ana' }, { small: `${CDN}2.webp`, big: `${CDN}2.png`, title: '' }], 'öne çıkan başta, yabancı resim yok');
  only = true;
  const less = await m.details(P, { list });
  assert.deepEqual([less.title, less.author, less.version, less.needs, less.body.parts.length], ['Waystones', null, null, [], 1]);
  await assert.rejects(m.details('../kotu', { list }), /MOD_BOZUK/);
  await assert.rejects(new ModManager({ dataDir: dir, defaultDir: dir, fetcher: async () => null, download: async () => {} }).details(P, { list }), /MOD_SAYFA_YOK/);
});
