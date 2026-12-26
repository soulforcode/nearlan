// Odada paylaşılan mod listesi. Yalnızca Modrinth kimlikleri taşınır; dosya, adres ya da komut taşınmaz.
// Listeyi alan kişi dosya adını, adresini ve özetini Modrinth'ten kendisi öğrenir.
import { createHash } from 'node:crypto';

/** Dosya adı dışarıdan gelir; mods klasörünün dışına çıkamaz. */
export function safeFile(name, ext) {
  return typeof name === 'string' && name.length <= 180 && !/[\\/:*?"<>|\x00-\x1f]/.test(name) && name.toLowerCase().endsWith(`.${ext}`) && !name.startsWith('.') && !/^(con|prn|aux|nul|com\d|lpt\d)\./i.test(name);
}
export const safeJar = (name) => safeFile(name, 'jar');

export const MAX_MODS = 400;
/** v0.5 ve öncesindeki oda sahipleri daha uzun listeyi kabul etmez. */
export const OLD_MAX_MODS = 200;
/** Modları çalıştıran yükleyiciler. Bir mod yalnızca kendi yükleyicisiyle çalışır. */
export const LOADERS = { fabric: 'Fabric', neoforge: 'NeoForge', forge: 'Forge' };
const VERSION = { fabric: /^\d{1,3}\.\d{1,3}\.\d{1,3}$/, neoforge: /^\d{2}(\.\d{1,4}){2,3}(-beta)?$/, forge: /^\d{2,3}(\.\d{1,4}){2}$/ };
const ID = /^[A-Za-z0-9]{8}$/;
export const isLoader = (t) => typeof t === 'string' && Object.hasOwn(LOADERS, t);
export const isMcVersion = (v) => typeof v === 'string' && /^\d{1,2}(\.\d{1,3}){1,3}$/.test(v);
export const isLoaderVersion = (v, type = 'fabric') => typeof v === 'string' && isLoader(type) && VERSION[type].test(v);

/** Odada yükleyici tek yazıyla gider: Fabric "0.20.1" (v0.3 ile aynı), diğerleri "forge-47.4.32". */
export const joinLoader = (type, version) => (type === 'fabric' ? version : `${type}-${version}`);
export function splitLoader(s) {
  if (typeof s !== 'string') return null;
  const type = s.startsWith('neoforge-') ? 'neoforge' : s.startsWith('forge-') ? 'forge' : 'fabric';
  const loader = type === 'fabric' ? s : s.slice(type.length + 1);
  return isLoaderVersion(loader, type) ? { type, loader } : null;
}

/** Sohbette gönderilen CurseForge modları. Bir kart, oda mesajının sınırına (256 KB) birkaç tanesi birden sığacak kadar küçüktür. */
export const MAX_CARDS = 3;
const CARD_MODS = 50, CARD_BYTES = 40 * 1024, MAX_JAR = 300 * 1024 * 1024;
const bytes = (x) => new TextEncoder().encode(JSON.stringify(x)).length;
/** Kart odadan gelir: tek bir satırı bile bozuksa hepsi yok sayılır. */
export function cleanCard(p) {
  if (!p || !isMcVersion(p.mc) || !isLoader(p.type) || !Array.isArray(p.list) || !p.list.length || p.list.length > CARD_MODS) return null;
  const list = [];
  for (const m of p.list) {
    const title = typeof m?.title === 'string' ? m.title.replace(/[\p{C}<>]/gu, ' ').trim().slice(0, 80) : '';
    if (!title || typeof m.id !== 'string' || typeof m.sha512 !== 'string' || !/^[0-9a-f]{32}$/.test(m.id) || !/^[0-9a-f]{128}$/.test(m.sha512) || !safeJar(m.file) || /\p{C}/u.test(m.file) || !Number.isInteger(m.size) || m.size < 1 || m.size > MAX_JAR) return null;
    list.push({ id: m.id, title, file: m.file, size: m.size, sha512: m.sha512 });
  }
  if (new Set(list.map((m) => m.id)).size !== list.length) return null;
  const card = { mc: p.mc, type: p.type, list };
  return bytes(card) > CARD_BYTES ? null : card;
}
/** Uzun listeyi sığdığı kadar karta böler. */
export function makeCards({ mc, type, list }) {
  const out = [];
  let now = [], size = 200;
  for (const m of list) {
    const n = bytes(m) + 1;
    if (now.length && (now.length >= CARD_MODS || size + n > CARD_BYTES)) { out.push(now); now = []; size = 200; }
    now.push(m);
    size += n;
  }
  if (now.length) out.push(now);
  return out.map((l) => ({ mc, type, list: l }));
}

/** Dosya adının listedeki hâli. */
export const cleanOther = (n) => String(n).replace(/[\p{C}<>]/gu, '').trim().slice(0, 180);
export function cleanShare(p) {
  if (!p || !isMcVersion(p.mc) || !splitLoader(p.loader) || !Array.isArray(p.mods) || !p.mods.length || p.mods.length > MAX_MODS) return null;
  if (!p.mods.every((m) => ID.test(m?.project) && ID.test(m?.version))) return null;
  if (new Set(p.mods.map((m) => m.project)).size !== p.mods.length) return null;
  // Modrinth'te olmayanların yalnız adı gösterilir; kendiliğinden indirilmez.
  const other = (Array.isArray(p.other) ? p.other : []).slice(0, 300).map(cleanOther).filter(Boolean);
  // Liste bir mod paketinden geldiyse paketin ayar dosyaları da alınabilsin diye kimliği taşınır.
  const pack = ID.test(p.pack?.project) && ID.test(p.pack?.version) ? { pack: { project: p.pack.project, version: p.pack.version } } : {};
  return { mc: p.mc, loader: p.loader, mods: p.mods.map(({ project, version }) => ({ project, version })), other, ...pack };
}

/** İki kişinin modları aynı mı? Aynı liste her bilgisayarda aynı anahtarı verir. */
export function shareKey(p) {
  if (!p?.mc || !p.mods?.length) return null;
  const type = splitLoader(p.loader)?.type ?? 'fabric';
  return createHash('sha256').update([...(type === 'fabric' ? [] : [type]), p.mc, ...p.mods.map((m) => m.version).sort()].join('|')).digest('hex').slice(0, 16);
}
export const isKey = (k) => typeof k === 'string' && /^[0-9a-f]{16}$/.test(k);
