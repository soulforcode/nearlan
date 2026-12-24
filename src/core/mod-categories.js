// Mod arama ekranındaki kategoriler ve Modrinth'teki karşılıkları.
// any: bunlardan biri olsun, not: bunlar olmasın, words: kategorisi olmayan konular için aranacak söz.
const mod = (...any) => ({ any, not: ['library'] });

export const CATEGORIES = {
  mod: {
    macera: mod('adventure'), hayatta: mod('food', 'equipment', 'storage'), hardcore: { words: 'hardcore' }, canli: mod('mobs'), dunya: mod('worldgen'),
    dekor: mod('decoration'), buyu: mod('magic'), teknoloji: mod('technology'), ulasim: mod('transportation'), sosyal: mod('social'), hiz: mod('optimization'), arac: mod('utility'),
  },
  paket: {
    macera: { any: ['adventure'] }, hayatta: { words: 'survival' }, hardcore: { any: ['challenging'] }, savas: { any: ['combat'] }, gorev: { any: ['quests'] },
    buyu: { any: ['magic'] }, teknoloji: { any: ['technology'] }, birlikte: { any: ['multiplayer'] }, hiz: { any: ['optimization', 'lightweight'] },
  },
  shader: {
    gercekci: { any: ['realistic', 'semi-realistic'] }, fantastik: { any: ['fantasy'] }, cizgi: { any: ['cartoon'] }, oyunagibi: { any: ['vanilla-like'] }, zayifpc: { any: ['low', 'potato'] },
  },
  doku: {
    gercekci: { any: ['realistic'] }, sade: { any: ['simplistic'] }, oyunagibi: { any: ['vanilla-like'] }, temali: { any: ['themed'] }, dekor: { any: ['decoration'] }, savas: { any: ['combat'] }, arac: { any: ['utility', 'tweaks'] },
  },
};

const find = (kind, key) => (Object.hasOwn(CATEGORIES, kind) && typeof key === 'string' && Object.hasOwn(CATEGORIES[kind], key) ? CATEGORIES[kind][key] : null);

/** Aramaya eklenecek süzgeçler ve sözler. Tanınmayan kategori yok sayılır. */
export function categoryFilter(kind, key) {
  const c = find(kind, key);
  return { facets: [...(c?.any ? [c.any.map((x) => `categories:${x}`)] : []), ...(c?.not ?? []).map((x) => [`categories!=${x}`])], words: c?.words ?? '' };
}

/** Bir sonucun ekranda yazılacak kategorileri (en çok iki tane). */
export function categoriesOf(kind, tags) {
  if (!Array.isArray(tags) || !Object.hasOwn(CATEGORIES, kind) || (kind === 'mod' && tags.includes('library'))) return [];
  return Object.entries(CATEGORIES[kind]).filter(([, c]) => c.any?.some((x) => tags.includes(x))).map(([k]) => k).slice(0, 2);
}
