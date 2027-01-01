// Sunucudaki modların sandık listeleri: hangi mod paketi olursa olsun mod dosyalarının içinden okunur. İnternete sorulmaz, kod çalıştırılmaz.
import fs from 'node:fs/promises';
import path from 'node:path';
import { readZipEntries, readZipFile } from './download.js';

const ID = /^[a-z0-9_.-]{1,64}:[a-z0-9_./-]{1,160}$/; // komuta girecekleri için
const FILE = /^data\/([a-z0-9_.-]+)\/loot_tables?\/(.+)\.json$/;
const CHEST = /(^|\/)chests?\/|chest|crate|loot_?box|supply/, SKIP = /^(blocks|entities|gameplay|archaeology|pots|spawners|shearing|equipment)\/|(^|\/)(inject\w*|modifiers?|empty)(\/|$)/;
/** Zombi oyununda çıkabilecek mod canlıları; patlayan, dev ya da boss olanlar alınmaz. */
const ZOMBIE = /^entities\/(?:.*\/)?(\w*(?:zombie|infected|undead)\w*)$/, NOT = /boss|king|horse|villager|piglin|giant|baby|corpse|dog|dragon|juggernaut|explo|bomb/;
const LIMIT = 6000;

/** Listedeki eşyalar: toplam ve modlardan gelenler. */
export function count(j, out = { all: 0, mod: 0 }, d = 0) {
  if (d > 24 || !j || typeof j !== 'object') return out;
  if (!Array.isArray(j) && /^(minecraft:)?item$/.test(j.type ?? '') && typeof j.name === 'string') { out.all++; if (j.name.includes(':') && !j.name.startsWith('minecraft:')) out.mod++; }
  for (const v of Object.values(j)) if (v && typeof v === 'object') count(v, out, d + 1);
  return out;
}

async function* inZip(file) {
  const fh = await fs.open(file, 'r');
  try { for (const e of await readZipEntries(fh)) yield [e.name, () => readZipFile(fh, e)]; } finally { await fh.close(); }
}
/** Açık klasörde yalnız data'nın içi gezilir: KubeJS klasöründe binlerce resim olabilir. */
async function* inFolder(dir, at = 'data', d = 0) {
  for (const e of d > 12 ? [] : await fs.readdir(path.join(dir, at), { withFileTypes: true }).catch(() => [])) {
    const n = `${at}/${e.name}`;
    if (e.isDirectory()) yield* inFolder(dir, n, d + 1); else if (e.isFile()) yield [n, () => fs.readFile(path.join(dir, n))];
  }
}

/** Açık sunucunun klasörü → { lists: [{ id, all, mod }], mobs: ["ad:kosan_zombie"], mods: kaç moddan }. Mod eşyası olmayan listeler alınmaz. */
export async function readLoot(home, note = () => {}) {
  const lists = new Map(), mobs = new Set(), names = async (d) => (await fs.readdir(path.join(home, d), { withFileTypes: true }).catch(() => []));
  const from = [...(await names('mods')).filter((e) => e.isFile() && e.name.endsWith('.jar')).slice(0, 1000).map((e) => inZip(path.join(home, 'mods', e.name))),
    ...(await names('world/datapacks')).slice(0, 200).map((e) => (e.isDirectory() ? inFolder(path.join(home, 'world', 'datapacks', e.name)) : e.name.endsWith('.zip') ? inZip(path.join(home, 'world', 'datapacks', e.name)) : null)).filter(Boolean),
    inFolder(path.join(home, 'kubejs'))];
  let n = 0;
  for (const files of from) {
    try {
      for await (const [name, read] of files) {
        const m = FILE.exec(name), z = m && ZOMBIE.exec(m[2]);
        if (z && m[1] !== 'minecraft' && !NOT.test(m[2])) mobs.add(`${m[1]}:${z[1]}`);
        const id = m && `${m[1]}:${m[2]}`;
        if (!m || SKIP.test(m[2]) || !CHEST.test(m[2]) || !ID.test(id) || ++n > LIMIT) continue;
        try { const c = count(JSON.parse(String(await read()).replace(/^\uFEFF/, ''))); if (c.mod) lists.set(id, { id, ...c }); else lists.delete(id); } catch { /* bozuk liste alınmaz */ }
      }
    } catch (e) { note(`sandik listesi: ${e.message}`); }
  }
  return { lists: [...lists.values()], mobs: [...mobs].filter((x) => ID.test(x)).slice(0, 40), mods: new Set([...lists.keys()].map((x) => x.split(':')[0])).size };
}

/** Bir liste seçer. Binlerce listesi olan mod ötekileri bastırmasın diye önce mod, sonra liste seçilir. */
export function pickList(lists, random = Math.random) {
  const by = Map.groupBy(lists, (x) => x.id.split(':')[0]), w = [...by].map(([, l]) => [l, Math.sqrt(l.length)]);
  let r = random() * w.reduce((s, x) => s + x[1], 0);
  const l = (w.find((x) => (r -= x[1]) < 0) ?? w.at(-1))?.[0];
  return l ? l[Math.floor(random() * l.length)].id : null;
}
