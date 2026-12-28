// Oyuncunun üstündeki eşyalar: oyunun verisinden ekrana gidecek sade liste ve eşyayı aynen geri veren komutlar.
import { get, num, parseSnbt, str, toSnbt } from './nbt.js';

const ID = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;
export const isItemId = (s) => typeof s === 'string' && s.length <= 200 && ID.test(s);
/** Yer: 0-8 el altı, 9-35 çanta, 100-103 zırh (bot, pantolon, göğüslük, miğfer), -106 diğer el. Ender sandığı 0-26. */
const EQUIP = { feet: 100, legs: 101, chest: 102, head: 103, offhand: -106 };
export const PLACES = ['ustunde', 'ender'];

/** Minecraft'ın adı metin ya da JSON olur; ekranda düz yazı görünür. */
function plain(x) {
  let s = str(x);
  if (s === null) return x?.t === 10 ? str(get(x, 'text')) : null;
  if (/^\s*["{[]/.test(s)) { try { const j = JSON.parse(s); s = typeof j === 'string' ? j : [j?.text, ...(Array.isArray(j?.extra) ? j.extra.map((e) => (typeof e === 'string' ? e : e?.text)) : [])].filter((y) => typeof y === 'string').join(''); } catch { /* düz ad */ } }
  return s.replace(/§./g, '').replace(/[\p{Cc}]/gu, '').slice(0, 80) || null;
}
const enchants = (x) => {
  if (!x) return [];
  // 1.20.4 ve öncesi: [{id, lvl}]; 1.20.5: {levels: {id: n}}; 1.21.5: {id: n}
  if (x.t === 9) return x.v.map((e) => [str(get(e, 'id')), num(get(e, 'lvl'))]);
  return x.t === 10 ? [...(get(x, 'levels') ?? x).v].map(([k, v]) => [k, num(v)]) : [];
};
/** Tek eşya: { slot, id, n, name, dmg, ench, raw }. raw: sunucuya geri verilirken kullanılan hâli. */
export function readItem(x, slot = num(get(x, 'Slot'))) {
  const id = str(get(x, 'id')), n = num(get(x, 'count') ?? get(x, 'Count')) ?? 1;
  if (!isItemId(id) || id === 'minecraft:air' || n <= 0 || slot === null) return null;
  const tag = get(x, 'tag'), c = get(x, 'components');
  const ench = enchants(c ? get(c, 'minecraft:enchantments') ?? get(c, 'minecraft:stored_enchantments') : get(tag, 'Enchantments') ?? get(tag, 'StoredEnchantments') ?? get(tag, 'ench'));
  return { slot, id, n, name: plain(c ? get(c, 'minecraft:custom_name') : get(tag, 'display', 'Name')), dmg: num(c ? get(c, 'minecraft:damage') : get(tag, 'Damage')) || 0, ench: ench.filter(([k, l]) => typeof k === 'string' && l > 0).slice(0, 20).map(([k, l]) => [k.slice(0, 80), l]), raw: x };
}
const readList = (x) => (x?.t === 9 ? x.v.map((y) => readItem(y)).filter(Boolean) : []);
/** Oyuncunun verisinden (dosya ya da konsol) iki liste. equipment: 1.21.5'ten beri zırhın yeri. */
export function readBags(root) {
  const worn = get(root, 'equipment');
  return { ustunde: [...readList(get(root, 'Inventory')), ...Object.entries(EQUIP).map(([k, s]) => { const e = get(worn, k); return e ? readItem(e, s) : null; }).filter(Boolean)], ender: readList(get(root, 'EnderItems')) };
}
export const bagsFromText = ({ inv, ender, worn }) => {
  const read = (s) => { try { return s ? parseSnbt(s) : undefined; } catch { return undefined; } }, m = new Map();
  for (const [k, s] of [['Inventory', inv], ['EnderItems', ender], ['equipment', worn]]) { const v = read(s); if (v) m.set(k, v); }
  return readBags({ t: 10, v: m });
};
/** Ekrana ve odadaki kişiye giden hâli; ham veri gitmez. */
export const showItem = ({ slot, id, n, name, dmg, ench }) => ({ slot, id, n, name, dmg, ench });

/** give komutundaki yazılışı. Veri tam okunamadıysa hata verir: eksik eşya sessizce verilmez. */
export function itemArg({ id, raw }) {
  const c = get(raw, 'components'), tag = get(raw, 'tag');
  if (raw.cut) throw new Error('NBT_YAZILAMAZ');
  if (c?.v.size) return `${id}[${[...c.v].map(([k, v]) => (k.startsWith('!') ? k : `${k}=${toSnbt(v)}`)).join(',')}]`;
  return tag?.v.size ? id + toSnbt(tag) : id;
}
export const giveLine = (name, item) => `give ${name} ${itemArg(item)} ${item.n}`;
/** Eşyanın oyundaki yerinin komutlardaki adı. */
export function slotName(where, slot) {
  if (where === 'ender') return slot >= 0 && slot < 27 ? `enderchest.${slot}` : null;
  if (slot >= 0 && slot < 9) return `hotbar.${slot}`;
  if (slot >= 9 && slot < 36) return `inventory.${slot - 9}`;
  return { 100: 'armor.feet', 101: 'armor.legs', 102: 'armor.chest', 103: 'armor.head', '-106': 'weapon.offhand' }[slot] ?? null;
}
/** 1.17'den önce komutun adı başkaydı. */
export const clearLine = (name, slot, mc) => { const m = /^1\.(\d+)/.exec(mc ?? ''); return m && Number(m[1]) < 17 ? `replaceitem entity ${name} ${slot} minecraft:air` : `item replace entity ${name} ${slot} with minecraft:air`; };
/** Aynı eşya mı? Silmeden önce yerinde duruyor mu diye bakılır. */
export const sameItem = (a, b) => Boolean(a && b && a.id === b.id && a.n === b.n && (a.name ?? null) === (b.name ?? null));
/** Kayıtta duran eşya diske yazılabilsin diye ham veri metne çevrilir. */
export const packItem = (it) => { let raw = null; try { raw = toSnbt(it.raw); } catch { /* tam okunamamış */ } return { ...showItem(it), raw }; };
export const unpackItem = (it) => { if (!it?.raw) throw new Error('NBT_YAZILAMAZ'); const r = readItem(parseSnbt(it.raw), it.slot); if (!r) throw new Error('NBT_YAZILAMAZ'); return r; };
