// Güncelleme denemesi: paketin geçici bir kopyasını eski sürüm gibi gösterir, sürüm sayfası yerine bu bilgisayardaki
// bir adresi kullanır ve ekrandaki "Güncelle" düğmesine basar. Pencereler görünmez.
// Kullanım (önce paketle.mjs): node araclar/guncelleme-denemesi.mjs
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..'), OUT = path.join(ROOT, 'paket');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), t0 = Date.now();
let failed = 0;
const check = (n, ok, extra = '') => { console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ok ? 'GECTI ' : 'KALDI ', n, extra); if (!ok) failed++; };
const version = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8')).version;
const zipName = `Nearlan-beta-v${version.replace(/\.0$/, '')}-windows.zip`, zip = path.join(OUT, zipName);
const zipBuf = await fs.readFile(zip), digest = createHash('sha256').update(zipBuf).digest('hex');
const work = path.join(ROOT, '.deneme', 'guncelleme'), app = path.join(work, 'Nearlan klasörü'), data = path.join(work, 'veri');
const pkgFile = path.join(app, 'resources', 'app', 'package.json');
const running = () => JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', `ConvertTo-Json -Compress @(Get-CimInstance Win32_Process -Filter "Name='Nearlan.exe'" | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith('${work}') -and $_.CommandLine -notlike '*--type=*' } | ForEach-Object { @{ id = $_.ProcessId; cmd = $_.CommandLine } })`], { encoding: 'utf8' }).trim() || '[]');
const stopAll = async () => { for (const p of running()) try { process.kill(p.id); } catch { /* kapandı */ } await sleep(800); };

let bad = false; // true iken bozuk dosya verilir
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/liste')) {
    const { port } = server.address();
    res.end(JSON.stringify([{ tag_name: `v${version.replace(/\.0$/, '')}-beta`, draft: false, assets: [{ name: zipName, size: zipBuf.length, digest: `sha256:${digest}`, browser_download_url: `http://127.0.0.1:${port}/${zipName}` }] }]));
  } else if (bad) res.end(Buffer.alloc(zipBuf.length, 1)); else createReadStream(zip).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

async function open(port) {
  const env = { ...process.env, NEARLAN_VERI: data, NEARLAN_DIL: 'en', NEARLAN_GIZLI: '1', NEARLAN_MC: path.join(work, 'mc'), NEARLAN_GUNCELLEME: `http://127.0.0.1:${server.address().port}/liste` };
  delete env.ELECTRON_RUN_AS_NODE;
  const proc = spawn(path.join(app, 'Nearlan.exe'), [`--remote-debugging-port=${port}`], { env, stdio: 'ignore' });
  const exited = new Promise((r) => proc.once('exit', r));
  let page;
  for (let i = 0; i < 60 && !page; i++) { await sleep(300); page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0;
  const js = (expression) => new Promise((r) => { const id = ++n; const on = (e) => { const m = JSON.parse(e.data); if (m.id === id) { ws.removeEventListener('message', on); r(m.result?.result?.value); } }; ws.addEventListener('message', on); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
  const until = async (e, what) => { for (let i = 0; i < 300; i++) { if (await js(e)) return; await sleep(200); } throw new Error(`beklenen olmadı: ${what}\n${await js('document.body.innerText')}`); };
  return { proc, exited, js, until };
}
try {
  await fs.rm(work, { recursive: true, force: true });
  await fs.mkdir(work, { recursive: true });
  await fs.cp(path.join(OUT, 'Nearlan-win32-x64'), app, { recursive: true });
  const pkg = JSON.parse(await fs.readFile(pkgFile, 'utf8'));
  await fs.writeFile(pkgFile, JSON.stringify({ ...pkg, version: '0.0.1' }));
  await fs.writeFile(path.join(app, 'benim notum.txt'), 'dokunma');

  bad = true;
  let x = await open(9431);
  await x.until("document.querySelector('[data-k=guncelleb]')", 'güncelleme satırı');
  await x.js("document.querySelector('[data-k=guncelleb]').click()");
  await x.until("document.body.innerText.includes(\"couldn't be verified\")", 'bozuk dosya reddedildi');
  check('özeti tutmayan dosya kurulmadı', JSON.parse(await fs.readFile(pkgFile, 'utf8')).version === '0.0.1');
  bad = false;
  await x.js("document.querySelector('[data-k=guncelleb]').click()");
  await x.exited;
  let list = [];
  for (let i = 0; i < 100 && !(list.length === 1 && list[0].cmd.includes('--guncellendi')); i++) { await sleep(500); list = running(); }
  check('yeni sürüm kendiliğinden açıldı', list.length === 1 && list[0].cmd.includes('--guncellendi'), list.map((p) => p.cmd).join(' | '));
  check('dosyalar yenilendi', JSON.parse(await fs.readFile(pkgFile, 'utf8')).version === version);
  check('kullanıcının dosyası ve ayarları duruyor', (await fs.readFile(path.join(app, 'benim notum.txt'), 'utf8')) === 'dokunma' && Boolean(await fs.stat(path.join(data, 'arkadaslar.json'))));
  await sleep(10000);
  const left = [(await fs.readdir(app)).filter((f) => f.startsWith('.nearlan')), await fs.stat(path.join(data, 'guncelleme')).catch(() => null)];
  check('geçici dosyalar silindi', !left[0].length && !left[1], left[0].join());
  await stopAll();
  x = await open(9432);
  await x.until("window.nearlan.yap('durum').then(r=>Boolean(r.value))", 'yeniden açılış');
  await sleep(1500);
  const v = await x.js("window.nearlan.yap('durum').then(r=>r.value)");
  check('güncel sürüm yeniden güncelleme önermiyor', v.app.version === version && !v.update, v.app.version);
} catch (e) { failed++; console.log('HATA', e.message, await fs.readFile(path.join(data, 'uygulama.log'), 'utf8').catch(() => '')); } finally {
  await stopAll();
  server.close();
  await fs.rm(work, { recursive: true, force: true, maxRetries: 8 }).catch((e) => console.log('silinemedi', e.message));
  console.log(failed ? `${failed} sorun` : 'hepsi geçti');
  process.exit(failed ? 1 : 0);
}
