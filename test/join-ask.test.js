// Giriş izni, üye izinleri, davet geçişi ve profil fotoğrafı.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVEL, PROTOCOL, RoomHost } from '../src/core/room-host.js';
import { localPair } from '../src/core/session.js';
import { MAX_PHOTO, cleanPhoto } from '../src/core/photo.js';
import { fakeHub, makePlayer, sleep, until } from './helpers.js';

/** Boyu başlığında yazan en küçük JPEG iskeleti; fill: içeriği ayırt etmek için. */
const jpeg = (w = 128, g = w, fill = 1) => { const b = Buffer.alloc(240, fill); Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, g >> 8, g & 255, w >> 8, w & 255]).copy(b); return b.toString('base64'); };

async function room(t, names, hostOptions = {}, more = {}) {
  const bridge = fakeHub(), players = [];
  for (const n of names) players.push(await makePlayer(n, { bridge, hostOptions: { ask: true, ...hostOptions }, ...more[n] }));
  t.after(() => Promise.all(players.map((p) => p.session.finish('test', { silent: true }))));
  await players[0].session.create();
  return players;
}
/** Katılır; izin isteği `by` kişisine ulaşınca yanıtlanır. */
async function enter(host, p, { by = host, yes = true, ...o } = {}) {
  const done = p.session.join(host.session.code, o).then(() => 'girdi', (e) => e.message);
  await until(() => by.state.asks.length === 1, 'istek ulaştı');
  by.session.agent.answerJoin(by.state.asks[0].id, yes);
  return done;
}

test('fotoğraf denetimi: yalnız küçük, kare JPEG geçer', () => {
  assert.equal(cleanPhoto(jpeg()), jpeg());
  assert.equal(cleanPhoto(jpeg()), jpeg(), 'ikinci bakışta da');
  for (const bad of [null, 5, {}, '', 'abcd', jpeg(4000), jpeg(16), jpeg(128, 64), Buffer.alloc(240, 7).toString('base64'), jpeg() + 'AAAA'.repeat(MAX_PHOTO / 4), jpeg().slice(0, -4) + '"><b', jpeg().slice(1)]) assert.equal(cleanPhoto(bad), null);
  // Başlığı bozuk dosya sonsuz döngüye sokmasın.
  assert.equal(cleanPhoto(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]), Buffer.alloc(240)]).toString('base64')), null);
});

test('fotoğraf herkese ulaşır, sonradan girende de görünür, kaldırılınca gider', async (t) => {
  const photos = { a: jpeg(128, 128, 1), b: jpeg(128, 128, 2) };
  const [a, b, c] = await room(t, ['Ada', 'Bora', 'Can'], { ask: false }, { Ada: { getPhoto: () => photos.a }, Bora: { getPhoto: () => photos.b } });
  await b.session.join(a.session.code);
  await c.session.join(a.session.code);
  const seen = (by, who) => { const k = by.state.members.find((m) => m.id === who.me().id).photo; return k && by.session.agent.photos.get(k); };
  for (const p of [a, b, c]) await until(() => seen(p, a) === photos.a && seen(p, b) === photos.b, 'fotoğraflar');
  assert.equal(seen(c, c), null);
  assert.ok(!JSON.stringify(c.state).includes(photos.a), 'her durum mesajında yinelenmez');
  b.session.agent.send({ t: 'foto', foto: 'x'.repeat(300) });
  await until(() => seen(a, b) === null, 'bozuk olan silindi');
  photos.b = jpeg(128, 128, 3);
  b.session.agent.reportPhoto();
  await until(() => seen(c, b) === photos.b, 'yeni fotoğraf');
  const round = (by, who) => by.state.members.find((m) => m.id === who.me().id).round;
  assert.equal(round(c, b), false);
  b.session.agent.getRound = () => true;
  b.session.agent.reportPhoto();
  await until(() => round(c, b) && round(a, b), 'daire herkeste');
  assert.equal(seen(c, b), photos.b, 'şekil değişince fotoğraf durur');
  // Çerçeve ve hareketli fotoğrafın özeti de herkese gider; bilinmeyen ad ve bozuk özet gitmez.
  const look = (by, who) => { const m = by.state.members.find((x) => x.id === who.me().id); return [m.frame, m.move]; }, move = { key: 'a'.repeat(64), ms: 1800 };
  assert.deepEqual(look(c, b), [null, null]);
  Object.assign(b.session.agent, { getFrame: () => 'alev', getMove: () => move });
  b.session.agent.reportPhoto();
  await until(() => look(c, b)[0] === 'alev' && look(c, b)[1]?.ms === 1800, 'çerçeve herkeste');
  Object.assign(b.session.agent, { getFrame: () => 'x;}body{', getMove: () => ({ key: '../a', ms: 1e9 }) });
  b.session.agent.reportPhoto();
  await until(() => look(c, b)[0] === null && look(c, b)[1] === null, 'bozuk olan silindi');
  Object.assign(b.session.agent, { getMove: () => move, getPhoto: () => null });
  b.session.agent.reportPhoto();
  await until(() => seen(c, b) === null && look(c, b)[1] === null, 'fotoğraf gidince hareketlisi de gider');
});

test('giriş izni: kabul edilmeden kimse odayı görmez, ret ve vazgeçme anlaşılır', async (t) => {
  const [a, b, c] = await room(t, ['Ada', 'Bora', 'Can']);
  const asked = b.session.join(a.session.code).then(() => 'girdi', (e) => e.message);
  await until(() => b.session.stage === 'izin' && a.state.asks.length === 1, 'bekliyor');
  assert.equal(b.session.waiting.who, 'Ada');
  assert.equal(b.state ?? null, null, 'oda bilgisi gitmedi');
  assert.equal(a.state.members.length, 1);
  assert.equal(a.state.asks[0].name, 'Bora');
  a.session.agent.answerJoin(a.state.asks[0].id, false);
  assert.equal(await asked, 'IZIN_VERILMEDI');
  await until(() => a.state.asks.length === 0, 'istek kalktı');
  const quit = c.session.join(a.session.code).then(() => 'girdi', (e) => e.message);
  await until(() => a.state.asks.length === 1, 'ikinci istek');
  c.session.cancel();
  assert.equal(await quit, 'IPTAL');
  await until(() => a.state.asks.length === 0, 'vazgeçilen istek kalktı');
});

test('kabul edilen girer; kopup dönünce yeniden sorulmaz, çıkarılan yeniden sorar', async (t) => {
  const [a, b] = await room(t, ['Ada', 'Bora']);
  assert.equal(await enter(a, b), 'girdi');
  const id = b.me().id;
  b.session.bridge.current.close('deneme');
  await until(() => b.session.stage === 'koptu', 'koptu');
  await until(() => b.session.stage === 'odada', 'döndü');
  assert.equal(b.me().id, id);
  assert.equal(a.state.asks.length, 0);
  a.session.host.kick(id);
  await until(() => b.session.ended, 'çıkarıldı');
  assert.equal(a.state.members.length, 1);
});

test('yanıtsız istek düşer; oda kapanınca bekleyene söylenir; izin kapatılınca bekleyen girer', async (t) => {
  const [a, b] = await room(t, ['Ada', 'Bora'], { askMs: 300 });
  await assert.rejects(b.session.join(a.session.code), /IZIN_YOK/);
  const [c, d] = await room(t, ['Ece', 'Fırat']);
  const wait = d.session.join(c.session.code).then(() => 'girdi', (e) => e.message);
  await until(() => c.state.asks.length === 1, 'istek');
  await c.session.leave({ close: true });
  assert.equal(await wait, 'ODA_KAPANDI');
  const [e, f] = await room(t, ['Gül', 'Han']);
  const joins = f.session.join(e.session.code);
  await until(() => e.state.asks.length === 1, 'istek');
  e.session.host.setAsk(false);
  await joins;
  assert.equal(e.state.askJoin, false);
});

test('üye izinleri: yetkisiz üye isteği görmez ve yanıtlayamaz, yetkili yanıtlar', async (t) => {
  const [a, b, c] = await room(t, ['Ada', 'Bora', 'Can']);
  await enter(a, b);
  const asked = c.session.join(a.session.code);
  await until(() => a.state.asks.length === 1, 'istek');
  const { id } = a.state.asks[0];
  await sleep(100);
  assert.deepEqual(b.state.asks, []);
  b.session.agent.answerJoin(id, true);
  await sleep(150);
  assert.equal(a.state.members.length, 2, 'yetkisiz kabul işe yaramadı');
  a.session.host.setMay(b.me().id, 'accept', true);
  a.session.host.setMay(b.me().id, 'owner', true);
  await until(() => b.state.asks.length === 1, 'yetkili görüyor');
  assert.deepEqual(b.state.members.find((m) => m.id === b.me().id).may, { accept: true, invite: false });
  b.session.agent.answerJoin(id, true);
  await asked;
  await until(() => a.state.members.length === 3, 'girdi');
});

test('davet geçişi: yalnız yetkilininki geçer ve bir kez işe yarar', async (t) => {
  const [a, b, c, d] = await room(t, ['Ada', 'Bora', 'Can', 'Deniz']);
  await enter(a, b);
  const bad = b.session.agent.makePass();
  await sleep(100);
  assert.equal(await enter(a, c, { yes: false, pass: bad }), 'IZIN_VERILMEDI');
  a.session.host.setMay(b.me().id, 'invite', true);
  const pass = b.session.agent.makePass();
  await sleep(100);
  await d.session.join(a.session.code, { pass });
  assert.equal(a.state.members.length, 3);
  assert.equal(a.session.host.usePass(pass), false, 'ikinci kez geçmez');
  a.session.agent.makePass();
  await until(() => a.session.host.passes.size === 1, 'oda sahibinin geçişi');
});

test('ham bağlantı: izin gelmeden ağ açılmaz, istekler sınırlı, aynı kişi iki kez görünmez, izinler devredilir', async () => {
  const h = new RoomHost({ ask: true });
  const come = (o = {}, opts) => { const [mine, theirs] = localPair(), got = []; mine.on('message', (m) => got.push(m)); h.addChannel(theirs, opts); mine.send({ t: 'merhaba', surum: PROTOCOL, seviye: LEVEL, ad: 'x', ...o }); return { mine, theirs, got }; };
  const owner = come({ ad: 'Ada' }, { owner: true });
  await until(() => h.members.size === 1, 'sahip');
  assert.equal(owner.theirs.allowed, true);
  const one = come({ kimlik: 'a'.repeat(64) });
  await until(() => h.asks.size === 1, 'istek');
  assert.notEqual(one.theirs.allowed, true);
  one.mine.send({ t: 'hazir', deger: true });
  one.mine.send({ t: 'izin', id: [...h.asks.keys()][0], kabul: true });
  await sleep(50);
  assert.equal(h.members.size, 1, 'kendi isteğini kabul edemez');
  const again = come({ kimlik: 'a'.repeat(64) });
  await until(() => one.got.some((m) => m.neden === 'ISTEK_YARIM'), 'eski istek düştü');
  assert.equal(h.asks.size, 1);
  for (let i = 0; i < 9; i++) come();
  await until(() => h.asks.size === 10, 'on istek');
  const late = come();
  await until(() => late.got.some((m) => m.neden === 'IZIN_YOK'), 'fazlası alınmaz');
  h.answerAsk([...h.members.values()][0], [...h.asks.values()][0].id, true);
  await until(() => again.theirs.allowed === true && h.members.size === 2, 'kabul');
  const id = [...h.members.keys()][1];
  h.setMay(id, 'invite', true);
  const kicked = come({ jeton: 'eskijeton'.repeat(4) });
  await until(() => kicked.got.some((m) => m.neden === 'YER_KAYBI'), 'bilinmeyen jeton');
  const next = new RoomHost({ restore: JSON.parse(JSON.stringify(h.vault())), self: id });
  assert.equal(next.askJoin, true);
  assert.deepEqual(next.members.get(id).may, { accept: false, invite: true });
  h.close(); next.close();
});
