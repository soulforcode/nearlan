import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { deriveRoom, generateCode, joinProof, parseCode, verifyProof } from '../src/core/code.js';
import { Reassembler, fragment } from '../src/core/bridge.js';
import { buildAcl, buildConfig } from '../src/core/easytier.js';
import { summarize } from '../src/core/measure.js';
import { rank } from '../src/core/ranking.js';
import { downloadVerified, unzip } from '../src/core/download.js';
import { fillTemplate, loadRecipes, recipePorts, resolveOptions, validateRecipe } from '../src/core/recipes.js';
import { cleanName } from '../src/core/room-host.js';
import { ROOT, makeZip, tmp } from './yardimci.js';

const sha = (b) => createHash('sha256').update(b).digest('hex');

test('oda kodu: benzersiz, yazım hatasını yakalar, karışan harfleri düzeltir', () => {
  const codes = new Set(Array.from({ length: 2000 }, generateCode));
  assert.equal(codes.size, 2000);
  for (const c of codes) assert.equal(parseCode(c), c);
  const c = [...codes].find((x) => x.includes('0') && x.includes('1'));
  assert.equal(parseCode(c.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o').replaceAll('1', 'ı')), c);
  assert.equal(parseCode(''), null);
  assert.equal(parseCode('AAAA-BBBB'), null);
  // Tek harf hatası 32'de 31 olasılıkla yakalanır.
  let caught = 0;
  for (const x of [...codes].slice(0, 500)) if (parseCode((x[0] === 'A' ? 'B' : 'A') + x.slice(1)) === null) caught++;
  assert.ok(caught > 450, String(caught));
});

test('koddan türetme: aynı kod aynı oda, farklı kod farklı oda; kod ağ adında görünmez', async () => {
  const c = generateCode();
  const [a, b, d] = await Promise.all([deriveRoom(c), deriveRoom(c), deriveRoom(generateCode())]);
  assert.deepEqual(a, b);
  assert.notEqual(a.networkSecret, d.networkSecret);
  assert.ok(!a.networkName.includes(c.slice(0, 4)));
  assert.ok(a.subnetByte >= 64 && a.subnetByte < 192);
});

test('katılma kanıtı kimliğe bağlıdır', () => {
  const k = Buffer.alloc(32, 1);
  const p = joinProof(k, 'ben', 'sahip');
  assert.ok(verifyProof(k, 'ben', 'sahip', p));
  assert.ok(!verifyProof(k, 'baskasi', 'sahip', p));
  assert.ok(!verifyProof(Buffer.alloc(32, 2), 'ben', 'sahip', p));
  assert.ok(!verifyProof(k, 'ben', 'sahip', 'x'));
});

test('datagram bölme: karışık sırada birleşir, eksik parça iletilmez', () => {
  const data = Buffer.from(Array.from({ length: 1345 }, (_, i) => i & 255));
  const r = new Reassembler();
  const parts = fragment(3, 9, data, 1162);
  assert.equal(parts.length, 2);
  assert.equal(r.push(parts[1]), null);
  assert.deepEqual(r.push(parts[0]), { session: 3, data });
  assert.equal(r.push(fragment(3, 10, data, 1162)[0]), null);
  assert.deepEqual(r.push(fragment(1, 1, Buffer.from('a'), 1162)[0]).data, Buffer.from('a'));
  assert.equal(r.push(new Uint8Array([1, 1, 0xff])), null);
  assert.deepEqual(fragment(1, 1, Buffer.alloc(9000), 1162), []);
});

test('ağ ayarı: gelen varsayılan kapalı, modem portu açılmaz, takma ad sızmaz', async () => {
  const room = await deriveRoom(generateCode());
  const t = buildConfig({ room, ip: '10.70.0.1', listenPort: 5000, tun: false, acl: buildAcl({ tcp: [27100], udp: [] }) });
  assert.match(t, /default_action = 2/);
  assert.match(t, /ports = \["27100"\]/);
  assert.match(t, /disable_upnp = true/);
  assert.match(t, /udp:\/\/127\.0\.0\.1:5000/);
  assert.throws(() => buildAcl({ tcp: ['80"]\naction=1'] }));
  assert.throws(() => buildConfig({ room, ip: '10.70.0.1"', acl: '' }));
});

test('ölçüm özeti', () => {
  assert.deepEqual(summarize([10, 20, null, 10]), { ms: 10, jitter: 10, loss: 25 });
  assert.deepEqual(summarize([null, null]), { ms: null, jitter: null, loss: 100 });
});

test('sıralama yalnız hıza bakmaz ve nedenini söyler', () => {
  const members = ['Ali', 'Bora', 'Cem'].map((name) => ({ id: name, name, specs: { ramGb: 16, freeGb: 8, cores: 8 } }));
  const p = (ms, jitter, loss, relayed = false) => ({ ms, jitter, loss, relayed });
  const pairs = {
    'Ali>Bora': p(20, 1, 0), 'Bora>Ali': p(20, 1, 0),
    'Ali>Cem': p(30, 2, 0), 'Cem>Ali': p(30, 2, 0),
    'Bora>Cem': p(120, 45, 6), 'Cem>Bora': p(120, 45, 6),
  };
  // Bora en hızlı indirme ve yüklemeye sahip ama Cem'e bağlantısı kötü.
  const r = rank({ members, pairs, upload: { Ali: 18, Bora: 90, Cem: 2 }, download: { Ali: 40, Bora: 500, Cem: 40 } });
  assert.deepEqual(r.map((x) => x.name), ['Ali', 'Bora', 'Cem']);
  assert.match(r[0].reason, /^En uygun: /);
  assert.match(r[2].reason, /düşük \(2 Mbps\)|kaybı|dalgalı/);
  for (const x of r) { assert.ok(x.reason.length < 160, x.reason); assert.ok(x.score >= 0 && x.score <= 100); }
});

test('sıralama: ulaşılamayan kişi ve ölçülemeyen yükleme', () => {
  const members = ['A', 'B', 'C'].map((name) => ({ id: name, name }));
  const ok = { ms: 20, jitter: 1, loss: 0, relayed: false }, dead = { ms: null, jitter: null, loss: 100, relayed: false };
  const r = rank({ members, pairs: { 'A>B': ok, 'B>A': ok, 'A>C': { ...ok, relayed: true }, 'C>A': { ...ok, relayed: true }, 'B>C': dead, 'C>B': dead }, upload: { A: 20, B: 20, C: null }, download: {} });
  assert.equal(r[0].name, 'A');
  assert.match(r.find((x) => x.name === 'B').reason, /ulaşamadı: C/);
  assert.equal(r.find((x) => x.name === 'C').upload, null);
  assert.equal(r[0].specNote, null);
});

test('indirme: hash uyarsa kalır, uymazsa ve uzunsa silinir', async (t) => {
  const body = Buffer.from('sunucu dosyasi');
  let hits = 0;
  const srv = http.createServer((q, s) => { hits++; if (q.url === '/yok') { s.statusCode = 404; } s.end(q.url === '/uzun' ? Buffer.alloc(5000) : body); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const dir = await tmp('indir'), dest = path.join(dir, 'x'), base = `http://127.0.0.1:${srv.address().port}`;
  const o = { sha256: sha(body), boyut: body.length, dest, allowHttp: true };
  await assert.rejects(downloadVerified({ ...o, url: base + '/a', sha256: 'a'.repeat(64) }), /HASH_UYUSMADI/);
  await assert.rejects(downloadVerified({ ...o, url: base + '/uzun' }), /HASH_UYUSMADI/);
  await assert.rejects(downloadVerified({ ...o, url: base + '/yok' }), /INDIRME_YANIT_404/);
  await assert.rejects(downloadVerified({ ...o, url: base + '/a', allowHttp: false }), /INDIRME_GUVENSIZ/);
  assert.deepEqual(await fs.readdir(dir), []);
  await downloadVerified({ ...o, url: base + '/a' });
  const n = hits;
  await downloadVerified({ ...o, url: base + '/a' });
  assert.equal(hits, n, 'doğru dosya yeniden indirilmemeli');
  await fs.writeFile(dest, 'bozuldu');
  await downloadVerified({ ...o, url: base + '/a' });
  assert.equal(await fs.readFile(dest, 'utf8'), 'sunucu dosyasi');
});

test('zip: açar; klasör dışına çıkan, bağlantı içeren ve boyutu yalan arşivi reddeder', async () => {
  const dir = await tmp('zip'), f = path.join(dir, 'a.zip'), out = path.join(dir, 'cikti');
  await fs.writeFile(f, makeZip([['a/b.txt', 'merhaba'], ['bos.txt', '']]));
  await unzip(f, out);
  assert.equal(await fs.readFile(path.join(out, 'a/b.txt'), 'utf8'), 'merhaba');
  for (const bad of [[['../disari.txt', 'x']], [['a/../../disari.txt', 'x']], [['C:/x.txt', 'x']], [['..\\disari.txt', 'x']], [['/kok.txt', 'x']], [['x.txt:gizli', 'x']], [['con.txt', 'x']], [['l', 'hedef', { symlink: true }]]]) {
    await fs.writeFile(f, makeZip(bad));
    await assert.rejects(unzip(f, out), /ZIP_GUVENSIZ_YOL/, bad[0][0]);
  }
  await fs.writeFile(f, makeZip([['bomba', 'x'.repeat(100000), { size: 10 }]]));
  await assert.rejects(unzip(f, out), /ZIP_BOZUK/);
  assert.equal(await fs.stat(path.join(dir, 'disari.txt')).catch(() => null), null);
});

const base = () => ({
  bicim: 1, id: 'oyun', ad: 'Oyun',
  surumler: [{ id: '1', ad: '1', indir: [{ url: 'https://ornek.com/s.zip', sha256: 'a'.repeat(64), boyut: 10, tur: 'zip' }] }],
  calistir: { program: 'server.exe', argumanlar: ['-port', '{port.oyun}', '-ad', '{ayar.ad}'] },
  portlar: [{ ad: 'oyun', port: 25565, protokol: 'tcp' }, { ad: 'bul', port: 4445, protokol: 'udp', kesif: true }],
  kayitlar: ['world'], ayarlar: [{ id: 'ad', ad: 'Ad', tur: 'metin', varsayilan: 'Biz' }, { id: 'kisi', ad: 'Kişi', tur: 'sayi', enaz: 1, encok: 20, varsayilan: 8 }],
  baglanti: '{adres}:{port.oyun}',
});

test('tarif: geçerli olan kabul edilir, değişkenler ve portlar çözülür', () => {
  const r = validateRecipe(base());
  assert.deepEqual(recipePorts(r), { server: { tcp: [25565], udp: [4445] }, discovery: { tcp: [], udp: [4445] } });
  const options = resolveOptions(r, { kisi: 4 });
  assert.equal(fillTemplate('{adres}:{port.oyun} {ayar.ad} {ayar.kisi}', { recipe: r, options, bindIp: '1.1.1.1', address: '2.2.2.2' }), '2.2.2.2:25565 Biz 4');
  assert.throws(() => resolveOptions(r, { kisi: 99 }));
  assert.throws(() => resolveOptions(r, { ad: 'a\nonline-mode=false' }));
});

test('kötü niyetli tarifler reddedilir', () => {
  const evil = {
    'kabuk programı': (r) => { r.calistir.program = 'cmd.exe'; },
    'alt klasörde powershell': (r) => { r.calistir.program = 'a/PowerShell.exe'; },
    'betik': (r) => { r.calistir.program = 'kur.bat'; },
    'mutlak yol': (r) => { r.calistir.program = 'C:\\Windows\\System32\\calc.exe'; },
    'dışarı çıkan yol': (r) => { r.calistir.program = '../../x.exe'; },
    'dahili çalıştırıcıyı kötüye kullanma': (r) => { r.calistir.program = 'dahili-test/../x'; },
    'http indirme': (r) => { r.surumler[0].indir[0].url = 'http://ornek.com/x'; },
    'file indirme': (r) => { r.surumler[0].indir[0].url = 'file:///C:/x'; },
    'hash yok': (r) => { delete r.surumler[0].indir[0].sha256; },
    'indirmesiz program': (r) => { r.surumler[0].indir = []; },
    'kayıt yolu dışarıda': (r) => { r.kayitlar = ['../../Documents']; },
    'kayıt yolu kök': (r) => { r.kayitlar = ['.']; },
    'program dosyası yazma': (r) => { r.dosyalar = [{ yol: 'x.bat', icerik: 'calc' }]; },
    'uzak masaüstü portu': (r) => { r.portlar[0].port = 3389; },
    'dosya paylaşımı portu': (r) => { r.portlar[0].port = 445; },
    'bilinmeyen alan': (r) => { r.kurulumKomutu = 'calc'; },
    'bilinmeyen değişken': (r) => { r.calistir.argumanlar = ['{ortam.PATH}']; },
    'çok satırlı durdurma': (r) => { r.durdur = { komut: 'stop\nop biri' }; },
    'onay adresi http': (r) => { r.onay = { metin: 'x', url: 'javascript:alert(1)' }; },
    'gizli akış': (r) => { r.kayitlar = ['world:gizli']; },
  };
  for (const [name, change] of Object.entries(evil)) {
    const r = base();
    change(r);
    assert.throws(() => validateRecipe(r), { name: 'RecipeError' }, name);
  }
});

test('uygulamayla gelen tarifler geçerli; eklenen tarif onaysız başlar, onay dosya özetine bağlıdır', async () => {
  const userDir = await tmp('tarif');
  await fs.writeFile(path.join(userDir, 'oyun.json'), JSON.stringify(base()));
  await fs.writeFile(path.join(userDir, 'bozuk.json'), '{');
  const opts = { builtinDir: path.join(ROOT, 'tarifler'), userDir };
  const { list, errors } = await loadRecipes(opts);
  assert.equal(list.find((x) => x.recipe.id === 'test-sunucusu').approved, true);
  const mine = list.find((x) => x.recipe.id === 'oyun');
  assert.equal(mine.approved, false);
  assert.deepEqual(errors.map((e) => e.file), ['bozuk.json']);
  assert.equal((await loadRecipes({ ...opts, approved: new Set([mine.sha]) })).list.find((x) => x.recipe.id === 'oyun').approved, true);
  await fs.writeFile(path.join(userDir, 'oyun.json'), JSON.stringify({ ...base(), ad: 'Değişti' }));
  assert.equal((await loadRecipes({ ...opts, approved: new Set([mine.sha]) })).list.find((x) => x.recipe.id === 'oyun').approved, false);
});

test('takma ad temizlenir', () => {
  assert.equal(cleanName('  Ali\u202E<b>\n '), 'Alib');
  assert.equal(cleanName(''), 'Oyuncu');
  assert.equal(cleanName('x'.repeat(50)).length, 20);
});

test('sanal kart: sürücü hatası (kod 31) hemen fark edilir, sağlam kart geçer', async () => {
  const { WAIT_CARD } = await import('../src/main/yardimci.js');
  const { spawnSync } = await import('node:child_process');
  // Gerçek kart yerine sahte komutlar: yönetici izni gerekmez, sisteme dokunulmaz.
  const run = (ip, problem, name = 'Nearlan-abc123 Tunnel') => {
    const fake = `function Get-NetIPAddress { ${ip ? "'var'" : ''} }; function Get-PnpDevice { [pscustomobject]@{ FriendlyName='${name}'; Problem=[Microsoft.PowerShell.Cmdletization.GeneratedTypes.PnpDevice.Problem]::${problem} } }; function Set-NetIPInterface { 'metrik' }; function Start-Sleep { };`;
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Import-Module PnpDevice; $ErrorActionPreference='Stop'; ${fake} ${WAIT_CARD}`], { encoding: 'utf8', env: { ...process.env, AE_KART: 'Nearlan-abc123', AE_IP: '10.1.0.1' } });
    return r.stdout + r.stderr;
  };
  assert.match(run(false, 'CM_PROB_FAILED_ADD'), /surucusunu baslatamadi/);
  assert.match(run(false, 'CM_PROB_FAILED_START'), /surucusunu baslatamadi/);
  assert.match(run(false, 'CM_PROB_NONE'), /kart adres almadi/);
  assert.match(run(false, 'CM_PROB_FAILED_ADD', 'Baska Tunnel'), /kart adres almadi/);
  assert.match(run(true, 'CM_PROB_NONE'), /metrik/);
});
