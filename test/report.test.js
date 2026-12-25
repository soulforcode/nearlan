// "Sorun bildir": rapor herkese açık bir sayfaya yapıştırılabilir, kişiye ait hiçbir şey kalmamalı.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCode } from '../src/core/code.js';
import { explain } from '../src/core/diagnose.js';
import { buildReport, playersIn, scrub, tidyLog, withStory } from '../src/core/report.js';
import { setLang, tr } from '../src/ui/i18n.js';

const APP = 'D:\\Oyunlar\\Nearlan-win32-x64\\resources\\app', HOME = 'C:\\Users\\Deniz Ak';
const who = { app: APP, home: HOME, user: 'Deniz Ak', host: 'DENIZ-PC', me: ['Kueii', 'KueiiMC', null], friends: ['Ada', 'Tera Nova', 'İnci', 'Al'], worlds: ['Bizim ev', 'bizim_ev'] };
const clean = (s) => scrub(s, who);

test('yollar silinir, uygulamanın kendi satırları okunur kalır', () => {
  assert.equal(clean(`at run (${APP}\\src\\main\\main.js:12:3)`), 'at run (<app>\\src\\main\\main.js:12:3)');
  assert.equal(clean('at file:///D:/Oyunlar/Nearlan-win32-x64/resources/app/src/core/agent.js:9:1'), 'at file:///<app>/src/core/agent.js:9:1');
  assert.equal(clean(`ENOENT '${HOME}\\AppData\\Roaming\\.minecraft\\mods\\iris-1.8.jar'`), "ENOENT '~\\AppData\\Roaming\\.minecraft\\mods\\iris-1.8.jar'");
  assert.equal(clean(`open '${HOME}\\Belgeler\\maaş 2026.pdf'`), "open '~\\…'");
  assert.equal(clean('file:///C:/Users/Deniz%20Ak/Desktop/x.txt'), 'file:///~\\…');
  assert.equal(clean(JSON.stringify(`${HOME}\\Desktop\\gizli.txt`)), '"~\\…"');
  assert.equal(clean("rename 'E:\\Özel klasör\\a.txt'"), "rename 'E:\\…'");
  assert.equal(clean('C:\\Windows\\System32\\reg.exe'), 'C:\\Windows\\System32\\reg.exe');
});

test('oda kodu, adresler ve kimlikler silinir', () => {
  for (let i = 0; i < 50; i++) {
    const code = generateCode();
    for (const c of [code, code.toLowerCase(), code.replaceAll('-', ''), `https://soulforcode.github.io/nearlan/#${code}`, `nearlan://katil/${code}`]) assert.ok(!clean(`x ${c} y`).toUpperCase().replaceAll('-', '').includes(code.replaceAll('-', '')), c);
  }
  assert.equal(clean('peer 88.240.12.7:11010 up, 10.77.0.2 ok'), 'peer <ip>:11010 up, <ip> ok');
  assert.equal(clean('udp://[2a02:4e0:2d1::7]:443 fe80::1c2:3 '), 'udp://[<ip>]:443 <ip> ');
  assert.equal(clean('listening 127.0.0.1:25565 and ::1'), 'listening 127.0.0.1:25565 and ::1');
  assert.equal(clean('mail deniz.ak@example.com.'), 'mail <email>');
  assert.equal(clean('id 6f1c2b1e-8b7a-4c1d-9e2f-0a1b2c3d4e5f ' + 'ab12'.repeat(16)), 'id <id> <id>');
  assert.equal(clean('secret ' + 'aB3_-xyz9'.repeat(5)), 'secret <id>');
});

test('sürüm, saat ve hata satırları bozulmaz', () => {
  for (const s of ['2026-12-25T12:30:45.123Z ag: OLMADI', '[12:30:45] [Server thread/INFO]: Done (4.2s)!', 'fabric 0.16.9, minecraft 1.21.11', 'net.minecraft.class_1234::method_5', 'EasyTier 2.7.2-abc', 'TypeError: x is not a function']) assert.equal(clean(s), s);
});

test('bilinen adlar etikete döner, başka sözcüklerin içi değişmez', () => {
  assert.equal(clean('Ada ve tera nova, kueii ile Bizim ev dünyasında (DENIZ-PC)'), '<friend 1> ve <friend 2>, <me> ile <world 1> dünyasında (<this pc>)');
  assert.equal(clean('Adapter failed, Alert, KueiiMC'), 'Adapter failed, Alert, <me>');
  assert.equal(clean('İnci gitti'), '<friend 3> gitti');
  assert.equal(clean('inci, İNCİ, ADA'), '<friend 3>, <friend 3>, <friend 1>');
  assert.equal(scrub('Nearlan, Minecraft, Ev', { worlds: ['Nearlan', 'minecraft', 'Ev'] }), 'Nearlan, Minecraft, <world 1>', 'kimseyi göstermeyen adlar raporu okunmaz yapmasın');
  assert.equal(clean('friend Ada'), 'friend <friend 1>');
});

test('oyun sohbeti rapora girmez, tekrarlar birleşir', () => {
  const log = ['2026-12-25T10:00:00.000Z ag: X', '2026-12-25T10:00:01.000Z ag: X', '2026-12-25T10:00:02.000Z ag: X', '[10:00:03] <Steve> şifrem 1234', '[10:00:04] [Not Secure] <Alex> selam', '[10:00:05] Steve issued server command: /msg Alex gizli', 'son ```'].join('\r\n');
  const t = tidyLog(log, 80);
  assert.equal(t, "2026-12-25T10:00:00.000Z ag: X (x3)\nson '''");
  assert.equal(tidyLog(Array.from({ length: 200 }, (_, i) => `satır ${i}`).join('\n'), 80).split('\n').length, 80);
  assert.deepEqual(playersIn('UUID of player Steve is 1\nAlex joined the game\nNotch[/1.2.3.4:5] logged in with entity id 3\nSteve left the game').sort(), ['Alex', 'Notch', 'Steve']);
});

const facts = (o) => ({ version: '0.9.0', store: false, windows: 'Windows 11 (10.0.26300)', ramGb: 16, lang: 'tr', kind: 'minecraft', mode: 'basit', engine: 'ready', room: null, mods: { type: 'fabric', mc: '1.21.11', count: 0 }, crash: null, check: null, log: '', before: '', ...o });

test('rapor İngilizcedir ve kimseyi göstermez', () => {
  const check = explain({ internet: true, meeting: true, engine: 'hazir', room: { stage: 'odada', net: 'hazir', netError: null, isHost: false, hostName: 'Tera Nova', hostNet: 'hazir', status: 'calisiyor', listening: null, blocked: null, waiting: [], reachable: false, udp: false, relayed: false, line: null, mods: null, oldOwner: false } });
  setLang('en');
  const r = buildReport(facts({ check, room: { people: 3, owner: false, host: false, net: 'hata', netError: 'Sanal ağ kurulamadı.', server: 'calisiyor', serverError: null }, mods: { type: 'fabric', mc: '1.21.11', count: 7 }, crash: { kind: 'mod', files: ['iris.jar'] },
    log: `2026-12-25T10:00:00.000Z hazir: ENOENT ${HOME}\\Desktop\\x\nBob joined the game\nBob fell from a high place`, before: 'beklenmeyen hata: Kueii 88.1.2.3' }), { who, en: tr });
  setLang('tr');
  assert.match(r, /Version: 0\.9\.0 \(GitHub\)/);
  assert.match(r, /3 people, guest, network failed, server open/);
  assert.match(r, /PROBLEM/);
  assert.match(r, /Log of the previous run/);
  assert.match(r, /Mods: 7 \(fabric, Minecraft 1\.21\.11\)/);
  assert.doesNotMatch(r, /Tera|Bob|Kueii|Deniz|88\.1|undefined|null/);
  assert.doesNotMatch(r.replace(/beklenmeyen hata/, ''), /[ğışĞİŞçöüÇÖÜ]/, 'Türkçe kalmamalı');
});

test('boş bilgiyle de rapor çıkar; kişinin yazdığı başta durur', () => {
  const r = buildReport(facts(), { who: {} });
  assert.match(r, /not in a room/);
  assert.doesNotMatch(r, /```|undefined/);
  const code = generateCode(), full = withStory(`Ada giremedi, kod ${code}`, r, who);
  assert.ok(full.startsWith('### What happened\nAda giremedi, kod <room code>\n\n### Nearlan'));
  assert.match(withStory('  ', r, who), /\(not described\)/);
  assert.ok(buildReport(facts({ log: Array.from({ length: 300 }, (_, i) => i + 'x y '.repeat(200)).join('\n') }), { who }).length <= 40000);
});
