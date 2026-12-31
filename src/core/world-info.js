// Odada paylaşılan dünyanın tanımı ve sürüm karşılaştırması. Dosya sistemi kullanmaz; oda sahibi de bununla denetler.
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const HISTORY = 40;
/** İndirilen haritanın dünya klasöründeki işareti (maps.js). */
export const MAP_MARK = 'nearlan-indirilen.json';
export const MAX_WORLD = 3 * 1024 ** 3;
export const isRev = (s) => typeof s === 'string' && UUID.test(s);
export const cleanWorldName = (s) => String(s ?? '').normalize('NFC').replace(/§./gu, '').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Minecraft';

/** Karşıdan gelen tanım; uymazsa null. */
export function cleanWorld(w) {
  if (!w || typeof w !== 'object' || !isRev(w.id) || !isRev(w.rev) || !/^[0-9a-f]{64}$/.test(w.sha256)) return null;
  if (!Number.isInteger(w.no) || w.no < 1 || w.no > 1e6 || !Number.isInteger(w.size) || w.size < 1 || w.size > MAX_WORLD) return null;
  if (!Array.isArray(w.hist) || w.hist.length > HISTORY || !w.hist.every(isRev)) return null;
  return { id: w.id, rev: w.rev, no: w.no, hist: w.hist, size: w.size, sha256: w.sha256, name: cleanWorldName(w.name), mc: typeof w.mc === 'string' && /^[\w .+-]{1,40}$/.test(w.mc) ? w.mc : null };
}

/**
 * Bu bilgisayardaki kayıt (L) odadakine (R) göre ne durumda?
 * yok, guncel, degisti (üstüne oynanmış), eski, ileri (bizde daha yenisi var), catal (iki tarafta ayrı ayrı oynanmış)
 */
export function compareWorld(L, R, changed) {
  if (!L || L.id !== R.id) return 'yok';
  if (L.rev === R.rev) return changed ? 'degisti' : 'guncel';
  if (R.hist.includes(L.rev)) return changed ? 'catal' : 'eski';
  return L.hist.includes(R.rev) ? 'ileri' : 'catal';
}
/** Yeni sürüm, odadakinin devamı mı? */
export const continues = (next, cur) => next.id === cur.id && next.rev !== cur.rev && next.hist.includes(cur.rev);

/** a sürümü b ya da daha yeni mi? 26.1 gibi yeni adlar 1.x'ten büyüktür. */
export function atLeast(a, b) {
  const p = (s) => { const n = String(s ?? '').split(/[.-]/).map((x) => parseInt(x, 10)); return n.map((x) => (Number.isFinite(x) ? x : 0)); }, [x, y] = [p(a), p(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return true;
}
