// Odadaki Minecraft sunucusunun tanımı ve sıradaki kişinin seçimi. Dosya sistemi kullanmaz; oda sahibi de bununla denetler.
import { LOADERS, cleanShare } from './mod-list.js';
import { HISTORY, cleanWorldName, isRev } from './world-info.js';

export const HOLDERS = 2; // yedeği en çok iki kişi taşır; daha fazlası sunucunun hattını yorar
/** Sunucudaki bilinen hataları düzelten modlar (Modrinth): çökme türü -> mod. Yalnız sunucuya konur. */
export const FIXES = { biyom: 'IAzu52kG' }; // Feature Recycler
/** Eksik çıktığı için sunucuya eklenen modlar aynı listede durur: "m:" ve Modrinth projesi, biliniyorsa "<" ve onu isteyen mod. */
const EXTRA = /^m:[A-Za-z0-9]{8}(<[A-Za-z0-9]{8})?$/, MAX_EXTRA = 20;
export const cleanFixes = (l) => { const s = [...new Set((Array.isArray(l) ? l : []).filter((k) => typeof k === 'string'))]; return [...Object.keys(FIXES).filter((k) => s.includes(k)), ...s.filter((k) => EXTRA.test(k)).slice(-MAX_EXTRA)]; };
export const MAX_PATCH = 3 * 1024 ** 3;
const int = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
const sha = (s) => /^[0-9a-f]{64}$/.test(s);
const file = (f) => (int(f?.no, 1e6) && int(f.size, MAX_PATCH) && sha(f.sha256) ? { no: f.no, size: f.size, sha256: f.sha256 } : null);

/** Sunucuyu çalıştıranın bildirdiği tanım; uymazsa null. */
export function cleanMcs(p) {
  if (!isRev(p?.oturum) || !int(p.sira, 1000) || !isRev(p.id) || !(p.rev === null || isRev(p.rev)) || !int(p.no, 1e6)) return null;
  if (!Array.isArray(p.hist) || p.hist.length > HISTORY || !p.hist.every(isRev) || !/^[\w .+-]{1,40}$/.test(p.mc)) return null;
  if (p.type !== 'vanilla' && !Object.hasOwn(LOADERS, String(p.type))) return null;
  const s = p.anlik;
  if (!int(s?.no, 1e6) || !int(s.ilk, s.no) || !Array.isArray(s.yamalar) || s.yamalar.length > 60) return null;
  const yamalar = s.yamalar.map(file);
  if (yamalar.includes(null)) return null;
  const mods = p.mods ? cleanShare(p.mods) : null;
  if (p.mods && !mods) return null;
  return {
    oturum: p.oturum, sira: p.sira, id: p.id, rev: p.rev, no: p.no, hist: [...p.hist], name: cleanWorldName(p.name), mc: p.mc, type: p.type, loader: typeof p.loader === 'string' ? p.loader.slice(0, 40) : null,
    online: p.online !== false, atla: (Array.isArray(p.atla) ? p.atla : []).filter((x) => typeof x === 'string').slice(0, 400).map((x) => x.slice(0, 180)), ek: cleanFixes(p.ek), mods,
    anlik: { no: s.no, ilk: s.ilk, at: int(s.at, 1e14) ? s.at : 0, yamalar },
  };
}

const place = (ranking, id) => ranking?.find((r) => r.id === id)?.place ?? 99;
/** Yedeği taşıyacak gönüllüler, en uygunu başta. */
export function holders(R) {
  return R.members.filter((m) => m.online && m.standby && m.peer && m.net === 'hazir' && m.id !== R.mcs?.hostId)
    .sort((a, b) => place(R.ranking, a.id) - place(R.ranking, b.id) || (a.id < b.id ? -1 : 1)).slice(0, HOLDERS);
}
/** Sunucuyu sürdürecek kişi: önce en yeni yedeği olan, sonra sıralamada önde olan. */
export function nextHost(R, tried = []) {
  return holders(R).filter((m) => !tried.includes(m.id) && Number.isInteger(m.snapNo)).sort((a, b) => b.snapNo - a.snapNo)[0] ?? null;
}
/** Oda sahibi giderse odayı sürdürecekler. */
export const heirs = (members, ranking) => members.filter((m) => m.online && !m.owner && m.level >= 7)
  .sort((a, b) => (b.net === 'hazir') - (a.net === 'hazir') || place(ranking, a.id) - place(ranking, b.id) || (a.id < b.id ? -1 : 1)).slice(0, 3).map((m) => m.id);
