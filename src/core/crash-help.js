// "Ne yapabilirim?": çökmenin türüne göre tek tıkla yapılabilecekleri hazırlar. Yalnız kişi düğmeye basınca bir şey değişir ve hepsi geri alınabilir.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { changeConfig, parseConfig } from './config-file.js';
import { writeAtomic } from './disk.js';
import { gameMemory, wanted } from './ready.js';
import { safeJar } from './mod-list.js';

/** Ekran kartını zorlayan özellikler: ayar dosyası, ayarın adı ve kapalı değeri. as: dosya hangi biçimde okunur. */
const SWITCHES = {
  flywheel: ['config/flywheel-client.toml', 'config/flywheel.json'].map((rel) => ({ rel, key: 'backend', off: (v) => (/^(DEFAULT|[\w.-]+:[\w./-]+)$/.test(v) ? 'flywheel:off' : /^(INSTANCING|BATCHING)$/.test(v) ? 'OFF' : null) })),
  shader: [...['config/iris.properties', 'config/oculus.properties'].map((rel) => ({ rel, key: 'enableShaders', off: (v, all) => (v === true && all.some((e) => e.key === 'shaderPack' && String(e.value).trim()) ? false : null) })),
    { rel: 'optionsshaders.txt', as: 'x.properties', key: 'shaderPack', off: (v) => (v && !/^(OFF|\(internal\))$/i.test(v) ? 'OFF' : null) }],
};
export const isSwitch = (id) => typeof id === 'string' && Object.hasOwn(SWITCHES, id);
const defOf = (id, rel) => (isSwitch(id) ? SWITCHES[id].find((d) => d.rel === rel) : null) ?? null;
const read = async (dir, d) => { const text = await fs.readFile(path.join(dir, ...d.rel.split('/')), 'utf8'), name = d.as ?? d.rel, all = parseConfig(text, name); return { text, name, all, at: all.find((e) => e.path.length === 1 && e.key === d.key) }; };

/** Şu an açık olanlar: [{ id, rel, was, off }] */
export async function openSwitches(dir) {
  const out = [];
  for (const [id, defs] of Object.entries(SWITCHES)) for (const d of defs) {
    const x = await read(dir, d).catch(() => null);
    if (!x?.at) continue;
    const off = x.at.value === d.off ? null : d.off(x.at.value, x.all);
    if (off !== null && off !== x.at.value) out.push({ id, rel: d.rel, was: x.at.value, off });
  }
  return out;
}
/** Ayarı from değerinden to değerine çevirir. Kişi arada kendisi değiştirdiyse dokunmaz. */
export async function turnSwitch(dir, { id, rel }, from, to) {
  const d = defOf(id, rel);
  if (!d) throw new Error('COKME_ESKI');
  const { text, name, at } = await read(dir, d).catch(() => { throw new Error('AYAR_YOK'); });
  if (!at || at.value !== from) return false;
  await writeAtomic(path.join(dir, ...rel.split('/')), changeConfig(text, name, [{ path: at.path, value: to }]).text);
  return true;
}

/** Bozuk ayar dosyası silinmez, adı değişir; mod oyun açılırken yenisini yazar. */
export async function setAside(dir, rel) {
  const from = path.join(dir, ...rel.split('/'));
  if (!(await fs.lstat(from).catch(() => null))?.isFile()) throw new Error('AYAR_YOK');
  let to = `${from}.bozuk`;
  for (let i = 2; await fs.stat(to).catch(() => null); i++) to = `${from}.bozuk${i}`;
  await fs.rename(from, to);
}

const CARDS = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}';
const registry = (key) => new Promise((res) => { execFile(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe'), ['query', key], { windowsHide: true, timeout: 5000, maxBuffer: 4 * 1024 * 1024 }, (e, out) => res(e ? '' : String(out))); });
export const maker = (s) => (/\b(amd|ati|radeon|advanced micro)\b/i.test(s) ? 'AMD' : /nvidia|geforce/i.test(s) ? 'NVIDIA' : /intel/i.test(s) ? 'Intel' : null);
/** Ekran kartı sürücüleri: [{ name, maker, at }]. Windows'un kaydından okunur, bilgisayardan çıkmaz. */
export async function drivers(ask = registry) {
  const got = await Promise.all([0, 1, 2, 3].map((i) => ask(`${CARDS}\\000${i}`)));
  return got.flatMap((t) => {
    const v = (k) => new RegExp(`^\\s*${k}\\s+REG_SZ\\s+(.+?)\\s*$`, 'm').exec(t)?.[1] ?? '', name = v('DriverDesc').slice(0, 80), d = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(v('DriverDate'));
    return name ? [{ name, maker: maker(`${name} ${v('ProviderName')}`), at: d ? Date.UTC(Number(d[3]), Number(d[1]) - 1, Number(d[2])) : null }] : [];
  });
}

/** Oyuna verilecek bellek. have: çöken oyunun belleği; null dönerse değiştirmek işe yaramaz. */
export function betterMemory({ why, have, total, mods }) {
  const half = Math.max(2, Math.floor(Math.round(total) / 2));
  if (why === 'pc') return have > half ? half : null; // bilgisayara yer kalmamış
  const want = Math.min(half, Math.max(wanted(total, mods) ?? 4, Math.ceil(have ?? 0) + 2));
  return want > (have ?? 0) ? want : null;
}

/** Oyunu akıcılaştıran modlar; ilk uyan önerilir. Biri ya da OptiFine zaten varsa önerilmez. */
const BOOST = { fabric: ['sodium'], neoforge: ['sodium', 'embeddium'], forge: ['embeddium'] }, BOOSTERS = { sodium: { project: 'AANobbMI', title: 'Sodium' }, embeddium: { project: 'sk9rgfiA', title: 'Embeddium' } }, HAVE = ['sodium', 'embeddium', 'rubidium', 'optifine', 'optifabric'];
/**
 * "Oyunum takılıyor": bu bilgisayarda oyunu yavaşlatabilecekler. Hiçbir şey değiştirmez.
 * jars(): indexMods çıktısı, newest(project): Modrinth'te sana uyan sürüm var mı, strain: Nearlan'ın sunucusu bu bilgisayarı zorluyorsa türü
 */
export async function lookSlow({ dir, modsDir, type, official = () => false, jars, newest, strain = null, total = os.totalmem() / 2 ** 30, free = os.freemem() / 2 ** 30, ask }) {
  const n = (await fs.readdir(modsDir).catch(() => [])).filter(safeJar).length, want = wanted(total, n);
  const [switches, all, have, options, list] = await Promise.all([openSwitches(dir).catch(() => []), drivers(ask).catch(() => []), want && official() ? gameMemory(dir).catch(() => null) : null, fs.readFile(path.join(dir, 'options.txt'), 'utf8').catch(() => ''), jars().catch(() => null)]);
  const shader = switches.filter((x) => x.id === 'shader'), now = Number(/^renderDistance:(\d{1,3})\s*$/m.exec(options)?.[1] ?? 0), to = shader.length || n > 150 ? 10 : 12;
  let boost = null;
  if (list && !list.some((j) => /optifine/i.test(j.file) || HAVE.some((id) => j.ids.has(id)))) for (const k of BOOST[type] ?? []) if (await newest(BOOSTERS[k].project).catch(() => null)) { boost = BOOSTERS[k]; break; }
  return { strain, full: free < Math.max(1, Math.min(2, total * 0.08)), memory: have !== null && have < want ? { gb: want, own: true } : null, boost, switches: shader, far: now > to ? { now, to } : null, driver: all.find((d) => d.maker) ?? all[0] ?? null };
}

/** Çökme kartının "ne yapabilirim" bilgisi. r: explainCrash çıktısı. */
export async function helpFor(r, { dir, mods = 0, official = () => false, total = os.totalmem() / 2 ** 30, ask } = {}) {
  const out = {};
  if ((r.kind === 'ekran' && r.why !== 'acilmadi') || r.kind === 'bilinmiyor' || (r.kind === 'bellek' && r.why === 'heap')) out.switches = (await openSwitches(dir).catch(() => [])).filter((x) => x.id === 'shader' || (r.kind === 'ekran' && r.why === 'surucu')).sort((a, b) => (b.id === 'flywheel') - (a.id === 'flywheel'));
  if (r.kind === 'ekran') { const all = await drivers(ask).catch(() => []), x = all.find((d) => d.maker === r.gpu) ?? (r.gpu ? null : all.find((d) => d.maker) ?? all[0]); if (x) out.driver = x; }
  if (r.kind === 'bellek') { const gb = betterMemory({ why: r.why, have: r.gb, total, mods }); if (gb) out.memory = { gb, own: official() && (await gameMemory(dir).catch(() => null)) !== null }; }
  return out;
}
