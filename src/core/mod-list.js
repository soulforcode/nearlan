// Odada paylaşılan mod listesi. Yalnızca Modrinth kimlikleri taşınır; dosya, adres ya da komut taşınmaz.
// Listeyi alan kişi dosya adını, adresini ve özetini Modrinth'ten kendisi öğrenir.
import { createHash } from 'node:crypto';

export const MAX_MODS = 200;
const ID = /^[A-Za-z0-9]{8}$/;
export const isMcVersion = (v) => typeof v === 'string' && /^\d{1,2}(\.\d{1,3}){1,3}$/.test(v);
export const isLoaderVersion = (v) => typeof v === 'string' && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v);

export function cleanShare(p) {
  if (!p || !isMcVersion(p.mc) || !isLoaderVersion(p.loader) || !Array.isArray(p.mods) || !p.mods.length || p.mods.length > MAX_MODS) return null;
  if (!p.mods.every((m) => ID.test(m?.project) && ID.test(m?.version))) return null;
  if (new Set(p.mods.map((m) => m.project)).size !== p.mods.length) return null;
  // Modrinth'te olmayanların yalnız adı gösterilir; kendiliğinden indirilmez.
  const other = (Array.isArray(p.other) ? p.other : []).slice(0, 50).map((n) => String(n).replace(/[\p{C}<>]/gu, '').trim().slice(0, 100)).filter(Boolean);
  return { mc: p.mc, loader: p.loader, mods: p.mods.map(({ project, version }) => ({ project, version })), other };
}

/** İki kişinin modları aynı mı? Aynı liste her bilgisayarda aynı anahtarı verir. */
export function shareKey(p) {
  if (!p?.mc || !p.mods?.length) return null;
  return createHash('sha256').update([p.mc, ...p.mods.map((m) => m.version).sort()].join('|')).digest('hex').slice(0, 16);
}
export const isKey = (k) => typeof k === 'string' && /^[0-9a-f]{16}$/.test(k);
