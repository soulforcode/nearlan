// Profil fotoğrafı: arayüzün küçültüp kırptığı kare bir JPEG, base64 olarak taşınır. Başkasından gelen de yalnızca bu denetimden geçerse gösterilir.
export const PHOTO_SIZE = 128;
export const MAX_PHOTO = 24000; // base64 harfi; yaklaşık 18 KB
const known = new Set(); // aynı fotoğraf her çizimde yeniden denetlenmesin

/** JPEG'in başlığında yazan boyu; JPEG değilse null. at(i): i. bayt */
export function jpegSize(at, length) {
  const two = (i) => at(i) * 256 + at(i + 1);
  if (length < 12 || two(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 < length; i += 2 + two(i + 2)) {
    if (at(i) !== 0xff || two(i + 2) < 2) return null;
    const m = at(i + 1);
    if (m === 0xda || m === 0xd9) return null;
    if (m >= 0xc0 && m <= 0xc2) return { width: two(i + 7), height: two(i + 5) };
  }
  return null;
}
export function cleanPhoto(s) {
  if (typeof s !== 'string') return null;
  if (known.has(s)) return s;
  if (s.length < 200 || s.length > MAX_PHOTO || s.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return null;
  // Resmin boyu başlığında yazar: küçücük bir dosya dev bir resme açılamasın.
  const b = atob(s), size = jpegSize((i) => b.charCodeAt(i), b.length);
  if (!size || size.width !== size.height || size.width < 32 || size.width > 256) return null;
  if (known.size > 60) known.clear();
  known.add(s);
  return s;
}

/** Resmin çevresindeki çerçeve; yalnızca bu adlar geçer, çizimleri uygulamadadır. */
export const FRAMES = ['altin', 'neon', 'piksel', 'alev', 'yildiz', 'buz', 'cicek'];
export const cleanFrame = (x) => (FRAMES.includes(x) ? x : null);

// ---- hareketli fotoğraf ----
/** Kareler 6 × 6 dizilmiş tek bir JPEG'de durur; soldan sağa, yukarıdan aşağıya oynar. */
export const GRID = 6;
export const SHEET = GRID * PHOTO_SIZE;
export const MAX_SHEET = 180 * 1024;
export const MAX_MOVE_MS = 3000;
export const isMoveKey = (x) => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
export const isSheet = (b) => { if (!(b instanceof Uint8Array) || b.length < 200 || b.length > MAX_SHEET) return false; const s = jpegSize((i) => b[i], b.length); return s?.width === SHEET && s.height === SHEET; };
/** Odada yalnız özeti ve bir turun süresi dolaşır; dosyanın kendisi kişiden iner. */
export const cleanMove = (x) => (isMoveKey(x?.key) && Number.isInteger(x.ms) && x.ms >= 200 && x.ms <= MAX_MOVE_MS ? { key: x.key, ms: x.ms } : null);
