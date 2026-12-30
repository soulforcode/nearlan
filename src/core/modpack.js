// Modrinth mod paketi (.mrpack) okuyucu. Paketin içindeki her şey güvenilmez sayılır:
// modlar yalnızca Modrinth kimlikleriyle alınır, ayar dosyaları yalnızca bilinen klasörlere girer, çalıştırılabilir dosya kopyalanmaz.
import fs from 'node:fs/promises';
import path from 'node:path';
import { hashFile, unzip } from './download.js';
import { isLoaderVersion, isMcVersion } from './mod-list.js';

const FROM = /^https:\/\/cdn\.modrinth\.com\/data\/([A-Za-z0-9]{8})\/versions\/([A-Za-z0-9]{8})\/[^/]+$/;
const LOADER_KEYS = { fabric: 'fabric-loader', neoforge: 'neoforge', forge: 'forge' };
const DIRS = new Set(['config', 'defaultconfigs', 'kubejs', 'scripts', 'resourcepacks', 'shaderpacks', 'datapacks', 'global_packs', 'global_resource_packs', 'global_data_packs', 'openloader', 'patchouli_books', 'tacz', 'customnpcs']);
/** Paketlerden alınan klasörler; modlar ayrıca alınır. */
export const packDir = (name) => DIRS.has(name.toLowerCase());
const NEVER = /\.(exe|msi|msix|appx|bat|cmd|com|scr|pif|ps1|psm1|vbs|vbe|jse|wsf|wsh|hta|lnk|url|reg|dll|cpl|jar|class|so|dylib|sh|py)$/i;
const MAX_TOTAL = 1024 ** 3;

/** Paketin içindeki yoldan Minecraft klasöründeki yol; alınmayacaksa null. */
export function overridePath(name) {
  const parts = name.split('/'), root = parts.shift();
  if (!['overrides', 'client-overrides'].includes(root) || parts.length < 2) return null;
  const top = parts[0].toLowerCase(), last = parts.at(-1);
  if (top === 'mods') return parts.length === 2 && /\.jar$/i.test(last) ? `mods/${last}` : null;
  if (!DIRS.has(top) || NEVER.test(last) || (/\.js$/i.test(last) && top !== 'kubejs')) return null;
  return parts.join('/');
}

/** Dizin dosyasını okur: { mc, type, loader, mods, looks, other } */
export function readIndex(x) {
  if (x?.formatVersion !== 1 || x.game !== 'minecraft' || !Array.isArray(x.files) || x.files.length > 2000 || !x.dependencies) throw new Error('PAKET_BOZUK');
  const mc = x.dependencies.minecraft, type = Object.keys(LOADER_KEYS).find((k) => x.dependencies[LOADER_KEYS[k]]);
  if (!isMcVersion(mc)) throw new Error('PAKET_BOZUK');
  if (!type || !isLoaderVersion(x.dependencies[LOADER_KEYS[type]], type)) throw new Error('PAKET_YUKLEYICI');
  const mods = [], looks = [], other = [], seen = new Set();
  for (const f of x.files) {
    if (f?.env?.client === 'unsupported' || typeof f?.path !== 'string') continue;
    const [folder, file] = [f.path.split('/')[0], f.path.split('/').at(-1)];
    const m = (Array.isArray(f.downloads) ? f.downloads : []).map((u) => FROM.exec(String(u))).find(Boolean);
    const kind = { mods: 'mod', shaderpacks: 'shader', resourcepacks: 'doku' }[folder];
    if (!m || !kind || seen.has(m[1])) { if (kind === 'mod') other.push(file); continue; }
    seen.add(m[1]);
    (kind === 'mod' ? mods : looks).push(kind === 'mod' ? { project: m[1], version: m[2] } : { kind, project: m[1], version: m[2] });
  }
  if (!mods.length) throw new Error('PAKET_BOZUK');
  return { mc, type, loader: x.dependencies[LOADER_KEYS[type]], mods, looks, other };
}

/** Doğrulanmış .mrpack dosyasını dir içine açar. files: ayar dosyaları, jars: paketin içinde gelen modlar. */
export async function openPack(file, dir) {
  await fs.rm(dir, { recursive: true, force: true });
  try {
    await unzip(file, dir, { maxTotal: MAX_TOTAL, maxFiles: 20000, select: (n) => (n === 'modrinth.index.json' ? n : overridePath(n) && n) });
  } catch (e) { throw /^ZIP_/.test(e.message) ? new Error('PAKET_BOZUK', { cause: e }) : e; }
  const index = readIndex(await fs.readFile(path.join(dir, 'modrinth.index.json'), 'utf8').then(JSON.parse).catch(() => null));
  const by = new Map();
  for (const root of ['overrides', 'client-overrides']) { // ikincisi önceliklidir
    const base = path.join(dir, root);
    for (const e of await fs.readdir(base, { recursive: true, withFileTypes: true }).catch(() => [])) {
      if (!e.isFile()) continue;
      const src = path.join(e.parentPath, e.name), rel = overridePath(`${root}/${path.relative(base, src).replaceAll('\\', '/')}`);
      if (rel) by.set(rel.toLowerCase(), { rel, src, sha512: await hashFile(src, 'sha512'), size: (await fs.stat(src)).size });
    }
  }
  const all = [...by.values()];
  return { ...index, files: all.filter((f) => !f.rel.startsWith('mods/')), jars: all.filter((f) => f.rel.startsWith('mods/')).map((f) => ({ ...f, file: path.basename(f.rel) })) };
}
