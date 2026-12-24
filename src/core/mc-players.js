// Oyuncu kayıtları (eşya, konum, başarımlar) sunucuya geçince kaybolmasın.
// Orijinal hesaplarda kimlik Mojang'dan gelir (4. sürüm UUID); hesap denetimi kapalı sunucu ise kimliği oyuncu adından türetir (3. sürüm).
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-([0-9a-f])[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const stat = (f) => fs.stat(f).catch(() => null);
/** 26.1'den beri "players" altında, öncesinde dünyanın kökünde. */
const PLACES = [['players/data', 'dat'], ['players/advancements', 'json'], ['players/stats', 'json'], ['playerdata', 'dat'], ['advancements', 'json'], ['stats', 'json']];

export function offlineId(name) {
  const h = createHash('md5').update(`OfflinePlayer:${name}`).digest();
  h[6] = (h[6] & 0x0f) | 0x30;
  h[8] = (h[8] & 0x3f) | 0x80;
  const s = h.toString('hex');
  return [s.slice(0, 8), s.slice(8, 12), s.slice(12, 16), s.slice(16, 20), s.slice(20)].join('-');
}

/** Dünyada kaydı olan oyuncular, en son oynayan başta: [{ id, version, at }] */
export async function players(world) {
  const out = [];
  for (const d of ['players/data', 'playerdata']) {
    for (const n of await fs.readdir(path.join(world, d)).catch(() => [])) {
      const id = n.replace(/\.dat$/, '').toLowerCase(), v = UUID.exec(id)?.[1];
      if (v && n.endsWith('.dat')) out.push({ id, version: Number(v), at: (await stat(path.join(world, d, n)))?.mtimeMs ?? 0 });
    }
  }
  return out.sort((a, b) => b.at - a.at);
}
/** Dünya hangi hesaplarla oynanmış? true: orijinal, false: ad ile, null: bilinmiyor. */
export async function guessOnline(world) {
  const last = (await players(world)).find((p) => p.version === 3 || p.version === 4);
  return last ? last.version === 4 : null;
}

/** Oyunun kendi tuttuğu ad - kimlik listesi. */
async function names(files) {
  const out = new Map();
  for (const f of files) {
    const list = await fs.readFile(f, 'utf8').then(JSON.parse).catch(() => []);
    for (const x of Array.isArray(list) ? list : []) if (typeof x?.name === 'string' && /^\w{1,16}$/.test(x.name) && UUID.test(x.uuid)) out.set(x.uuid.toLowerCase(), x.name);
  }
  return out;
}
async function copyPlayer(world, from, to, newer) {
  let did = false;
  for (const [d, ext] of PLACES) {
    const a = path.join(world, d, `${from}.${ext}`), b = path.join(world, d, `${to}.${ext}`), [x, y] = [await stat(a), await stat(b)];
    if (!x || (y && !(newer && x.mtimeMs > y.mtimeMs))) continue;
    await fs.copyFile(a, b);
    did = true;
  }
  return did;
}
/** Hesap denetimi kapalı sunucudan önce: orijinal kimlikle duran kayıtlar ada göre türetilen kimliğe de kopyalanır. Dönüş: [[4. sürüm, 3. sürüm]] */
export async function toOffline(world, caches) {
  const known = await names(caches), pairs = [];
  for (const p of await players(world)) {
    const name = p.version === 4 && known.get(p.id);
    if (!name) continue;
    const to = offlineId(name);
    await copyPlayer(world, p.id, to, false);
    pairs.push([p.id, to]);
  }
  return pairs;
}
/** Sunucu kapanınca: sunucuda ilerleyen kayıt, oyuncunun tek oyunculudaki kaydına da yazılır. */
export async function fromOffline(world, pairs) { for (const [id, off] of pairs ?? []) if (UUID.test(id) && UUID.test(off)) await copyPlayer(world, off, id, true); }
