// Nether'ı ya da End'i yenileme: o boyutun dosyaları silinir, gidilince oyun aynı tohumla yeniden oluşturur. Diğer boyutlara dokunulmaz.
// Sunucu kapalıyken, dünya yedeklendikten sonra çağrılır (mc-panel.js).
import fs from 'node:fs/promises';
import path from 'node:path';
import { writeAtomic } from './mods.js';
import { get, readNbt, writeNbt } from './nbt.js';
import { allPlayers, bringHome, facts, readPlayer } from './player-data.js';
import { files } from './worlds.js';

export const RENEW = { nether: { id: 'minecraft:the_nether', dirs: ['DIM-1', 'dimensions/minecraft/the_nether'] }, end: { id: 'minecraft:the_end', dirs: ['DIM1', 'dimensions/minecraft/the_end'] } };
const wipe = (p) => fs.rm(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });

/** Boyutun diskteki boyu; henüz kimse gitmediyse 0. */
export async function sizeOfPlace(world, place) {
  let size = 0, land = false;
  for (const d of RENEW[place].dirs) for (const f of await files(path.join(world, ...d.split('/'))).catch(() => [])) { size += f.size; if (f.name.startsWith('region/')) land = true; }
  return land ? size : 0;
}
/** Ender Dragon savaşının kaydı 26.1'den önce level.dat'tadır; silinince savaş baştan başlar. */
async function forgetFight(world) {
  const file = path.join(world, 'level.dat'), l = readNbt(await fs.readFile(file)), data = get(l.root, 'Data');
  const held = [data, get(data, 'DimensionData', '1')].filter((x) => x?.t === 10 && x.v.has('DragonFight')); // 1.16'dan önce DimensionData içindeydi
  if (!held.length) return;
  for (const x of held) x.v.delete('DragonFight');
  await writeAtomic(file, writeNbt(l));
}
/** İçerideki oyuncular yatağının yanına ya da doğma noktasına alınır; yoksa yeni arazinin içinde uyanırlardı. */
export async function renew(world, place) {
  const { id, dirs } = RENEW[place];
  for (const p of await allPlayers(world)) if (facts((await readPlayer(world, p)).root).dim === id) await bringHome(world, p);
  if (place === 'end') await forgetFight(world);
  for (const d of dirs) await wipe(path.join(world, ...d.split('/')));
}
