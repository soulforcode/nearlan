// Forge ve NeoForge'u resmî kurulum programlarıyla ekler. (Fabric yalnız bir sürüm dosyasıdır; mods.js yazar.)
// Kurulum önce geçici bir klasöre yapılır: yarıda kalırsa Minecraft klasörü ve launcher profilleri etkilenmez.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { downloadVerified, unzip } from './download.js';
import { isLoaderVersion, isMcVersion } from './mod-list.js';

const FORGE = 'https://maven.minecraftforge.net/net/minecraftforge/forge/';
const NEO = 'https://maven.neoforged.net/releases/net/neoforged/neoforge/';
const FORGE_LIST = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const NEO_LIST = 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge';
const JAVA_API = 'https://api.adoptium.net/v3/assets/latest/25/hotspot?architecture=x64&image_type=jre&os=windows&vendor=eclipse';
const JAVA_FROM = 'https://github.com/adoptium/temurin25-binaries/releases/download/';
const MAX_INSTALLER = 100 * 1024 * 1024;
const LIMIT_MS = 10 * 60 * 1000;

const exists = async (f) => Boolean(await fs.stat(f).catch(() => null));
const nums = (v) => v.split(/[.-]/).map(Number).filter((n) => !Number.isNaN(n));
export function compareVersions(a, b) {
  const x = nums(a), y = nums(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}
/** NeoForge sürümü hangi Minecraft içindir? 21.1.200 -> 1.21.1, 26.4.0.3 -> 26.4 */
export function neoMc(v) {
  const p = nums(v);
  const mc = p[0] >= 26 ? p.slice(0, 3) : [1, p[0], p[1]];
  if (mc[2] === 0) mc.pop();
  return mc.join('.');
}

/** Minecraft sürümü -> yükleyicinin o sürümdeki en yenisi (NeoForge'da varsa kararlı olanı). */
export async function loaderVersions(type, fetcher) {
  const out = new Map();
  if (type === 'forge') {
    const promos = (await fetcher(FORGE_LIST))?.promos ?? {};
    // Daha eskilerin resmî özeti (SHA-256) yok; doğrulanamayan program çalıştırılmaz.
    for (const [k, v] of Object.entries(promos)) { const mc = k.replace(/-latest$/, ''); if (mc !== k && isMcVersion(mc) && compareVersions(mc, '1.16.1') >= 0 && isLoaderVersion(v, type)) out.set(mc, v); }
  } else if (type === 'neoforge') {
    const rank = (v) => (v.endsWith('-beta') ? 0 : 1);
    for (const v of (await fetcher(NEO_LIST))?.versions ?? []) {
      if (!isLoaderVersion(v, type)) continue;
      const mc = neoMc(v), old = out.get(mc);
      if (!old || rank(v) - rank(old) > 0 || (rank(v) === rank(old) && compareVersions(v, old) > 0)) out.set(mc, v);
    }
  }
  return out;
}

export const versionId = (type, mc, v) => (type === 'forge' ? `${mc}-forge-${v}` : type === 'neoforge' ? `neoforge-${v}` : `fabric-loader-${v}-${mc}`);

async function fetchText(url) {
  let res;
  try { res = await fetch(url, { headers: { 'User-Agent': 'Nearlan' }, signal: AbortSignal.timeout(20000) }); } catch (e) { throw new Error('MOD_BAGLANTI', { cause: e }); }
  if (!res.ok) throw new Error(res.status === 404 ? 'YUKLEYICI_YOK' : 'MOD_BAGLANTI');
  return res.text();
}

/** Bilgisayardaki Minecraft Launcher'ın kendi Java'sı (yeterince yeniyse). */
export async function findJava(roots, need) {
  let best = null;
  for (const root of roots) {
    for (const name of await fs.readdir(root).catch(() => [])) {
      for (const home of [path.join(root, name, 'windows-x64', name), path.join(root, name)]) {
        const major = Number((await fs.readFile(path.join(home, 'release'), 'utf8').catch(() => '')).match(/^JAVA_VERSION="(\d+)/m)?.[1] ?? 0);
        if (major >= need && major > (best?.major ?? 0) && await exists(path.join(home, 'bin', 'java.exe'))) best = { major, exe: path.join(home, 'bin', 'java.exe') };
      }
    }
  }
  return best?.exe ?? null;
}

/** Programı kabuk olmadan, düşük öncelikle ve ekransız çalıştırır. Yollar görelidir: Türkçe kullanıcı adları sorun çıkarmaz. */
function runInstaller(java, cwd, signal) {
  return new Promise((resolve, reject) => {
    const p = spawn(java, ['-Djava.awt.headless=true', '-Djava.io.tmpdir=tmp', '-Duser.home=.', '-jar', 'kur.jar', '--installClient', 'mc'], { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], signal });
    let tail = '';
    const keep = (d) => { tail = (tail + d).slice(-1500); };
    p.stdout.on('data', keep);
    p.stderr.on('data', keep);
    p.on('spawn', () => { try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* önemli değil */ } });
    p.on('error', (e) => reject(Object.assign(new Error('YUKLEYICI_KURULAMADI', { cause: e }), { tail })));
    p.on('close', (code) => (code === 0 ? resolve() : reject(Object.assign(new Error('YUKLEYICI_KURULAMADI'), { tail: `çıkış ${code}: ${tail}` }))));
  });
}

/** Aynı boydaki dosya yeniden yazılmaz; oyun açıkken kullanılan kitaplıklar da böylece sorun olmaz. */
async function copyTree(from, to) {
  for (const e of await fs.readdir(from, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const src = path.join(e.parentPath, e.name), dest = path.join(to, path.relative(from, src));
    const [a, b] = [await fs.stat(src), await fs.stat(dest).catch(() => null)];
    if (b?.size === a.size) continue;
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(src, `${dest}.nearlan`);
    await fs.rename(`${dest}.nearlan`, dest);
  }
}

export class LoaderInstaller {
  /** run, text ve download testte değiştirilir. */
  constructor({ dataDir, fetcher, download = downloadVerified, text = fetchText, run = runInstaller, javaRoots = [] }) {
    Object.assign(this, { dataDir, fetcher, download, text, run, javaRoots });
    this.work = path.join(dataDir, 'yukleyici');
    this.abort = null;
  }
  stop() { this.abort?.abort(); }

  async installed({ dir, type, mc, loader }) {
    const id = versionId(type, mc, loader);
    const lib = type === 'forge' ? path.join('minecraftforge', 'forge', `${mc}-${loader}`) : path.join('neoforged', 'neoforge', loader);
    return await exists(path.join(dir, 'versions', id, `${id}.json`)) && (await fs.readdir(path.join(dir, 'libraries', 'net', lib)).catch(() => [])).length > 0;
  }
  async java(mc, dir, step, signal) {
    const own = path.join(this.dataDir, 'java');
    const found = await findJava([...this.javaRoots, path.join(dir, 'runtime'), own], compareVersions(mc, '26') >= 0 ? 25 : 21);
    if (found) return found;
    const pkg = (await this.fetcher(JAVA_API))?.[0]?.binary?.package;
    if (!pkg || !String(pkg.link).startsWith(JAVA_FROM) || !/^[0-9a-f]{64}$/.test(pkg.checksum) || !(pkg.size > 0 && pkg.size < 2 * MAX_INSTALLER)) throw new Error('JAVA_YOK');
    const zip = path.join(this.work, 'java.zip'), out = path.join(this.work, 'java');
    await this.download({ url: pkg.link, sha256: pkg.checksum, boyut: pkg.size, dest: zip, signal, onProgress: (p) => step('Kurulum için Java indiriliyor', p * 100) });
    await unzip(zip, out, { select: (n) => n.split('/').slice(1).join('/') || null, maxTotal: 1024 ** 3 });
    await fs.mkdir(own, { recursive: true });
    await fs.rm(path.join(own, 'temurin-25'), { recursive: true, force: true });
    // Antivirüs yeni açılan dosyaları kısa süre tutabilir.
    for (let i = 0; ; i++) {
      try { await fs.rename(out, path.join(own, 'temurin-25')); break; } catch (e) { if (i === 9) throw new Error('JAVA_YOK', { cause: e }); await new Promise((r) => setTimeout(r, 500)); }
    }
    const exe = await findJava([own], 25);
    if (!exe) throw new Error('JAVA_YOK');
    return exe;
  }

  /** Yükleyiciyi Minecraft klasörüne ekler ve sürüm adını verir. */
  async ensure({ dir, type, mc, loader, name, step }) {
    if (!isMcVersion(mc) || !isLoaderVersion(loader, type) || (type === 'neoforge' && neoMc(loader) !== mc)) throw new Error('YUKLEYICI_YOK');
    const id = versionId(type, mc, loader);
    if (await this.installed({ dir, type, mc, loader })) return id;
    this.abort = new AbortController();
    const signal = AbortSignal.any([this.abort.signal, AbortSignal.timeout(LIMIT_MS)]);
    try {
      await fs.rm(this.work, { recursive: true, force: true });
      const target = path.join(this.work, 'mc');
      await fs.mkdir(path.join(this.work, 'tmp'), { recursive: true });
      await fs.mkdir(target);
      await fs.writeFile(path.join(target, 'launcher_profiles.json'), '{"profiles":{},"settings":{},"version":3}'); // program bu dosyayı arar
      step(`${name} indiriliyor`, 0);
      const full = type === 'forge' ? `${mc}-${loader}` : loader;
      const url = `${type === 'forge' ? FORGE : NEO}${full}/${type}-${full}-installer.jar`;
      const sha256 = (await this.text(`${url}.sha256`)).trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('YUKLEYICI_YOK');
      await this.download({ url, sha256, boyut: MAX_INSTALLER, dest: path.join(this.work, 'kur.jar'), signal });
      const java = await this.java(mc, dir, step, signal);
      step(`${name} kuruluyor, 1-2 dakika sürebilir`, null);
      await this.run(java, this.work, signal);
      // Programın çıktısı da denetlenir: beklenen sürümden başkası alınmaz.
      const file = path.join(target, 'versions', id, `${id}.json`);
      const v = JSON.parse(await fs.readFile(file, 'utf8').catch(() => 'null'));
      if (v?.id !== id || v.inheritsFrom !== mc || typeof v.mainClass !== 'string') throw new Error('YUKLEYICI_KURULAMADI');
      step(`${name} Minecraft'a ekleniyor`, null);
      await copyTree(path.join(target, 'libraries'), path.join(dir, 'libraries'));
      await copyTree(path.join(target, 'versions', id), path.join(dir, 'versions', id)); // en son: bu dosya varsa kurulum tamdır
      return id;
    } catch (e) {
      if (signal.aborted) throw new Error('YUKLEYICI_KURULAMADI', { cause: e });
      if (['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw new Error('MC_ACIK', { cause: e });
      throw e;
    } finally {
      this.abort = null;
      await fs.rm(this.work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
    }
  }
}
