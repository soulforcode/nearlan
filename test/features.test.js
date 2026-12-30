// v0.6: davet linki, Discord, istatistik, bağlantı denetimi, mod paketi, shader ve doku paketleri, zaman makinesi, temalar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { generateCode } from '../src/core/code.js';
import { codeFrom, codeInArgs, inviteLink } from '../src/core/invite.js';
import { Discord, encode } from '../src/core/discord.js';
import { Stats } from '../src/core/stats.js';
import { explain, hasBlockRule } from '../src/core/diagnose.js';
import { ModManager } from '../src/core/mods.js';
import { cleanShare } from '../src/core/mod-list.js';
import { overridePath, readIndex } from '../src/core/modpack.js';
import { LookManager, cleanLooks, looksKey } from '../src/core/looks.js';
import { WorldManager } from '../src/core/worlds.js';
import { TimeMachine, keepList } from '../src/core/time-machine.js';
import { ICONS, MC_THEMES, THEMES } from '../src/ui/themes.js';
import { ROOT, fakeHub, level, makePlayer, makeZip, sleep, tmp, until } from './helpers.js';

// ---- davet linki ----
test('davet linki: kod linkten, mesajdan ve elle yazılandan okunur, başka adres kabul edilmez', () => {
  const c = generateCode(), raw = c.replaceAll('-', '');
  for (const s of [c, c.toLowerCase(), raw, inviteLink(c), `Gel oynayalım: ${inviteLink(c)} bekliyorum`, `nearlan://katil/${c}`, `nearlan://katil/${raw}/`]) assert.equal(codeFrom(s), c, s);
  for (const s of ['', null, 'nearlan://katil/', `https://ornek.com/nearlan/#${c}`, `nearlan://sil/${c}`, `https://soulforcode.github.io/nearlan/#${c}EK`, `${c} --x`]) assert.equal(codeFrom(s), null, String(s));
  assert.equal(new URL(inviteLink(c)).pathname.includes(c), false, 'kod sunucuya giden kısımda değil');
  assert.equal(codeInArgs(['Nearlan.exe', '--davet', '--', `nearlan://katil/${c}`]), c);
  for (const a of [['Nearlan.exe'], ['x', `nearlan://katil/${c}" --guncelle-hedef=C:\\`], ['x', 'nearlan://katil/bozuk'], ['x', c]]) assert.equal(codeInArgs(a), null);
});

test('davet sayfası: uygulamanın linkini tanır, kod dışında hiçbir şeyi kullanmaz', async () => {
  const js = await fs.readFile(path.join(ROOT, 'docs/invite.js'), 'utf8'), html = await fs.readFile(path.join(ROOT, 'docs/index.html'), 'utf8');
  const run = (hash) => {
    const els = {}, $ = (i) => (els[i] ??= { hidden: false, textContent: '' });
    new Function('document', 'location', 'navigator', 'addEventListener', js)({ getElementById: $, documentElement: {} }, { hash }, { languages: ['tr-TR'] }, () => {});
    return els;
  };
  for (let i = 0; i < 200; i++) {
    const c = generateCode(), e = run(new URL(inviteLink(c)).hash);
    assert.deepEqual([e.code.textContent, codeInArgs(['x', e.open.href]), e.actions.hidden], [c, c, false]);
  }
  for (const h of ['', '#', '#<img src=x>', '#AAAA', `#${generateCode()}"x`]) { const e = run(h); assert.deepEqual([e.actions.hidden, e.open.href], [true, undefined], h); }
  assert.match(html, /default-src 'none'; script-src 'self'; style-src 'self'/);
  assert.doesNotMatch(html + js, /innerHTML|document\.write|<script>|style=/);
  for (const m of js.matchAll(/^  (\w\w): \[(.*)\],$/gm)) assert.equal(new Function(`return [${m[2]}]`)().length, 10, m[1]);
});

// ---- Discord ----
test('Discord: el sıkışır, durumu yollar, kapatılınca bağlantı biter; numara yoksa hiçbir şey yapmaz', async (t) => {
  const pipe = `\\\\?\\pipe\\nearlan-test-${process.pid}-${Date.now()}`, got = [];
  let sock = null;
  const srv = net.createServer((s) => {
    sock = s;
    let b = Buffer.alloc(0);
    s.on('error', () => {});
    s.on('data', (d) => {
      b = Buffer.concat([b, d]);
      while (b.length >= 8 && b.length >= 8 + b.readUInt32LE(4)) {
        const n = b.readUInt32LE(4), m = { op: b.readUInt32LE(0), ...JSON.parse(b.subarray(8, 8 + n)) };
        b = b.subarray(8 + n);
        got.push(m);
        if (m.op === 0) { const f = encode(1, { cmd: 'DISPATCH', evt: 'READY' }); s.write(f.subarray(0, 5)); setTimeout(() => s.write(f.subarray(5)), 10); }
      }
    });
  });
  await new Promise((r) => srv.listen(pipe, r));
  t.after(() => { srv.close(); sock?.destroy(); });
  const none = new Discord({ appId: '', pipes: [pipe] });
  none.set(true, { details: 'x' });
  assert.deepEqual([none.available, none.on, none.sock], [false, false, null]);

  const d = new Discord({ appId: '123456789012345678', pipes: [pipe + '-yok', pipe], retryMs: 30 }), a = { details: 'Minecraft', state: 'Oynuyor', size: 2, max: 10, start: 1 };
  t.after(() => d.stop());
  d.set(true, a);
  await until(() => got.length === 2, 'durum');
  assert.deepEqual([got[0].op, got[0].client_id, got[1].cmd, got[1].args.activity.party.size], [0, '123456789012345678', 'SET_ACTIVITY', [2, 10]]);
  d.set(true, { ...a });
  sock.write(encode(3, { x: 1 }));
  await until(() => got.at(-1).op === 4, 'yoklama yanıtı');
  assert.equal(got.length, 3, 'değişmeyen durum yeniden yollanmaz');
  d.set(true, { start: 5 });
  await until(() => got.at(-1).args?.activity?.timestamps.start === 5, 'ana ekran');
  assert.deepEqual(got.at(-1).args.activity, { timestamps: { start: 5 }, assets: { large_image: 'https://soulforcode.github.io/nearlan/icon.png', large_text: 'Nearlan' }, instance: false });
  d.set(true, null);
  await until(() => got.at(-1).cmd === 'SET_ACTIVITY' && got.at(-1).args.activity === null, 'odadan çıkınca silinir');
  // Discord kapanıp açılırsa odadayken yeniden bağlanır.
  d.set(true, a);
  sock.destroy();
  await until(() => got.filter((m) => m.op === 0).length === 2, 'yeniden bağlandı');
  const last = sock;
  await until(() => got.at(-1).cmd === 'SET_ACTIVITY', 'yeniden yolladı');
  d.set(false, a);
  await until(() => last.destroyed || last.readableEnded, 'kapandı');
});

// ---- istatistik ----
test('istatistik: birlikte oynanan süre, sunucu açma sayısı ve ping yalnız oyun sırasında işler', async () => {
  let now = 1e12;
  const dataDir = await tmp('ist'), s = new Stats({ dataDir, now: () => now }), A = 'a'.repeat(64), B = 'b'.repeat(64);
  await s.load();
  const R = (status, o = {}) => ({ server: { status, memberId: status === 'kapali' ? null : '1' }, members: [{ id: '1', name: 'Ada', peer: A, online: true }, { id: '2', name: 'Bora', peer: B, online: o.b ?? true }, { id: '3', name: 'Eski', peer: null, online: true }] });
  const go = (r, ms, live) => { now += ms; s.sample(r, '1', live); };
  go(R('kapali'), 0); go(R('kapali'), 30000);
  assert.equal(s.view().people.length, 0);
  const live = { 1: { net: [10, 0] }, 2: { net: [30, 0] } };
  go(R('calisiyor'), 1000, live); go(R('calisiyor'), 30000, live); go(R('calisiyor'), 30000, { ...live, 2: { net: [50, 0] } });
  go(R('koptu'), 1000); go(R('calisiyor'), 1000);
  go(R('calisiyor'), 8 * 3600000); // bilgisayar uyudu
  go(R('calisiyor', { b: false }), 1000);
  let v = Object.fromEntries(s.view().people.map((p) => [p.name, p]));
  assert.deepEqual([v.Ada.opened, v.Bora.opened, v.Ada.me, v.Bora.me], [1, 0, true, false]);
  assert.deepEqual([v.Ada.ms, v.Bora.ms, v.Ada.ping, v.Bora.ping], [120000, 120000, 10, 40]);
  await s.end();
  const again = new Stats({ dataDir });
  await again.load();
  assert.deepEqual(again.view().people.map((p) => [p.name, p.ms]), s.view().people.map((p) => [p.name, p.ms]));
  await again.reset();
  assert.deepEqual(again.view(), { since: null, people: [] });
});

// ---- neden bağlanamıyorum ----
test('bağlantı denetimi: ilk engel sonuç olur, her sonuçta bir çözüm vardır', () => {
  const room = { stage: 'odada', net: 'hazir', netError: null, isHost: false, hostName: 'Kaan', hostNet: 'hazir', status: 'calisiyor', listening: null, blocked: null, program: null, waiting: [], reachable: true, udp: false, relayed: false, line: null, mods: null, oldOwner: false };
  const f = (o = {}, r = {}) => explain({ internet: true, meeting: true, engine: 'hazir', room: r && { ...room, ...r }, ...o });
  assert.equal(f().ok, true);
  assert.equal(f({}, null).ok, true);
  const cases = [
    [{ internet: false, meeting: false }, {}, /İnternete/], [{ internet: false }, {}, /UDP/], [{ meeting: false }, {}, /buluştuğu sunucuya/], [{ engine: 'hata' }, {}, /dosyaları eksik/],
    [{}, { stage: 'koptu' }, /bağlantın koptu/], [{}, { net: 'kapali', reachable: false }, /ağa bağlı değilsin/], [{}, { net: 'hata', netError: 'Yönetici izni verilmedi.' }, /Yönetici/], [{}, { net: 'kuruluyor' }, /kuruluyor/],
    [{}, { status: 'kapali', hostName: null }, /seçilmemiş/], [{}, { status: 'kapali', hostNet: 'kapali' }, /Kaan henüz/], [{}, { status: 'kapali' }, /Kaan sunucuyu henüz açmadı/], [{}, { status: 'kapali', isHost: true }, /odaya açık değil/], [{}, { status: 'koptu' }, /koptu/],
    [{}, { reachable: false }, /ulaşılamıyor/], [{}, { isHost: true, listening: false }, /yanıt vermiyor/], [{}, { isHost: true, listening: true, blocked: true, program: 'javaw.exe' }, /javaw\.exe/], [{}, { isHost: true, listening: true, blocked: false, waiting: ['Ece'] }, /Ece/],
    [{}, { mods: false }, /Modların/], [{}, { relayed: true }, /aktarıcı/], [{}, { line: 'kotu' }, /zayıf/], [{}, { oldOwner: true }, /eski/],
  ];
  for (const [o, r, want] of cases) { const x = f(o, r); assert.match(x.text, want); assert.ok(!x.ok && x.fix.length > 5 && x.steps.some((s) => ['kotu', 'uyari'].includes(s.state))); }
  assert.match(f({}, { mods: false, reachable: false }).text, /ulaşılamıyor/, 'ilk engel');
  assert.match(f({}, { mods: false, relayed: true }).text, /Modların/, 'engel uyarıdan önce gelir');
  assert.ok(f({}, { udp: true, reachable: false }).ok, 'UDP denenemez, hata sayılmaz');
  const rule = (o) => `    {A}    REG_SZ    v2.32|Action=${o.a ?? 'Block'}|Active=${o.on ?? 'TRUE'}|Dir=${o.d ?? 'In'}|Protocol=6|App=C:\\Oyun\\bin\\${o.p ?? 'javaw.exe'}|Name=x|`;
  assert.equal(hasBlockRule(rule({}), 'javaw.exe'), true);
  for (const o of [{ a: 'Allow' }, { on: 'FALSE' }, { d: 'Out' }, { p: 'xjavaw.exe' }]) assert.equal(hasBlockRule(rule(o), 'javaw.exe'), false);
});

// ---- mod paketi, shader, doku ----
const sha = (s) => createHash('sha512').update(s).digest('hex');
const id = (n) => n.padEnd(8, '0');
function hub() {
  const versions = [], bodies = new Map(), titles = {};
  const add = (p, no, body, o = {}) => {
    const v = id(`v${p}${no}`).slice(0, 8), file = o.file ?? `${p}-${no}.jar`, url = o.url ?? `https://cdn.modrinth.com/data/${id(p)}/versions/${v}/${file}`;
    bodies.set(url, body);
    titles[id(p)] = p.toUpperCase();
    versions.unshift({ id: v, project_id: id(p), name: p, version_number: String(no), version_type: 'release', loaders: o.loaders ?? ['fabric'], game_versions: [o.mc ?? '26.4.1'], dependencies: [], files: [{ primary: true, filename: file, url, size: body.length, hashes: { sha512: sha(body) } }] });
    return { project: id(p), version: v, url };
  };
  const fetcher = async (url) => {
    const u = new URL(url), p = u.pathname, q = (k) => (u.searchParams.has(k) ? JSON.parse(u.searchParams.get(k)) : null);
    if (p === '/v2/tag/game_version') return ['26.4.1', '26.3'].map((version) => ({ version, version_type: 'release', date: '2026-01-01' }));
    if (p === '/v2/search') return { total_hits: 1, hits: [{ project_id: id('x'), title: u.searchParams.get('facets'), description: '', downloads: 1, icon_url: null }] };
    if (p.endsWith('/version')) return versions.filter((v) => v.project_id === p.split('/')[3] && (!q('loaders') || v.loaders.some((l) => q('loaders').includes(l))) && (!q('game_versions') || v.game_versions.includes(q('game_versions')[0])));
    if (p === '/v2/projects') return q('ids').map((i) => ({ id: i, title: titles[i] ?? i }));
    if (p === '/v2/versions') return versions.filter((v) => q('ids').includes(v.id));
    const m = p.match(/loader\/([\d.]+)(?:\/([\d.]+)\/profile)?/);
    if (m?.[2]) return { id: `fabric-loader-${m[2]}-${m[1]}`, inheritsFrom: m[1], mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient', libraries: [] };
    if (m) return [{ loader: { version: '0.20.1', stable: true } }];
    throw new Error('beklenmeyen ' + url);
  };
  const download = async ({ url, sha512, dest, onProgress, signal }) => {
    await sleep(2);
    if (signal?.aborted) throw new Error('IPTAL');
    const body = bodies.get(url);
    if (body === undefined || sha(body) !== sha512) throw new Error('HASH_UYUSMADI');
    onProgress?.(1);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, body);
  };
  return { add, fetcher, download, versions, bodies };
}
async function setup(h) {
  const base = await tmp('mp'), mc = path.join(base, '.minecraft'), dataDir = path.join(base, 'veri');
  await fs.mkdir(path.join(mc, 'versions', '26.4.1'), { recursive: true });
  await fs.writeFile(path.join(mc, 'versions', '26.4.1', '26.4.1.json'), '{}');
  await fs.writeFile(path.join(mc, 'launcher_profiles.json'), JSON.stringify({ profiles: {} }));
  const m = new ModManager({ dataDir, defaultDir: mc, fetcher: h.fetcher, download: h.download });
  await m.load(); await m.open();
  const l = new LookManager({ dataDir, mods: m, download: h.download });
  await l.load();
  const ls = async (d) => (await fs.readdir(path.join(mc, d)).catch(() => [])).sort(), read = (f) => fs.readFile(path.join(mc, f), 'utf8').catch(() => null);
  return { m, l, mc, dataDir, ls, read };
}
function buildPack(h, no, mods, o = {}) {
  const index = { formatVersion: 1, game: 'minecraft', versionId: String(no), name: 'Paket', dependencies: { minecraft: '26.4.1', 'fabric-loader': '0.20.1' },
    files: [...mods.map((x) => ({ path: `mods/${x.version}.jar`, downloads: [x.url], hashes: {}, fileSize: 1 })), ...(o.files ?? [])], ...o.index };
  const zip = makeZip([['modrinth.index.json', JSON.stringify(index)], ...(o.entries ?? [])]);
  return h.add('paket', no, zip, { file: `paket-${no}.mrpack`, ...o.version });
}

test('mod paketi: kurulur, ayarlar yedeklenir, güncellenir, kaldırılınca her şey geri gelir', async () => {
  const h = hub(), a = h.add('isik', 1, 'isik1'), b = h.add('harita', 1, 'harita1'), sunucu = h.add('sunucu', 1, 's'), sh = h.add('golge', 1, 'golge', { file: 'golge.zip', loaders: ['iris'] });
  const p1 = buildPack(h, 1, [a, b], {
    files: [{ path: 'mods/s.jar', env: { client: 'unsupported' }, downloads: [sunucu.url] }, { path: 'mods/dis.jar', downloads: ['https://ornek.com/dis.jar'] }, { path: 'shaderpacks/golge.zip', downloads: [sh.url] }],
    entries: [['overrides/config/ortak.json', 'paket1'], ['overrides/config/ayar.txt', 'eski'], ['client-overrides/config/ayar.txt', 'istemci'], ['overrides/mods/ozel.jar', 'ozel'], ['overrides/options.txt', 'tus'], ['overrides/config/kotu.exe', 'x'], ['overrides/saves/w/level.dat', 'x']],
  });
  const s = await setup(h);
  await fs.mkdir(path.join(s.mc, 'config'), { recursive: true });
  await fs.writeFile(path.join(s.mc, 'config', 'ortak.json'), 'benim');
  await fs.writeFile(path.join(s.mc, 'options.txt'), 'benim tuşlarım');
  const pv = await s.m.previewPack(p1.project);
  assert.deepEqual([pv.title, pv.mc, pv.type, pv.count, pv.looks, pv.files, pv.jars, pv.other], ['PAKET', '26.4.1', 'fabric', 2, 1, 2, ['ozel.jar'], ['dis.jar']]);
  assert.deepEqual([await s.ls('mods'), await s.read('config/ortak.json')], [[], 'benim'], 'bakmak hiçbir şeyi değiştirmez');

  const r = await s.m.addPack(p1.version);
  assert.deepEqual(await s.ls('mods'), ['harita-1.jar', 'isik-1.jar', 'ozel.jar']);
  assert.deepEqual([await s.read('config/ortak.json'), await s.read('config/ayar.txt'), await s.read('options.txt'), await s.read('config/kotu.exe'), await s.ls('saves')], ['paket1', 'istemci', 'benim tuşlarım', null, []]);
  assert.deepEqual(r.looks, [{ kind: 'shader', project: sh.project, version: sh.version }]);
  assert.deepEqual([s.m.view().pack.title, s.m.view().extra, s.m.view().foreign], ['PAKET', ['ozel.jar'], []]);
  await assert.rejects(s.m.setVersion('26.3'), /PAKET_VAR/);
  // Üstüne mod eklenince paketin içinden gelen durur.
  h.add('ek', 1, 'ek1');
  await s.m.add(id('ek'));
  assert.deepEqual(await s.ls('mods'), ['ek-1.jar', 'harita-1.jar', 'isik-1.jar', 'ozel.jar']);
  assert.equal(s.m.view().pack.number, '1');

  const p2 = buildPack(h, 2, [h.add('isik', 2, 'isik2'), b], { entries: [['overrides/config/ortak.json', 'paket2']] });
  assert.equal((await s.m.previewPack(p2.project)).version, p2.version, 'en yenisi önerilir');
  await fs.writeFile(path.join(s.mc, 'config', 'ayar.txt'), 'oyuncu değiştirdi');
  await s.m.addPack(p2.version);
  assert.deepEqual(await s.ls('mods'), ['harita-1.jar', 'isik-2.jar']);
  assert.deepEqual([await s.read('config/ortak.json'), await s.read('config/ayar.txt')], ['paket2', 'oyuncu değiştirdi']);
  const again = new ModManager({ dataDir: s.dataDir, defaultDir: s.mc, fetcher: h.fetcher, download: h.download });
  await again.load();
  assert.equal(again.view().pack.number, '2');
  await again.removePack();
  assert.deepEqual([await s.ls('mods'), await s.read('config/ortak.json'), again.view().pack], [[], 'benim', null]);
});

test('mod paketi: bozuk, tehlikeli ve desteklenmeyen paket hiçbir şeyi değiştirmez', async () => {
  const h = hub(), a = h.add('isik', 1, 'isik1'), s = await setup(h);
  const tries = [
    [buildPack(h, 1, [a], { entries: [['overrides/config/../../../kotu.txt', 'x']] }), /PAKET_BOZUK/],
    [buildPack(h, 2, [a], { entries: [['overrides/config/bag', 'C:\\', { symlink: true }]] }), /PAKET_BOZUK/],
    [buildPack(h, 3, [], {}), /PAKET_BOZUK/],
    [buildPack(h, 4, [a], { index: { dependencies: { minecraft: '26.4.1', 'quilt-loader': '0.20.1' } } }), /PAKET_YUKLEYICI/],
    [buildPack(h, 5, [a], { index: { dependencies: { minecraft: '../..', 'fabric-loader': '0.20.1' } } }), /PAKET_BOZUK/],
    [buildPack(h, 6, [a], { version: { url: 'https://ornek.com/p.mrpack' } }), /PAKET_BOZUK/],
    [buildPack(h, 7, [a], { version: { file: 'x.zip' } }), /PAKET_BOZUK/],
    [h.add('paket', 8, 'zip degil', { file: 'p.mrpack' }), /PAKET_BOZUK/],
  ];
  for (const [p, want] of tries) await assert.rejects(s.m.addPack(p.version), want, p.version);
  assert.deepEqual([await s.ls('mods'), s.m.view().pack, s.m.view().busy], [[], null, null]);
  for (const n of ['overrides/a.txt', 'overrides/mods/x/y.jar', 'overrides/mods/a.txt', 'overrides/config/a.jar', 'overrides/config/a.js', 'overrides/versions/a/a.json', 'overrides/config/x.LNK', 'baska/config/a.txt', 'server-overrides/config/a']) assert.equal(overridePath(n), null, n);
  assert.equal(overridePath('overrides/kubejs/startup_scripts/a.js'), 'kubejs/startup_scripts/a.js');
  assert.throws(() => readIndex({ formatVersion: 1, game: 'x', files: [] }), /PAKET_BOZUK/);
  // İndirme yarıda kalırsa kurulu olanlar durur, yarım kalanlar izlenir ve sonra temizlenir.
  const many = Array.from({ length: 20 }, (_, i) => h.add(`m${i}x`, 1, `m${i}`)), p = buildPack(h, 9, many);
  await s.m.add(a.project);
  h.bodies.set(many[13].url, 'bozuk');
  await assert.rejects(s.m.addPack(p.version), /HASH_UYUSMADI/);
  assert.ok((await s.ls('mods')).includes('isik-1.jar') && s.m.view().foreign.length === 0 && s.m.view().pack === null);
  h.bodies.set(many[13].url, 'm13');
  await s.m.addPack(p.version);
  assert.equal((await s.ls('mods')).length, 20);
  await s.m.removePack();
  assert.deepEqual(await s.ls('mods'), []);
});

test('mod paketi odada: eşitleyen de aynı modları ve ayar dosyalarını alır', async () => {
  const h = hub(), a = h.add('isik', 1, 'isik1'), p = buildPack(h, 1, [a], { entries: [['overrides/config/a.txt', 'paket'], ['overrides/mods/ozel.jar', 'ozel']] });
  const one = await setup(h), two = await setup(h);
  await one.m.addPack(p.version);
  const share = one.m.share();
  assert.deepEqual(share.pack, { project: p.project, version: p.version });
  assert.deepEqual(cleanShare(share), share);
  assert.equal(cleanShare({ ...share, pack: { project: '../', version: 'x' } }).pack, undefined);
  await two.m.sync(share);
  assert.deepEqual([await two.ls('mods'), await two.read('config/a.txt'), two.m.key()], [await one.ls('mods'), 'paket', one.m.key()]);
  // Paketsiz listeye geçince paketin dosyaları gider.
  const { pack, ...plain } = share;
  await two.m.sync(plain);
  assert.deepEqual([await two.ls('mods'), await two.read('config/a.txt'), two.m.view().pack], [['isik-1.jar'], null, null]);
  await assert.rejects(two.m.sync({ ...share, pack: { project: a.project, version: p.version } }), /PAKET_BOZUK/, 'başka projenin paketi gibi gösterilemez');
});

test('shader ve doku: kurulur, eşitlenir, başkasının dosyasına dokunulmaz', async () => {
  const h = hub(), g1 = h.add('golge', 1, 'g1', { file: 'golge.zip', loaders: ['iris', 'optifine'] }), d1 = h.add('doku', 1, 'd1', { file: 'doku.zip', loaders: ['minecraft'], mc: '26.3' });
  const one = await setup(h), two = await setup(h);
  await fs.mkdir(path.join(one.mc, 'shaderpacks'), { recursive: true });
  await fs.writeFile(path.join(one.mc, 'shaderpacks', 'golge.zip'), 'benimki');
  await one.l.add('shader', g1.project);
  await one.l.add('doku', d1.project);
  assert.deepEqual([await one.ls('shaderpacks'), await one.ls('resourcepacks')], [['golge-nearlan.zip', 'golge.zip'], ['doku.zip']], 'sürümü tutmayan doku paketinin en yenisi alınır');
  const items = one.l.share();
  assert.deepEqual(cleanLooks(items), items);
  assert.deepEqual([two.l.covers(items), (await two.l.preview(items)).add.sort()], [false, ['DOKU', 'GOLGE']]);
  await two.l.sync(items);
  assert.deepEqual([two.l.covers(items), await two.ls('shaderpacks')], [true, ['golge.zip']]);
  // Yeni sürüm eskisinin yerine geçer; kullanıcının değiştirdiği dosya silinmez.
  h.add('golge', 2, 'g2', { file: 'golge2.zip', loaders: ['iris'] });
  await two.l.add('shader', g1.project);
  assert.deepEqual(await two.ls('shaderpacks'), ['golge2.zip']);
  await fs.writeFile(path.join(two.mc, 'resourcepacks', 'doku.zip'), 'değişti');
  await two.l.remove(d1.project);
  assert.deepEqual([await two.ls('resourcepacks'), two.l.view().list.length], [['doku.zip'], 1]);
  // Elle silinen paket listede kalmaz.
  await fs.rm(path.join(two.mc, 'shaderpacks', 'golge2.zip'));
  await two.l.load();
  assert.equal(two.l.view().list.length, 0);
  const mod = h.add('modgibi', 1, 'm', { file: 'm.zip', loaders: ['fabric'] }), yol = h.add('yolsuz', 1, 'y', { file: '../y.zip', loaders: ['iris'] });
  await assert.rejects(two.l.sync([{ kind: 'shader', project: mod.project, version: mod.version }]), /GORUNUM_BOZUK/);
  await assert.rejects(two.l.add('shader', yol.project), /GORUNUM_BOZUK/);
  for (const bad of [null, [], [{ kind: 'mods', ...g1 }], [{ kind: 'shader', project: '../../..', version: 'x' }], [items[0], items[0]], Array(41).fill(0).map((_, i) => ({ kind: 'doku', project: String(i).padStart(8, 'a'), version: 'bbbbbbbb' }))]) assert.equal(cleanLooks(bad), null);
  assert.equal(looksKey(items), looksKey([...items].reverse()));
  assert.match((await one.m.search('x', 0, 'shader')).hits[0].title, /project_type:shader/);
  assert.match((await one.m.search('x', 0, 'paket')).hits[0].title, /project_type:modpack/);
});

test('oda: simge ve görünüm listesi paylaşılır, kimde olduğu görünür', async (t) => {
  const bridge = fakeHub(), a = await makePlayer('Ada', { bridge, hostOptions: { icon: '🐉' } }), b = await makePlayer('Can', { bridge });
  t.after(() => Promise.all([a, b].map((p) => p.session.finish('test', { silent: true }))));
  const has = { a: true, b: false };
  a.session.deps.hasLooks = () => has.a;
  b.session.deps.hasLooks = () => has.b;
  await a.session.create();
  await b.session.join(a.session.code);
  await until(() => b.state?.icon === '🐉', 'simge');
  a.session.host.setIcon('<img>');
  a.session.host.setIcon('🔥');
  await until(() => b.state.icon === '🔥', 'yeni simge');
  b.session.agent.shareLooks([{ kind: 'mods', project: 'aaaaaaaa', version: 'bbbbbbbb' }]);
  a.session.agent.shareLooks([{ kind: 'shader', project: 'aaaaaaaa', version: 'bbbbbbbb' }]);
  await until(() => b.state.looks && a.state.members[0].looks === true, 'liste');
  assert.deepEqual([b.state.looks.byName, b.state.members.map((m) => m.looks)], ['Ada', [true, false]]);
  has.b = true;
  b.session.agent.reportLooks();
  await until(() => a.state.members.every((m) => m.looks), 'ikisinde de var');
  b.session.agent.shareLooks(null);
  await sleep(40);
  assert.ok(a.state.looks, 'başkasının listesi kaldırılamaz');
  assert.equal((await b.session.agent.inspect()).hostName, null);
});

// ---- zaman makinesi ----
async function machine(o = {}) {
  const base = await tmp('zaman'), saves = path.join(base, 'mc', 'saves'), dir = path.join(saves, 'Köy');
  await fs.mkdir(path.join(dir, 'region'), { recursive: true });
  const clock = { now: Date.now() }, worlds = new WorldManager({ dataDir: path.join(base, 'veri'), savesDir: () => saves });
  await worlds.load();
  const tm = new TimeMachine({ dataDir: path.join(base, 'veri'), worlds, now: () => clock.now, tickMs: 0, waitMs: 20, ...o });
  await tm.load();
  const play = async (text, big = 'sabit') => { await fs.writeFile(path.join(dir, 'level.dat'), level(`Köy`, { extra: play.n = (play.n ?? 0) + 1 })); await fs.writeFile(path.join(dir, 'session.lock'), '☃'); await fs.writeFile(path.join(dir, 'region', 'a.mca'), text); if (!play.done || big !== 'sabit') await fs.writeFile(path.join(dir, 'region', 'b.mca'), Buffer.alloc(200000, big)); play.done = true; clock.now += 60000; await sleep(15); };
  const text = () => fs.readFile(path.join(dir, 'region', 'a.mca'), 'utf8');
  return { base, saves, dir, clock, worlds, tm, play, text };
}
test('zaman makinesi: oyundan çıkınca yedek alır, istenen ana döner, değişmeyeni iki kez saklamaz', async () => {
  const { base, dir, clock, worlds, tm, play, text } = await machine();
  await play('bir');
  await worlds.scan();
  await tm.tick();
  assert.equal(tm.view().worlds.length, 0, 'istenmeden yedek alınmaz');
  await tm.protect('Köy', true);
  const first = tm.view().bytes;
  await tm.tick();
  assert.equal(tm.view().worlds[0].snaps.length, 1, 'değişmediyse yeni yedek yok');
  await play('iki');
  await tm.tick();
  await play('uc');
  await tm.tick();
  const W = tm.view().worlds[0];
  assert.deepEqual([W.name, W.snaps.map((s) => s.why)], ['Köy', ['cikis', 'cikis', 'elle']]);
  assert.ok(tm.view().bytes < first * 2.5, 'değişmeyen dosyalar yeniden yer kaplamaz');
  const mid = W.snaps[1].at;
  await play('dort');
  await tm.restore(W.key, mid);
  assert.equal(await text(), 'iki');
  assert.deepEqual(await fs.readdir(path.join(base, 'mc')), ['saves'], 'geçici klasör kalmaz');
  assert.equal(tm.view().worlds[0].snaps[0].why, 'geri', 'dönmeden önceki hâl de saklandı');
  await tm.tick();
  assert.equal(tm.view().worlds[0].snaps.length, 4, 'dönülen hâl oynanmadan yeniden yedeklenmez');
  await tm.restore(W.key, tm.view().worlds[0].snaps[0].at);
  assert.equal(await text(), 'dort');
  // Silinen dünya da geri gelir; liste yeniden açılışta durur.
  await fs.rm(dir, { recursive: true });
  const again = new TimeMachine({ dataDir: path.join(base, 'veri'), worlds, now: () => clock.now, tickMs: 0 });
  await again.load();
  assert.equal(again.view().bytes, tm.view().bytes);
  await again.restore(W.key, mid);
  assert.equal(await text(), 'iki');
  await again.forget(W.key);
  assert.deepEqual([again.view().worlds, again.view().bytes], [[], 0]);
  assert.equal(await text(), 'iki', 'yedekleri silmek dünyaya dokunmaz');
});
test('zaman makinesi: açık dünya, bozuk parça ve kötü istek dünyayı değiştirmez', async () => {
  const { saves, dir, worlds, tm, play, text } = await machine();
  await play('bir');
  await worlds.scan();
  await tm.protect('Köy', true);
  await play('iki');
  await tm.tick();
  const w = tm.list[0];
  const blob = path.join(tm.root, 'parca'), bad = createHash('sha256').update('bir').digest('hex');
  await fs.writeFile(path.join(blob, bad.slice(0, 2), bad), 'bozuk');
  await assert.rejects(tm.restore(w.key, w.snaps[0].at), /DUNYA_BOZUK/);
  assert.equal(await text(), 'iki');
  await assert.rejects(tm.restore(w.key, 5), /YEDEK_YOK/);
  for (const f of ['..', '../saves', 'yok', '', null, 'a/b']) await assert.rejects(tm.protect(f, true), /DUNYA_YOK/);
  // Oyun o sırada yazıyorsa yedek yarım alınmaz.
  await play('uc');
  let n = 0;
  const put = tm.put;
  tm.put = async (f) => { const h = await put.call(tm, f); await fs.writeFile(path.join(dir, 'region', 'a.mca'), 'yaz'.repeat(++n + 1)); return h; };
  await assert.rejects(tm.manual('Köy'), /DUNYA_ACIK/);
  tm.put = put;
  await tm.manual('Köy');
  assert.equal(tm.list[0].snaps.length, 3);
  assert.deepEqual((await fs.readdir(saves)), ['Köy']);
});
test('zaman makinesi: eskiler seyreltilir, yer sınırı aşılmaz, paylaşılan dünya kendiliğinden korunur', async () => {
  const day = 86400000, now = new Date(2026, 5, 20, 12).getTime(), list = Array.from({ length: 300 }, (_, i) => ({ at: now - (299 - i) * 2 * 3600000 }));
  const kept = keepList(list, now);
  assert.deepEqual(kept.slice(-8), list.slice(-8));
  assert.ok(kept.length <= 22 && kept[0].at > now - 15 * day, String(kept.length));
  const { worlds, tm, play } = await machine({ maxBytes: 3000 });
  await play('bir');
  await worlds.scan();
  await worlds.share({ folder: 'Köy' });
  const rnd = (n) => createHash('sha512').update(String(n)).digest('hex').repeat(8);
  for (let i = 0; i < 9; i++) { await play(rnd(i) + Math.random()); await tm.tick(); }
  const v = tm.view();
  assert.equal(v.worlds[0].on, true);
  assert.ok(v.worlds[0].snaps.length >= 2 && v.worlds[0].snaps.length < 9 && v.bytes <= 3000, JSON.stringify([v.worlds[0].snaps.length, v.bytes]));
  assert.equal(await tm.measure(), v.bytes, 'hesaplanan yer gerçekle aynı');
  await tm.restore(v.worlds[0].key, v.worlds[0].snaps.at(-1).at);
});
test('zaman makinesi: kalan bir yedeğin listesi okunamıyorsa hiçbir parça silinmez', async () => {
  const { tm, play, worlds, text } = await machine();
  await play('bir');
  await worlds.scan();
  await tm.protect('Köy', true);
  await play('iki');
  await tm.tick();
  const w = tm.list[0], old = w.snaps[0], { read } = tm, busy = () => Promise.reject(Object.assign(new Error('meşgul'), { code: 'EBUSY' }));
  await tm.checking;
  tm.read = (x, at) => (at === w.snaps.at(-1).at ? busy() : read.call(tm, x, at));
  await tm.thin(w.dir, 1);
  tm.read = read;
  assert.ok(!w.snaps.includes(old));
  await play('uc');
  await tm.restore(w.key, w.snaps[0].at);
  assert.equal(await text(), 'iki');
});

// ---- temalar ----
test('temalar: her temada yazılar okunur, pencere çerçevesi aynı renkte', async () => {
  const css = await fs.readFile(path.join(ROOT, 'src/ui/style.css'), 'utf8');
  const vars = (sel) => { const b = css.slice(css.indexOf(sel)); return Object.fromEntries([...b.slice(0, b.indexOf('}')).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]])); };
  const base = vars(':root {'), lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [name, [frame, symbol]] of Object.entries(THEMES)) {
    const own = name === 'grafit' ? base : vars(`:root[data-tema=${name}] {`), v = { ...base, ...own };
    assert.ok(Object.keys(own).length >= Object.keys(base).length, `${name}: bütün renkler tanımlı`);
    assert.deepEqual([v.zemin, v['yazi-2']], [frame, symbol], name);
    for (const [a, b] of [['yazi', 'zemin'], ['yazi', 'yuzey'], ['yazi', 'yuzey-2'], ['yazi-2', 'zemin'], ['yazi-2', 'yuzey'], ['yazi-2', 'yuzey-2'], ['vurgu-yazi', 'vurgu'], ['vurgu-yazi', 'vurgu-2'], ['iyi', 'yuzey'], ['kotu', 'yuzey'], ['kotu', 'zemin'], ['uyari-yazi', 'uyari'], ['hata-yazi', 'hata'], ['yazi', 'acik'], ['yazi', 'benim'], ['iyi', 'acik'], ['kisi-yazi', 'iyi']]) {
      assert.ok(ratio(v[a], v[b]) >= 4.5, `${name}: ${a} / ${b} = ${ratio(v[a], v[b]).toFixed(2)}`);
    }
    for (const b of ['zemin', 'yuzey']) assert.ok(ratio(v.vurgu, v[b]) >= 3, `${name}: vurgu / ${b} = ${ratio(v.vurgu, v[b]).toFixed(2)}`);
  }
  // Minecraft teması: her renkte yazılar okunur, pencere çerçevesi zeminle aynıdır.
  const mc = (await fs.readFile(path.join(ROOT, 'src/ui/minecraft.css'), 'utf8')).replaceAll('\r\n', '\n');
  // Başlığın arkasındaki resim sürükleme alanı sayılırsa Windows altındaki düğmelere basmayı geçirmez.
  assert.doesNotMatch(mc, /\.ust(?:\.\w+)?::(?:before|after)/);
  for (const [name, [frame, symbol]] of Object.entries(MC_THEMES)) {
    const b = mc.slice(mc.indexOf(`:root[data-tema=mc-${name}] {`)), v = Object.fromEntries([...b.slice(0, b.indexOf('}')).matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
    assert.deepEqual([v.z, v.soluk], [frame, symbol], name);
    for (const [a, x] of [['ust', 'z'], ['ust', 'y1'], ['ust', 'y2'], ['ust', 'al'], ['ust', 'koyu'], ['soluk', 'z'], ['soluk', 'y1'], ['soluk', 'y2'], ['soluk', 'al'], ['soluk', 'koyu'], ['acc', 'z'], ['acc', 'y1'], ['nav', 'z']]) assert.ok(ratio(v[a], v[x]) >= 4.5, `mc-${name}: ${a} / ${x} = ${ratio(v[a], v[x]).toFixed(2)}`);
    for (const x of ['cim', 'cim2']) assert.ok(ratio('#ffffff', v[x]) >= 4.5, `mc-${name}: düğme yazısı / ${x} = ${ratio('#ffffff', v[x]).toFixed(2)}`);
  }
  assert.equal(new Set(ICONS).size, ICONS.length);
});
