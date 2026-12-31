// Dünyadaki oyuncu kayıtları: oyunda olmayanın eşyalarına bakma, seçilen verileri silme ve silinenleri 14 gün içinde geri getirme.
// Silmeden önce kaydın aynısı kenara konur; dosyalara yalnız o oyuncu oyunda değilken dokunulur.
import fs from 'node:fs/promises';
import path from 'node:path';
import { writeAtomic } from './mods.js';
import { get, num, readNbt, str, writeNbt } from './nbt.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, NAME = /^\w{1,16}$/;
const DATA = ['players/data', 'playerdata'], ADV = ['players/advancements', 'advancements'];
export const PARTS = ['esya', 'seviye', 'konum', 'basarim'];
const KEEP_MS = 14 * 24 * 3600 * 1000;
const at = (dir, ...n) => path.join(dir, ...n.flatMap((x) => x.split('/')));
const first = async (world, dirs, name) => { for (const d of dirs) { const f = at(world, d, name); if ((await fs.stat(f).catch(() => null))?.isFile()) return f; } return null; };

/** Bu dünyada kaydı olan ve adı bilinen oyuncular, en son oynayan başta: [{ id, name, at }] */
export async function knownPlayers(dir) {
  const list = await fs.readFile(path.join(dir, 'usercache.json'), 'utf8').then(JSON.parse).catch(() => []), out = [];
  for (const x of (Array.isArray(list) ? list : []).slice(0, 500)) {
    const id = String(x?.uuid ?? '').toLowerCase();
    if (!NAME.test(x?.name ?? '') || !UUID.test(id) || out.some((y) => y.name === x.name)) continue;
    const f = await first(path.join(dir, 'world'), DATA, `${id}.dat`);
    if (f) out.push({ id, name: x.name, at: Math.round((await fs.stat(f)).mtimeMs) });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, 100);
}
/** Dünyada kaydı olan herkesin kimliği; adı bilinmeyenler de. */
export async function allPlayers(world) {
  const out = new Set();
  for (const d of DATA) for (const n of await fs.readdir(at(world, d)).catch(() => [])) if (n.endsWith('.dat') && UUID.test(n.slice(0, -4))) out.add(n.slice(0, -4));
  return [...out].slice(0, 500);
}
export async function readPlayer(world, id) {
  const f = UUID.test(id) && await first(world, DATA, `${id}.dat`);
  if (!f) throw new Error('OYUNCU_YOK');
  return { file: f, ...readNbt(await fs.readFile(f)) };
}
/** Can, açlık, seviye ve yer; dosyadan. */
export function facts(root) {
  const p = get(root, 'Pos'), d = get(root, 'Dimension'), pos = p?.t === 9 && p.v.length === 3 ? p.v.map((x) => Math.floor(num(x))) : null;
  return { hp: num(get(root, 'Health')), food: num(get(root, 'foodLevel')), xp: num(get(root, 'XpLevel')), pos: pos?.every(Number.isFinite) ? pos : null, dim: str(d) ?? { 0: 'minecraft:overworld', '-1': 'minecraft:the_nether', 1: 'minecraft:the_end' }[num(d)] ?? null };
}
/** Oyuncunun yatağının (yeniden doğma noktasının) yeri: { d, x, z } ya da null. */
export function bed(root) {
  const D = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 }, r = get(root, 'respawn'), p = get(r, 'pos');
  if (p?.t === 11 && p.v.length === 3) return { d: D[str(get(r, 'dimension'))] ?? 0, x: Number(p.v[0]), z: Number(p.v[2]) };
  const x = num(get(root, 'SpawnX')), z = num(get(root, 'SpawnZ'));
  return x === null || z === null ? null : { d: D[str(get(root, 'SpawnDimension'))] ?? 0, x, z };
}
/** Dünyanın doğma noktası; level.dat'tan. */
export async function spawn(world) {
  const data = get(readNbt(await fs.readFile(path.join(world, 'level.dat'))).root, 'Data');
  const xyz = ['SpawnX', 'SpawnY', 'SpawnZ'].map((k) => num(get(data, k))), p = get(data, 'spawn', 'pos');
  if (xyz.every((n) => n !== null)) return xyz;
  if (p?.t === 11 && p.v.length === 3) return p.v;
  throw new Error('KONUM_YOK');
}
const dbl = (v) => ({ t: 6, v });
/** Yatağın yanı, yüksekliğiyle: [x, y, z]; yalnız Dünya'daysa. */
function bedSpot(root) {
  const b = bed(root), p = get(root, 'respawn', 'pos'), y = p?.t === 11 ? Number(p.v[1]) : num(get(root, 'SpawnY'));
  return b?.d === 0 && y !== null ? [b.x, y, b.z] : null;
}
/** Yatağının yanına, yatağı yoksa dünyanın doğma noktasına alır; eşyasına ve seviyesine dokunmaz. */
export async function bringHome(world, id) {
  const f = await readPlayer(world, id), b = bedSpot(f.root);
  move(f.root, b ? [b[0], b[1] + 0.6, b[2]] : await spawn(world));
  await writeAtomic(f.file, writeNbt(f));
  await fs.rm(`${f.file}_old`, { force: true });
}
const PLACE = ['Pos', 'Motion', 'Dimension', 'FallDistance', 'fall_distance', 'RootVehicle', 'SpawnX', 'SpawnY', 'SpawnZ', 'SpawnDimension', 'SpawnForced', 'SpawnAngle', 'respawn'];
/** Oyuncuyu verilen yere koyar; yatağına, eşyasına ve seviyesine dokunmaz. */
function move(root, [x, y, z]) {
  const m = root.v;
  m.set('Pos', { t: 9, of: 6, v: [x + 0.5, y, z + 0.5].map(dbl) });
  m.set('Motion', { t: 9, of: 6, v: [0, 0, 0].map(dbl) });
  if (m.has('Dimension')) m.set('Dimension', m.get('Dimension').t === 8 ? { t: 8, v: 'minecraft:overworld' } : { t: 3, v: 0 });
  m.delete('RootVehicle');
  if (m.has('FallDistance')) m.set('FallDistance', { ...m.get('FallDistance'), v: 0 });
  if (m.has('fall_distance')) m.set('fall_distance', dbl(0));
}
function clean(root, parts, home) {
  const m = root.v, drop = (...k) => k.forEach((x) => m.delete(x)), zero = (k) => { if (m.has(k)) m.set(k, { ...m.get(k), v: 0 }); };
  if (parts.includes('esya')) { for (const k of ['Inventory', 'EnderItems']) if (m.has(k)) m.set(k, { t: 9, of: 0, v: [] }); drop('equipment', 'SelectedItem'); }
  if (parts.includes('seviye')) ['XpLevel', 'XpP', 'XpTotal', 'Score'].forEach(zero);
  if (parts.includes('konum')) {
    move(root, home);
    drop('SpawnX', 'SpawnY', 'SpawnZ', 'SpawnDimension', 'SpawnForced', 'SpawnAngle', 'respawn');
  }
}

export class PlayerTrash {
  /** root: silinenlerin durduğu klasör. */
  constructor({ root, now = Date.now }) { Object.assign(this, { root, now }); }
  dir(world) { if (!UUID.test(world)) throw new Error('DUNYA_YOK'); return path.join(this.root, world); }
  /** Geri getirilebilecekler, yeniden eskiye. 14 günü geçenler silinir. */
  async list(world) {
    const out = [];
    for (const n of await fs.readdir(this.dir(world)).catch(() => [])) {
      const dir = path.join(this.dir(world), n), t = Number(n);
      if (!/^\d{10,16}$/.test(n)) continue;
      if (this.now() - t > KEEP_MS) { await fs.rm(dir, { recursive: true, force: true }); continue; }
      const j = await fs.readFile(path.join(dir, 'bilgi.json'), 'utf8').then(JSON.parse).catch(() => null);
      if (j && UUID.test(j.id) && NAME.test(j.name ?? '')) out.push({ at: t, id: j.id, name: j.name, parts: PARTS.filter((p) => j.parts?.includes(p)) });
    }
    return out.sort((a, b) => b.at - a.at);
  }
  /** Şu anki kaydı kenara koyar. */
  async keep(worldId, world, p, parts) {
    const stamp = this.now(), dir = path.join(this.dir(worldId), String(stamp)), files = [];
    await fs.mkdir(dir, { recursive: true });
    for (const [dirs, ext] of [[DATA, 'dat'], [ADV, 'json']]) {
      const f = await first(world, dirs, `${p.id}.${ext}`);
      if (f) { await fs.copyFile(f, path.join(dir, `kayit.${ext}`)); files.push(ext); }
    }
    if (!files.length) { await fs.rm(dir, { recursive: true, force: true }); throw new Error('OYUNCU_YOK'); }
    await writeAtomic(path.join(dir, 'bilgi.json'), JSON.stringify({ id: p.id, name: p.name, parts }));
    return stamp;
  }
  /** Seçilen verileri siler; önce yedeği alınır. */
  async wipe(worldId, world, p, parts) {
    const todo = PARTS.filter((x) => parts.includes(x));
    if (!todo.length) throw new Error('Geçersiz istek.');
    const f = await readPlayer(world, p.id), home = todo.includes('konum') ? await spawn(world) : null;
    const stamp = await this.keep(worldId, world, p, todo);
    if (todo.some((x) => x !== 'basarim')) {
      clean(f.root, todo, home);
      await writeAtomic(f.file, writeNbt(f));
      await fs.rm(`${f.file}_old`, { force: true }); // oyun bozuk sanırsa eskisini açmasın
    }
    if (todo.includes('basarim')) {
      const a = await first(world, ADV, `${p.id}.json`);
      // Dosya silinirse kişinin öteki kimliğindeki kopyası geri gelir; bu yüzden boşaltılır.
      if (a) { const v = await fs.readFile(a, 'utf8').then(JSON.parse).then((j) => j.DataVersion, () => null); await writeAtomic(a, JSON.stringify(Number.isInteger(v) ? { DataVersion: v } : {})); }
    }
    return stamp;
  }
  /** Takılan oyuncuyu yatağının yanına alır. Yatağı yoksa, başka boyuttaysa ya da takıldığı yerin dibindeyse dünyanın doğma noktasına. */
  async rescue(worldId, world, p) {
    const f = await readPlayer(world, p.id), { pos, dim } = facts(f.root), b = bedSpot(f.root), near = b && dim === 'minecraft:overworld' && pos && Math.hypot(b[0] - pos[0], b[1] - pos[1], b[2] - pos[2]) < 48;
    const home = b && !near ? [b[0], b[1] + 0.6, b[2]] : await spawn(world);
    await this.keep(worldId, world, p, ['konum']);
    move(f.root, home);
    await writeAtomic(f.file, writeNbt(f));
    await fs.rm(`${f.file}_old`, { force: true });
    return b && !near ? 'yatak' : 'dogma';
  }
  /** Silinenleri aynen geri koyar; şimdiki hâli de kenara konur. */
  async restore(worldId, world, stamp) {
    const x = (await this.list(worldId)).find((y) => y.at === stamp);
    if (!x) throw new Error('YEDEK_YOK');
    const dir = path.join(this.dir(worldId), String(stamp)), f = await readPlayer(world, x.id);
    await this.keep(worldId, world, x, PARTS);
    if (x.parts.every((p) => p === 'konum')) {
      // Yalnız yeri değiştirilenin sonradan topladığı eşyalar kalır.
      const old = readNbt(await fs.readFile(path.join(dir, 'kayit.dat'))).root;
      for (const k of PLACE) if (old.v.has(k)) f.root.v.set(k, old.v.get(k)); else f.root.v.delete(k);
      await writeAtomic(f.file, writeNbt(f));
      await fs.rm(`${f.file}_old`, { force: true });
    } else if (x.parts.some((p) => p !== 'basarim')) { readNbt(await fs.readFile(path.join(dir, 'kayit.dat'))); await writeAtomic(f.file, await fs.readFile(path.join(dir, 'kayit.dat'))); await fs.rm(`${f.file}_old`, { force: true }); }
    const old = await fs.readFile(path.join(dir, 'kayit.json')).catch(() => null), a = await first(world, ADV, `${x.id}.json`);
    if (old && a && x.parts.includes('basarim')) await writeAtomic(a, old);
    await fs.rm(dir, { recursive: true, force: true });
    return x;
  }
}
