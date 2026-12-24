// Kişinin kullandığı Minecraft launcher'ı: bilinen yerlere, Başlat menüsüne ve masaüstüne bakar. Yalnızca açar, hiçbir şeyini değiştirmez.
import fs from 'node:fs/promises';
import path from 'node:path';

export const STORE = 'Microsoft.4297127D64EC6_8wekyb3d8bbwe';
/** own: modları .minecraft'tan değil kendi klasöründen yükler. */
const KNOWN = [
  ['resmi', 'Minecraft Launcher', /^minecraft launcher\b/i, false],
  ['tlauncher', 'TLauncher', /^tlauncher\b/i, false],
  ['legacy', 'Legacy Launcher', /^legacy ?launcher\b/i, false],
  ['sklauncher', 'SKlauncher', /^sk ?launcher\b/i, false],
  ['prism', 'Prism Launcher', /^prism ?launcher\b/i, true],
  ['multimc', 'MultiMC', /^multimc\b/i, true],
  ['modrinth', 'Modrinth App', /^modrinth( app)?\b/i, true],
  ['curseforge', 'CurseForge', /^curseforge\b/i, true],
  ['atlauncher', 'ATLauncher', /^atlauncher\b/i, true],
  ['gdlauncher', 'GDLauncher', /^gdlauncher\b/i, true],
  ['ftb', 'FTB App', /^ftb( electron)? app\b/i, true],
  ['technic', 'Technic Launcher', /^technic ?launcher\b/i, true],
  ['lunar', 'Lunar Client', /^lunar ?client\b/i, true],
  ['badlion', 'Badlion Client', /^badlion ?client\b/i, true],
  ['feather', 'Feather', /^feather( ?(launcher|client))?\b/i, true],
  ['labymod', 'LabyMod', /^labymod\b/i, true],
];
const RUNS = /\.(exe|lnk|jar)$/i, SETUP = /install|setup|kurulum|kald[ıi]r|updater/i;
const isFile = async (f) => Boolean((await fs.stat(f).catch(() => null))?.isFile());
const isDir = async (f) => Boolean((await fs.stat(f).catch(() => null))?.isDirectory());

/** Dosya adından hangi launcher olduğunu anlar; kurulum programlarını saymaz. */
export function recognize(file) {
  const name = path.basename(file).replace(RUNS, '');
  return RUNS.test(file) && !SETUP.test(name) ? KNOWN.find(([, , re]) => re.test(name)) ?? null : null;
}
async function shortcuts(dir, depth) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (depth > 0) out.push(...await shortcuts(f, depth - 1)); } else if (recognize(f)) out.push(f);
  }
  return out;
}

/**
 * Bulunan launcher'lar: [{ id, name, own, file }]. file null ise Microsoft Store sürümüdür.
 * env: { appData, localAppData, programFilesX86, menus: [klasör], desktops: [klasör], custom: kişinin gösterdiği dosya }
 */
export async function findLaunchers({ appData, localAppData, programFilesX86, menus = [], desktops = [], custom = null }) {
  const out = new Map(), add = ([id, name, , own], file) => { if (!out.has(id)) out.set(id, { id, name, own, file }); }, by = (id) => KNOWN.find((k) => k[0] === id);
  if (localAppData && await isDir(path.join(localAppData, 'Packages', STORE))) add(by('resmi'), null);
  for (const [id, ...at] of [['resmi', programFilesX86, 'Minecraft Launcher', 'MinecraftLauncher.exe'], ['tlauncher', appData, '.minecraft', 'TLauncher.exe'], ['prism', localAppData, 'Programs', 'PrismLauncher', 'prismlauncher.exe']]) {
    if (at[0] && await isFile(path.join(...at))) add(by(id), path.join(...at));
  }
  for (const f of [...(await Promise.all(menus.map((d) => shortcuts(d, 2)))).flat(), ...(await Promise.all(desktops.map((d) => shortcuts(d, 0)))).flat()]) add(recognize(f), f);
  if (await usable(custom)) out.set('kendi', { id: 'kendi', name: path.basename(custom).replace(RUNS, ''), own: recognize(custom)?.[3] ?? false, file: custom });
  return [...out.values()];
}
/** Kişinin seçtiği dosya launcher olarak açılabilir mi? */
export const usable = async (file) => typeof file === 'string' && path.isAbsolute(file) && RUNS.test(file) && await isFile(file);

/** Hangisi açılacak: kişinin seçtiği, o yoksa bulunan tek launcher. Belli değilse null; o zaman sorulur. */
export const choose = (list, picked) => list.find((l) => l.id === picked) ?? (list.length === 1 ? list[0] : null);
