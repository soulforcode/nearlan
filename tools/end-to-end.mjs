// Uçtan uca deneme: gerçek uygulamanın ayrı örneklerini açar ve arayüz düğmelerine basar.
// Kullanım: node tools/end-to-end.mjs [--exe=paket\Nearlan.exe] [--kipler=basit,basit] [--resim=klasor] [--modlar[=forge|neoforge]: yalnız mod eşitleme] [--birlikte: yalnız sohbet, dosya, arkadaş, davet, dünya devri] [--yeni: yalnız davet linki, denetim, tema, yedek, mod paketi, shader] [--sunucu: yalnız çökme doktoru, tek tık sunucu ve devir; sahte Minecraft sunucusuyla, kipler=basit,basit,basit] [--harita: yalnız dünya haritası ve sunucu paneli; --gercek --eula [--surum=26.4.1] ile resmî Minecraft sunucusu iner] [--donma: oda sahibinin bağlantısı gider, sonra geri gelir; kipler=basit,basit,basit] [--oyun --eula: gerçek Minecraft ile oynar; oyun pencereleri açılır, bilgisayarda resmî Minecraft gerekir] [--gizli: pencereler görünmez] [--taban=9410: aynı anda ikinci deneme için başka port]
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { crc32, deflateSync, gunzipSync, gzipSync } from 'node:zlib';
import { Client } from './mc-client.mjs';
import { join as joinGame } from './mc-bot.mjs';
import { readZipEntries } from '../src/core/download.js';
import { level, makeZip } from '../test/helpers.js';
import { chunk, ground, region, section } from '../test/region-files.js';

const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const ROOT = path.resolve(import.meta.dirname, '..');
const exe = path.resolve(ROOT, arg('exe', 'node_modules/electron/dist/electron.exe'));
const exe2 = path.resolve(ROOT, arg('exe2', exe)); // odaya girenler başka paketle açılabilir (GitHub ve Store sürümü bir arada)
const modes = arg('kipler', 'basit,basit').split(',');
const shots = arg('resim', null);
/** --tema=minecraft ya da ozel: adımlar o görünüşle denenir. */
const dress = arg('tema'), blocky = dress === 'minecraft', railed = blocky || dress === 'ozel'; // railed: menü solda, dil Ayarlar'da
const onlyMods = process.argv.some((x) => x.startsWith('--modlar')), modType = process.argv.find((x) => x.startsWith('--modlar='))?.slice(9) ?? 'fabric', together = process.argv.includes('--birlikte'), fresh = process.argv.includes('--yeni'), freeze = process.argv.includes('--donma'), chaos = Number(arg('rastgele', 0)), mapping = process.argv.includes('--harita'), realMap = mapping && process.argv.includes('--gercek'), mcServer = freeze || mapping || chaos > 0 || process.argv.includes('--sunucu'), play = process.argv.includes('--oyun'), hidden = onlyMods || together || fresh || mcServer || play || process.argv.includes('--gizli');
// Paketlenmiş uygulama sahte Minecraft sunucusunu tanımaz: gerçeğini indirir ve betik koşulları kişinin yerine kabul etmiş olurdu.
if (mcServer && !(exe.endsWith('electron.exe') && exe2.endsWith('electron.exe'))) { console.log('Sunucu denemeleri paketlenmiş uygulamayla çalışmaz (gerçek Minecraft sunucusu iner).'); process.exit(2); }
const names = ['Defne', 'Deniz', 'Ece', 'Kaan'];
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const read = (host, port) => new Promise((res) => { let d = ''; const s = net.connect(port, host); s.on('data', (x) => { d += x; }); s.on('error', () => {}); s.on('close', () => res(d)); setTimeout(() => s.destroy(), 4000); });
const listen = async (s, port, host) => { await new Promise((r) => s.listen(port, host, r)); return s.address().port; };

/** Oyuncunun oyunda açtığı sunucu: kendiliğinden bulunur, yalnız onun portu odaya açılır, oyun kapanınca kapanır. */
async function ownServer() {
  await b.until("window.nearlan.yap('durum').then(r=>r.value.session.watching==='acan')", 'oyun aranıyor');
  await sleep(3000);
  await a.shot('4a-bekleyen');
  await b.shot('4b-secilen');
  await b.shot('4c-secilen-dar', [804, 560]);
  // Kendi penceresi olan ayrı bir süreç, oyun yerine geçer.
  const js = path.join(ROOT, '.deneme', 'e2e-oyun.cjs'), pidFile = js + '.pid';
  await fs.rm(pidFile, { force: true });
  await fs.writeFile(js, "require('fs').writeFileSync(__filename+'.pid',String(process.pid));require('net').createServer(s=>{s.on('error',()=>{});s.end('benim dunyam')}).listen(0,'0.0.0.0');setTimeout(()=>process.exit(),120000)");
  spawn('cmd.exe', ['/c', 'start', '""', 'conhost.exe', ps(`(New-Object -ComObject Scripting.FileSystemObject).GetFile('${process.execPath}').ShortPath`), js], { windowsVerbatimArguments: true, stdio: 'ignore' });
  const closeGame = async () => { const pid = Number(await fs.readFile(pidFile, 'utf8').catch(() => 0)); if (pid) try { process.kill(pid); } catch { /* zaten kapandı */ } await fs.rm(pidFile, { force: true }); };
  const other = net.createServer((s) => { s.on('error', () => {}); s.end('sizinti'); });
  try {
    const otherPort = await listen(other, 0, '127.0.0.1');
    await a.has('Bu bilgisayardan sunucuya ulaşılıyor', 'kendiliğinden bulunan sunucuya ulaşma');
    check('oyun sunucusu hiçbir şeye basmadan bulundu ve odaya açıldı', true, (await a.state()).session.room.server.game.name);
    await a.shot('4d-bagli');
    await a.shot('4e-bagli-dar', [804, 560]);
    await b.shot('4f-acan');
    const [host, port] = (await a.state()).session.connect.address.split(':');
    // Kendi internetine yalnızca sunucu açıkken bakılır.
    await a.until("window.nearlan.yap('durum').then(r=>{const l=Object.values(r.value.session.live??{});return l.length===2&&l.every(x=>x.net)})", 'oyun açıkken herkesin kendi interneti');
    check('oyun açıkken canlı bağlantı tam', true, JSON.stringify((await a.state()).session.live));
    const t1 = Date.now(), heard = await read(host, port);
    check('kendi sunucuya sanal ağdan bağlandı', heard === 'benim dunyam', `${host}:${port} "${heard}" ${Date.now() - t1} ms`);
    if (a.mode === 'basit') {
      const rpc = ps(`(Get-CimInstance Win32_Process -Filter "Name='easytier-core.exe'" | Where-Object { $_.CommandLine -like '*e2e-${a.port}*' } | Select-Object -First 1).CommandLine`).match(/--rpc-portal 127\.0\.0\.1:(\d+)/)?.[1];
      const ip = (await b.state()).session.room.members.find((m) => m.name === b.name).ip;
      const via = async (p, l) => { execFileSync(path.join(ROOT, 'vendor/easytier/easytier-cli.exe'), ['-p', `127.0.0.1:${rpc}`, 'port-forward', 'add', 'tcp', `127.0.0.1:${l}`, `${ip}:${p}`]); await sleep(200); return read('127.0.0.1', l); };
      check('aynı yolla açık porta ulaşılıyor', (await via((await b.state()).session.room.server.game.options.tcp[0], 42201)) === 'benim dunyam');
      check('aynı bilgisayardaki başka port kapalı', (await via(otherPort, 42202)) === '');
    }
    await closeGame();
    await a.has('Sunucunun açılması bekleniyor', 'oyun kapandı');
    check('oyun kapanınca adres kalktı', !(await a.state()).session.connect);
    // Bulunamayan oyun için elle giriş.
    await b.type('port', '3389');
    await b.click('sac');
    await b.has('kendi servislerine ait');
    check('uzak masaüstü portu reddedildi', true);
    await b.type('port', String(otherPort));
    // UDP de açılır: LAN duyurusu kuralını gerçek EasyTier'in kabul ettiği böyle görülür.
    await b.js("(()=>{const s=document.querySelector('[data-k=proto]');s.value='ikisi';s.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await b.click('sac');
    await a.has('Bu bilgisayardan sunucuya ulaşılıyor', 'elle açılan porta ulaşma');
    await b.click('dur');
    await b.click('onay-evet');
    await a.has('Sunucunun açılması bekleniyor', 'port kapandı');
    check('elle açılan port kapandı, sunucusu açık kaldı', !(await a.state()).session.connect && other.listening);
  } finally { await closeGame(); other.close(); await fs.rm(js, { force: true }); }
}
const check = (n, ok, extra = '') => { log(ok ? 'GECTI ' : 'KALDI ', n, extra); if (!ok) failed++; };
const ps = (c) => execFileSync('powershell.exe', ['-NoProfile', '-Command', c], { encoding: 'utf8' }).trim();

class App {
  constructor(name, mode, i) { Object.assign(this, { name, mode, exe: i ? exe2 : exe, port: Number(arg('taban', 9410)) + i, out: '' }); }
  async open(keep = false) {
    this.data = path.join(ROOT, '.deneme', 'e2e-' + this.port);
    if (!keep) await fs.rm(this.data, { recursive: true, force: true });
    await fs.mkdir(this.data, { recursive: true });
    // Hep aynı kopya: her yeni yol için Windows yeniden izin sorar ve kalıcı kural bırakır.
    const args = [...(chaos ? ['-r', path.join(ROOT, 'tools', 'chaos-stub.cjs')] : []), ...(this.exe.endsWith('electron.exe') ? [ROOT] : []), `--remote-debugging-port=${this.port}`];
    const env = { ...process.env, NEARLAN_VERI: this.data, NEARLAN_DIL: 'tr', NEARLAN_DISCORD: 'kapali', NEARLAN_AG: path.join(ROOT, 'vendor', 'easytier') };
    delete env.ELECTRON_RUN_AS_NODE;
    this.store = /[\\/]store[\\/]/.test(this.exe);
    if (this.store) delete env.NEARLAN_AG; // Store sürümünün kendi indirmesi de denensin
    if (hidden) env.NEARLAN_GIZLI = '1';
    env.NEARLAN_INDIRILEN = path.join(this.data, 'inen');
    env.NEARLAN_INDIRILENLER = path.join(this.data, 'tarayici');
    env.NEARLAN_GONDER = path.join(this.data, 'gönderilen dosya.bin');
    await fs.mkdir(env.NEARLAN_INDIRILEN, { recursive: true });
    await fs.mkdir(env.NEARLAN_INDIRILENLER, { recursive: true });
    await fs.writeFile(env.NEARLAN_GONDER, Buffer.alloc(5e6, this.name));
    if (mcServer) Object.assign(env, { ...(realMap ? {} : { NEARLAN_SAHTE_MC: '1' }), NEARLAN_YEDEK_MS: '6000', NEARLAN_PANEL_MS: '1500' });
    if (play) env.NEARLAN_YEDEK_MS = '20000';
    if (onlyMods || together || fresh || mcServer || play) {
      // Gerçek Minecraft klasörüne dokunulmaz.
      this.mc = env.NEARLAN_MC = path.join(this.data, 'mc');
      await fs.mkdir(this.mc, { recursive: true });
      await fs.writeFile(path.join(this.mc, 'launcher_profiles.json'), '{"profiles":{"benim":{"name":"Benim"}},"settings":{},"version":6}');
    }
    const own = path.join(this.data, 'ayarlar.json');
    if (dress) await fs.access(own).catch(() => fs.writeFile(own, JSON.stringify({ skin: dress })));
    this.env = env;
    this.proc = spawn(this.exe, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const s of [this.proc.stdout, this.proc.stderr]) s.on('data', (d) => { this.out += d; });
    this.exited = new Promise((r) => this.proc.once('exit', r));
    let page;
    for (let i = 0; i < 60 && !page; i++) {
      await sleep(300);
      page = await fetch(`http://127.0.0.1:${this.port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null);
    }
    if (!page) throw new Error('pencere açılmadı: ' + this.out.slice(-500));
    this.ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => { this.ws.onopen = r; });
    this.n = 0;
    this.wait = new Map();
    this.errors = [];
    this.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id) { this.wait.get(m.id)?.(m); this.wait.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') this.errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') this.errors.push(JSON.stringify(m.params.args));
    };
    this.ws.onclose = () => { for (const f of this.wait.values()) f({ closed: true }); this.wait.clear(); }; // ölen uygulamadan yanıt beklenmesin
    await this.cdp('Runtime.enable');
    // Dar ya da dikey ekranda pencere küçülür ve kısa yazılar görünür; deneme monitöre bağlı olmasın.
    await this.size();
    await this.until("document.querySelector('[data-k=ad],[data-k=rehber-gec]')", 'karşılama');
    // Giriş izinleri kendiliğinden kabul edilir; izni deneyen adımlar bunu window.elle ile durdurur.
    await this.js("void setInterval(()=>window.elle||document.querySelector('[data-k=giris-evet]')?.click(),200)");
    if (await this.js("Boolean(document.querySelector('[data-k=rehber-gec]'))")) { await this.click('rehber-gec'); await this.until("document.querySelector('[data-k=odaac]')", 'rehber geçildi'); }
  }
  size(width = 1180, height = 800) { return this.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); }
  cdp(method, params = {}) {
    const id = ++this.n;
    return new Promise((r) => { this.wait.set(id, r); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async js(expression) {
    const r = await this.cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.closed) throw new Error(`${this.name}: pencere kapandı`);
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description);
    return r.result?.result?.value;
  }
  async until(expr, what, ms = 45000) {
    const end = Date.now() + ms;
    for (;;) {
      const v = await this.js(`(()=>{const x=${expr};return x instanceof Node?true:x})()`).catch(() => null);
      if (v) return v;
      if (Date.now() > end) throw new Error(`${this.name}: beklenen olmadı: ${what}\n--- ekran:\n${await this.text()}\n--- çıktı:\n${this.out.slice(-1500)}`);
      await sleep(150);
    }
  }
  /** Windows'un davet linkine tıklanınca yaptığı gibi uygulamayı ikinci kez açar; o da linki açık olana verip kapanır. */
  async link(url) {
    const p = spawn(exe, [...(exe.endsWith('electron.exe') ? [ROOT] : []), '--davet', '--', url], { env: this.env, stdio: 'ignore' });
    await Promise.race([new Promise((r) => p.once('exit', r)), sleep(15000).then(() => { p.kill(); throw new Error('ikinci kopya kapanmadı'); })]);
  }
  click(k) {
    if (blocky) k = { geri: 'evgit', modgeri: 'evgit', modlarimagit: 'sekme-modlarim' }[k] ?? k; // o görünüşte geri düğmesi yerine soldaki menü var
    const menu = dress === 'ozel' && ['geri', 'modgeri'].includes(k) ? "??document.querySelector('[data-k=evgit]')" : ''; // kendi arayüzünde bazı sayfalarda geri yerine menü var
    return this.until(`(()=>{const e=document.querySelector('[data-k="${k}"]')${menu};if(!e||e.disabled)return false;e.click();return true})()`, `"${k}" düğmesi`);
  }
  type(k, v) { return this.js(`(()=>{const e=document.querySelector('[data-k="${k}"]');e.focus();e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`); }
  /** Moda basar; gereken başka modlar sorulursa onları da onaylar. Dönüş: sorulanlar. */
  async addMod(k) {
    await this.click(k);
    await this.until("document.querySelector('dialog[open] [data-k=gerek-evet]')||window.nearlan.yap('durum').then(r=>r.value.mods.mods.some(m=>m.project==='" + k.slice(5) + "'))", 'gereken modlar ya da kurulum', 60000);
    const asked = await this.js("[...document.querySelectorAll('dialog[open] .gerekenler li')].map(l=>[l.querySelector('.baslik').innerText,Boolean(l.querySelector('img')?.naturalWidth)])");
    if (asked.length) await this.click('gerek-evet');
    return asked;
  }
  text() { return this.js('document.body.innerText'); }
  has(t, what = t, ms) { return this.until(`document.body.innerText.includes(${JSON.stringify(t)})`, what, ms); }
  state() { return this.js("window.nearlan.yap('durum').then(r=>r.value)"); }
  async shot(n, size) {
    if (!shots) return;
    if (size) { await this.size(...size); await sleep(900); }
    const r = await this.cdp('Page.captureScreenshot', { format: 'png' });
    await fs.mkdir(shots, { recursive: true });
    await fs.writeFile(path.join(shots, n + '.png'), Buffer.from(r.result.data, 'base64'));
    if (size) await this.size();
  }
}

/** Mod sayfasının iki görünümü de denenir: --gorunum=legacy eskisi, verilmezse modern. */
const legacy = arg('gorunum', 'modern') === 'legacy', LIST = legacy ? '.modsonuc:not(.bekliyor)' : '.izgara ul:not(.bekliyor)';
const oldLook = async () => { if (legacy) for (const x of [a, b]) await x.js("window.nearlan.yap('ayar',{ad:'modView',deger:'legacy'})"); };
const openTab = async (x, tab) => {
  if (blocky && ['paketim', 'dunya'].includes(tab)) { await x.click('sekme-modlarim'); return x.click('alt-' + tab); }
  return legacy || blocky ? x.click('sekme-' + tab) : x.until(`(() => { const s = document.querySelector('[data-k=modsec]'); if (!s) return false; s.value = '${tab}'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`, 'sekme ' + tab);
};

/** Gerçek Modrinth ve Fabric ile: biri mod ekler ve paylaşır, diğeri görüp eşitler. */
async function modScenario() {
  await oldLook();
  const jars = async (x) => (await fs.readdir(path.join(x.mc, 'mods')).catch(() => [])).sort();
  const add = async (x, q) => {
    await x.type('modara', q);
    await sleep(2500);
    const id = await x.until(`document.querySelector('${LIST} [data-k^=ekle-]')?.dataset.k`, q);
    const asked = await x.addMod(id);
    if (asked.length) check('gereken modlar ekranda soruldu', !(await x.js("document.querySelector('dialog').open")), asked.map(([n]) => n).join(', '));
    await x.until("window.nearlan.yap('durum').then(r=>!r.value.mods.busy&&r.value.mods.mods.some(m=>m.project==='" + id.slice(5) + "'))", q + ' kuruldu', 150000);
  };
  await a.click('modlar');
  await a.until("document.querySelectorAll('.modsonuc li, [data-k^=kart-], [data-k^=ufak-]').length > 5", 'mod listesi');
  check('modlar listelendi', true, (await a.state()).mods.mc);
  if (modType !== 'fabric') {
    if (legacy) await a.until(`(() => { const s = document.querySelector('[data-k=modtur]'); if (!s || s.disabled) return false; s.value = '${modType}'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`, 'yükleyici seçimi');
    else { await a.click('suzac-yukleyici'); await a.click('yukleyici-' + modType); }
    await a.until(`window.nearlan.yap('durum').then(r=>r.value.mods.type==='${modType}'&&!r.value.mods.busy)`, 'yükleyici seçildi');
    await sleep(1500);
  } else await add(a, 'lithium');
  await add(a, modType === 'neoforge' ? 'jei' : 'xaero minimap'); // her mod her yükleyicide yok
  await a.shot('m1-modlar');
  check('mod dosyaları indi', (await jars(a)).length >= (modType === 'fabric' ? 2 : 1), (await jars(a)).join(', '));
  const prof = JSON.parse(await fs.readFile(path.join(a.mc, 'launcher_profiles.json'), 'utf8')).profiles;
  const id = prof.nearlan?.lastVersionId;
  check(`${modType} profili eklendi, diğeri duruyor`, prof.benim?.name === 'Benim' && Object.keys(prof).length === 2 && { fabric: /^fabric-loader-/, forge: /-forge-/, neoforge: /^neoforge-/ }[modType].test(id), id);
  await a.click('modpaylas');
  await b.has('Minecraft modlarını paylaştı', 'paylaşım haberi');
  await b.shot('m2-haber');
  await b.click('modhaber');
  await b.click('modonizle');
  await b.has('Kurulacak', 'farklar');
  check('onaydan önce kurulmadı', !(await jars(b)).length);
  await b.shot('m3-farklar');
  await b.click('modesitle');
  await b.has('Odadaki herkesin modları aynı', 'eşitlendi', 150000);
  await a.has('Odadaki herkesin modları aynı', 'paylaşan görüyor');
  check('iki klasör aynı', (await jars(a)).join() === (await jars(b)).join());
  check('eşitleyende de yükleyici var', JSON.parse(await fs.readFile(path.join(b.mc, 'versions', id, `${id}.json`), 'utf8')).id === id);
  await a.click('modgeri');
  await a.click('ayril');
  await a.click('onay-kapat');
  await b.has('Oda sahibi odayı kapattı', 'haber mod ekranında da görünür');
  await openTab(b, 'modlarim');
  await b.has('Kaldır', 'modlar oda kapanınca da duruyor');
}

/** v0.5: oda türü, sohbet, dosya, canlı bağlantı, dünya devri, arkadaşlık ve davet. Gerçek iroh bağlantısıyla. */
const packed = (x) => !x.exe.endsWith('electron.exe');
/** CurseForge'dan eklenmiş modlar sohbetten gider; karşı taraf Modlar sayfasını hiç açmamıştır. */
async function sendModsScenario() {
  const jars = async (x) => (await fs.readdir(path.join(x.mc, 'mods')).catch(() => [])).filter((f) => !f.endsWith('.nearlan')).sort();
  check('CurseForge modu yokken düğme yok', !(await a.js("Boolean(document.querySelector('[data-k=cfgonder]'))")));
  await a.click('modlar');
  await a.until("window.nearlan.yap('durum').then(r=>Boolean(r.value.mods.mc))", 'sürüm seçildi', 30000);
  const { mc } = (await a.state()).mods, mod = (id, name, v, pad) => makeZip([['fabric.mod.json', JSON.stringify({ schemaVersion: 1, id, name, version: '1.2', depends: { minecraft: v } })], ['dolgu.bin', randomBytes(pad)]]);
  await a.js("window.nearlan.yap('elleBekle','')");
  for (const [f, id, name, v, pad] of [['acorn-decor.jar', 'acorn', 'Acorn Decor', mc, 3e6], ['old-harbor.jar', 'harbor', 'Old Harbor', mc, 12e6], ['stone-age.jar', 'stone', 'Stone Age', '1.16.5', 1e5]]) await fs.writeFile(path.join(a.data, 'tarayici', f), mod(id, name, v, pad));
  await a.until("window.nearlan.yap('durum').then(r=>r.value.hand.found.length===3)", 'inen modlar bulundu', 30000);
  await a.js("window.nearlan.yap('durum').then(async r=>{for(const f of r.value.hand.found)await window.nearlan.yap('elleEkle',{key:f.key,force:true})})");
  await a.click('modgeri');
  await a.click('cfgonder');
  await a.shot('cf-sor');
  await a.click('onay-evet');
  await b.click(await b.until("document.querySelector('[data-k^=cfal-]')?.dataset.k", 'kart sohbette').then(async (k) => { await b.shot('cf-kart'); return k; }));
  await b.until("[...document.querySelectorAll('.cfkart li span')].map(x=>x.textContent).sort().join()==='Eklendi,Eklendi,Uymuyor'", 'modlar eklendi', 60000);
  await b.shot('cf-bitti');
  await a.shot('cf-gonderen');
  const same = await Promise.all(['acorn-decor.jar', 'old-harbor.jar'].map(async (f) => (await fs.readFile(path.join(a.mc, 'mods', f))).equals(await fs.readFile(path.join(b.mc, 'mods', f)))));
  check('CurseForge modları sohbetten gitti', same.every(Boolean) && (await jars(b)).join() === 'acorn-decor.jar,old-harbor.jar', (await jars(b)).join());
  const m = (await b.state()).mods;
  check('alanın sürümü ve yükleyicisi ayarlandı', m.mc === mc && m.type === 'fabric' && Boolean(m.loader), `${m.mc} ${m.type} ${m.loader}`);
}
/** Kendi resmiyle yapılan arayüz sohbetten gider; arkadaş dener, geri döner, saklar. */
async function designScenario() {
  const shape = (x) => x.js('document.documentElement.dataset.gorunum'), first = await shape(b);
  const pic = await a.js(`(async()=>{const c=document.createElement('canvas');c.width=1200;c.height=700;const g=c.getContext('2d');for(let i=0;i<400;i++){g.fillStyle='hsl('+i*9+' 70% '+(20+i%50)+'%)';g.fillRect((i*137)%1200,(i*89)%700,160,120)}const f=await new Promise(r=>c.toBlob(r,'image/jpeg',.8));return (await window.nearlan.yap('arayuzResimEkle',new Uint8Array(await f.arrayBuffer()))).value})()`);
  await a.js(`window.nearlan.yap('arayuzKaydet',{use:true,look:{name:'Bizim köy',z:'#101820',y:'#203040',v:'#ffb84d',t:'#f4f8ff',bg:'resim',pic:'${pic}',tone:['#101010','#808080'],dim:50,people:'yildiz',menu:'alt',css:'body{display:none}'}})`);
  await a.until("document.querySelector('#arka img')?.src.startsWith('data:image/jpeg')", 'kendi arayüzü giyildi');
  await a.click('ayarlar');
  await a.click('arayuzler');
  await a.click(await a.until("document.querySelector('[data-k^=ara-gonder-]')?.dataset.k", 'gönder düğmesi'));
  await a.has('Arayüz sohbete gönderildi.', 'arayüz gönderildi');
  await b.click(await b.until("document.querySelector('[data-k^=ara-dene-]')?.dataset.k", 'arayüz kartı sohbette'));
  await b.until("document.documentElement.dataset.gorunum==='ozel'&&document.querySelector('#arka img')?.src.startsWith('data:image/jpeg')", 'arkadaşın arayüzü deneniyor', 30000);
  await b.shot('arayuz-dene');
  const d = (await b.state()).designs;
  check('arayüz resmiyle geldi, yalnız bilinen alanlarla', d.trial.look.pic === pic && !('css' in d.trial.look) && d.list.length === 0, JSON.stringify(d.trial));
  await b.click('deneme-birak');
  await b.until(`document.documentElement.dataset.gorunum===${JSON.stringify(first)}`, 'eski görünüme dönüldü');
  await b.click(await b.until("document.querySelector('[data-k^=ara-sakla-]')?.dataset.k", 'sakla düğmesi'));
  await b.has('Saklandı', 'arayüz saklandı');
  const s = (await b.state()).designs;
  check('saklanan arayüzde yapanın adı var, görünüm değişmedi', s.list.length === 1 && s.list[0].by === a.name && await shape(b) === first, JSON.stringify(s.list[0]?.by));
  await a.js(`window.nearlan.yap('ayar',{ad:'skin',deger:${JSON.stringify(first)}})`);
  // Arayüzler sayfası her görünümde sadedir ve kendi geri düğmesi vardır; ardından Ayarlar'dan çıkılır.
  await a.until("(()=>{const e=document.querySelector('.arayuzler [data-k=geri]');e?.click();return e})()", 'arayüzlerden geri');
  await a.until("!document.querySelector('.arayuzler')", 'arayüzler kapandı');
  await a.js("(document.querySelector('[data-k=geri]')??document.querySelector('[data-k=evgit]'))?.click()");
}
/** Çerçeve, hareketli fotoğraf ve videolu arka plan arkadaşta da görünür. */
async function movingScenario() {
  const saved = await a.js(`(async()=>{const c=Object.assign(document.createElement('canvas'),{width:768,height:768}),g=c.getContext('2d');for(let i=0;i<36;i++){g.fillStyle='hsl('+i*10+' 80% 50%)';g.fillRect(i%6*128,Math.floor(i/6)*128,128,128)}
    const s=Object.assign(document.createElement('canvas'),{width:128,height:128});s.getContext('2d').drawImage(c,0,0);const f=await new Promise(r=>c.toBlob(r,'image/jpeg',.8));
    await window.nearlan.yap('ayar',{ad:'frame',deger:'alev'});return JSON.stringify(await window.nearlan.yap('fotoKaydet',{photo:s.toDataURL('image/jpeg',.8).split(',')[1],sheet:new Uint8Array(await f.arrayBuffer()),ms:1800}))})()`);
  check('hareketli fotoğraf kaydedildi', !saved.includes('error'), saved);
  await b.until("document.querySelector('.kisiler .canli[data-oynar].c-alev')", 'hareketli fotoğraf ve çerçeve arkadaşta', 20000);
  const key = async (x) => (await x.state()).session.room.members.find((m) => m.name === a.name).move?.key, size = (x, k) => x.js(`window.nearlan.yap('hareketliFoto','${k}').then(r=>r.value?.length??0)`), k = await key(b);
  check('fotoğraf kişinin kendisinden, aynı içerikle geldi', k === (await a.state()).settings.move.key && await size(b, k) === await size(a, k) && await size(b, k) > 1000, String(await size(b, k)));
  await b.shot('hareketli-foto');
  await b.js("window.nearlan.yap('ayar',{ad:'motion',deger:false})");
  await b.until("!document.querySelector('.canli')&&document.querySelector('.kisiler img.kafa.c-alev')", 'kapatan düz fotoğrafı görür');
  await b.js("window.nearlan.yap('ayar',{ad:'motion',deger:true})");
  const first = await a.js('document.documentElement.dataset.gorunum');
  const pic = await a.js(`(async()=>{const c=Object.assign(document.createElement('canvas'),{width:640,height:360}),g=c.getContext('2d'),r=new MediaRecorder(c.captureStream(24),{mimeType:'video/webm;codecs=vp9'}),p=[];r.ondataavailable=e=>p.push(e.data);let i=0;const t=setInterval(()=>{g.fillStyle='hsl('+(i++*9)+' 70% 40%)';g.fillRect(0,0,640,360)},40);r.start();await new Promise(o=>setTimeout(o,1500));const son=new Promise(o=>r.onstop=o);r.stop();await son;clearInterval(t);return (await window.nearlan.yap('arayuzResimEkle',new Uint8Array(await new Blob(p).arrayBuffer()))).value})()`);
  const sent = await a.js(`window.nearlan.yap('arayuzGonder',{thumb:null,look:{name:'Videolu',z:'#101820',y:'#203040',v:'#ffb84d',t:'#f4f8ff',bg:'video',pic:'${pic}',dim:20}}).then(r=>JSON.stringify(r))`);
  check('videolu arayüz gönderildi', !sent.includes('error'), sent);
  await b.click(await b.until("[...document.querySelectorAll('.arakart')].find(x=>x.textContent.includes('Videolu'))?.querySelector('[data-k^=ara-dene-]')?.dataset.k", 'videolu kart sohbette'));
  await b.until("document.querySelector('#arka video')?.videoWidth===640", 'arkadaşın videosu arka planda', 30000);
  await b.shot('videolu-arayuz');
  check('videolu arka plan arkadaşa geldi', (await b.state()).designs.trial.look.bg === 'video');
  await b.click('deneme-birak');
  await a.js("window.nearlan.yap('fotoKaydet',null)");
  await a.js("window.nearlan.yap('ayar',{ad:'frame',deger:null})");
  await b.until("!document.querySelector('.canli, .cerceveli')", 'kaldırılınca arkadaşta da kalktı');
  check('görünüm değişmedi', await a.js('document.documentElement.dataset.gorunum') === first);
}
async function togetherScenario() {
  const str = (s) => { const x = Buffer.from(s), l = Buffer.alloc(2); l.writeUInt16BE(x.length); return Buffer.concat([l, x]); };
  const tag = (type, name, ...body) => Buffer.concat([Buffer.from([type]), str(name), ...body]), end = Buffer.from([0]);
  const region = (x, w) => path.join(x.mc, 'saves', w, 'region', 'r.0.0.mca');
  const seen = (x, sel) => x.js(`Boolean(document.querySelector('${sel}'))`);
  await fs.mkdir(path.dirname(region(a, 'Bizim Köy')), { recursive: true });
  await fs.writeFile(path.join(a.mc, 'saves/Bizim Köy/level.dat'), gzipSync(tag(10, '', tag(10, 'Data', tag(10, 'Version', tag(8, 'Name', str('26.4.1')), end), tag(8, 'LevelName', str('Bizim Köy')), end), end)));
  await fs.writeFile(path.join(a.mc, 'saves/Bizim Köy/session.lock'), '☃');
  await fs.writeFile(region(a, 'Bizim Köy'), Buffer.alloc(3e6, 'ilk hali'));

  await a.js("window.nearlan.yap('dunyaListe')");
  check('Minecraft odasında mod ve dünya bölümü var', await seen(b, '[data-k=modlar]') && await seen(b, '[data-k=dunya]'));
  await a.click('tur-diger');
  await b.until("!document.querySelector('[data-k=modlar]')&&!document.querySelector('[data-k=dunya]')", 'başka oyunda Minecraft bölümleri gizli');
  check('başka oyunda Minecraft bölümleri gizlendi', !(await seen(a, '[data-k=modlar]')) && await seen(b, '[data-k=sohbet]'));
  await a.click('tur-minecraft');
  await b.until("document.querySelector('[data-k=dunya]')", 'Minecraft bölümleri geri geldi');

  await a.click('sohbet');
  await a.type('mesaj', 'Selam <b>herkese</b> 👋');
  await a.click('gonder');
  await b.until("document.querySelector('.sayac')?.textContent==='1'", 'okunmamış sayısı');
  await b.click('sohbet');
  await b.has('Selam <b>herkese</b> 👋', 'mesaj düz yazı olarak görünür');
  check('sohbet iletildi, okunmamış sayısı göründü', !(await seen(b, '.sayac')));
  await a.click('dosya');
  await b.click(await b.until("document.querySelector('[data-k^=al-]')?.dataset.k", 'dosya sohbette'));
  await b.until("document.querySelector('[data-k^=goster-]')", 'dosya indi');
  const got = await fs.readdir(path.join(b.data, 'inen'));
  check('dosya eksiksiz indi', got.length === 1 && (await fs.readFile(path.join(b.data, 'inen', got[0]))).equals(Buffer.alloc(5e6, a.name)), got.join());

  if (!packed(a)) await sendModsScenario();
  await designScenario();
  await movingScenario();

  await b.click('hazir'); // canlı ölçüm iki taraf da sanal ağa girince başlar
  await a.until("document.querySelector('.canli')&&document.querySelector('[data-k=canli]')", 'canlı bağlantı');
  await a.until("window.nearlan.yap('durum').then(r=>{const l=Object.values(r.value.session.live??{});return l.length===2&&l.every(x=>Object.keys(x.links).length===1)})", 'iki tarafın ölçümü');
  const live = (await a.state()).session.live;
  check('canlı bağlantı iki taraftan geldi', Object.keys(live).length === 2, JSON.stringify(live));

  await a.click('dunyapaylas');
  await b.click('dunyaal');
  await b.has('Sende güncel hâli var', 'dünya alındı');
  check('dünya aynı', (await fs.readFile(region(b, 'Bizim Köy'))).equals(await fs.readFile(region(a, 'Bizim Köy'))));
  // Karşı taraf oynayıp çıkmış gibi: değişiklik iki tarafta da düğmesiz yerine gitmeli.
  await fs.writeFile(region(b, 'Bizim Köy'), Buffer.alloc(3e6, 'devam'));
  await a.until("window.nearlan.yap('durum').then(r=>r.value.session.room.world.no===2)", 'yeni hâl odaya gitti', 60000);
  for (let i = 0; i < 200 && !(await fs.readFile(region(a, 'Bizim Köy')).catch(() => Buffer.alloc(0))).equals(Buffer.alloc(3e6, 'devam')); i++) await sleep(200);
  check('yeni hâl kendiliğinden döndü', (await fs.readFile(region(a, 'Bizim Köy'))).equals(Buffer.alloc(3e6, 'devam')));
  const kept = await fs.readdir(path.join(a.data, 'dunyalar'), { recursive: true });
  check('eski hâl saklandı', kept.filter((f) => f.endsWith('.zip')).length === 2 && (await fs.readdir(path.join(a.mc, 'saves'))).length === 1, kept.join(' '));

  await b.click('arkekle-' + (await b.state()).session.room.members.find((m) => m.name === a.name).id);
  await a.click('istek-evet');
  for (const x of apps) await x.has('Arkadaşların', 'arkadaş listesi');
  check('arkadaşlık iki tarafta', (await a.state()).friends.list[0]?.name === b.name && (await b.state()).friends.list[0]?.name === a.name);
  await b.click('ayril');
  await b.click('onay-evet');
  await b.until("document.querySelector('[data-k=odaac]')", 'odadan çıktı');
  await a.js('window.elle=true');
  await a.click('cagir-' + (await a.state()).friends.list[0].id);
  await b.click('davet-katil');
  await b.has('Hazır mısın?', 'davetle odaya giriş');
  check('davetle kod yazmadan ve izin beklemeden girdi', (await a.state()).session.room.members.length === 2);
  await a.click('ayril');
  await a.click('onay-kapat');
  await b.has('Oda sahibi odayı kapattı', 'oda kapandı');
}

/** v0.6: davet linki, oda simgesi, bağlantı denetimi, tema, istatistik, zaman makinesi; gerçek Modrinth ile mod paketi ve shader. */
async function freshScenario(code) {
  const ls = async (x, d) => (await fs.readdir(path.join(x.mc, d), { recursive: true }).catch(() => [])).sort();
  const settings = async (x) => JSON.parse(await fs.readFile(path.join(x.data, 'ayarlar.json'), 'utf8'));
  // Davet linki: açık uygulamaya geçer, sormadan girmez.
  await b.click('ayril');
  await b.click('onay-evet');
  await b.until("document.querySelector('[data-k=odaac]')", 'odadan çıktı');
  await b.link('nearlan://katil/AAAA-AAAA-AAAA-AAAA');
  await b.link('nearlan://sil/' + code);
  await sleep(500);
  check('bozuk link yok sayıldı', !(await b.state()).link);
  await b.link('nearlan://katil/' + code);
  await b.has('Bir davet linki açtın', 'link haberi');
  check('link sormadan odaya sokmadı', !(await b.state()).session);
  check('kod günlüğe yazılmadı', !(await fs.readFile(path.join(b.data, 'uygulama.log'), 'utf8').catch(() => '')).includes(code));
  await b.click('ayarlar');
  if (dress === 'ozel') {
    await b.click('arayuzler');
    await b.click('ara-kullan-hazir:cilek');
    await b.click('geri');
    await b.until("document.documentElement.dataset.tema==='ozel'&&document.documentElement.style.getPropertyValue('--zemin')==='#ffe9ee'", 'hazır arayüz');
  } else await b.click(blocky ? 'mctema-kar' : 'tema-kar');
  if (dress !== 'ozel') await b.until(`document.documentElement.dataset.tema==='${blocky ? 'mc-kar' : 'kar'}'&&getComputedStyle(document.body).backgroundColor==='${blocky ? 'rgb(230, 238, 242)' : 'rgb(243, 246, 248)'}'`, 'açık tema');
  await b.click('link-katil');
  await b.has('Hazır mısın?', 'linkle odaya giriş');
  check('davet linkiyle girdi, ayarlardayken oda ekranı geldi', !(await b.state()).link && (dress === 'ozel' || (await settings(b))[blocky ? 'mcTheme' : 'theme'] === 'kar'));
  check('oda linki doğru', (await a.state()).session.link.endsWith('#' + code));

  await a.js("(()=>{const e=document.querySelector('[data-k=odasimge]');e.value='🐉';e.dispatchEvent(new Event('change'))})()");
  await b.until("document.querySelector('.odasimge')?.textContent==='🐉'", 'simge');
  check('oda simgesi herkeste', (await settings(a)).icon === '🐉');

  // Bağlantı denetimi gerçek ağda.
  await b.click('teshis');
  await b.has('Sanal ağa bağlı değilsin', 'denetim: ağa bağlı değil', 30000);
  await b.click('hazir');
  await b.until("window.nearlan.yap('durum').then(r=>r.value.session.net==='hazir')", 'ağ');
  await b.click('teshis');
  await b.has('Sunucuyu açacak kişi seçilmemiş', 'denetim: kişi seçilmedi', 30000);
  check('denetim sıradaki engeli buldu', true);

  // Zaman makinesi: korunan dünya eski hâline döner.
  const str = (s) => { const x = Buffer.from(s), l = Buffer.alloc(2); l.writeUInt16BE(x.length); return Buffer.concat([l, x]); };
  const tag = (type, name, ...body) => Buffer.concat([Buffer.from([type]), str(name), ...body]), end = Buffer.from([0]);
  const dir = path.join(a.mc, 'saves', 'Köy'), region = path.join(dir, 'region', 'r.0.0.mca');
  const play = async (text) => { await fs.mkdir(path.dirname(region), { recursive: true }); await fs.writeFile(path.join(dir, 'level.dat'), gzipSync(tag(10, '', tag(10, 'Data', tag(8, 'LevelName', str('Köy')), tag(8, 'x', str(text)), end), end))); await fs.writeFile(region, text.repeat(1000)); };
  await play('ilk');
  await oldLook();
  await a.click('modlar');
  await openTab(a, 'dunya');
  await a.until("window.nearlan.yap('dunyaListe').then(()=>document.querySelector('[data-k=\"koru-Köy\"]'))", 'dünya listede');
  await a.click('koru-Köy');
  await a.until("document.querySelectorAll('[data-k=don]').length===1", 'ilk yedek');
  await play('sonra');
  await a.click('zal-Köy');
  await a.until("document.querySelectorAll('[data-k=don]').length===2", 'ikinci yedek');
  await a.js("[...document.querySelectorAll('[data-k=don]')].at(-1).click()");
  await a.click('onay-evet');
  // "Dünya o ana döndürülüyor" yazısı bitti sayılmasın.
  await a.until("/Dünya o ana döndü(?!r)/.test(document.body.innerText)", 'geri dönüldü');
  check('dünya eski hâline döndü, şimdiki de saklandı', (await fs.readFile(region, 'utf8')) === 'ilk'.repeat(1000) && (await a.state()).time.worlds[0].snaps.length >= 2 && (await fs.readdir(path.join(a.mc, 'saves'))).join() === 'Köy');

  // Mod paketi ve shader: biri kurar, diğeri eşitler.
  await fs.mkdir(path.join(b.mc, 'config'), { recursive: true });
  const search = async (x, tab, q, first) => { await openTab(x, tab); await sleep(1500); await x.type('modara', q); await sleep(2500); const k = await x.until(`document.querySelector('${LIST} [data-k^=${first}-]')?.dataset.k`, q); await x.click(k); };
  await search(a, 'paket', 'fabulously optimized', 'bak');
  await a.until("document.querySelector('[data-k=paketkur]')", 'paket özeti', 60000);
  check('pakete bakmak hiçbir şey kurmadı', !(await ls(a, 'mods')).length);
  await a.click('paketkur');
  await a.until("window.nearlan.yap('durum').then(r=>r.value.mods.pack&&!r.value.mods.busy&&!r.value.looks.busy)", 'paket kuruldu', 180000);
  const mods = await ls(a, 'mods'), conf = await ls(a, 'config');
  check('mod paketi kuruldu', mods.length > 20 && conf.length > 5, `${mods.length} mod, ${conf.length} ayar`);
  await search(a, 'shader', 'complementary reimagined', 'gekle');
  await a.until("window.nearlan.yap('durum').then(r=>r.value.looks.list.some(x=>x.kind==='shader')&&!r.value.looks.busy)", 'shader kuruldu', 60000);
  await fs.writeFile(path.join(b.mc, 'config', conf.find((f) => /^[^\\/]+\.\w+$/.test(f))), 'benim ayarım');
  await a.click('gorunumpaylas');
  await openTab(a, 'mod');
  await a.click('modpaylas');
  await b.click('modhaber');
  await b.click('modonizle');
  await b.click('modesitle');
  await b.has('Odadaki herkesin modları aynı', 'mod paketi eşitlendi', 180000);
  await b.until("window.nearlan.yap('durum').then(r=>!r.value.mods.busy&&!r.value.looks.busy)", 'ayar dosyaları yerleşti', 60000);
  check('eşitleyende aynı modlar ve ayarlar var', (await ls(b, 'mods')).join() === mods.join() && (await ls(b, 'config')).join() === conf.join(), `${(await ls(b, 'mods')).length} mod, ${(await ls(b, 'config')).length} ayar`);
  check('eşitleyenin kendi ayarı yedeklendi', (await fs.readdir(path.join(b.data, 'yedekler', 'minecraft-ayar'), { recursive: true })).some((f) => /\.\w+$/.test(f)));
  await openTab(b, 'shader');
  if (await b.js("Boolean(document.querySelector('[data-k=gorunumonizle]'))")) { await b.click('gorunumonizle'); await b.click('gorunumesitle'); }
  await b.has('Odadaki herkeste aynı paketler var', 'shader eşitlendi', 60000);
  check('shader iki tarafta aynı', (await ls(b, 'shaderpacks')).join() === (await ls(a, 'shaderpacks')).join() && (await ls(b, 'shaderpacks')).length > 0, (await ls(b, 'shaderpacks')).join());
  await openTab(b, 'paket');
  await b.click('paketkaldir');
  await b.click('onay-evet');
  await b.until("window.nearlan.yap('durum').then(r=>!r.value.mods.pack&&!r.value.mods.busy)", 'paket kalktı', 60000);
  check('paket kaldırılınca modlar gitti, kendi ayarı döndü', !(await ls(b, 'mods')).length && (await Promise.all((await ls(b, 'config')).map((f) => fs.readFile(path.join(b.mc, 'config', f), 'utf8').catch(() => '')))).includes('benim ayarım'));

  await a.click('modgeri');
  await b.click('modgeri');
  await a.click('ayarlar');
  await a.click('istatistik');
  await a.has('Henüz birlikte oynamadınız', 'sunucu açılmadan süre işlemez');
  await a.click('geri');
  await a.click('geri');
  await a.click('ayril');
  await a.click('onay-kapat');
  await b.has('Oda sahibi odayı kapattı', 'oda kapandı');
}

const str = (s) => { const x = Buffer.from(s), l = Buffer.alloc(2); l.writeUInt16BE(x.length); return Buffer.concat([l, x]); };
const tag = (type, name, ...body) => Buffer.concat([Buffer.from([type]), str(name), ...body]), end = Buffer.from([0]);
const land = chunk([section(4, ground)]);
async function putWorld(x) {
  const dir = path.join(x.mc, 'saves', 'Köy');
  await fs.mkdir(path.join(dir, 'region'), { recursive: true });
  await fs.writeFile(path.join(dir, 'level.dat'), gzipSync(tag(10, '', tag(10, 'Data', tag(10, 'Version', tag(8, 'Name', str('26.4.1')), end), tag(8, 'LevelName', str('Köy')), ...[['SpawnX', 8], ['SpawnY', 70], ['SpawnZ', 8]].map(([n, v]) => { const i = Buffer.alloc(4); i.writeInt32BE(v); return tag(3, n, i); }), end), end)));
}
/** Denemenin açtığı uygulamayı ve alt süreçlerini dondurur ya da çözer: karşıdakiler için internetin gitmesiyle aynıdır. */
function suspend(x, on) {
  const out = ps(`$all=Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId; $ids=@(${x.proc.pid}); for($i=0;$i -lt $ids.Count;$i++){ $p=$ids[$i]; $ids+=@($all | Where-Object { $_.ParentProcessId -eq $p } | ForEach-Object { $_.ProcessId }) }
Add-Type -Namespace D -Name N -MemberDefinition '[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr h); [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr h);'
foreach($i in $ids){ $h=(Get-Process -Id $i -ErrorAction SilentlyContinue).Handle; if($h){ [void][D.N]::${on ? 'NtSuspendProcess' : 'NtResumeProcess'}($h) } }; $ids.Count`);
  log(on ? 'donduruldu' : 'çözüldü', x.name, out, 'süreç');
}
/** Deneme resmi: renkli bir PNG. */
function png(w, h, seed) {
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([n, b, c]); };
  const head = Buffer.alloc(13), raw = Buffer.alloc((w * 3 + 1) * h);
  head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3, sky = y < h * 0.55 + 20 * Math.sin(x / 40 + seed); raw[i] = sky ? 90 : 60 + seed * 20; raw[i + 1] = sky ? 150 + y / 6 : 130; raw[i + 2] = sky ? 225 : 60; }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
/** Sunucu Paneli'nin sekmeleri, erişim izni, eşya geri verme, lag uyarısı ve sohbette resim. */
async function panelTour(tab) {
  const say = (l) => b.js(`window.nearlan.yap('mcKomut', ${JSON.stringify(l)})`), item = (s, id, n) => `{Slot: ${s}b, id: "minecraft:${id}", count: ${n}}`;
  await say(`gir ${b.name} 127.0.0.1`);
  for (const x of [[0, 'diamond_sword', 1], [1, 'iron_pickaxe', 1], [2, 'bread', 23], [3, 'torch', 64], [9, 'oak_log', 40], [10, 'iron_ingot', 17], [12, 'diamond', 5], [20, 'cobblestone', 64], [103, 'iron_helmet', 1], [102, 'iron_chestplate', 1]]) await say(`ekle Defne inv ${item(...x)}`);
  await say(`esya Defne ender [${item(0, 'emerald', 12)}, ${item(4, 'golden_apple', 3)}]`);
  await tab(b, 'oyuncular');
  await b.click('spo-Defne');
  await b.until("document.querySelectorAll('.sp-goz canvas').length===10", 'eşyalar geldi', 20000);
  await b.click('spg-ustunde-12');
  await sleep(1200);
  await b.shot('panel-oyuncular');
  check('eşyanın düğmeleri yalnız sunucuyu açanda', await b.js("Boolean(document.querySelector('[data-k=spsil]'))"));
  await b.click('spsil');
  await b.click('onay-evet');
  await b.until("document.querySelectorAll('.sp-goz canvas').length===0", 'eşya silindi', 20000);
  await b.click('spb-ender');
  await b.until("document.querySelectorAll('.sp-goz canvas').length===2", 'ender sandığı');
  await b.click('spverisil');
  await b.shot('panel-veri-sil');
  await b.click('spsilvaz');
  // Ölünce üstündekiler saklanır, tek düğmeyle geri verilir.
  await say(`esya Defne inv [${item(0, 'diamond_sword', 1)}, ${item(5, 'bread', 8)}]`);
  await b.until("window.nearlan.yap('spBak',{tab:'oyuncular',name:'Defne'}).then(r=>r.value.one?.bags?.ustunde.length===2)", 'yeni eşyalar okundu', 30000);
  await b.js("window.nearlan.yap('spYap',{is:'esya',value:false})");
  await sleep(5000);
  await say('ol Defne');
  await tab(b, 'genel');
  await b.until("document.querySelector('[data-k^=spver-]')", 'geri verme düğmesi', 20000);
  for (const n of ['12', '20', '90']) { await say('hiz ' + n); await sleep(3500); }
  await b.until("document.querySelector('[data-k=splag]')", 'lag uyarısı', 90000);
  await b.shot('panel-genel');
  await b.shot('panel-genel-dar', [900, 640]);
  await b.shot('panel-genel-genis', [1500, 1500]);
  check('lag uyarısı akıcı ayarı öneriyor', await b.js("Boolean(document.querySelector('[data-k=spakici]'))"));
  await say('hiz 15');
  await b.js("document.querySelector('[data-k^=spver-]').click()");
  await b.until("!document.querySelector('[data-k^=spver-]')", 'eşyalar geri verildi', 20000);
  check('ölünce düşenler geri verildi', (await b.js("window.nearlan.yap('spBak',{tab:'erisim'})")).value.log.some((x) => x.is === 'geriVer' && x.name === 'Defne'));
  for (const k of ['performans', 'yedekler', 'gunluk']) { await tab(b, k); await b.shot('panel-' + k); }
  // Chunk sayıları elle yazılır; sunucu yeniden açılınca geçerli olur (aşağıda server.properties'ten bakılır).
  await tab(b, 'performans');
  await b.click('spf-ozel');
  await b.until("document.querySelector('[data-k=chunk-sim]')", 'chunk kutuları', 10000);
  const put = (k, n) => b.js(`(()=>{const e=document.querySelector('[data-k=chunk-${k}]');e.focus();e.value='${n}';e.dispatchEvent(new Event('change',{bubbles:true}));e.blur()})()`), own = async () => (await b.state()).mc.prefs;
  await put('sim', 99);
  await b.until("document.querySelector('[data-k=chunk-sim]').value==='16'&&document.querySelector('[data-k=chunk-view]').value==='16'&&document.querySelector('.chunklar .uyari')", 'sınır ve uyarı', 10000);
  await b.js("document.querySelector('.chunklar').scrollIntoView({block:'center'})");
  await b.shot('panel-chunk-uyari');
  await put('sim', 6);
  await put('view', 9);
  await b.until("window.nearlan.yap('durum').then(r=>{const o=r.value.mc.prefs.own;return o?.sim===6&&o.view===9})", 'chunk sayıları kaydedildi', 10000);
  await sleep(3500);
  check('chunk sayıları elle seçildi, yeniden başlatma soruluyor', (await own()).flow === 'ozel' && await b.js("Boolean(document.querySelector('[data-k=spyeni]'))&&!document.querySelector('.chunklar .uyari')&&document.querySelector('[data-k=chunk-sim]').value==='6'&&document.querySelector('[data-k=chunk-view]').value==='9'"));
  await b.shot('panel-chunk');
  await b.shot('panel-chunk-dar', [860, 640]);
  // Erişim: işaretlenen arkadaş paneli görür, silme düğmelerini görmez.
  check('izinsiz arkadaşta panel yok', !(await a.js("Boolean(document.querySelector('[data-k=spac]'))")) && 'error' in (await a.js("window.nearlan.yap('spBak',{tab:'genel'})")));
  await tab(b, 'erisim');
  await b.click('spi-' + (await a.state()).session.self);
  await a.until("document.querySelector('[data-k=spac]')", 'arkadaşta panel göründü', 20000);
  await sleep(500);
  await b.shot('panel-erisim');
  await a.click('spac');
  await tab(a, 'oyuncular');
  await a.click('spo-' + b.name);
  await a.until("document.querySelector('.sp-kisi')", 'arkadaş oyuncuya bakıyor', 20000);
  check('izin verilen arkadaş silemiyor, komut yazamıyor', !(await a.js("Boolean(document.querySelector('[data-k=spverisil],[data-k=spt-gunluk],[data-k=spdur]'))")) && (await a.js("window.nearlan.yap('spYap',{is:'komut',value:'stop'})")).error);
  await a.shot('panel-arkadas');
  await tab(a, 'ayarlar');
  await a.click('pn-saat-night');
  await b.until("window.nearlan.yap('spBak',{tab:'erisim'}).then(r=>r.value.log.some(x=>x.is==='saat'&&x.who!==''))", 'arkadaşın yaptığı günlükte', 15000);
  await b.click('spi-' + (await a.state()).session.self);
  await a.until("!document.querySelector('[data-k=spac]')", 'izin kalkınca panel kalktı', 20000);
  await a.click('spdon');
  // Sohbette resim: yeni ekran görüntüsü haber verilir, kendiliğinden gönderilmez.
  await fs.mkdir(path.join(a.mc, 'screenshots'), { recursive: true });
  for (const i of [1, 2]) { await fs.writeFile(path.join(a.mc, 'screenshots', `2026-12-28_1${i}.00.00.png`), png(1280, 720, i)); await sleep(1100); }
  await a.until("document.querySelector('[data-k=ssbildirim] canvas')?.width>100", 'ekran görüntüsü haberi', 20000);
  check('ekran görüntüsü kendiliğinden gönderilmedi', (await b.state()).session.chat.every((c) => !c.file));
  await a.shot('ss-haber');
  await a.click('ssbgonder');
  await b.until("window.nearlan.yap('durum').then(r=>r.value.session.chat.some(c=>c.file))", 'resim sohbette', 20000);
  await b.click('geri');
  await b.click('sohbet');
  await b.until("document.querySelector('.resimli canvas')?.width>100", 'arkadaş resmi görüyor', 30000);
  await a.click('sohbet');
  await a.click('ssac');
  await a.until("document.querySelectorAll('.sonss canvas').length===2", 'son görüntüler');
  await sleep(800);
  await a.shot('ss-cekmece');
  await a.click('ssac');
  await b.shot('sohbet-resim');
  await b.js("document.querySelector('.resimli').click()");
  await b.until("document.querySelector('#buyuk[open] canvas')?.width===1280", 'tam boyu geldi', 30000);
  await sleep(300);
  await b.shot('resim-buyuk');
  await b.click('resimkaydet');
  await b.until("document.querySelector('[data-k=resimgoster]')", 'resim kaydedildi', 20000);
  check('resim büyüdü ve kaydedildi', true);
  await b.click('resimkapa');
  for (const x of [a, b]) await x.click('sohbet');
}
/** Bakım, sıralama, hoş geldin paketi, mod ayarları, tarif kitabı ve Discord satırı. */
async function toolTour(tab) {
  const id = (await b.state()).mc.last.id, dir = path.join(b.data, 'sunucular', 'minecraft', id), cache = ['Defne', 'Deniz'].map((name, i) => ({ name, uuid: `00000000-0000-3000-8000-00000000000${i + 1}`, expiresOn: '2027-01-20 10:00:00 +0300' }));
  await fs.writeFile(path.join(dir, 'usercache.json'), JSON.stringify(cache));
  // Oyuncu kaydı: Pos [8, 70, 8]
  const pos = Buffer.alloc(24); [8, 70, 8].forEach((v, i) => pos.writeDoubleBE(v, i * 8));
  const dat = gzipSync(Buffer.concat([Buffer.from([10, 0, 0, 9, 0, 3]), Buffer.from('Pos'), Buffer.from([6, 0, 0, 0, 3]), pos, Buffer.from([0])]));
  await fs.mkdir(path.join(dir, 'world', 'playerdata'), { recursive: true });
  for (const u of cache) await fs.writeFile(path.join(dir, 'world', 'playerdata', u.uuid + '.dat'), dat);
  const toml = '[genel]\n\t#How many animals may spawn in one place.\n\t#Range: 0 ~ 100\n\tmaxAnimals = 20\n\t#Trees fall down when cut.\n\tfallingTrees = true\n\t#Allowed Values: EASY, NORMAL, HARD\n\tdifficulty = "NORMAL"\n[client_view]\n\t#Range: 0.0 ~ 2.0\n\tspeed = 1.5\n';
  /** Bir bölüm kalırsa ötekiler yine denensin. */
  const part = async (name, f) => { try { await f(); check('yeni: ' + name, true); } catch (e) { check('yeni: ' + name, false, e.message.slice(0, 700)); for (const x of [a, b]) if (await x.js("Boolean(document.querySelector('#pencere[open]'))")) await x.click('pencere-kapat').catch(() => {}); } };
  await fs.mkdir(path.join(dir, 'world', 'stats'), { recursive: true });
  for (const [i, u] of cache.entries()) await fs.writeFile(path.join(dir, 'world', 'stats', u.uuid + '.json'), JSON.stringify({ stats: { 'minecraft:custom': { 'minecraft:play_time': 90000 * (i + 2), 'minecraft:deaths': 3 + i, 'minecraft:mob_kills': 41 }, 'minecraft:mined': { 'minecraft:stone': 1240 }, ...(i ? {} : { 'minecraft:killed': { 'bosslu:ignis': 2 } }) } }));
  await part('takılan oyuncu güvenli yere alındı', async () => {
  const say = (l) => b.js(`window.nearlan.yap('mcKomut', ${JSON.stringify(l)})`);
  for (let i = 0; i < 3; i++) { await say('gir Deniz 127.0.0.1'); await sleep(700); await say('dus Deniz'); await sleep(700); }
  await b.until("document.querySelector('[data-k=spkurtar]')", 'takıldı uyarısı', 15000);
  await b.shot('yeni-takildi');
  await b.click('spkurtar');
  await b.until("!document.querySelector('[data-k=spkurtar]')", 'uyarı kalktı', 15000);
  const now = gunzipSync(await fs.readFile(path.join(dir, 'world', 'playerdata', cache[1].uuid + '.dat')));
  if (now.equals(gunzipSync(dat))) throw new Error('oyuncunun yeri değişmedi');
  });
  await part('yerdeki eşyalar için geri sayım', async () => {
  const say = (l) => b.js(`window.nearlan.yap('mcKomut', ${JSON.stringify(l)})`);
  await b.click('spac').catch(() => {});
  await tab(b, 'performans');
  await b.click('spon-esya');
  await say('yerde 700');
  await b.until("window.nearlan.yap('spBak',{tab:'performans'}).then(r=>r.value.sweep>0)", 'geri sayım', 60000);
  await b.shot('yeni-onlem');
  await b.click('spon-esya');
  await b.until("window.nearlan.yap('spBak',{tab:'performans'}).then(r=>r.value.sweep===null&&r.value.care.esya===false)", 'kapatınca silinmedi', 15000);
  await say('yerde 0');
  await b.click('geri');
  });
  await part('sıralama', async () => {
  await b.click('spac');
  await tab(b, 'performans');
  await tab(b, 'oyuncular');
  if (await b.js("Boolean(document.querySelector('.sp-oylist .secili'))")) await b.js("document.querySelector('.sp-oylist .secili').click()");
  await b.until("document.querySelector('[data-k=spsira] tbody tr')", 'sıralama', 40000);
  await b.click('spsira-hepsi');
  await b.shot('yeni-siralama');
  });
  await part('hoş geldin paketi', async () => {
  // Hoş geldin paketi: eşya tarif kitabındaki aramayla seçilir.
  await tab(b, 'ayarlar');
  await b.click('sppekle');
  await b.type('tkara', 'bread');
  await b.click('tkd-minecraft:bread');
  await b.until("document.querySelector('[data-k=\"sppn-minecraft:bread\"]')", 'eşya pakete girdi', 20000);
  });
  await part('küçültme', async () => {
  // Küçültme: uzakta hiç durulmamış bir bölge
  await fs.writeFile(path.join(dir, 'world', 'region', 'r.9.9.mca'), region(Array.from({ length: 40 }, (_, i) => [i % 32, i >> 5, Buffer.concat([Buffer.from([10, 0, 0]), tag(4, 'InhabitedTime', Buffer.alloc(8)), Buffer.from([0])])])));
  // Deneme dünyasının doğma noktası yok; gerçek dünyalarda hep vardır, yoksa hiçbir şey silinmez.
  const lf = path.join(dir, 'world', 'level.dat'), lv = gunzipSync(await fs.readFile(lf));
  await fs.writeFile(lf, gzipSync(Buffer.concat([lv.subarray(0, 10), ...['SpawnX', 'SpawnY', 'SpawnZ'].map((k) => tag(3, k, Buffer.from([0, 0, 0, 64]))), lv.subarray(10)])));
  await b.click('spkucultb');
  await b.until("document.querySelector('[data-k=spkuculth]')", 'boş yer bulundu', 20000).catch(async () => { throw new Error('boş yer bulunamadı: ' + await b.js("document.querySelector('[data-k=spkucult]').innerText") + ' ' + JSON.stringify(await b.js("window.nearlan.yap('spBak',{tab:'ayarlar'}).then(r=>r.value?.shrink??r)")) + ' ' + JSON.stringify((await b.state()).mc.panel?.error ?? null)); });
  await b.js("document.querySelector('.sp-ic').scrollTop=99999");
  await b.shot('yeni-bakim');
  await b.click('spkuculth');
  await b.until("document.querySelector('[data-k=dhkirmizik]')", 'silinecek yerler haritada');
  await sleep(900);
  await b.shot('yeni-kirmizi');
  await b.click('dhkirmizik');
  });
  await part('haritayı hazırlama', async () => {
  if (railed) await b.click('spac'); // harita orada ayrı sayfa
  await tab(b, 'ayarlar');
  await b.click('sphazirac');
  await b.until("document.querySelector('[data-k=sphazirdur]')", 'hazırlama seçildi');
  await b.click('sphazirdur');
  await b.until("document.querySelector('[data-k=sphazirac]')", 'hazırlama bırakıldı');
  // Mod ayarları: sunucuda değişen ayar arkadaşa sorulur.
  for (const d of [dir, a.mc]) { await fs.mkdir(path.join(d, 'config'), { recursive: true }); await fs.writeFile(path.join(d, 'config', 'better_animals-common.toml'), toml); }
  });
  await part('mod ayarları', async () => {
  await b.click('modlar');
  await b.click('modlarimagit');
  await b.until("document.querySelector('[data-k=arac-ayar]')", 'araç satırı');
  await b.shot('yeni-modlarim');
  await b.click('arac-ayar');
  await b.click('mab-config/better_animals-common.toml');
  await b.until("document.querySelectorAll('.ma-ayar').length===4", 'ayarlar kutu oldu');
  const box = 'maa-genel.maxAnimals';
  await b.type(box, '500');
  check('sınırı aşan ayar kaydedilemiyor', await b.js("document.querySelector('[data-k=makaydet]').disabled&&Boolean(document.querySelector('input.yanlis'))"));
  await b.type(box, '35');
  await b.shot('yeni-ayar');
  await b.click('makaydet');
  await b.until("document.querySelector('[data-k=madon]')", 'ayar kaydedildi');
  check('ayar dosyaya yazıldı, gerisi aynı kaldı', (await fs.readFile(path.join(dir, 'config', 'better_animals-common.toml'), 'utf8')) === toml.replace('= 20', '= 35'));
  await b.click('pencere-kapat');
  });
  await part('tarif kitabı', async () => {
  await b.click('arac-tarif');
  await b.type('tkara', 'piston');
  await b.click('tkd-minecraft:piston');
  await b.until("document.querySelectorAll('.tk-izgara .sp-goz').length===9", 'tarif göründü', 20000);
  await sleep(900);
  await b.shot('yeni-tarif');
  await b.click('pencere-kapat');
  });
  await part('kullanılmayan modlar', async () => {
  await b.click('arac-kullanim');
  await b.click('kubak');
  await b.has('bütün modların izi var', 'dünyaya bakıldı', 60000);
  await b.shot('yeni-kullanim');
  await b.click('pencere-kapat');
  });
  await part('günlük', async () => {
  await b.click('arac-gunluk');
  await b.has('Henüz değişiklik yok', 'günlük');
  await b.click('pencere-kapat');
  await b.click('modgeri');
  });
  await part('ayar önerisi', async () => {
  await a.until("document.querySelector('[data-k=ayaronerib]')", 'ayar değişikliği arkadaşa soruldu', 60000);
  check('sorulmadan arkadaşın ayarı değişmedi', (await fs.readFile(path.join(a.mc, 'config', 'better_animals-common.toml'), 'utf8')) === toml);
  await a.shot('yeni-oneri-oda');
  await a.click('ayaronerib');
  await a.shot('yeni-oneri');
  await a.click('aoevet');
  await a.until("!document.querySelector('[data-k=ayaronerib]')", 'öneri kalktı');
  check('onaylayınca arkadaşın ayarı eşitlendi', (await fs.readFile(path.join(a.mc, 'config', 'better_animals-common.toml'), 'utf8')).includes('maxAnimals = 35'));
  });
  await part('discord', async () => {
  await a.click('ayarlar');
  await a.click('haberac');
  await a.type('haberadres', 'https://example.com/api/webhooks/1/x');
  await a.click('haberkaydet');
  await a.has('Discord webhook adresi değil', 'yanlış adres söylendi');
  await a.js("document.querySelector('[data-k=haber]').scrollIntoView({block:'center'})");
  await a.shot('yeni-discord');
  await a.click('haberac');
  await a.click('geri');
  });
}

/** Harita gerçek bağlantıyla sunucuyu açandan gelir; panel yalnız sunucu açıkken ve yalnız onu açanda görünür. */
async function mapScenario() {
  const panel = (x) => x.js("Boolean(document.querySelector('[data-k=spac]'))"), tab = async (x, k) => { await x.click('spt-' + k); await x.until(`document.querySelector('[data-k=spic-${k}] > :nth-child(${blocky ? 1 : 2}):not([role=status])')`, 'panel: ' + k, 20000); }, pixel = "(()=>{const c=document.querySelector('.dh canvas');return c&&c.width>300&&c.getContext('2d').getImageData(c.width>>1,c.height>>1,1,1).data[3]===255})()";
  const press = (x, dx, dy) => x.js(`(()=>{const c=document.querySelector('.dh canvas'),r=c.getBoundingClientRect(),o={bubbles:true,clientX:r.x+r.width/2+${dx},clientY:r.y+r.height/2+${dy},pointerId:1,button:0};c.setPointerCapture=()=>{};for(const t of ['pointerdown','pointermove','pointerup'])c.dispatchEvent(new PointerEvent(t,o))})()`);
  await putWorld(b);
  // Eşya resimleri de denensin: verilen oyun dosyasının kopyası
  if (process.env.NEARLAN_SIMGE) { const f = process.env.NEARLAN_SIMGE, v = path.basename(f, '.jar'); await fs.mkdir(path.join(b.mc, 'versions', v), { recursive: true }); await fs.copyFile(f, path.join(b.mc, 'versions', v, v + '.jar')); }
  await fs.writeFile(path.join(b.mc, 'saves', 'Köy', 'region', 'r.0.0.mca'), region(Array.from({ length: 1024 }, (_, i) => [i % 32, i >> 5, land])));
  for (const x of apps) await x.click('hazir');
  await a.has('Sunucuyu kim açsın?', 'sıralama', 90000);
  await a.click('harita');
  await a.has('Henüz harita yok', 'sunucu kapalıyken boş sayfa');
  await a.click('geri');
  await a.click('sec-' + (await b.state()).session.self);
  await b.click('mceula');
  await b.until("document.querySelector('[data-k=mcac]')?.disabled===false", 'dünyaya bakıldı');
  check('sunucu açılmadan panel yok', !(await panel(b)));
  await b.until("document.querySelector('[data-k=mcdevam]')", 'son oynanan dünya kartı');
  check('en son oynanan dünya doğrudan önerildi', (await b.js("document.querySelector('[data-k=mcdevam]').innerText")).includes('Köy'));
  await b.shot('ana-devam');
  await b.click('mcbaska');
  await b.click('mchesap');
  await b.click('dunyasec-harita');
  await b.until("document.querySelector('[data-k=haritabul]')&&!document.querySelector('[data-k=mcac]')", 'harita yokken harita bulmaya yönlendiriliyor');
  await b.click('dunyasec-yeni');
  await b.until("document.querySelector('[data-k=mcad]')", 'yeni dünya soruları');
  await b.click('dunyasec-benim');
  await b.until("document.querySelector('[data-k=mcdunya]')", 'kendi dünyalarına dönüldü');
  await b.until("document.querySelector('[data-k=mcac]')?.disabled===false", 'dünyaya yeniden bakıldı');
  await sleep(500);
  check('kapatılan hesap kutusu dünya bilgisi yenilenince de kapalı', (await b.js("document.querySelector('[data-k=mchesap]').checked")) === false);
  await b.click('mcac');
  await b.until("document.querySelector('[data-k=mcaciliyor]')", 'açılış ilerlemesi', 20000);
  await b.shot('ana-aciliyor');
  await a.until("window.nearlan.yap('durum').then(r=>r.value.session.connect?.reachable===true)", 'sunucuya ulaşma', 90000);
  await b.until("document.querySelector('[data-k=spac]')", 'panel sekmesi');
  await b.shot('ana-acik');
  // Boss listesi: sunucunun mod klasöründe boss'u olan bir mod
  {
    const dir = path.join(b.data, 'sunucular', 'minecraft', (await b.state()).mc.last.id);
    await fs.mkdir(path.join(dir, 'mods'), { recursive: true });
    await fs.writeFile(path.join(dir, 'mods', 'bosslu.jar'), makeZip([['fabric.mod.json', JSON.stringify({ schemaVersion: 1, id: 'bosslu', name: 'Bosslu Mod', version: '1' })], ['assets/bosslu/lang/en_us.json', '{"entity.bosslu.ignis":"Ignis","entity.bosslu.deniz_devi":"Deniz Devi"}'], ['data/c/tags/entity_type/bosses.json', '{"values":["bosslu:ignis","bosslu:deniz_devi","minecraft:wither"]}']]));
  }
  await b.click('spac');
  check('boss sekmesi, boss bulunmadan görünmüyor', !(await b.js("Boolean(document.querySelector('[data-k=spt-bosslar]'))")));
  await tab(b, 'ayarlar');
  await b.until("document.querySelector('[data-k=pn-zorluk-normal].secili')", 'panel açıldı, zorluk okundu');
  check('sunucu açılınca panel yalnız onu açanda görünüyor', !(await panel(a)));
  await b.click('pn-zorluk-hard');
  await b.until("document.querySelector('[data-k=pn-zorluk-hard].secili')", 'zorluk değişti');
  await b.click('pn-esya');
  await b.until("window.nearlan.yap('durum').then(r=>r.value.mc.panel.rules.esya===true)", 'kural değişti');
  for (const [k, v] of [['uyku', true], ['pvp', false], ['ates', false], ['hayalet', false]]) { await b.click('pn-' + k); await b.until(`window.nearlan.yap('durum').then(r=>r.value.mc.panel.rules.${k}===${v})`, 'kural: ' + k); }
  await b.js("document.querySelector('.sp-kurallar').scrollIntoView({block:'center'})");
  await b.shot('panel-kurallar');
  await b.shot('panel-kurallar-dar', [860, 640]);
  check('uyku, birbirine vurma, ateş ve Phantom kuralları değişti', true);
  check('Tab listesi kendiliğinden açılmıyor', await b.js("document.querySelector('[data-k=pn-tab-kapali]').classList.contains('secili')"));
  await b.click('pn-tab-olum');
  await b.until("document.querySelector('[data-k=pn-tab-olum].secili')", 'Tab listesi seçildi', 15000);
  // Sunucu listesindeki yazı ve resim: dosya penceresi yerine resim aynı yoldan verilir.
  await b.js("(()=>{const e=document.querySelector('[data-k=spad]');e.value='Köyün sunucusu';e.dispatchEvent(new Event('change',{bubbles:true}))})()");
  await b.click('sprenk-6');
  await b.js("(async()=>{const c=Object.assign(document.createElement('canvas'),{width:64,height:64}),x=c.getContext('2d');x.fillStyle='#4c8f3a';x.fillRect(0,0,64,64);x.fillStyle='#7a5230';x.fillRect(0,24,64,40);const f=await new Promise(r=>c.toBlob(r));return window.nearlan.yap('spYap',{is:'simge',value:new Uint8Array(await f.arrayBuffer())})})()");
  await b.until("document.querySelector('.spvit img')?.naturalWidth===64", 'resim göründü', 15000);
  await b.js("document.querySelector('.spvit').scrollIntoView({block:'center'})");
  await b.shot('panel-vitrin');
  { const w = path.join(b.data, 'sunucular', 'minecraft', (await b.state()).mc.last.id, 'world', 'dimensions', 'minecraft', 'the_nether', 'region'); await fs.mkdir(w, { recursive: true }); await fs.writeFile(path.join(w, 'r.0.0.mca'), region([[0, 0, land]])); }
  for (const l of ['gir Defne 127.0.0.1', 'git Defne 260 70 250 0']) await b.js(`window.nearlan.yap('mcKomut', ${JSON.stringify(l)})`);
  await b.shot('panel-ayarlar');
  await tab(b, 'genel');
  await b.until("document.querySelector('[data-k=spk-Defne]')", 'oyuncu panelde');
  if (arg('yalniz', null) === 'arac') await b.click('geri'); else await panelTour(tab);
  await toolTour(tab);
  await a.click('harita');
  if (blocky) await a.click('dhliste');
  await a.until("document.querySelector('.oyuncu[data-ben]')", 'kendi yeri haritada', 60000);
  await a.until(pixel, 'karo çizildi', 30000);
  check('harita resmi sunucuyu açandan geldi', (await a.js("document.querySelector('.dhbas').innerText")).startsWith('Köy'));
  await sleep(700);
  await a.click('dhisaretle');
  await press(a, 60, 40);
  await a.until("document.querySelector('[data-k=dhad]')", 'işaret formu');
  await a.type('dhad', 'Maden');
  await a.shot('yeni-isaret');
  await a.click('dhkaydet');
  await a.until("[...document.querySelectorAll('.yerimi')].some(e=>e.innerText==='Maden')", 'işaret eklendi');
  // Yol tarifi: işaret seçilir, oyunda gösterilir; yalnız isteyen oyuncunun ekranına yazılır.
  const mark = "[...document.querySelectorAll('.yerimi')].find(e=>e.innerText==='Maden')";
  if (!(await a.js("Boolean(document.querySelector('.dhkart'))"))) await a.js(`(${mark}.closest('button')??${mark}).click()`);
  await a.click('dhyolg');
  await a.until("document.querySelector('[data-k=dhyolda]')", 'yol gösteriliyor', 15000);
  await a.shot('yol-tarifi');
  const seen = path.join(b.data, 'sunucular', 'minecraft', (await b.state()).mc.last.id, 'baslik.txt'), lines = async () => fs.readFile(seen, 'utf8').catch(() => '');
  for (let i = 0; i < 40 && !(await lines()).includes('Maden'); i++) await sleep(250);
  check('yol yalnız isteyenin ekranına yazıldı', /^Defne \S Maden · \d+ m$/m.test(await lines()) && !(await lines()).includes('Deniz '), (await lines()).trim().split('\n').at(-1));
  await a.click('dhyolbirak');
  await a.until("!document.querySelector('[data-k=dhyolda]')", 'yol bırakıldı', 15000);
  await a.js("document.querySelector('.dh canvas').parentElement&&0");
  await press(a, 150, 120); // kart kapanır
  await press(a, 150, 120); // boş yer seçilir
  await a.until("document.querySelector('[data-k=dhburasi]')", 'boş yer kartı', 10000);
  await a.shot('yol-bosyer');
  await press(a, -160, 130);
  check('boş yere tıklayınca yol tarifi kartı', !(await a.js("Boolean(document.querySelector('.dhkart'))")));
  await a.click('dhisaretle');
  await press(a, -120, 60);
  await a.type('dhad', 'Gizli yer');
  await a.click('dhkim-ben');
  await a.click('dhkaydet');
  await a.until("document.querySelector('.yerimi[data-ozel]')", 'özel işaret');
  await a.shot('harita');
  await b.click('harita');
  if (blocky) await b.click('dhliste');
  await b.until("[...document.querySelectorAll('.yerimi')].some(e=>e.innerText==='Maden')", 'işaret karşıda', 60000);
  await b.until("document.querySelector('.oyuncu:not([data-ben])')", 'arkadaşın yeri', 30000);
  check('işaret ve arkadaşın yeri karşıda görünüyor', true);
  check('özel işaret başkasına gitmedi', !(await b.text()).includes('Gizli yer'));
  await a.click('dhgoster');
  await b.has('Konumunu gizliyor', 'gizlendi', 30000);
  check('konumunu gizleyen haritadan kalktı, kendisi görmeyi sürdürüyor', !(await b.js("Boolean(document.querySelector('.oyuncu:not([data-ben])'))")) && await a.js("Boolean(document.querySelector('.oyuncu[data-ben]'))"));
  await b.click('spac');
  await b.until("document.querySelector('[data-k=spt-bosslar]')", 'boss sekmesi', 40000);
  await b.click('spt-bosslar');
  await b.click('spba-bosslu.jar');
  await b.until("[...document.querySelectorAll('.sp-bosslar li')].length===2", 'boss listesi', 15000);
  await sleep(500);
  { const x = await b.js("document.querySelector('.sp-bosslar').innerText"); check('boss listesi: öldürülen ve öldüren', x.includes('Bosslu Mod') && x.includes('1 / 2') && x.includes('Defne (2)') && x.includes('Yenilmedi') && !/wither/i.test(x), x.replaceAll('\n', ' ')); }
  await b.shot('bosslar');
  check('zorluk komutu günlükteydi', (await b.state()).localServer.log.includes('> difficulty hard'));
  await b.click('spybas');
  await b.click('onay-evet');
  await b.until("window.nearlan.yap('durum').then(r=>r.value.localServer.status!=='calisiyor')", 'sunucu kapandı', 30000);
  await b.until("window.nearlan.yap('durum').then(r=>r.value.localServer.status==='calisiyor')", 'sunucu yeniden açıldı', 60000);
  await a.until("window.nearlan.yap('durum').then(r=>r.value.session.connect?.reachable===true)", 'arkadaş yeniden ulaşıyor', 60000);
  check('sunucu tek düğmeyle yeniden başladı', true);
  { const x = await fs.readFile(path.join(b.data, 'sunucular', 'minecraft', (await b.state()).mc.last.id, 'server.properties'), 'utf8'); check('elle yazılan chunk sayıları sunucuda', /^simulation-distance=6$/m.test(x) && /^view-distance=9$/m.test(x), x.split('\n').filter((l) => l.includes('distance')).join(' ')); }
  const home = path.join(b.data, 'sunucular', 'minecraft', (await b.state()).mc.last.id);
  check('sunucu listesindeki yazı ve resim yeniden açılınca geçerli', /^motd=\\u00a76K\\u00f6y\\u00fcn sunucusu$/mi.test(await fs.readFile(path.join(home, 'server.properties'), 'utf8')) && (await fs.readFile(path.join(home, 'server-icon.png')).catch(() => '')).length > 60);
  if (!(await b.js("Boolean(document.querySelector('[data-k=spt-ayarlar]'))"))) await b.click('spac');
  await tab(b, 'ayarlar');
  await b.click('spyenile-nether');
  await b.js("document.querySelector('[data-k=spyenile]').scrollIntoView({block:'center'})");
  await b.shot('panel-yenile');
  await b.click('onay-evet');
  await b.until("window.nearlan.yap('durum').then(r=>r.value.localServer.status!=='calisiyor')", 'yenileme için kapandı', 60000);
  await b.until("window.nearlan.yap('durum').then(r=>r.value.localServer.status==='calisiyor')", 'yenilenip açıldı', 60000);
  await a.until("window.nearlan.yap('durum').then(r=>r.value.session.connect?.reachable===true)", 'arkadaş yine ulaşıyor', 60000);
  check('Nether silindi, normal dünya duruyor', !(await fs.stat(path.join(home, 'world', 'dimensions', 'minecraft', 'the_nether')).catch(() => null)) && Boolean(await fs.stat(path.join(home, 'world', 'level.dat')).catch(() => null)));
  await b.js("window.nearlan.yap('mcKomut','gir Defne 127.0.0.1')");
  if (!(await b.js("Boolean(document.querySelector('[data-k=spt-oyuncular]'))"))) await b.click('spac');
  await b.until("window.nearlan.yap('spBak',{tab:'genel'}).then(r=>r.value.people.some(p=>p.name==='Defne'))", 'oyuncu yine panelde', 30000);
  await gameTour(b, tab, home);
  await tab(b, 'oyuncular');
  await b.click('spo-Defne');
  await b.click('pna-Defne');
  await b.click('onay-evet');
  await b.until("window.nearlan.yap('spBak',{tab:'genel'}).then(r=>!r.value.people.some(p=>p.name==='Defne'))", 'oyuncu atıldı');
  await b.click('geri');
  const log = (await b.state()).localServer.log;
  check('panel komutları günlükte, Nearlan\'ın soruları değil', log.includes('> kick Defne') && !log.some((l) => l.includes('entity data')), log.filter((l) => l.startsWith('>')).join(' '));
  await b.click('dur');
  await b.click('onay-evet');
  await a.has('Sunucu kapalı', 'sunucu kapanınca son harita', 60000);
  await a.until(pixel, 'kapalıyken de harita duruyor');
  check('sunucu kapanınca panel kalktı, harita son hâliyle duruyor', await b.until("!document.querySelector('[data-k=spac]')", 'panel kalktı', 10000).then(() => true, () => false));
  await a.click('geri');
  await recapTour(a, b);
  // Kaldığı yerden yeniden açılır, sonra "Kaydet ve bilgisayarı kapat" denenir; denemede bilgisayar kapanmaz.
  await b.until("document.querySelector('[data-k=mcdevam]')&&!document.querySelector('[data-k=mcac]').disabled", 'devam düğmesi', 60000);
  check('hesap seçimi hatırlandı', (await b.js("document.querySelector('[data-k=mcdevam]').innerText")).includes('hesapsızlar da girebilir'));
  await b.shot('ana-devam2');
  await b.click('mcbaska');
  await b.until("document.querySelector('[data-k=chunk-view]')?.value==='9'&&!document.querySelector('[data-k=mcac]').disabled", 'açma ekranında chunk kutuları', 20000);
  await b.js("document.querySelector('.chunklar').scrollIntoView({block:'center'})");
  await b.shot('ana-chunk');
  await b.shot('ana-chunk-dar', [860, 640]);
  await b.click('mcac');
  await b.until("window.nearlan.yap('durum').then(r=>r.value.localServer.status==='calisiyor')", 'yeniden açıldı', 60000);
  await b.click('kapatpc');
  await b.shot('ana-kapat-soru');
  // Sahte sunucu bir saniyeden kısa sürede kapanır; pencere kısacık görünse de yakalansın.
  await b.js("void new MutationObserver(()=>{if(document.querySelector('#pencere[open] [data-k=kpkapatma]'))window.kapanisGoruldu=true}).observe(document.body,{subtree:true,childList:true,attributes:true})");
  await b.click('onay-evet');
  await b.until('window.kapanisGoruldu===true', 'kapanış penceresi', 5000);
  await b.shot('ana-kapaniyor');
  await b.until("window.nearlan.yap('durum').then(r=>r.value.localServer.status==='kapali'&&!r.value.power)", 'kaydedildi', 60000);
  await b.until("!document.querySelector('#pencere[open]')", 'kapanış penceresi kalktı', 5000);
  check('kaydet ve kapat: dünya kaydedildi, pencere kalktı', true);
  await b.click('ayarlar');
  await b.click('depolama');
  await b.until("document.querySelector('[data-k=depohepsi]')||document.body.innerText.includes('Silinecek bir şey yok')", 'depolama ölçüldü', 30000);
  await b.shot('depolama');
  check('odanın dünyası depolamadan silinemiyor', (await b.js("document.querySelector('.dep').innerText")).includes('kullanılıyor, silinmez') && !(await b.js("Boolean(document.querySelector('[data-k^=depos-]'))")));
  if (await b.js("Boolean(document.querySelector('[data-k=depohepsi]'))")) { await b.click('depohepsi'); await b.has('Silinecek bir şey yok', 'temizlendi', 30000); }
  await b.click('geri');
  await b.click('geri');
  await a.click('ayril');
  await a.click('onay-kapat').catch(() => a.click('onay-evet'));
}

/** Harita ve panel resmî Minecraft sunucusuyla. Oyuncu, odanın gerçek bağlantısından giren deneme oyuncusudur; oyun penceresi açılmaz. */
/** Av: panelden açılır, oyundakiler sohbette hazır der, yakalanınca biter ve herkes eski yerine döner. */
async function gameTour(b, tab, home) {
  const say = (l) => b.js(`window.nearlan.yap('mcKomut', ${JSON.stringify(l)})`), games = "window.nearlan.yap('spBak',{tab:'oyunlar'}).then(r=>r.value.games)";
  for (const l of ['gir Ece 127.0.0.1', 'git Defne 260 70 250 0', 'git Ece 280 70 250 0']) await say(l);
  await tab(b, 'oyunlar');
  await b.until("document.querySelector('[data-k=oybaslat]:not([disabled])')", 'oyun başlatılabiliyor', 20000);
  await b.shot('panel-oyunlar');
  await b.click('oybaslat');
  await b.until("document.querySelector('[data-k=oybitir]')", 'hazır bekleniyor', 20000);
  for (const n of ['Defne', 'Ece']) await say(`de ${n} hazırım`);
  await b.until(games + ".then(g=>g.now?.phase==='kac')", 'oyun başladı', 40000);
  const { now } = await b.js(games), run = now.men.find((m) => m.role === 'kacan').name, hunt = now.men.find((m) => m.role === 'avci').name;
  await say(`git ${run} 330 70 250 0`);
  await b.until(games + ".then(g=>g.now?.phase==='oyna')", 'av sürüyor', 20000);
  await b.until("document.querySelector('[data-k^=oyk-]')", 'oyuncular listede', 10000);
  await b.shot('panel-oyun');
  await say(`git ${hunt} 331 70 250 0`);
  await b.until(games + '.then(g=>!g.now&&g.last)', 'oyun bitti', 20000);
  const { last } = await b.js(games), said = await fs.readFile(path.join(home, 'oyun.txt'), 'utf8');
  check('av panelden başladı, yakalanınca bitti ve herkes eski yerine döndü', last.side === 'avci' && last.win[0] === hunt && /tp Ece 280 70 250 /.test(said) && /tp Defne 260 70 250 /.test(said) && said.trimEnd().split('\n').some((l) => l === 'worldborder set 59999968'), JSON.stringify(last));
  // Kendi alanında oynanan oyun: sumo. Alan gökyüzünde kurulur, düşen kaybeder, sonunda alan silinir.
  await b.until("document.querySelector('[data-k=oy-sumo]')", 'oyun seçimi geri geldi', 20000);
  await b.click('oy-sumo');
  await b.click('oy-min-1');
  await b.shot('panel-sumo-sec');
  await b.until("document.querySelector('[data-k=oybaslat]:not([disabled])')", 'sumo başlatılabiliyor', 20000);
  await b.click('oybaslat');
  await b.until("document.querySelector('[data-k=oysimdi]:not([disabled])')", 'hazır bekleniyor', 40000);
  await b.click('oysimdi');
  await b.until(games + ".then(g=>g.now?.phase==='oyna'&&g.now.men.filter(m=>m.role==='oyunda').length===2)", 'sumo sürüyor', 40000);
  await b.shot('panel-sumo');
  const loser = 'Ece';
  for (let i = 0; i < 60 && (await b.js(games + '.then(g=>g.last?.mode)')) !== 'sumo'; i++) { await say(`git ${loser} 260 200 250 0`); await sleep(300); }
  await b.until(games + '.then(g=>!g.now&&!g.busy)', 'sumo toplandı', 30000);
  const sumo = (await b.js(games)).last, built = await fs.readFile(path.join(home, 'oyun.txt'), 'utf8');
  check('sumo panelden başladı, düşen kaybetti, gökyüzündeki alan silindi', sumo.mode === 'sumo' && sumo.win[0] === 'Defne' && built.includes('minecraft:white_concrete') && (await fs.readFile(path.join(home, 'bloklar.txt'), 'utf8')) === '0', JSON.stringify(sumo));
  // Gecenin özeti için oyunun kendi sayıları.
  const id = '11111111-2222-3333-8444-555555555555', known = JSON.parse(await fs.readFile(path.join(home, 'usercache.json'), 'utf8').catch(() => '[]'));
  await fs.writeFile(path.join(home, 'usercache.json'), JSON.stringify([...known, { name: 'Ece', uuid: id }]));
  for (const [dir, ext, text] of [['data', 'dat', 'x'], ['stats', 'json', JSON.stringify({ stats: { 'minecraft:custom': { 'minecraft:play_time': 400, 'minecraft:walk_one_cm': 420000, 'minecraft:deaths': 3 }, 'minecraft:mined': { 'minecraft:stone': 640 } } })]]) { await fs.mkdir(path.join(home, 'world', 'players', dir), { recursive: true }); await fs.writeFile(path.join(home, 'world', 'players', dir, `${id}.${ext}`), text); }
}
/** Gecenin özeti: sunucu kapanınca yalnız açan kişide çıkar; resmi sohbete gider, bilgisayara kaydedilir. */
async function recapTour(a, b) {
  await b.until("document.querySelector('[data-k=gece]')", 'özet kartı', 30000);
  await b.shot('gece-kart');
  await b.click('gecebak');
  await b.until("document.querySelector('[data-k=gece-maden]')", 'özet penceresi');
  await sleep(400); // pencere belirirken çekilmesin
  await b.shot('gece-pencere');
  check('özette en çok kırılan blok ve toplam ölüm yazıyor', await b.js("(()=>{const x=[...document.querySelectorAll('dialog .sp-liste li')].map(l=>l.innerText.replace(/\\s+/g,' '));return /640/.test(x[1])&&/En çok: .+, 640/.test(x[1])&&/3$/.test(x[2])})()"), await b.js("document.querySelector('dialog .sp-liste').innerText"));
  const files = "window.nearlan.yap('durum').then(r=>r.value.session.chat.filter(c=>/^nearlan-.*\\.png$/.test(c.file?.name??'')).length)", was = await a.js(files);
  await b.click('gecegonder');
  check('özetin resmi arkadaşın sohbetine düştü', await a.until(files + '.then(n=>n>' + was + ')', 'resim geldi', 30000).then(() => true, () => false), JSON.stringify((await a.state()).session.chat.slice(-2)).slice(0, 300));
  await b.click('gecekaydet');
  const dir = path.join(b.data, 'inen'), saved = async () => (await fs.readdir(dir)).filter((x) => /^nearlan-.*\.png$/.test(x));
  for (let i = 0; i < 40 && !(await saved()).length; i++) await sleep(250);
  check('özet resim olarak kaydedildi', (await saved()).length === 1 && (await fs.stat(path.join(dir, (await saved())[0]))).size > 5000);
  await b.click('pencere-kapat');
  await b.click('gecegizle');
  check('özet kapatılınca kalkıyor, arkadaşta hiç çıkmadı', await b.until("!document.querySelector('[data-k=gece]')", 'kart kalktı', 10000).then(() => true, () => false) && !(await a.js("Boolean(document.querySelector('[data-k=gece]'))")));
}
async function realMapScenario() {
  if (!process.argv.includes('--eula')) throw new Error('Gerçek sunucu için Minecraft kullanım koşullarını (EULA) kabul etmelisin: --eula');
  const want = arg('surum', null), P = (x) => `window.nearlan.yap('durum').then(r=>{const S=r.value,P=S.mc.panel;return P&&(${x})})`, pixel = "(()=>{const c=document.querySelector('.dh canvas');return c&&c.width>300&&c.getContext('2d').getImageData(c.width>>1,c.height>>1,1,1).data[3]===255})()";
  const log = async () => (await b.state()).localServer.log, cmd = (l) => b.js(`window.nearlan.yap('mcKomut', ${JSON.stringify(l)})`), me = "document.querySelector('.oyuncu[data-ben]')";
  const pick = (x, k, v) => x.js(`(()=>{const e=document.querySelector('[data-k="${k}"]');e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  let bot;
  const enter = async () => { if (bot?.open) return; const [host, port] = (await a.state()).session.connect.address.split(':'); bot = await joinGame(host, Number(port), 'Defne'); await b.until("document.querySelector('[data-k=spac]')", 'panel sekmesi', 20000); await b.until("window.nearlan.yap('spBak',{tab:'genel'}).then(r=>r.value.people.some(p=>p.name==='Defne'))", 'oyuncu panelde', 20000); };
  for (const x of apps) await x.click('hazir');
  await a.has('Sunucuyu kim açsın?', 'sıralama', 90000);
  await a.click('sec-' + (await b.state()).session.self);
  await b.until("document.querySelector('[data-k=mcsurum]')", 'sürüm listesi');
  if (want) await pick(b, 'mcsurum', want);
  await b.click('mchesap');
  await b.click('mceula');
  await b.until("document.querySelector('[data-k=mcac]')?.disabled===false", 'dünyaya bakıldı');
  check('hesap kutusu kapalı kaldı', (await b.js("document.querySelector('[data-k=mchesap]').checked")) === false);
  const t = Date.now();
  await b.click('mcac');
  await a.until("window.nearlan.yap('durum').then(r=>r.value.session.connect?.reachable===true)", 'resmî sunucuya ulaşma', 240000);
  check('resmî sunucu açıldı, arkadaş ulaşıyor', true, `${Math.round((Date.now() - t) / 1000)} sn, Minecraft ${(await b.state()).session.room.server.game?.name ?? ''} ${want ?? 'son sürüm'}`);
  await b.until(P("P.level&&['esya','zarar','gun'].every(k=>typeof P.rules[k]==='boolean')"), 'zorluk ve kurallar okundu', 20000);
  check('panel zorluğu ve üç kuralı gerçek sunucudan okudu', true, JSON.stringify((await b.state()).mc.panel));
  await enter();
  check('oyuncu odanın bağlantısından girdi', true, 'protokol ' + bot.protocol);
  await b.until(P("P.people[0]?.mode==='survival'"), 'oyun türü okundu', 15000);
  await a.click('harita');
  await a.until(me, 'kendi yeri haritada', 30000);
  await a.until(pixel, 'karo çizildi', 60000);
  await sleep(1500);
  await a.shot('gercek-harita');
  check('gerçek dünyanın haritası ve oyuncunun yeri arkadaşta', true, (await a.js("document.querySelector('.dhbas').innerText")).replace(/\n/g, ' '));
  await enter();
  await b.click('spac');
  await b.click('spt-ayarlar');
  for (const [k, v] of [['pn-zorluk-hard', "P.level==='hard'"], ['pn-esya', 'P.rules.esya===true'], ['pn-zarar', 'P.rules.zarar===false'], ['pn-gun', 'P.rules.gun===false'], ['pn-uyku', 'P.rules.uyku===true'], ['pn-pvp', 'P.rules.pvp===false'], ['pn-ates', 'P.rules.ates===false'], ['pn-hayalet', 'P.rules.hayalet===false'], ['pn-tur-creative', "P.mode==='creative'&&P.people.every(p=>p.mode==='creative')"]]) { await b.click(k); await b.until(P(v), k, 12000); }
  await b.click('spt-oyuncular');
  await b.click('spo-Defne');
  await b.until("document.querySelector('[data-k=pnt-Defne]:not(:disabled)')", 'oyuncu menüsü');
  await pick(b, 'pnt-Defne', 'adventure');
  await b.until(P("P.people[0].mode==='adventure'"), 'kişinin oyun türü', 12000);
  await b.click('pno-Defne');
  await b.until(P('P.people[0].op===true'), 'yetki verildi', 12000);
  check('zorluk, kurallar, oyun türü ve yetki gerçek sunucuda değişti', true);
  await enter();
  await b.click('spt-genel');
  for (const k of ['pn-saat-night', 'pn-hava-rain', 'pn-kaydet']) await b.click(k);
  await b.type('pnyaz', 'Merhaba');
  await b.click('pnyazg');
  await sleep(2500);
  await b.shot('gercek-panel');
  let L = await log();
  check('saat, hava, mesaj ve kayıt komutları kabul edildi', /Set (the time|\S+ to time)/i.test(L.join('\n')) && /weather to rain/i.test(L.join('\n')) && /\[Server\] Merhaba/.test(L.join('\n')) && /Saved the (game|world)/i.test(L.join('\n')) && !L.some((l) => /Unknown|Incorrect/.test(l)), L.filter((l) => /time|weather|Merhaba|Saved|Unknown|Incorrect/i.test(l)).slice(-8).join(' / '));
  await enter();
  for (const [dim, n, key] of [['the_nether', 1, 'Nether'], ['the_end', 2, 'End']]) {
    bot.leave(); // her boyuta taze girişle: yanıt vermeyen oyuncuyu sunucu 30 saniyede çıkarır
    await bot.closed;
    await sleep(1500);
    await enter();
    await sleep(1500);
    await cmd('gamemode creative Defne'); // yolda ölmesin
    await cmd(`execute in minecraft:${dim} run tp Defne ${n === 2 ? '0 90 0' : '8 60 8'}`);
    await a.until(`document.querySelector('.oyuncu[data-ben]')===null||[...document.querySelectorAll('.dhkisi,.dhsol li,.dhsol button')].some(e=>e.innerText.includes('${key}'))`, key + ' listede', 20000);
    await a.until(`(()=>{const e=[...document.querySelectorAll('button')].find(e=>e.innerText.trim()==='${key}');e?.click();return Boolean(e)})()`, key + ' sekmesi');
    const end = Date.now() + 100000; // boyutun parçaları oluşup kaydedilince karo gelir
    let ok = false;
    while (!ok && Date.now() < end) { await enter().catch(() => {}); ok = await a.js(`window.nearlan.yap('haritaBak',{}).then(r=>(r.value.map?.tiles??[]).some(t=>t[0]===${n}))`); if (!ok) await sleep(1500); }
    check(key + ' haritası çizildi', ok);
    await sleep(3000);
    await a.shot('gercek-' + dim);
  }
  await a.js("[...document.querySelectorAll('button')].find(e=>e.innerText.trim()==='Dünya')?.click()");
  await enter();
  bot.leave(); // boyut değişimini onaylamayan oyuncuya hasar işlemez; yeniden girince işler
  await bot.closed;
  await sleep(1500);
  await enter();
  await sleep(5000);
  await cmd('gamemode survival Defne');
  await cmd('kill Defne');
  await a.until("[...document.querySelectorAll('.dhsol li')].some(e=>e.innerText.includes('Burada öldün')&&e.innerText.includes('End'))", 'ölüm yeri', 30000).then(() => check('ölüm yeri doğru boyutta listede', true), (e) => check('ölüm yeri doğru boyutta listede', false, e.message.slice(0, 200)));
  await enter();
  await b.click('spt-oyuncular');
  await b.click('spo-Defne');
  await b.click('pna-Defne');
  await b.click('onay-evet');
  await b.until("!document.querySelector('[data-k=pna-Defne]')", 'oyuncu atıldı', 15000);
  await b.click('geri');
  await Promise.race([bot.closed, sleep(5000)]);
  check('oyuncu gerçekten atıldı', !bot.open);
  L = await log();
  const mine = L.filter((l) => /entity data|players online|currently set|LastDeathLocation|playerGameType/.test(l) && !l.startsWith('>'));
  check("Nearlan'ın soruları günlükte görünmüyor", !mine.length, mine.slice(0, 4).join(' / '));
  await b.click('dur');
  await b.click('onay-evet');
  await a.has('Sunucu kapalı', 'sunucu kapanınca son harita', 90000);
  await a.until(pixel, 'kapalıyken de harita duruyor');
  check('sunucu kapanınca panel kalktı, harita duruyor', !(await b.js("Boolean(document.querySelector('[data-k=spac]'))")));
  await a.click('geri');
  await a.click('ayril');
  await a.click('onay-kapat').catch(() => a.click('onay-evet'));
}

/** Oda sahibinin interneti gider, oda başkasında sürer; sahibi geri gelince odaya sıradan üye olarak döner, iki oda oluşmaz. */
async function freezeScenario() {
  const [, , c] = apps, up = (x) => x.until("window.nearlan.yap('durum').then(r=>r.value.session.connect?.reachable===true)", 'sunucuya ulaşma', 90000);
  await putWorld(b);
  for (const x of apps) await x.click('hazir');
  await a.has('Sunucuyu kim açsın?', 'sıralama', 90000);
  await a.click('sec-' + (await b.state()).session.self);
  await b.click('mceula');
  await b.until("document.querySelector('[data-k=mcac]')?.disabled===false", 'dünyaya bakıldı');
  await b.click('mcac');
  await up(a); await up(c);
  check('arkadaşın sunucusuna ulaşılıyor', true);
  suspend(a, true);
  try {
    const t = Date.now();
    await c.until("window.nearlan.yap('durum').then(r=>{const S=r.value.session;return S?.stage==='odada'&&S.room.members.some(m=>m.owner&&m.online&&m.name!=='Defne')})", 'oda devralındı', 150000);
    check('oda devralındı', true, `${Math.round((Date.now() - t) / 1000)} sn`);
    await b.until("window.nearlan.yap('durum').then(r=>r.value.session?.stage==='odada'&&r.value.localServer.status==='calisiyor')", 'sunucu açık', 60000);
    await up(c);
    check('sunucu açık kaldı, arkadaş oynamayı sürdürüyor', true);
  } finally { suspend(a, false); }
  const t = Date.now();
  await a.until("window.nearlan.yap('durum').then(r=>{const S=r.value.session;return S?.stage==='odada'&&!S.owner&&S.room.members.filter(m=>m.online).length===3})", 'eski sahip üye olarak döndü', 150000);
  check('eski oda sahibi üye olarak döndü', true, `${Math.round((Date.now() - t) / 1000)} sn`);
  await up(a);
  check('eski oda sahibi sunucuya yine ulaşıyor', true);
  const owners = await Promise.all(apps.map(async (x) => (await x.state()).session));
  check('tek oda, tek sahip', owners.filter((s) => s.owner).length === 1 && new Set(owners.map((s) => s.room.members.find((m) => m.owner)?.id)).size === 1);
  await b.click('dur');
  await b.click('onay-evet');
  await b.until("window.nearlan.yap('durum').then(r=>r.value.session.room.server.status==='kapali')", 'sunucu kapandı', 60000);
  for (const x of apps) { await x.click('ayril'); await x.click('onay-evet'); await x.until("document.querySelector('[data-k=odaac]')", 'ayrıldı', 60000); }
}

/** Herkes aynı anda her yere basar. Uygulama donmamalı, beklenmeyen hata vermemeli, sonunda düzgün çıkabilmeli. */
async function chaosScenario() {
  let seed = Number(arg('tohum', Date.now() % 1e6));
  log('   tohum', seed);
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  await putWorld(a); await putWorld(b);
  for (const x of apps) { const d = path.join(x.data, 'sunucular', 'minecraft'); await fs.mkdir(d, { recursive: true }); await fs.writeFile(path.join(d, 'yeni-level.dat'), level('world')); }
  // --sunuculu: sunucu açıkken başlar, sunucu ve oda düğmelerine daha çok basılır; kişi düşerse yeniden hazır olur.
  const heavy = process.argv.includes('--sunuculu');
  if (heavy) {
    for (const x of apps) await x.click('hazir');
    await a.has('Sunucuyu kim açsın?', 'sıralama', 90000);
    await a.click('sec-' + (await a.state()).session.self);
    for (const x of apps.slice(1)) { await x.click('mceula2'); await x.click('mcgonullu'); }
    await a.click('mceula');
    await a.until("document.querySelector('[data-k=mcac]')?.disabled===false", 'dünyaya bakıldı');
    await a.click('mcac');
    await a.until("window.nearlan.yap('durum').then(r=>r.value.session.room.server.status==='calisiyor')", 'sunucu açıldı', 60000);
  }
  const act = (r1, r2) => `(()=>{
    const w=(k)=>/^(kip-tam|paketkur|paketguncel|guncelleb|modklasorsec|launcher-baska)$/.test(k)?0:/^(ayril|onay-kapat|cikar-)/.test(k)?0.15:/^(dil|kip-)/.test(k)?0.3:/rapor$/.test(k)?4:/^(hazir|sec-|mceula|mceula2|mcgonullu|mcac|mcdevret|onay-evet|odaac)/.test(k)?4:${heavy}?(/^(dur|geri|modgeri|mc|dunya)/.test(k)?3:/^(ayarlar|sohbet|modlar|istatistik|arkadaslar|tema|ayar|tur-)/.test(k)?0.1:0.3):1;
    const l=[...document.querySelectorAll('[data-k]')].filter(e=>!e.disabled&&e.getClientRects().length&&w(e.dataset.k)>0);
    let s=l.reduce((n,e)=>n+w(e.dataset.k),0)*${r1},e=l[0];for(const x of l){s-=w(x.dataset.k);if(s<=0){e=x;break}}
    if(!e)return '-';
    if(e.tagName==='SELECT'){e.selectedIndex=Math.floor(${r2}*e.options.length);e.dispatchEvent(new Event('change',{bubbles:true}))}
    else if(e.tagName==='TEXTAREA'||(e.tagName==='INPUT'&&!/checkbox|radio|button/.test(e.type))){if(e.dataset.k==='kod')return 'kod';e.focus();e.value=['','a','<b>x</b>','Çok uzun '.repeat(40),'🎮🎮','25565','-1','sodium'][Math.floor(${r2}*8)];e.dispatchEvent(new Event('input',{bubbles:true}));if(${r2}>0.5)e.form?.requestSubmit?.()}
    else e.click();
    return e.dataset.k})()`;
  const ask = async (x) => Promise.race([x.state(), sleep(15000).then(() => { throw new Error(`${x.name} dondu; son tıklamalar: ${x.trail.slice(-15).join(' ')}`); })]);
  const count = new Map(), end = Date.now() + chaos * 1000;
  let reopened = false, servers = 0;
  for (const x of apps) x.trail = [];
  const drive = async (x) => {
    let i = 0;
    while (Date.now() < end) {
      if (x.away) { await sleep(300); continue; }
      const k = await x.js(act(rnd(), rnd())).catch((e) => { if (!x.away) throw e; return '-'; });
      x.trail.push(k); count.set(k, (count.get(k) ?? 0) + 1);
      await sleep(40 + rnd() * 260);
      if (++i % 12 || x.away) continue;
      const s = await ask(x).catch((e) => { if (!x.away) throw e; return null; });
      if (heavy && s?.session?.stage === 'odada') {
        const R = s.session.room, me = R.members.find((m) => m.id === s.session.self);
        if (me && !me.ready) await x.js("window.nearlan.yap('hazir',true)");
        if (s.session.owner && R.ranking?.length && !R.server.memberId) await x.js(`window.nearlan.yap('sunucuSec',${JSON.stringify(R.ranking[Math.floor(rnd() * R.ranking.length)].id)})`);
        if (R.server.memberId === s.session.self && s.localServer.status === 'kapali') await x.js("window.nearlan.yap('mcAc',{kind:'yeni',name:'Kaos',eula:true,online:true})");
      }
      if (s?.localServer.status === 'calisiyor') servers++;
      if (s && !s.session && !s.joining) {
        const host = (await Promise.all(apps.filter((y) => y !== x && !y.away).map((y) => ask(y).catch(() => null)))).find((y) => y?.session?.stage === 'odada');
        if (host) { await x.type('kod', host.session.code).catch(() => {}); await x.js("document.querySelector('[data-k=katil]')?.click()"); } else await x.js("document.querySelector('[data-k=odaac]')?.click()");
        await sleep(2500);
      }
    }
  };
  const crashOne = async () => {
    await sleep(chaos * 500);
    const x = apps.at(-1);
    x.away = true; x.proc.kill(); await x.exited; await sleep(1500);
    await x.open(true); x.away = false; reopened = true;
  };
  await Promise.all([...apps.map(drive), crashOne()]);
  log(`   ${[...count.values()].reduce((n, y) => n + y, 0)} tıklama, ${count.size} ayrı düğme, sunucu açıkken bakılan an: ${servers}`);
  log('   düğmeler', [...count].sort((p, q) => q[1] - p[1]).map(([k, n]) => `${k}:${n}`).join(' ').slice(0, 1500));
  check('ölen uygulama yeniden açıldı', reopened);
  // Ortalık durulunca takılı kalan iş olmamalı ve herkes çıkabilmeli.
  for (const x of apps) {
    await x.until("window.nearlan.yap('durum').then(r=>{const v=r.value;return !v.mods.busy&&!v.joining&&!v.handover.passing&&v.session?.stage!=='kapaniyor'&&!['hazirlaniyor','duruyor'].includes(v.localServer.status)})", 'takılı iş kalmadı', 45000).catch(async (e) => { const v = await x.state(); log('   takılan', JSON.stringify({ busy: v.mods.busy, joining: v.joining, ho: v.handover, stage: v.session?.stage, mc: { ...v.mc, versions: 0 }, ls: v.localServer.status, log: v.localServer.log.slice(-12) }), 'son tıklamalar:', x.trail.slice(-60).join(' ')); throw e; });
    await x.js("window.nearlan.yap('ayril',{close:true})");
    await x.until("window.nearlan.yap('durum').then(r=>!r.value.session&&['kapali','hata'].includes(r.value.localServer.status)&&!r.value.mc.active)", 'odadan çıktı, sunucu kapandı', 120000);
  }
  check('herkes düzgün çıktı, takılı iş kalmadı', true);
  for (const x of apps) {
    const seen = new Map();
    for (const l of (await fs.readFile(path.join(x.data, 'uygulama.log'), 'utf8').catch(() => '')).split('\n')) { const y = l.replace(/^\S+Z /, '').slice(0, 220); if (y) seen.set(y, (seen.get(y) ?? 0) + 1); }
    log(`   ${x.name} günlüğü:\n${[...seen].sort((p, q) => q[1] - p[1]).slice(0, 45).map(([l, n]) => `      ${n}x ${l}`).join('\n')}`);
    const bad = [...seen.keys()].filter((l) => /Cannot (read|set|destructure)|is not (a function|iterable|defined)|undefined|TypeError|ReferenceError|RangeError|Invalid (array|time)/.test(l));
    check(`${x.name}: günlükte kod hatası yok`, !bad.length, bad.join(' // '));
  }
}

/** Gerçek Minecraft: rastgele bir mod kurulur ve eşitlenir, iki oyuncu sanal ağdan girer, oynar; sunucu el değiştirir; sonunda bozuk bir mod oyunu çökertir. */
async function playScenario() {
  if (!process.argv.includes('--eula')) throw new Error('Gerçek sunucu için Minecraft kullanım koşullarını (EULA) kabul etmelisin: --eula');
  const shared = path.join(ROOT, '.deneme', 'e2e-oyun-ortak'), games = apps.map((x) => new Client({ dir: x.mc, name: x.name, shared, log })), [ga, gb] = games;
  await fs.mkdir(shared, { recursive: true });
  const jars = async (x) => (await fs.readdir(path.join(x.mc, 'mods')).catch(() => [])).filter((f) => f.endsWith('.jar')).sort();
  const lines = async (x) => (await x.state()).localServer.log;
  const run = async (x, cmd, re, what = cmd) => {
    const echo = (l) => l.filter((s) => s === `> ${cmd}`).length, n = echo(await lines(x));
    await x.js(`window.nearlan.yap('mcKomut', ${JSON.stringify(cmd)})`);
    // Yalnız bu komuttan sonra yazılan satıra bakılır; öncekinin yanıtı sanılmasın.
    for (let i = 0; i < 100; i++) { const l = await lines(x), r = echo(l) > n && l.slice(l.lastIndexOf(`> ${cmd}`) + 1).find((s) => re.test(s)); if (r) return r; await sleep(150); }
    throw new Error(`sunucu yanıt vermedi: ${what}\n${(await lines(x)).slice(-15).join('\n')}`);
  };
  const joined = async (x, name, times = 1) => { const g = games.find((y) => y.name === name); for (let i = 0; i < 350; i++) { if ((await lines(x)).filter((l) => l.includes(`${name} joined the game`)).length >= times) return; if (g.code !== undefined) break; await sleep(200); } if (shots && g.code === undefined) log('   görüntü', await g.capture(path.join(shots, `takildi-${name}.png`))); throw new Error(`${name} oyuna giremedi\n${games.find((g) => g.name === name).out.slice(-3500)}\n${(await lines(x)).slice(-15).join('\n')}`); };
  const pos = async (x, name) => (await run(x, `data get entity ${name} Pos`, new RegExp(`${name} has the following entity data`))).match(/-?[\d.]+(?=d)/g).map(Number);
  const up = (x) => x.until("window.nearlan.yap('durum').then(r=>r.value.session.connect?.reachable===true&&r.value.session.connect.address)", 'sunucuya ulaşma', 90000);
  const shot = async (g, n) => { if (!shots) return; const d = path.join(g.dir, 'screenshots'), old = await fs.readdir(d).catch(() => []); g.keys([['f2']]); await sleep(1500); const f = (await fs.readdir(d).catch(() => [])).find((y) => !old.includes(y)); if (f) { await fs.mkdir(shots, { recursive: true }); await fs.copyFile(path.join(d, f), path.join(shots, n + '.png')); } else log('   görüntü alınamadı', n); };

  try {
    // Rastgele mod: hem sunucuda hem oyuncuda gereken, içinde eşya olan bir Fabric modu.
    await a.click('modlar');
    await a.until("document.querySelectorAll('.modsonuc li, [data-k^=kart-], [data-k^=ufak-]').length > 5", 'mod listesi');
    const mc = (await a.state()).mods.mc, seed = arg('mod', null);
    const facets = JSON.stringify([['categories:fabric'], [`versions:${mc}`], ['client_side:required'], ['server_side:required'], ['project_type:mod']]);
    const found = seed ? [{ title: seed }] : (await (await fetch(`https://api.modrinth.com/v2/search?limit=60&facets=${encodeURIComponent(facets)}`)).json()).hits.filter((h) => !/library|api|lib$|^better(nether|end)$/i.test(h.title.replace(/\s/g, ''))).sort(() => Math.random() - 0.5);
    let item = null, mod = null;
    for (const h of found.slice(0, 5)) {
      await a.type('modara', h.title);
      await sleep(2500);
      const id = await a.until(`[...document.querySelectorAll('.modsonuc:not(.bekliyor) li, .izgara ul:not(.bekliyor) li')].find(l=>l.innerText.includes(${JSON.stringify(h.title)}))?.querySelector('[data-k^=ekle-]')?.dataset.k`, h.title, 15000).catch(() => null);
      if (!id) { log('   aramada çıkmadı:', h.title); continue; }
      await a.addMod(id);
      await a.until("window.nearlan.yap('durum').then(r=>!r.value.mods.busy&&r.value.mods.mods.some(m=>m.project==='" + id.slice(5) + "'))", h.title + ' kuruldu', 150000);
      await a.until("window.nearlan.yap('durum').then(r=>!r.value.mods.busy)", 'kurulum bitti', 150000);
      for (const f of await jars(a)) {
        const fh = await fs.open(path.join(a.mc, 'mods', f), 'r');
        try {
          const all = await readZipEntries(fh), en = all.find((e) => /^data\/(?!minecraft\/|c\/|fabric)[^/]+\/loot_tables?\/blocks\/[a-z0-9_]+\.json$/.test(e.name));
          if (en) { const p = en.name.split('/'); item = `${p[1]}:${p.at(-1).slice(0, -5)}`; }
        } finally { await fh.close(); }
        if (item) break;
      }
      mod = h.title;
      log('   rastgele mod:', h.title, item ?? '(blok yok, bir tane daha)');
      if (item) break;
    }
    check('rastgele mod kuruldu', Boolean(mod), `${mod} · ${(await jars(a)).join(', ')}`);
    await a.click('modpaylas');
    await b.has('Minecraft modlarını paylaştı', 'paylaşım haberi');
    await b.click('modhaber');
    await b.click('modonizle');
    await b.click('modesitle');
    await b.has('Odadaki herkesin modları aynı', 'eşitlendi', 150000);
    check('arkadaş aynı modları kurdu', (await jars(a)).join() === (await jars(b)).join());
    for (const x of apps) { await x.click('modgeri'); await x.click('hazir'); }
    const ready = ga.prepare().then(() => gb.prepare()); // oyun dosyaları ölçümle aynı anda kopyalanır
    await a.has('Sunucuyu kim açsın?', 'sıralama', 90000);
    await ready;
    await a.click('sec-' + (await a.state()).session.self);
    await b.click('mceula2'); await b.click('mcgonullu');
    await a.click('mceula');
    await a.click('mchesap');
    await a.type('mcad', 'Oyun');
    await a.until("document.querySelector('[data-k=mcac]')?.disabled===false", 'form hazır');
    await a.click('mcac');
    await a.until("window.nearlan.yap('durum').then(r=>r.value.session.room.server.status==='calisiyor')", 'gerçek sunucu açıldı', 300000);
    const at = await up(b);
    check('modlu gerçek sunucu açıldı, arkadaş ulaşıyor', true, at);

    // Arkadaş sanal ağdan girer ve oynar.
    await gb.start(at);
    await joined(a, 'Deniz');
    check('oyuncu gerçek oyunla sanal ağdan girdi', true);
    await sleep(4000);
    await run(a, 'gamemode creative Deniz', /game mode/i);
    await run(a, 'fill -5 150 -5 5 150 20 stone', /filled/i);
    await run(a, 'tp Deniz 0.5 151 0.5 0 0', /Teleported/i);
    await run(a, 'time set day', /time/i);
    await sleep(1500);
    const p0 = await pos(a, 'Deniz');
    log('   pencere', gb.keys([['w', 1500]]));
    const p1 = await pos(a, 'Deniz');
    check('oyuncu yürüdü', Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 2, `${p0.map((n) => n.toFixed(1))} -> ${p1.map((n) => n.toFixed(1))}`);
    gb.keys([['t', 40]]); await sleep(600);
    gb.keys([['yaz', 'merhaba nearlan'], ['enter']]);
    await sleep(800);
    check('sohbet yazdı', (await lines(a)).some((l) => l.includes('<Deniz> ') && l.includes('merhaba nearlan')), (await lines(a)).findLast((l) => l.includes('<Deniz>')) ?? '');
    const thing = item ?? 'minecraft:diamond_block';
    await run(a, `item replace entity Deniz weapon.mainhand with ${thing} 7`, /Replaced .*slot/i);
    await run(a, 'tp Deniz 0.5 151 0.5 0 60', /Teleported/i);
    await run(a, 'fill -5 151 -5 5 153 20 air', /filled|No blocks/i);
    await sleep(800);
    gb.keys([['h', 60]]); await sleep(800);
    const scan = `execute if blocks -5 151 -5 5 153 20 -5 171 -5 all`;
    const placed = await run(a, scan, /Test passed|Test failed/i);
    check(`${thing} elle yerleştirildi`, /failed/i.test(placed), placed.slice(-60));
    await shot(gb, '9a-oyunda');
    gb.keys([['g', 60]]); await sleep(800);
    check('blok elle kırıldı', /passed/i.test(await run(a, scan, /Test passed|Test failed/i)));
    await run(a, 'give Deniz diamond 5', /Gave 5/i);
    await run(a, `give Deniz ${thing} 3`, /Gave 3/i);
    const inv0 = await run(a, 'data get entity Deniz Inventory', /entity data/);
    check('eşyalar üstünde', inv0.includes(thing) && inv0.includes('diamond'), inv0.slice(-220));

    if (process.argv.includes('--ani')) {
      // Sunucuyu ve odayı tutan uygulama oyun sırasında birden ölür.
      const n0 = (await a.state()).session.room.mcs.anlik.no;
      await b.until(`window.nearlan.yap('durum').then(r=>{const S=r.value.session,R=S.room;return R.mcs.anlik.no>=${n0 + 2}&&R.members.find(m=>m.id===S.self).snapNo===R.mcs.anlik.no})`, 'son yedek arkadaşta', 120000);
      const was = await pos(a, 'Deniz'), t = Date.now(), code = (await b.state()).session.code;
      a.proc.kill();
      await a.exited;
      await b.until("window.nearlan.yap('durum').then(r=>r.value.session?.isHost!==undefined&&r.value.session.owner&&r.value.localServer.status==='calisiyor'&&r.value.session.room.server.status==='calisiyor')", 'oda ve sunucu devralındı', 240000);
      check('sunucuyu açan birden gidince oda ve gerçek sunucu arkadaşta sürdü', true, `${Math.round((Date.now() - t) / 1000)} sn`);
      check('oyuncunun oyunu kapanmadı', gb.code === undefined);
      await gb.stop();
      await gb.start(await up(b));
      await joined(b, 'Deniz');
      const inv = await run(b, 'data get entity Deniz Inventory', /entity data/), at2 = await pos(b, 'Deniz');
      check('ani kopmadan sonra eşyalar yerinde', inv.split('data: ')[1] === inv0.split('data: ')[1], inv.slice(-160));
      check('ani kopmadan sonra oyuncu yerinde', Math.hypot(at2[0] - was[0], at2[2] - was[2]) < 1, at2.join(' '));
      // Giden geri gelir: sunucu ikilenmemeli, kendi yarım dünyası odadakini ezmemeli.
      await a.open(true);
      await a.type('kod', code);
      await a.click('katil');
      await a.click('hazir');
      log('   geri gelen ulaşıyor', await up(a));
      const S = (await a.state()).session;
      check('geri gelen aynı sunucuya ulaşıyor, tek sunucu var', !S.owner && S.room.mcs?.hostId === (await b.state()).session.self && (await a.state()).localServer.status === 'kapali');
      check('geri gelen kendi adıyla döndü', S.room.members.find((m) => m.id === S.self).name === 'Defne');
      await ga.start(await up(a));
      await joined(b, 'Defne');
      check('geri gelen de oyuna girdi', /2 of/.test(await run(b, 'list', /players online/)));
      check('sunucuda hata yok', !(await lines(b)).some((l) => /\/(ERROR|FATAL)\]/.test(l)), (await lines(b)).filter((l) => /\/(ERROR|FATAL)\]/.test(l)).slice(0, 4).join(' / '));
      await Promise.all([ga.stop(), gb.stop()]);
      await b.click('dur');
      await b.click('onay-evet');
      await a.until("window.nearlan.yap('durum').then(r=>r.value.session.room.server.status==='kapali'&&r.value.session.room.world)", 'dünya odaya döndü', 90000);
      check('durdurunca dünya odaya döndü', true, JSON.stringify((await a.state()).session.room.world).slice(0, 200));
      for (const x of apps) log(`   ${x.name} günlüğü:`, (await fs.readFile(path.join(x.data, 'uygulama.log'), 'utf8').catch(() => '')).split('\n').slice(-14).join('\n      '));
      return;
    }

    // İki oyuncu aynı anda, sonra sunucu el değiştirir.
    await ga.start(await up(a));
    await joined(a, 'Defne');
    check('ikinci oyuncu da girdi, ikisi aynı dünyada', /2 of/.test(await run(a, 'list', /players online/)));
    await a.until("window.nearlan.yap('durum').then(r=>r.value.handover.can)", 'devredilebilir', 90000);
    const before = await pos(a, 'Deniz');
    await a.click('mcdevret');
    await b.until("window.nearlan.yap('durum').then(r=>r.value.localServer.status==='calisiyor'&&r.value.session.room.server.status==='calisiyor')", 'sunucu devralındı', 240000);
    const a2 = await up(a), b2 = await up(b);
    check('sunucu arkadaşa geçti', true, `${a2} / ${b2}`);
    check('oyundakiler oyun kapanmadan düştü', gb.code === undefined && ga.code === undefined);
    await Promise.all([ga.stop(), gb.stop()]);
    await gb.start(b2);
    await joined(b, 'Deniz');
    await ga.start(a2);
    await joined(b, 'Defne');
    const inv1 = await run(b, 'data get entity Deniz Inventory', /entity data/), now = await pos(b, 'Deniz');
    check('devirden sonra eşyaları yerinde', inv1.split('data: ')[1] === inv0.split('data: ')[1], inv1.slice(-160));
    check('devirden sonra bıraktığı yerde', Math.hypot(now[0] - before[0], now[2] - before[2]) < 1, now.join(' '));
    await sleep(3000);
    await shot(gb, '9b-devirden-sonra');
    check('sunucuda hata yok', !(await lines(b)).some((l) => /\/(ERROR|FATAL)\]/.test(l)), (await lines(b)).filter((l) => /\/(ERROR|FATAL)\]/.test(l)).slice(0, 4).join(' / '));
    await Promise.all([ga.stop(), gb.stop()]);
    await b.click('dur');
    await b.click('onay-evet');
    await a.until("window.nearlan.yap('durum').then(r=>r.value.session.room.server.status==='kapali'&&r.value.session.room.world)", 'dünya odaya döndü', 90000);
    check('durdurunca dünya odaya döndü', true, (await a.state()).session.room.world.name);

    // Oyunu gerçekten çökerten bir mod: Nearlan bulur, kapatır, oyun yeniden açılır.
    await fs.writeFile(path.join(b.mc, 'mods', 'bozuk-mod.jar'), makeZip([['fabric.mod.json', JSON.stringify({ schemaVersion: 1, id: 'bozukmod', version: '1.0.0', name: 'Bozuk Mod', environment: '*', entrypoints: { main: ['com.bozuk.Yok'] } })]]));
    await gb.start();
    log('   çıkış kodu', await Promise.race([gb.exited, sleep(90000).then(() => 'kapanmadı')]));
    await gb.stop();
    await b.until("window.nearlan.yap('durum').then(r=>r.value.crash.last?.suspects?.[0]?.file==='bozuk-mod.jar')&&document.querySelector('[data-k=cokmekapat]')", 'çökmenin nedeni bulundu', 40000);
    check('gerçek çökmede suçlu mod bulundu', true, (await b.state()).crash.last.kind);
    await b.shot('9c-cokme');
    await b.click('cokmekapat');
    await b.until("window.nearlan.yap('durum').then(r=>r.value.crash.last?.suspects?.[0]?.off)", 'mod kapatıldı');
    await gb.start();
    await gb.until(/Sound engine started|OpenAL initialized|Created: \d+x\d+/, 'ana menü');
    await sleep(3000);
    check('mod kapatılınca oyun açıldı', gb.code === undefined);
  } finally { await Promise.all(games.map((g) => g.stop())); await fs.rm(shared, { recursive: true, force: true, maxRetries: 5 }).catch(() => {}); }
  for (const x of apps) { await x.click('ayril'); await x.click('onay-evet'); await x.until("document.querySelector('[data-k=odaac]')", 'ayrıldı', 60000); }
}

/** v0.7: çökme doktoru, tek tık sunucu, isteyerek devir, oda sahibinin birden gitmesi. Gerçek iroh ve EasyTier, sahte Minecraft sunucusu. */
async function serverScenario() {
  const [, , c] = apps, up = (x) => x.until("window.nearlan.yap('durum').then(r=>r.value.session.connect?.reachable===true)", 'sunucuya ulaşma', 90000);
  await putWorld(a);

  // Çökme doktoru: rapor çıkınca kart görünür.
  await fs.mkdir(path.join(b.mc, 'crash-reports'), { recursive: true });
  await fs.writeFile(path.join(b.mc, 'crash-reports', 'crash-2026-12-24_10.00.00-client.txt'), '---- Minecraft Crash Report ----\nDescription: x\n\njava.lang.OutOfMemoryError: Java heap space\n\tat net.minecraft.client.Main.main(Main.java:1)\n');
  await b.until("window.nearlan.yap('durum').then(r=>r.value.crash.last?.kind==='bellek')&&document.querySelector('.cokme')", 'çökme kartı', 30000);
  check('çökme raporu okundu, kart göründü', true);
  await b.shot('7a-cokme');

  for (const x of [b, c]) { await x.click('hazir'); }
  await a.click('hazir');
  await a.has('Sunucuyu kim açsın?', 'sıralama', 90000);
  await a.click('sec-' + (await a.state()).session.self);
  for (const x of [b, c]) { await x.click('mceula2'); await x.click('mcgonullu'); }
  await a.until("window.nearlan.yap('durum').then(r=>r.value.session.room.members.filter(m=>m.standby).length===2)", 'gönüllüler');
  check('koşullar kabul edilmeden sunucu açılamıyor', await a.until("document.querySelector('[data-k=mcac]')", 'sunucu formu') && await a.js("document.querySelector('[data-k=mcac]').disabled"));
  check('var olan dünya kendiliğinden seçili', (await a.js("document.querySelector('[data-k=mcdevam]').innerText")).includes('Köy'));
  await a.shot('7b-sunucu-formu');
  await c.shot('7c-bekleyen');
  await a.click('mceula');
  await a.until("!document.querySelector('[data-k=mcac]').disabled", 'dünyaya bakıldı');
  await a.click('mcac');
  await a.until("window.nearlan.yap('durum').then(r=>r.value.session.room.server.status==='calisiyor')", 'sunucu açıldı', 60000);
  await up(b); await up(c);
  check('tek tık sunucu açıldı, iki arkadaş ulaşıyor', true, (await b.state()).session.connect.address);
  await a.click('spac');
  await a.click('spt-gunluk');
  await a.until("document.querySelector('[data-k=mckomut]')", 'komut yeri');
  await a.type('mckomut', '/oyna');
  await a.click('mckomutg');
  await a.has('oynandi 1', 'komut günlükte');
  await a.click('geri');
  await a.until("window.nearlan.yap('durum').then(r=>{const R=r.value.session.room,n=R.mcs?.anlik.no;return n>=1&&R.members.filter(m=>m.snapNo===n).length===2})", 'yedekler iki kişide', 90000);
  check('oyun sürerken yedek iki kişiye gitti', true);
  await a.has('Devralmaya hazır', 'hazır olanlar yazıyor');
  await a.shot('7d-calisiyor');
  await a.shot('7e-calisiyor-dar', [804, 560]);
  await b.shot('7f-gonullu');
  await a.click('ayril');
  await a.shot('7g-ayrilma');
  await a.click('onay-hayir');

  // Sunucu geride kalınca açan kişi ne yapacağını, arkadaşları nedenini görür. Devir de oradan yapılır.
  check('zorlanma yokken uyarı yok', !(await a.js("!!document.querySelector('[data-k=zorlanma]')")) && !(await b.js("!!document.querySelector('[data-k=zorlanma]')")));
  await a.js("window.nearlan.yap('mcKomut','yavas')");
  await a.has('Sunucu oyuna yetişemiyor', 'açan kişiye uyarı', 20000);
  await b.has(`${a.name} kişisinin bilgisayarı zorlanıyor`, 'arkadaşa uyarı', 20000);
  check('sunucu geride kalınca iki tarafa da uyarı çıktı', !(await b.js("!!document.querySelector('[data-k=zordevret]')")), await b.js("document.querySelector('[data-k=zorlanma]').textContent"));
  await a.js("document.querySelector('[data-k=zorlanma]').scrollIntoView({block:'center'})");
  await a.shot('7h-zorlanma');
  await a.shot('7i-zorlanma-dar', [804, 560]);
  await b.shot('7j-zorlanma-arkadas');

  // İsteyerek devir: sunucu sıradakine geçer.
  await a.click('zordevret');
  const hostOf = async (x) => { const R = (await x.state()).session.room; return R.server.status === 'calisiyor' && R.mcs?.active ? R.members.find((m) => m.id === R.server.memberId)?.name : null; };
  const running = async (x, not) => { for (let i = 0; i < 700; i++) { const n = await hostOf(x).catch(() => null); if (n && n !== not) return n; await sleep(200); } throw new Error(`sunucu devralınmadı\n${await x.text()}`); };
  const first = await running(a, a.name);
  await up(a);
  check('sunucu isteyerek devredildi', true, `${a.name} -> ${first}`);
  await b.until("!document.querySelector('[data-k=zorlanma]')", 'devirden sonra uyarı kalktı', 20000);
  const h1 = apps.find((x) => x.name === first), other = apps.find((x) => x !== a && x !== h1);
  await h1.js("window.nearlan.yap('mcKomut','oyna')");
  await h1.until("window.nearlan.yap('durum').then(r=>r.value.localServer.log.some(l=>l.includes('oynandi 2')))", 'dünya kaldığı yerden');
  check('dünya kaldığı yerden sürdü', true);

  // Oda sahibi birden gider: oda başkasına geçer, sunucu açık kalır.
  a.proc.kill();
  await a.exited;
  const t = Date.now();
  await h1.until("window.nearlan.yap('durum').then(r=>r.value.session?.stage==='odada'&&r.value.session.room.members.filter(m=>m.online).length===2&&r.value.session.room.members.some(m=>m.owner&&m.online))", 'oda devralındı', 150000);
  await other.until("window.nearlan.yap('durum').then(r=>r.value.session?.stage==='odada')", 'diğeri de odada', 60000);
  check('oda sahibi birden gidince oda sürdü', (await h1.state()).session.owner !== (await other.state()).session.owner, `${Math.round((Date.now() - t) / 1000)} sn`);
  await other.until("window.nearlan.yap('durum').then(r=>r.value.session.room.server.status==='calisiyor')", 'sunucu hâlâ açık', 30000);
  await up(other);
  check('sunucu bu sırada kapanmadı', (await h1.state()).localServer.status === 'calisiyor');
  // Sunucuyu durdurunca dünya odaya döner.
  await h1.until("window.nearlan.yap('durum').then(r=>r.value.session.isHost)", 'durum');
  await h1.click('dur');
  await h1.click('onay-evet');
  await other.until("window.nearlan.yap('durum').then(r=>r.value.session.room.world?.no===2&&r.value.session.room.server.status==='kapali')", 'dünya odaya döndü', 60000);
  check('kapanınca dünyanın son hâli odaya geldi', true);
  for (const x of [h1, other]) { await x.click('ayril'); await x.click('onay-evet'); await x.until("document.querySelector('[data-k=odaac]')", 'ayrıldı', 60000); }
}

/** Tam moddaki bilgisayarın diğer servislerine sanal ağdan ulaşmayı dener. */
async function securityCheck(target) {
  const cliExe = path.join(ROOT, 'vendor', 'easytier', 'easytier-cli.exe');
  const rpcOf = (like) => ps(`(Get-CimInstance Win32_Process -Filter "Name='easytier-core.exe'" | Where-Object { $_.ExecutablePath -like '${like}' } | Select-Object -First 1).CommandLine`).match(/--rpc-portal 127\.0\.0\.1:(\d+)/)?.[1];
  const ip = target?.session.room.members.find((m) => m.id === target.session.self).ip;
  const rpc = target && rpcOf('*vendor\\easytier*');
  const cli = (port, ...a) => execFileSync(cliExe, ['-p', `127.0.0.1:${port}`, ...a], { encoding: 'utf8' });
  let hit = 0;
  // Bütün kartlarda dinleyen, bağlanana hemen selam veren örnek servis: engel yoksa kesin görünür.
  const decoy = net.createServer((s) => { hit++; s.on('error', () => {}); s.end('sizinti'); });
  await new Promise((r) => decoy.listen(0, '0.0.0.0', r));
  const talk = (port, send) => new Promise((res) => {
    const s = net.connect(port, '127.0.0.1');
    let n = 0;
    s.on('connect', () => send && s.write(send));
    s.on('data', (d) => { n += d.length; s.destroy(); });
    s.on('error', () => {});
    s.on('close', () => res(n > 0));
    setTimeout(() => s.destroy(), 3000);
  });
  let local = 42100;
  const reach = async (port, send) => {
    const l = local++;
    cli(rpc, 'port-forward', 'add', 'tcp', `127.0.0.1:${l}`, `${ip}:${port}`);
    await sleep(200);
    const got = await talk(l, send);
    cli(rpc, 'port-forward', 'remove', 'tcp', `127.0.0.1:${l}`, `${ip}:${port}`);
    return got;
  };
  // SMB2 ve RPC el sıkışmaları: servis ulaşılabilirse yanıt gelir.
  const body = Buffer.alloc(102);
  body.write('\xfeSMB', 0, 'latin1'); body.writeUInt16LE(64, 4); body.writeUInt16LE(1, 14);
  body.writeUInt16LE(36, 64); body.writeUInt16LE(1, 66); body.writeUInt16LE(1, 68); body.fill(7, 76, 92); body.writeUInt16LE(0x0202, 100);
  const smb = Buffer.concat([Buffer.from([0, 0, 0, 102]), body]);
  const rpcBind = Buffer.from('05000b03100000004800000001000000b810b8100000000001000000000001000883afe11f5dc91191a408002b14a0fa03000000045d888aeb1cc9119fe808002b10486002000000', 'hex');
  const http = 'GET / HTTP/1.0\r\n\r\n';
  const { port: decoyPort } = decoy.address();
  const targets = { 'dosya paylaşımı (445)': [445, smb], 'RPC (135)': [135, rpcBind], 'uzak masaüstü (3389)': [3389, http], 'örnek servis': [decoyPort, http] };
  // Karşılaştırma: aynı istek bu bilgisayarın içinden yanıt alıyor mu? Almıyorsa servis zaten çalışmıyor.
  for (const [n, [p, d]] of Object.entries(targets)) log('   yerelden', n, (await talk(p, d)) ? 'yanıt veriyor' : 'çalışmıyor');
  hit = 0;
  if (!target) { decoy.close(); return; }
  check('denetim yöntemi: oyun portuna ulaşılıyor', await reach(27100, http));
  for (const [n, [p, d]] of Object.entries(targets)) check(`kapalı: ${n}`, !(await reach(p, d)));
  // İkinci kat: EasyTier'in filtresi devre dışıyken yalnız Windows kuralları.
  // Yönetici sürecinin yolu ve komut satırı normal izinle okunamaz; yönetim portu dinlediği adresten bulunur.
  const rpcFull = ps("$v = (Get-Process easytier-core | Where-Object { -not $_.Path -or $_.Path -like '*ProgramData\\Nearlan*' }).Id; (Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 | Where-Object { $v -contains $_.OwningProcess } | Select-Object -First 1).LocalPort");
  if (rpcFull) {
    cli(rpcFull, 'acl', 'set', '[acl.acl_v1]\n[[acl.acl_v1.chains]]\nname = "x"\nchain_type = 1\nenabled = true\ndefault_action = 1\n');
    check('filtre kapalıyken oyun portu hâlâ açık', await reach(27100, http));
    for (const [n, [p, d]] of Object.entries(targets)) check(`yalnız Windows kurallarıyla kapalı: ${n}`, !(await reach(p, d)));
  } else check('yardımcının ağ süreci bulundu', false);
  check('örnek servise hiç bağlantı gelmedi', hit === 0, String(hit));
  decoy.close();
}
const RULES = "Get-NetFirewallRule | ForEach-Object { $_.Name + '|' + $_.DisplayName + '|' + $_.Enabled + '|' + $_.Action }";
const rulesBefore = modes.includes('tam') ? new Set(ps(RULES).split(/\r?\n/)) : null;

if (process.argv.includes('--yalniz-yerel')) { await securityCheck(null); process.exit(0); }
// Kullanıcının o sırada açık olan kendi odası sayılmasın diye baştaki duruma bakılır.
const leftovers = () => [ps("(Get-NetAdapter -IncludeHidden | Where-Object Name -like 'Nearlan*' | Measure-Object).Count"), ps("(Get-NetFirewallRule | Where-Object { $_.Group -eq 'Nearlan (gecici)' -or $_.DisplayName -like 'EasyTier Nearlan*' } | Measure-Object).Count")];
const before = leftovers();
const apps = modes.map((m, i) => new App(names[i], m, i));
const [a, b] = apps;
try {
  senaryo: {
  await Promise.all(apps.map((x) => x.open()));
  log('pencereler açık');
  await a.shot('1-karsilama');
  await a.shot('1b-karsilama-dar', [804, 560]);
  for (const x of apps.filter((y) => y.store)) {
    const s = await x.state();
    check('Store sürümü tanındı, bağlantı basit', s.app.store === true && s.settings.mode === 'basit' && s.update === null);
    check('bağlantı türü ve yönetici izni sorulmuyor', (await x.js("document.querySelectorAll('[data-k^=kip-]').length + (/yönetici/i.test(document.body.innerText) ? 1 : 0)")) === 0);
    check('ağ dosyaları indi', !(await x.js("window.nearlan.yap('motorDene').then(r=>r.error??null)")));
    const got = (await fs.readdir(path.join(x.data, 'ag'))).sort().join(' ');
    check('sürücü dosyası alınmadı', got === 'Packet.dll easytier-cli.exe easytier-core.exe', got);
  }
  for (const x of apps) { await x.type('ad', x.name); await x.js(`document.querySelector('[data-k=kip-${x.mode}]')?.click()`); }
  await a.click('odaac');
  const code = await a.until("document.querySelector('[data-k=kopya]')?.textContent", 'oda kodu');
  check('oda açıldı', /^([0-9A-Z]{4}-){3}[0-9A-Z]{4}$/.test(code));
  if (a.mode === 'tam') log('>>> Yönetici izni penceresi açıldıysa EVET denmeli <<<');
  await a.until("window.nearlan.yap('durum').then(r=>1)", 'ipc');
  for (let i = 0; i < 400 && (await a.state()).session.net !== 'hazir'; i++) {
    if ((await a.state()).session.net === 'hata') throw new Error('sahip ağı: ' + a.out.slice(-1200));
    await sleep(300);
  }
  check('oda sahibinin ağı hazır', (await a.state()).session.net === 'hazir', (await a.state()).session.mode);

  await b.type('kod', 'AAAA-AAAA-AAAA-AAAA');
  await b.click('katil');
  await b.has('Bu kod geçerli değil');
  check('yanlış kod anlaşılır hata verdi', true);
  // Giriş izni: önce geri çevrilir, sonra kabul edilir.
  await a.js('window.elle=true');
  for (const answer of ['hayir', 'evet']) {
    await b.type('kod', code.toLowerCase());
    await b.click('katil');
    await b.has('Giriş izni istendi', 'izin bekleme ekranı');
    await a.has('odaya girmek istiyor', 'izin isteği');
    check('izin gelmeden odaya girmedi', !(await b.state()).session && (await a.state()).session.room.members.length === 1);
    if (answer === 'evet') { await a.shot('0a-izin-istegi'); await b.shot('0b-izin-bekleme'); }
    await a.click('giris-' + answer);
    if (answer === 'hayir') await b.has('Giriş isteğin kabul edilmedi.', 'ret haberi');
  }
  await b.has('Hazır mısın?', 'izinle giriş');
  await a.js('window.elle=false');
  for (const x of apps.slice(2)) { await x.type('kod', code.toLowerCase()); await x.click('katil'); }
  for (const x of apps.slice(1)) await x.has('Hazır mısın?', 'odaya giriş');
  check('kodla katıldı', (await a.state()).session.room.members.length === apps.length);
  // Dil: odadayken değişir, saklanır, diğerini etkilemez; odadan gelen yazı da çevrilir.
  const pick = async (c) => {
    if (railed) await b.click('ayarlar');
    await b.until(`(()=>{const e=document.querySelector('[data-k=dil]');if(!e)return false;e.value='${c}';e.dispatchEvent(new Event('change'));return true})()`, 'dil seçimi');
    if (railed) await b.click('evgit');
  };
  await pick('ja');
  await b.until("document.documentElement.lang==='ja-JP'&&document.querySelector('[data-k=ayril]').textContent.includes('部屋を出る')", 'Japonca ekran');
  check('dil saklandı, diğer üyeninki değişmedi', JSON.parse(await fs.readFile(path.join(b.data, 'ayarlar.json'), 'utf8')).lang === 'ja' && (await a.js("document.querySelector('[data-k=ayril]').textContent")).includes('Odadan ayrıl'));
  check('odadan gelen yazı çevrildi', await b.js("document.body.innerText.includes('さんが参加しました')"));
  await pick('tr');
  await b.until("document.documentElement.lang==='tr-TR'", 'Türkçe ekran');
  if (onlyMods) { await modScenario(); break senaryo; }
  if (together) { await togetherScenario(); break senaryo; }
  if (fresh) { await freshScenario(code); break senaryo; }
  if (play) { await playScenario(); break senaryo; }
  if (chaos) { await chaosScenario(); break senaryo; }
  if (freeze) { await freezeScenario(); break senaryo; }
  if (realMap) { await realMapScenario(); break senaryo; }
  if (mapping) { await mapScenario(); break senaryo; }
  if (mcServer) { await serverScenario(); break senaryo; }
  for (const x of apps.slice(1)) await x.click('hazir');
  await a.click('hazir');
  await a.has('Bağlantılar ölçülüyor', 'ölçüm başladı', modes.includes('tam') ? 150000 : 45000);
  for (const x of apps) if (x.mode === 'tam') { const s = (await x.state()).session; if (s.mode !== 'tam') throw new Error('yönetici izni verilmedi, basit moda geçildi'); check('sanal kart kuruldu', true); }
  await sleep(1500);
  await a.shot('2-olcum');
  for (const x of apps) await x.has('Sunucuyu kim açsın?', 'sıralama', 60000);
  const st = await b.state();
  check('sıralama herkeste', st.session.room.ranking?.length === apps.length);
  for (const r of st.session.room.ranking ?? []) log(`   ${r.place}. ${r.name} puan ${r.score} | ${r.ms} ms ±${r.jitter} kayıp %${r.loss} | yük ${r.upload} ind ${r.download} | ${r.reason}`);
  await a.shot('3-siralama');

  await a.click('sec-' + st.session.self);
  await b.has('Sunucuyu sen açacaksın', 'seçim');
  await b.click('yol-oyun');
  await a.has('Sunucunun açılması bekleniyor', 'sıradaki iş görünür');
  if (!process.argv.some((x) => x.startsWith('--cokme'))) await ownServer();

  await a.click('oyun-test-sunucusu');
  await b.has('Sunucuyu aç', 'tarif seçildi');
  await b.shot('4-sunucu-ac');
  await b.click('sac');
  await b.has('Test sunucusu açık', 'sunucu açıldı');
  await a.has('Bu bilgisayardan sunucuya ulaşılıyor', 'oda sahibi ulaşıyor');
  await a.shot('5-baglan');
  const sa = await a.state(), sb = await b.state();
  await a.click('teshis');
  await a.until("document.querySelector('.sonuc.tamam')", 'denetim: her şey yolunda', 40000);
  check('denetim: çalışan odada sorun bulmadı', true);
  const reports = await Promise.all(apps.map((x) => x.js("window.nearlan.yap('rapor').then(r=>r.value)")));
  check('sorun raporu: odanın durumu yazıyor', /\d people, owner.*network connected, server open/.test(reports[0]) && /guest, hosting/.test(reports[apps.indexOf(b)]), reports[0]);
  check('sorun raporu: ad, kod ve adres yok', reports.every((x) => !names.some((n) => x.includes(n)) && !x.includes(sa.session.code) && !/\b10\.\d+\.\d+\.\d+\b/.test(x)), reports.join('\n----\n'));
  await a.until("window.nearlan.yap('durum').then(r=>r.value.stats.people.length===" + apps.length + "&&r.value.stats.people.every(p=>p.ms>0))", 'istatistik', 40000);
  check('istatistik: birlikte süre ve sunucuyu açan', (await a.state()).stats.people.find((p) => p.name === b.name).opened >= 1, JSON.stringify((await a.state()).stats.people.map((p) => [p.name, p.ms, p.opened, p.ping])));
  const html = await fetch(sa.session.connect.address, { signal: AbortSignal.timeout(8000) }).then((r) => r.text());
  check('sanal ağ üzerinden sunucuya bağlandı', html.includes('Bağlandın'), sa.session.connect.address);
  await b.js("document.querySelector('[data-k=gunluk]').click()");
  await b.has('Oyuncu bağlandı', 'günlükte bağlantı');
  await b.js("document.querySelector('[data-k=yedekler]').click()");
  await b.click('yal');
  await b.has('elle alındı', 'elle yedek');
  await b.js('scrollTo(0, 1e6)');
  await b.shot('6-gunluk-yedek');
  if (modes.includes('tam')) {
    log('   kural:', ps("Get-NetFirewallRule -Group 'Nearlan (gecici)' | ForEach-Object { \"$($_.DisplayName): $($_.Action)\" }").replace(/\r?\n/g, ' | '));
    log('   kart:', ps("Get-NetIPAddress -InterfaceAlias Nearlan-* -AddressFamily IPv4 | ForEach-Object { \"$($_.InterfaceAlias) $($_.IPAddress)\" }"));
  }
  if (sb.session.mode === 'tam') await securityCheck(sb);
  if (process.argv.includes('--cokme-sunucu')) {
    b.proc.kill(); // sunucuyu açan uygulama bir anda ölür; yardımcı kendi başına temizlemeli
    await b.exited;
    await a.has('Bağlantı koptu', 'sunucuyu açan koptu', 60000);
    check('sunucuyu açan çökünce oda sahibi bunu görüyor', true);
    await a.shot('8-sunucu-koptu');
  } else if (process.argv.includes('--cokme')) {
    a.proc.kill(); // oda sahibi uygulaması bir anda ölür
    await a.exited;
    await b.has('bağlantı koptu', 'kopma göründü', 60000);
    check('oda sahibi çökünce sunucu çalışmayı sürdürüyor', (await b.state()).localServer.status === 'calisiyor');
    await b.shot('7-koptu');
  } else {
    await a.click('dur');
    await a.click('onay-evet');
    await b.until("window.nearlan.yap('durum').then(r=>r.value.localServer.status==='kapali')", 'sunucu durdu');
    check('sunucu uzaktan durduruldu', (await b.state()).localServer.status === 'kapali');
    check('kapanış yedeği', (await fs.readdir(path.join(b.data, 'yedekler/test-sunucusu'))).some((n) => n.includes('_kapanis')));
    await a.click('ayril');
    await a.click('onay-kapat');
    await a.until("document.querySelector('[data-k=odaac]')", 'oda kapandı');
    for (const x of apps.slice(1)) await x.has('Oda sahibi odayı kapattı', 'haber');
    check('oda herkeste kapandı', true);
  }
  }
  for (const x of apps) check(`${x.name}: arayüz hatası yok`, x.errors.length === 0, x.errors.join('\n'));
} catch (e) { failed++; log('HATA', e.message); for (const x of apps) log(x.name, 'gunluk:', await fs.readFile(path.join(x.data ?? '', 'uygulama.log'), 'utf8').catch(() => 'yok')); } finally {
  for (const x of apps) x.proc?.kill();
  await Promise.all(apps.map((x) => x.exited));
  await sleep(modes.includes('tam') ? 12000 : 1500);
  if (rulesBefore) {
    const after = new Set(ps(RULES).split(/\r?\n/));
    const added = [...after].filter((r) => !rulesBefore.has(r)), gone = [...rulesBefore].filter((r) => !after.has(r));
    check('Windows kuralları başlangıçtakiyle aynı', !added.length && !gone.length, `eklenen: ${added.join(' ; ') || 'yok'} / eksilen: ${gone.join(' ; ') || 'yok'}`);
    check('yönetici klasörü silindi', !(await fs.stat(path.join(process.env.ProgramData, 'Nearlan')).catch(() => null)));
  }
  const base = apps.map((x) => x.data).filter(Boolean);
  const left = ps(`(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.Name -ne 'powershell.exe' -and (${base.map((d) => `$_.ExecutablePath.StartsWith('${d}')`).join(' -or ') || '$false'} -or $_.ExecutablePath -like '*ProgramData\\Nearlan*' -or ($_.ExecutablePath -like '*vendor\\easytier*' -and (${apps.map((x) => `$_.CommandLine -like '*e2e-${x.port}*'`).join(' -or ')})) -or $_.CommandLine -like '*test-server.cjs*'${mcServer ? " -or ($_.Name -eq 'electron.exe' -and $_.CommandLine -like '*fake-mc.cjs*')" : ''}) } | Measure-Object).Count`);
  check('süreç kalmadı', left === '0', left);
  check('kart kalmadı', leftovers()[0] === before[0]);
  check('güvenlik duvarı kuralı kalmadı', leftovers()[1] === before[1]);
  const secrets = async () => (await Promise.all(base.map((d) => fs.readdir(path.join(d, 'gecici')).catch(() => [])))).flat().length;
  if ((mcServer || process.argv.includes('--ani') || process.argv.some((x) => x.startsWith('--cokme'))) && await secrets()) {
    const env = { ...process.env, NEARLAN_AG: path.join(ROOT, 'vendor', 'easytier') };
    const again = base.map((d) => spawn(exe, exe.endsWith('electron.exe') ? [ROOT] : [], { env: { ...env, NEARLAN_VERI: d }, stdio: 'ignore' }));
    await sleep(3000);
    for (const c of again) c.kill();
    await sleep(700);
    check('çökmeden kalan parola dosyası yeniden açılınca silindi', (await secrets()) === 0);
  } else check('parola dosyası kalmadı', (await secrets()) === 0);
  for (const d of base) { const l = await fs.readFile(path.join(d, 'uygulama.log'), 'utf8').catch(() => ''); check('uygulamada beklenmeyen hata yok', !l.includes('beklenmeyen hata'), l.split('\n').filter((y) => y.includes('beklenmeyen hata'))[0] ?? ''); }
    for (const d of base) await fs.rm(d, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  log(failed ? `${failed} sorun` : 'hepsi geçti');
  process.exit(failed ? 1 : 0);
}
