// Kendiliğinden güncelleme: GitHub'daki sürüm sayfasına bakar, zip'i SHA-256 ile doğrular, dosyaları değiştirir.
// Kullanıcı düğmeye basmadan hiçbir şey inmez ve kurulmaz.
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { downloadVerified, unzip } from './download.js';

export const REPO = 'soulforcode/nearlan';
const FEED = `https://api.github.com/repos/${REPO}/releases?per_page=15`;
const FILES = `https://github.com/${REPO}/releases/download/`;
const MAX_ZIP = 600 * 1024 * 1024;
const ROOT_IN_ZIP = 'Nearlan-win32-x64/';
const BACKUP = '.nearlan-onceki';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function parseVersion(s) {
  const m = /^v?(\d{1,4})\.(\d{1,4})(?:\.(\d{1,4}))?(?:-beta)?$/.exec(String(s ?? ''));
  return m && [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
}
export function isNewer(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return false;
  const i = x.findIndex((v, k) => v !== y[k]);
  return i >= 0 && x[i] > y[i];
}

/** Sürüm listesinden daha yeni olanların en yenisi. Özeti ya da beklenen adresi olmayan dosya alınmaz. */
export function pickRelease(list, current, files = FILES) {
  let best = null;
  for (const r of Array.isArray(list) ? list : []) {
    if (r?.draft || !isNewer(r?.tag_name, best?.version ?? current)) continue;
    const a = (r.assets ?? []).find((x) => /^Nearlan-[\w.-]*windows\.zip$/.test(x?.name) && /^sha256:[0-9a-f]{64}$/.test(x.digest) && String(x.browser_download_url).startsWith(files) && Number.isInteger(x.size) && x.size > 0 && x.size <= MAX_ZIP);
    if (a) best = { version: r.tag_name.replace(/^v|-beta$/g, ''), url: a.browser_download_url, sha256: a.digest.slice(7), boyut: a.size, page: `https://github.com/${REPO}/releases/tag/${encodeURIComponent(r.tag_name)}` };
  }
  return best;
}

export class Updater {
  /** feed yalnızca denemede, bu bilgisayardaki bir adresle değiştirilir. */
  constructor({ current, dataDir, appDir, feed = null, fetcher = fetch }) {
    const local = /^http:\/\/127\.0\.0\.1:\d+\//.test(feed ?? '');
    Object.assign(this, { current, appDir, fetcher, dir: path.join(dataDir, 'guncelleme'), local, feed: local ? feed : FEED, files: local ? new URL('/', feed).href : FILES });
    this.found = null;
  }
  async check() {
    const res = await this.fetcher(this.feed, { headers: { 'User-Agent': 'Nearlan', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error('GUNCELLEME_BAKILAMADI');
    this.found = pickRelease(await res.json(), this.current, this.files);
    return this.found;
  }
  /** Yeni sürümü indirip ayrı bir klasöre açar; çalışan uygulamaya dokunmaz. Yeni programın yolunu verir. */
  async prepare(onProgress) {
    const r = this.found;
    if (!r) throw new Error('GUNCELLEME_YOK');
    // Yazılamayan klasör indirmeden önce anlaşılsın.
    const probe = path.join(this.appDir, `.nearlan-${process.pid}`);
    try { await fs.writeFile(probe, ''); await fs.rm(probe); } catch { throw new Error('GUNCELLEME_YAZILAMIYOR'); }
    const zip = path.join(this.dir, `${r.sha256}.zip`), out = path.join(this.dir, 'yeni');
    await fs.rm(out, { recursive: true, force: true });
    await downloadVerified({ url: r.url, sha256: r.sha256, boyut: r.boyut, dest: zip, onProgress, allowHttp: this.local });
    await unzip(zip, out, { select: (n) => { if (!n.startsWith(ROOT_IN_ZIP)) throw new Error('GUNCELLEME_BOZUK'); return n.slice(ROOT_IN_ZIP.length); }, maxTotal: 3 * 1024 ** 3 });
    const pkg = JSON.parse(await fs.readFile(path.join(out, 'resources', 'app', 'package.json'), 'utf8').catch(() => '{}'));
    const exe = path.join(out, 'Nearlan.exe');
    if (pkg.name !== 'nearlan' || !isNewer(pkg.version, this.current) || !(await fs.stat(exe).catch(() => null))) throw new Error('GUNCELLEME_BOZUK');
    await fs.rm(zip, { force: true });
    return exe;
  }
  /** Yeni kopyayı başlatır; o, bu uygulamanın kapanmasını bekleyip dosyaları değiştirir ve yeniden açar. */
  launch(exe) {
    spawn(exe, [`--guncelle-hedef=${this.appDir}`, `--guncelle-bekle=${process.pid}`], { cwd: path.dirname(exe), detached: true, stdio: 'ignore' }).unref();
  }
  async cleanup() {
    for (const d of [this.dir, path.join(this.appDir, BACKUP)]) await fs.rm(d, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}

const retry = async (fn, ms = 20000) => {
  for (const end = Date.now() + ms; ;) {
    try { return await fn(); } catch (e) { if (e.code === 'ENOENT' || Date.now() > end) throw e; await sleep(300); }
  }
};

/** Yeni paketteki her üst öğeyi eskisinin yerine koyar. Olmazsa eskisini geri getirir. Kullanıcının başka dosyalarına dokunmaz. */
export async function swapFiles(from, to, { waitMs = 20000 } = {}) {
  const backup = path.join(to, BACKUP);
  await fs.rm(backup, { recursive: true, force: true });
  await fs.mkdir(backup);
  const moved = [], added = [];
  try {
    for (const n of await fs.readdir(from)) {
      const target = path.join(to, n);
      if (await fs.stat(target).catch(() => null)) { await retry(() => fs.rename(target, path.join(backup, n)), waitMs); moved.push(n); }
      added.push(n);
      await fs.cp(path.join(from, n), target, { recursive: true, errorOnExist: true, force: false });
    }
  } catch (e) {
    for (const n of added) await fs.rm(path.join(to, n), { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
    for (const n of moved) await retry(() => fs.rename(path.join(backup, n), path.join(to, n)), waitMs).catch(() => {});
    throw e;
  }
}

/** Yeni kopyanın işi (pencere açmaz). */
export async function runSwap({ from, to, pid }) {
  const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  for (const end = Date.now() + 90000; pid && alive() && Date.now() < end;) await sleep(200);
  let failed = null;
  // Yalnızca bir Nearlan klasörünün üstüne yazılır.
  const pkg = JSON.parse(await fs.readFile(path.join(to, 'resources', 'app', 'package.json'), 'utf8').catch(() => '{}'));
  if (pkg.name !== 'nearlan') return;
  try { await swapFiles(from, to); } catch (e) { failed = e; }
  spawn(path.join(to, 'Nearlan.exe'), [failed ? '--guncelleme-olmadi' : '--guncellendi'], { cwd: to, detached: true, stdio: 'ignore' }).unref();
}
