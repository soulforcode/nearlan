// İndirilen .zip dosyasının ne olduğunu içine bakarak anlar: harita, CurseForge mod paketi, shader ya da doku paketi.
// Zip güvenilmez sayılır: burada yalnızca liste ve birkaç küçük dosya okunur, hiçbir şey açılmaz.
import fs from 'node:fs/promises';
import path from 'node:path';
import { readZipEntries, readZipFile } from './download.js';
import { readLevel } from './level-dat.js';
import { curseTitle, readCurse } from './curse-names.js';
import { cleanWorldName } from './world-info.js';

const JUNK = /^(__MACOSX|\.git)\//i, MAX_WORLDS = 5, DEEP = 5;
export const NEVER = /\.(exe|msi|msix|appx|bat|cmd|com|scr|pif|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|lnk|url|reg|dll|cpl|jar|class|so|dylib|sh|py)$/i;
/** "Kale (1).zip" ve "Kale.zip" aynı dosyadır. */
export const nameOfZip = (file) => String(file).replace(/\.zip$/i, '').replace(/\s*\(\d+\)$/, '');
const plain = (s) => curseTitle(s) || 'Minecraft';

/** Dönüş: { what: 'harita'|'paket'|'shader'|'doku', title, … }; tanınmayan zip için null. Yarım dosyada hata verir. */
export async function readBundle(file) {
  const fh = await fs.open(file, 'r');
  try {
    const all = (await readZipEntries(fh)).filter((e) => !e.name.endsWith('/') && !JUNK.test(e.name)), at = (n) => all.find((e) => e.name === n), own = plain(nameOfZip(path.basename(file)));
    const manifest = at('manifest.json');
    if (manifest) {
      const list = at('modlist.html'), text = async (e, max) => (e ? (await readZipFile(fh, e, max)).toString('utf8') : '');
      const p = readCurse(await text(manifest, 8 * 1024 * 1024).then((s) => JSON.parse(s.replace(/^\uFEFF/, ''))).catch(() => null), await text(list, 8 * 1024 * 1024).catch(() => ''));
      if (p) return { what: 'paket', ...p, title: p.title || own };
    }
    const levels = all.filter((e) => /(^|\/)level\.dat$/.test(e.name)).map((e) => ({ e, dir: e.name.slice(0, -9), deep: e.name.split('/').length }));
    const top = Math.min(...levels.map((l) => l.deep)), worlds = [];
    if (top <= DEEP) for (const { e, dir } of levels.filter((l) => l.deep === top).slice(0, MAX_WORLDS)) {
      const info = await readZipFile(fh, e, 16 * 1024 * 1024).then(readLevel).catch(() => null);
      if (info) worlds.push({ dir, name: cleanWorldName(info.name || dir.split('/').at(-2) || own), mc: info.mc ?? null, size: all.reduce((n, x) => n + (x.name.startsWith(dir) ? x.size : 0), 0) });
    }
    if (worlds.length) return { what: 'harita', title: worlds.length > 1 ? own : worlds[0].name, worlds, mc: worlds[0].mc };
    if (all.some((e) => /^([^/]+\/)?shaders\/./.test(e.name))) return { what: 'shader', title: own };
    if (at('pack.mcmeta') && all.some((e) => e.name.startsWith('assets/'))) return { what: 'doku', title: own };
    return null;
  } finally { await fh.close(); }
}
