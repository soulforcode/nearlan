// Uçtan uca deneme: gerçek uygulamanın ayrı örneklerini açar ve arayüz düğmelerine basar.
// Kullanım: node tools/end-to-end.mjs [--exe=paket\Nearlan.exe] [--kipler=basit,basit] [--resim=klasor] [--modlar[=forge|neoforge]: yalnız mod eşitleme] [--birlikte: yalnız sohbet, dosya, arkadaş, davet, dünya devri] [--yeni: yalnız davet linki, denetim, tema, yedek, mod paketi, shader] [--gizli: pencereler görünmez] [--taban=9410: aynı anda ikinci deneme için başka port]
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { gzipSync } from 'node:zlib';

const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const ROOT = path.resolve(import.meta.dirname, '..');
const exe = path.resolve(ROOT, arg('exe', 'node_modules/electron/dist/electron.exe'));
const modes = arg('kipler', 'basit,basit').split(',');
const shots = arg('resim', null);
const onlyMods = process.argv.some((x) => x.startsWith('--modlar')), modType = process.argv.find((x) => x.startsWith('--modlar='))?.slice(9) ?? 'fabric', together = process.argv.includes('--birlikte'), fresh = process.argv.includes('--yeni'), hidden = onlyMods || together || fresh || process.argv.includes('--gizli');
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
    check('kendi sunucuya sanal ağdan bağlandı', (await read(host, port)) === 'benim dunyam', `${host}:${port}`);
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
  constructor(name, mode, i) { Object.assign(this, { name, mode, port: Number(arg('taban', 9410)) + i, out: '' }); }
  async open() {
    this.data = path.join(ROOT, '.deneme', 'e2e-' + this.port);
    await fs.rm(this.data, { recursive: true, force: true });
    await fs.mkdir(this.data, { recursive: true });
    // Hep aynı kopya: her yeni yol için Windows yeniden izin sorar ve kalıcı kural bırakır.
    const args = [...(exe.endsWith('electron.exe') ? [ROOT] : []), `--remote-debugging-port=${this.port}`];
    const env = { ...process.env, NEARLAN_VERI: this.data, NEARLAN_DIL: 'tr', NEARLAN_DISCORD: 'kapali', NEARLAN_AG: path.join(ROOT, 'vendor', 'easytier') };
    delete env.ELECTRON_RUN_AS_NODE;
    if (hidden) env.NEARLAN_GIZLI = '1';
    env.NEARLAN_INDIRILEN = path.join(this.data, 'inen');
    env.NEARLAN_GONDER = path.join(this.data, 'gönderilen dosya.bin');
    await fs.mkdir(env.NEARLAN_INDIRILEN, { recursive: true });
    await fs.writeFile(env.NEARLAN_GONDER, Buffer.alloc(5e6, this.name));
    if (onlyMods || together || fresh) {
      // Gerçek Minecraft klasörüne dokunulmaz.
      this.mc = env.NEARLAN_MC = path.join(this.data, 'mc');
      await fs.mkdir(this.mc, { recursive: true });
      await fs.writeFile(path.join(this.mc, 'launcher_profiles.json'), '{"profiles":{"benim":{"name":"Benim"}},"settings":{},"version":6}');
    }
    this.env = env;
    this.proc = spawn(exe, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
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
    await this.cdp('Runtime.enable');
    // Dar ya da dikey ekranda pencere küçülür ve kısa yazılar görünür; deneme monitöre bağlı olmasın.
    await this.size();
    await this.until("document.querySelector('[data-k=ad]')", 'karşılama');
  }
  size(width = 1180, height = 800) { return this.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); }
  cdp(method, params = {}) {
    const id = ++this.n;
    return new Promise((r) => { this.wait.set(id, r); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async js(expression) {
    const r = await this.cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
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
  click(k) { return this.until(`(()=>{const e=document.querySelector('[data-k="${k}"]');if(!e||e.disabled)return false;e.click();return true})()`, `"${k}" düğmesi`); }
  type(k, v) { return this.js(`(()=>{const e=document.querySelector('[data-k="${k}"]');e.focus();e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`); }
  text() { return this.js('document.body.innerText'); }
  has(t, what = t, ms) { return this.until(`document.body.innerText.includes(${JSON.stringify(t)})`, what, ms); }
  state() { return this.js("window.nearlan.yap('durum').then(r=>r.value)"); }
  async shot(n, size) {
    if (!shots || hidden) return; // görünmez pencerenin görüntüsü alınamaz
    if (size) { await this.size(...size); await sleep(900); }
    const r = await this.cdp('Page.captureScreenshot', { format: 'png' });
    await fs.mkdir(shots, { recursive: true });
    await fs.writeFile(path.join(shots, n + '.png'), Buffer.from(r.result.data, 'base64'));
    if (size) await this.size();
  }
}

/** Gerçek Modrinth ve Fabric ile: biri mod ekler ve paylaşır, diğeri görüp eşitler. */
async function modScenario() {
  const jars = async (x) => (await fs.readdir(path.join(x.mc, 'mods')).catch(() => [])).sort();
  const add = async (x, q) => {
    await x.type('modara', q);
    await sleep(2500);
    const id = await x.until("document.querySelector('.modsonuc:not(.bekliyor) [data-k^=ekle-]')?.dataset.k", q);
    await x.click(id);
    await x.has('Kurulu', q + ' kuruldu', 150000);
  };
  await a.click('modlar');
  await a.until("document.querySelectorAll('.modsonuc li').length > 5", 'mod listesi');
  check('modlar listelendi', true, (await a.state()).mods.mc);
  if (modType !== 'fabric') {
    await a.until(`(() => { const s = document.querySelector('[data-k=modtur]'); if (!s || s.disabled) return false; s.value = '${modType}'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`, 'yükleyici seçimi');
    await a.has(`(Modrinth, ${modType === 'forge' ? 'Forge' : 'NeoForge'}`, 'yükleyici seçildi');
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
  await a.click('onay-evet');
  await b.has('Oda sahibi odayı kapattı', 'haber mod ekranında da görünür');
  await b.has('Kaldır', 'modlar oda kapanınca da duruyor');
}

/** v0.5: oda türü, sohbet, dosya, canlı bağlantı, dünya devri, arkadaşlık ve davet. Gerçek iroh bağlantısıyla. */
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
  await a.click('cagir-' + (await a.state()).friends.list[0].id);
  await b.click('davet-katil');
  await b.has('Hazır mısın?', 'davetle odaya giriş');
  check('davetle kod yazmadan girdi', (await a.state()).session.room.members.length === 2);
  await a.click('ayril');
  await a.click('onay-evet');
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
  await b.click('tema-kar');
  await b.until("document.documentElement.dataset.tema==='kar'&&getComputedStyle(document.body).backgroundColor==='rgb(243, 246, 248)'", 'açık tema');
  await b.click('link-katil');
  await b.has('Hazır mısın?', 'linkle odaya giriş');
  check('davet linkiyle girdi, ayarlardayken oda ekranı geldi', !(await b.state()).link && (await settings(b)).theme === 'kar');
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
  await a.click('modlar');
  await a.click('sekme-dunya');
  await a.until("window.nearlan.yap('dunyaListe').then(()=>document.querySelector('[data-k=\"koru-Köy\"]'))", 'dünya listede');
  await a.click('koru-Köy');
  await a.until("document.querySelectorAll('[data-k=don]').length===1", 'ilk yedek');
  await play('sonra');
  await a.click('zal-Köy');
  await a.until("document.querySelectorAll('[data-k=don]').length===2", 'ikinci yedek');
  await a.js("[...document.querySelectorAll('[data-k=don]')].at(-1).click()");
  await a.click('onay-evet');
  await a.has('Dünya o ana döndü', 'geri dönüldü');
  check('dünya eski hâline döndü, şimdiki de saklandı', (await fs.readFile(region, 'utf8')) === 'ilk'.repeat(1000) && (await a.state()).time.worlds[0].snaps.length >= 2 && (await fs.readdir(path.join(a.mc, 'saves'))).join() === 'Köy');

  // Mod paketi ve shader: biri kurar, diğeri eşitler.
  await fs.mkdir(path.join(b.mc, 'config'), { recursive: true });
  const search = async (x, tab, q, first) => { await x.click('sekme-' + tab); await sleep(1500); await x.type('modara', q); await sleep(2500); const k = await x.until(`document.querySelector('.modsonuc:not(.bekliyor) [data-k^=${first}-]')?.dataset.k`, q); await x.click(k); };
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
  await a.click('sekme-mod');
  await a.click('modpaylas');
  await b.click('modhaber');
  await b.click('modonizle');
  await b.click('modesitle');
  await b.has('Odadaki herkesin modları aynı', 'mod paketi eşitlendi', 180000);
  await b.until("window.nearlan.yap('durum').then(r=>!r.value.mods.busy&&!r.value.looks.busy)", 'ayar dosyaları yerleşti', 60000);
  check('eşitleyende aynı modlar ve ayarlar var', (await ls(b, 'mods')).join() === mods.join() && (await ls(b, 'config')).join() === conf.join(), `${(await ls(b, 'mods')).length} mod, ${(await ls(b, 'config')).length} ayar`);
  check('eşitleyenin kendi ayarı yedeklendi', (await fs.readdir(path.join(b.data, 'yedekler', 'minecraft-ayar'), { recursive: true })).some((f) => /\.\w+$/.test(f)));
  await b.click('sekme-shader');
  if (await b.js("Boolean(document.querySelector('[data-k=gorunumonizle]'))")) { await b.click('gorunumonizle'); await b.click('gorunumesitle'); }
  await b.has('Odadaki herkeste aynı paketler var', 'shader eşitlendi', 60000);
  check('shader iki tarafta aynı', (await ls(b, 'shaderpacks')).join() === (await ls(a, 'shaderpacks')).join() && (await ls(b, 'shaderpacks')).length > 0, (await ls(b, 'shaderpacks')).join());
  await b.click('sekme-paket');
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
  await a.click('onay-evet');
  await b.has('Oda sahibi odayı kapattı', 'oda kapandı');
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
  for (const x of apps) { await x.type('ad', x.name); await x.js(`document.querySelector('[data-k=kip-${x.mode}]').click()`); }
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
  for (const x of apps.slice(1)) { await x.type('kod', code.toLowerCase()); await x.click('katil'); }
  for (const x of apps.slice(1)) await x.has('Hazır mısın?', 'odaya giriş');
  check('kodla katıldı', (await a.state()).session.room.members.length === apps.length);
  // Dil: odadayken değişir, saklanır, diğerini etkilemez; odadan gelen yazı da çevrilir.
  const pick = (c) => b.js(`(()=>{const e=document.querySelector('[data-k=dil]');e.value='${c}';e.dispatchEvent(new Event('change'))})()`);
  await pick('ja');
  await b.until("document.documentElement.lang==='ja-JP'&&document.querySelector('[data-k=ayril]').innerText==='部屋を出る'", 'Japonca ekran');
  check('dil saklandı, diğer üyeninki değişmedi', JSON.parse(await fs.readFile(path.join(b.data, 'ayarlar.json'), 'utf8')).lang === 'ja' && await a.js("document.querySelector('[data-k=ayril]').innerText") === 'Odayı kapat');
  check('odadan gelen yazı çevrildi', await b.js("document.body.innerText.includes('さんが参加しました')"));
  await pick('tr');
  await b.until("document.documentElement.lang==='tr-TR'", 'Türkçe ekran');
  if (onlyMods) { await modScenario(); break senaryo; }
  if (together) { await togetherScenario(); break senaryo; }
  if (fresh) { await freshScenario(code); break senaryo; }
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
    await b.has('Sunucuyu aç', 'sunucu durdu');
    check('sunucu uzaktan durduruldu', (await b.state()).localServer.status === 'kapali');
    check('kapanış yedeği', (await fs.readdir(path.join(b.data, 'yedekler/test-sunucusu'))).some((n) => n.includes('_kapanis')));
    await a.click('ayril');
    await a.click('onay-evet');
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
  const left = ps(`(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.Name -ne 'powershell.exe' -and (${base.map((d) => `$_.ExecutablePath.StartsWith('${d}')`).join(' -or ') || '$false'} -or $_.ExecutablePath -like '*ProgramData\\Nearlan*' -or ($_.ExecutablePath -like '*vendor\\easytier*' -and (${apps.map((x) => `$_.CommandLine -like '*e2e-${x.port}*'`).join(' -or ')})) -or $_.CommandLine -like '*test-server.cjs*') } | Measure-Object).Count`);
  check('süreç kalmadı', left === '0', left);
  check('kart kalmadı', leftovers()[0] === before[0]);
  check('güvenlik duvarı kuralı kalmadı', leftovers()[1] === before[1]);
  const secrets = async () => (await Promise.all(base.map((d) => fs.readdir(path.join(d, 'gecici')).catch(() => [])))).flat().length;
  if (process.argv.some((x) => x.startsWith('--cokme')) && await secrets()) {
    const env = { ...process.env, NEARLAN_AG: path.join(ROOT, 'vendor', 'easytier') };
    const again = base.map((d) => spawn(exe, exe.endsWith('electron.exe') ? [ROOT] : [], { env: { ...env, NEARLAN_VERI: d }, stdio: 'ignore' }));
    await sleep(3000);
    for (const c of again) c.kill();
    await sleep(700);
    check('çökmeden kalan parola dosyası yeniden açılınca silindi', (await secrets()) === 0);
  } else check('parola dosyası kalmadı', (await secrets()) === 0);
  for (const d of base) await fs.rm(d, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  log(failed ? `${failed} sorun` : 'hepsi geçti');
  process.exit(failed ? 1 : 0);
}
