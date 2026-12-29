// "Arkadaşın hazır mı?": oyuna girmeden önce eksik kalan var mı? Mod yükleyici kurulu mu, oyunun belleği mod sayısına yeter mi?
// Bellek yalnız Minecraft Launcher'daki "Nearlan" profilinden okunur ve yalnız kişi düğmeye basınca orada değiştirilir.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { writeAtomic } from './disk.js';
import { launcherDefaults } from './jvm-args.js';

const FILES = ['launcher_profiles.json', 'launcher_profiles_microsoft_store.json'], KEY = 'nearlan', FEW = 20;
const XMX = /(^|\s)-Xmx(\d{1,6})([gGmMkK]?)(?=\s|$)/;
const round = (n) => Math.round(n * 10) / 10;

/** "-Xmx4G" → 4; yazmıyorsa null. */
export function memoryIn(args) {
  const m = XMX.exec(args ?? '');
  return m ? round(Number(m[2]) / { g: 1, m: 1024, k: 1024 ** 2, '': 1024 ** 3 }[m[3].toLowerCase()]) : null;
}
export const withMemory = (args, gb) => (XMX.test(args ?? '') ? args.replace(XMX, `$1-Xmx${gb}G`) : `-Xmx${gb}G ${args ?? ''}`.trim());
/** Bu kadar mod için oyuna gereken bellek (GB). Bilgisayarın yarısından çoğu istenmez. */
export function wanted(totalGb, mods) {
  if (mods <= FEW) return null;
  return Math.max(2, Math.min(Math.floor(Math.round(totalGb) / 2), mods > 150 ? 8 : mods > 60 ? 6 : 4));
}

async function profiles(dir) {
  const out = [];
  for (const n of FILES) {
    const file = path.join(dir, n), j = await fs.readFile(file, 'utf8').then(JSON.parse).catch(() => null), p = j?.profiles?.[KEY];
    if (p && typeof p === 'object') out.push({ file, j, p });
  }
  return out;
}
/** Nearlan profilinin belleği (GB); profil yoksa null. */
export async function gameMemory(dir) {
  const [x] = await profiles(dir);
  if (!x) return null;
  return memoryIn(x.p.javaArgs) ?? (typeof x.p.lastVersionId === 'string' ? memoryIn((await launcherDefaults(dir, x.p.lastVersionId)).join(' ')) : null);
}
export async function setGameMemory(dir, gb) {
  let n = 0;
  for (const { file, j, p } of await profiles(dir)) {
    const base = typeof p.javaArgs === 'string' && p.javaArgs.trim() ? p.javaArgs : typeof p.lastVersionId === 'string' ? (await launcherDefaults(dir, p.lastVersionId)).join(' ') : '';
    if (!(await fs.stat(`${file}.nearlan-yedek`).catch(() => null))) await fs.copyFile(file, `${file}.nearlan-yedek`);
    j.profiles[KEY] = { ...p, javaArgs: withMemory(base, gb) };
    await writeAtomic(file, JSON.stringify(j, null, 2));
    n++;
  }
  return n > 0;
}

/** Başka bilgisayardan gelen bildirim: { ram: [olan, gereken] | null, ver: true | false | null } */
export function cleanFit(x) {
  if (!x || typeof x !== 'object') return null;
  const gb = (n) => (typeof n === 'number' && n > 0 && n <= 1024 ? round(n) : null), ram = Array.isArray(x.ram) ? [gb(x.ram[0]), gb(x.ram[1])] : [null];
  return { ram: ram.includes(null) ? null : ram, ver: typeof x.ver === 'boolean' ? x.ver : null };
}

export class Ready extends EventEmitter {
  /** official(): kişi Minecraft Launcher mı kullanıyor? Başka launcher'ların belleği bilinmez, orada bir şey denmez. */
  constructor({ mods, official, totalGb = os.totalmem() / 2 ** 30 }) {
    super();
    Object.assign(this, { mods, official, totalGb, fit: null });
  }
  view() { return this.fit; }
  async look() {
    const { dir, modsDir, state } = this.mods, v = this.mods.view().versionId;
    const jars = (await fs.readdir(modsDir).catch(() => [])).filter((n) => /\.jar$/i.test(n)).length;
    const want = wanted(this.totalGb, jars), have = want && this.official() ? await gameMemory(dir).catch(() => null) : null;
    const next = { ram: have !== null && have < want * 0.7 ? [have, want] : null, ver: v && state.mods.length ? Boolean(await fs.stat(path.join(dir, 'versions', v, `${v}.json`)).catch(() => null)) : null };
    if (JSON.stringify(next) !== JSON.stringify(this.fit)) { this.fit = next; this.emit('change'); }
    return next;
  }
  async fix() {
    const { ram } = await this.look();
    if (ram && !(await setGameMemory(this.mods.dir, ram[1]))) throw new Error('GECERSIZ');
    return this.look();
  }
}
