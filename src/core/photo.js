// Profil fotoğrafı: arayüzün küçültüp kırptığı kare bir JPEG, base64 olarak taşınır. Başkasından gelen de yalnızca bu denetimden geçerse gösterilir.
export const PHOTO_SIZE = 128;
export const MAX_PHOTO = 24000; // base64 harfi; yaklaşık 18 KB
const known = new Set(); // aynı fotoğraf her çizimde yeniden denetlenmesin

export function cleanPhoto(s) {
  if (typeof s !== 'string') return null;
  if (known.has(s)) return s;
  if (s.length < 200 || s.length > MAX_PHOTO || s.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return null;
  const b = atob(s), at = (i) => b.charCodeAt(i), two = (i) => at(i) * 256 + at(i + 1);
  if (two(0) !== 0xffd8) return null;
  // Resmin boyu başlığında yazar: küçücük bir dosya dev bir resme açılamasın.
  for (let i = 2; i + 9 < b.length; i += 2 + two(i + 2)) {
    if (at(i) !== 0xff || two(i + 2) < 2) return null;
    const m = at(i + 1);
    if (m === 0xda || m === 0xd9) return null;
    if (m >= 0xc0 && m <= 0xc2) {
      const height = two(i + 5), width = two(i + 7);
      if (width !== height || width < 32 || width > 256) return null;
      if (known.size > 60) known.clear();
      known.add(s);
      return s;
    }
  }
  return null;
}
