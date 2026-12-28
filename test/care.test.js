// Bakım işleri: yedek denetimi, Discord haberi, istatistik, küçültme, kalabalık yerler, hazırlanacak yerler.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { TimeMachine } from '../src/core/time-machine.js';
import { Webhook, cleanHook } from '../src/core/webhook.js';
import { allStats, readStats, sinceWeek, withDay } from '../src/core/player-stats.js';
import { WorldScan, crowdIn, hotspots, livedIn, namesIn } from '../src/core/world-scan.js';
import { applyShrink, planShrink } from '../src/core/world-shrink.js';
import { cells } from '../src/core/pregen.js';
import { comp, level, tag, tmp, until } from './helpers.js';
import { i32, list, region } from './region-files.js';

const DAY = 86400000, str = (s) => { const b = Buffer.from(s), n = Buffer.alloc(2); n.writeUInt16BE(b.length); return Buffer.concat([n, b]); };
const long = (n) => { const b = Buffer.alloc(8); b.writeBigInt64BE(BigInt(n)); return b; };
const root = (...x) => Buffer.concat([Buffer.from([10, 0, 0]), ...x, Buffer.from([0])]);

test('yedek denetimi: sağlam yedek işaretlenir, bozuk olan yakalanır ve sonraki yedek onu onarır', async (t) => {
  const dir = await tmp(t), saves = path.join(dir, 'saves'), w = path.join(saves, 'Ev');
  await fs.mkdir(path.join(w, 'region'), { recursive: true });
  await fs.writeFile(path.join(w, 'level.dat'), level('Ev'));
  await fs.writeFile(path.join(w, 'region', 'r.0.0.mca'), Buffer.alloc(9000, 7));
  const worlds = { list: [], saves: [], savesDir: () => saves, run: (_, f) => f(), step: () => {} };
  const time = new TimeMachine({ dataDir: dir, worlds, tickMs: 0, waitMs: 10, rest: 0 }), bad = [];
  time.on('bad', (x) => bad.push(x));
  const s = await time.live(w, 'Ev', w);
  await time.checking;
  assert.equal(s.ok, true);
  assert.equal(time.view().worlds[0].snaps[0].ok, true);
  const { h } = (await time.read(time.of(w), s.at)).find((f) => f.n.endsWith('.mca'));
  await fs.writeFile(time.blob(h), 'bozuk');
  s.ok = undefined;
  await time.check(time.of(w), s);
  assert.equal(s.ok, false);
  assert.equal(bad.length, 1);
  const again = await time.live(w, 'Ev', w);
  await time.checking;
  assert.notEqual(again, s, 'dünya değişmese de bozuk yedeğin yerine yenisi alınır');
  assert.equal(again.ok, true);
});

test('discord: yalnız gerçek webhook adresi, tek ileti güncellenir, adres saklanırken şifrelenir', async (t) => {
  const dir = await tmp(t), url = `https://discord.com/api/webhooks/123456789012345678/${'a'.repeat(68)}`, calls = [];
  for (const x of ['https://discord.com.evil.com/api/webhooks/123456789012345678/' + 'a'.repeat(68), 'http://discord.com/api/webhooks/1/a', url + '?x=1', '']) assert.equal(cleanHook(x), null);
  assert.equal(cleanHook(url.replace('discord.com', 'ptb.discord.com')), url);
  let status = 200;
  const hook = new Webhook({ file: path.join(dir, 'h.json'), everyMs: 0, text: (s) => `${s.is} ${s.world ?? ''} ${s.n ?? ''}`, seal: (s) => Buffer.from(s).toString('base64'), open: (s) => Buffer.from(s, 'base64').toString(),
    fetcher: async (u, o) => { calls.push([o.method, u, JSON.parse(o.body)]); return { ok: status < 300, status, headers: new Headers(), json: async () => ({ id: '223456789012345678' }) }; } });
  await assert.rejects(hook.set('https://example.com'), /HABER_ADRES/);
  await hook.set(url);
  assert.ok(!(await fs.readFile(path.join(dir, 'h.json'), 'utf8')).includes('webhooks'));
  assert.ok(!JSON.stringify(hook.view()).includes('aaaa'), 'adres ekrana gitmez');
  const since = Date.now();
  hook.update({ world: '@everyone *Ev*', n: 0, since });
  await until(() => calls.length === 2, 'açıldı');
  assert.equal(calls[1][0], 'POST');
  assert.ok(calls[1][2].content.includes('\\@everyone') && calls[1][2].allowed_mentions.parse.length === 0);
  hook.update({ world: 'Ev', n: 2, since });
  await until(() => calls.length === 3, 'güncellendi');
  assert.deepEqual([calls[2][0], calls[2][1].endsWith('/messages/223456789012345678')], ['PATCH', true]);
  hook.update(null);
  await until(() => calls.length === 4, 'kapandı');
  assert.match(calls[3][2].content, /^kapali/);
  status = 404;
  hook.update({ world: 'Ev', n: 0, since: since + 1 });
  await until(() => hook.error === 'HABER_ADRES', 'silinen webhook söylenir');
  const next = new Webhook({ file: path.join(dir, 'h.json'), text: () => '', open: (s) => Buffer.from(s, 'base64').toString() });
  await next.load();
  assert.equal(next.view().on, true);
});

test('istatistik: yeni ve eski biçim okunur, haftalık pay hesaplanır', async (t) => {
  const dir = await tmp(t), id = '11111111-2222-3333-4444-555555555555';
  const j = { stats: { 'minecraft:custom': { 'minecraft:play_time': 72000, 'minecraft:deaths': 3, 'minecraft:mob_kills': 9, 'minecraft:walk_one_cm': 25000 }, 'minecraft:mined': { 'minecraft:stone': 40, 'minecraft:dirt': 2 } } };
  assert.deepEqual(readStats(j), [3600, 3, 42, 9, 250]);
  assert.deepEqual(readStats({ 'stat.playOneMinute': 40, 'stat.deaths': 1, 'stat.mineBlock.minecraft.stone': 5 }), [2, 1, 5, 0, 0]);
  await fs.mkdir(path.join(dir, 'stats'));
  await fs.writeFile(path.join(dir, 'stats', `${id}.json`), JSON.stringify(j));
  await fs.writeFile(path.join(dir, 'stats', 'bozuk.json'), '{');
  const who = await allStats(dir), now = 100 * DAY;
  assert.deepEqual(who, { [id]: [3600, 3, 42, 9, 250] });
  let days = withDay([], { [id]: [0, 0, 0, 0, 0] }, now - 10 * DAY);
  days = withDay(days, { [id]: [3000, 1, 40, 0, 0] }, now - 7 * DAY);
  assert.equal(withDay(days, who, now - 7 * DAY + 1000), days, 'günde bir not');
  assert.deepEqual(sinceWeek(days, who, now).who[id], [600, 2, 2, 9, 250]);
});

test('dünya taraması: süre, kalabalık ve mod izleri', async () => {
  const lived = (n) => root(tag(4, 'InhabitedTime', long(n)));
  assert.equal(livedIn(region([[0, 0, lived(10)], [3, 1, lived(500)]])), 500);
  assert.equal(livedIn(region([[0, 0, root(tag(10, 'Level', comp(tag(4, 'InhabitedTime', long(77)))))]])), 77);
  assert.equal(livedIn(region([[0, 0, Buffer.from('bozuk')]])), Infinity, 'okunamayan yere dokunulmaz');
  const mobs = (n, id) => root(tag(9, 'Entities', list(10, Array(n).fill(comp(tag(8, 'id', str(id)))))));
  const c = crowdIn(region([[1, 1, mobs(70, 'minecraft:chicken')], [2, 1, mobs(30, 'minecraft:cow')], [20, 20, mobs(5, 'minecraft:pig')]]), -1, 0);
  assert.deepEqual(c.map((x) => [x.x, x.z, x.n]), [[-31, 1, 70], [-30, 1, 30], [-12, 20, 5]]);
  const [h, ...rest] = hotspots(c.map((x) => ({ ...x, d: 0 })));
  assert.deepEqual([h.n, h.top[0], rest.length], [100, ['minecraft:chicken', 70], 0]);
  assert.deepEqual([...namesIn(Buffer.from('\0create:shaft\0x:y "farmersdelight:stove" NOT:this http://a'))].sort(), ['create', 'farmersdelight']);
});

test('küçültme: yalnız uzak ve durulmamış bölgeler silinir; ev, kapı ve ziyaret edilen yer kalır', async (t) => {
  const w = await tmp(t), lived = (n) => region([[0, 0, root(tag(4, 'InhabitedTime', long(n)))]]);
  for (const d of ['region', 'entities', 'poi']) await fs.mkdir(path.join(w, d));
  const put = async (x, z, n, gate = false) => { await fs.writeFile(path.join(w, 'region', `r.${x}.${z}.mca`), lived(n)); await fs.writeFile(path.join(w, 'entities', `r.${x}.${z}.mca`), Buffer.alloc(8192)); await fs.writeFile(path.join(w, 'poi', `r.${x}.${z}.mca`), gate ? region([[0, 0, root(tag(8, 'type', str('minecraft:nether_portal')))]]) : Buffer.alloc(8192)); };
  await put(0, 0, 0); await put(5, 5, 10); await put(6, 5, 90000); await put(8, 8, 5, true); await put(-9, 2, 0); await put(12, 0, 3);
  const scan = new WorldScan({ rest: 0 }), keep = [{ d: 0, x: -9 * 512 + 5, z: 2 * 512 + 5 }], p = await planShrink({ world: w, keep, scan });
  assert.deepEqual(p.list, [[0, 12, 0], [0, 5, 5]]);
  assert.ok(p.size > 0);
  await put(5, 5, 90000); // onaydan sonra gidilmiş
  const r = await applyShrink({ world: w, list: p.list, keep, scan });
  assert.equal(r.n, 1);
  const left = (await fs.readdir(path.join(w, 'region'))).length;
  assert.deepEqual([left, (await fs.readdir(path.join(w, 'entities'))).length, (await fs.readdir(path.join(w, 'poi'))).length], [5, 5, 5]);
});

test('hazırlanacak yerler ortadan başlar, var olan parçayı içermez', () => {
  const made = new Set(['0,0', '1,0']), l = cells(made, [0, 0], 128), area = l.reduce((n, [a, b, c, d]) => n + (c - a + 1) * (d - b + 1), 0);
  assert.equal(area, 256 - 2);
  assert.ok(l.slice(0, 4).every(([a, b]) => Math.abs(a) <= 4 && Math.abs(b) <= 4));
  assert.ok(!l.some(([a, b, c, d]) => a <= 0 && c >= 0 && b <= 0 && d >= 0));
});
