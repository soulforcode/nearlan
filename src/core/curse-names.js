// CurseForge'un verdiği adlar ve adresler. CurseForge'a istek gönderilmez: adresler kişinin kendi tarayıcısında açılır.
import { isLoaderVersion, isMcVersion } from './mod-list.js';

const SITE = 'https://www.curseforge.com/minecraft/';
const CLASS = { mod: 'mc-mods', paket: 'modpacks', shader: 'shaders', doku: 'texture-packs', harita: 'worlds' };
const KIND = Object.fromEntries(Object.entries(CLASS).map(([k, v]) => [v, k]));
/** Haritaların sitedeki türleri; diğerleri aramayla bulunur. */
const WORLD_PAGES = new Set(['adventure', 'parkour', 'puzzle', 'creation']);
const SLUG = /^[a-z0-9][a-z0-9_-]{0,99}$/i;
const TYPE_ID = { forge: 1, fabric: 4, neoforge: 6 };

export const curseTitle = (s) => String(s ?? '').normalize('NFC').replace(/§./gu, '').replace(/[\p{C}<>]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

/** kind: mod, paket, shader, doku, harita. slug: sitedeki tek bir sayfa, page: harita türü, q: arama. */
export function curseUrl({ kind = 'mod', q = '', slug = null, page = null } = {}, { mc = null, type = null } = {}) {
  const cls = CLASS[kind] ?? CLASS.mod;
  if (typeof slug === 'string' && SLUG.test(slug)) return `${SITE}${cls}/${slug}${kind === 'mod' ? `/files/all?${new URLSearchParams({ page: '1', pageSize: '20', ...(mc ? { version: mc, gameVersionTypeId: String(TYPE_ID[type]) } : {}) })}` : ''}`;
  if (kind === 'harita' && WORLD_PAGES.has(page)) return `${SITE}worlds/${page}`;
  const at = kind === 'mod' && mc ? { version: mc, gameVersionTypeId: String(TYPE_ID[type]) } : kind === 'doku' && mc ? { version: mc } : {};
  return `${SITE}search?${new URLSearchParams({ class: cls, ...at, search: String(q ?? '').trim().slice(0, 80) })}`;
}

/** Ayraç içindeki ekler atılır, iç içe olsa da: "FerriteCore ((Neo)Forge)" → "FerriteCore" */
export function bare(s) {
  let t = String(s ?? ''), old;
  do { old = t; t = t.replace(/\([^()]*\)|\[[^[\]]*\]/g, ' '); } while (t !== old);
  return t.replace(/\s+/g, ' ').trim();
}
/** Karşılaştırmak için: "Jade 🔍 [Forge]" ile "Jade" aynıdır. */
export const norm = (s) => bare(s).toLowerCase().replace(/\b(neoforge|forge|fabric|quilt|edition|mod)\b/g, ' ').replace(/[^\p{L}\p{N}]+/gu, '');
/** Aynı ada sahip başka bir mod kurulmasın: kısa adresi tutsa da yazılı adı da benzemeli. */
export function sameMod(c, m) {
  const a = norm(c.title), b = norm(m.title), short = Math.min(a.length, b.length);
  if (!a || !b) return false;
  if (a === b) return true;
  // "TACZ: Durability" ile "[TACZ] Durability" gibi: başı ya da uzunsa sonu tutmalı
  return String(c.slug).toLowerCase() === String(m.slug).toLowerCase() && short >= 3 && (a.startsWith(b) || b.startsWith(a) || (short >= 6 && (a.endsWith(b) || b.endsWith(a))));
}

const sign = (n) => (n < 0x110000 ? String.fromCodePoint(n) : '');
const word = (s) => s.replace(/<[^>]*>/g, '').replace(/&#(\d{1,8});/g, (_, n) => sign(Number(n))).replace(/&#x([\da-f]{1,7});/gi, (_, n) => sign(parseInt(n, 16))).replace(/&(lt|gt|quot|apos|nbsp|amp);/g, (_, k) => ({ lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', amp: '&' })[k]);
/** Paketin içindeki modlist.html: [{ kind, slug, title }] */
export function readModlist(html) {
  const out = new Map();
  for (const m of String(html ?? '').matchAll(/<a\s[^>]{0,300}?href="https?:\/\/(?:www\.|minecraft\.)?curseforge\.com\/(?:minecraft\/)?([a-z-]{3,30})\/([\w-]{1,100})[^"]{0,200}"[^>]{0,200}>([^\n]{1,400}?)<\/a>/gi)) {
    const kind = KIND[m[1].toLowerCase()], title = curseTitle(word(m[3]).replace(/\s*\(by [^()]*\)\s*$/i, ''));
    if (kind && title && SLUG.test(m[2]) && !out.has(m[2].toLowerCase())) out.set(m[2].toLowerCase(), { kind, slug: m[2].toLowerCase(), title });
    if (out.size >= 1000) break;
  }
  return [...out.values()];
}

/** manifest.json; CurseForge mod paketi değilse null. */
export function readCurse(x, html = '') {
  if (x?.manifestType !== 'minecraftModpack' || !Array.isArray(x.files) || x.files.length > 2000) return null;
  const mc = x.minecraft?.version, loaders = Array.isArray(x.minecraft?.modLoaders) ? x.minecraft.modLoaders : [], m = /^(forge|fabric|neoforge)-(.+)$/.exec(String((loaders.find((l) => l?.primary) ?? loaders[0])?.id ?? ''));
  const over = x.overrides ?? 'overrides';
  return {
    title: curseTitle(x.name), number: curseTitle(x.version).slice(0, 40), mc: isMcVersion(mc) ? mc : null,
    type: m?.[1] ?? null, loader: m && isLoaderVersion(m[2], m[1]) ? m[2] : null, count: x.files.length,
    list: readModlist(html), over: typeof over === 'string' && /^[\w .-]{1,40}$/.test(over) && !/^\.+$/.test(over) ? over : 'overrides',
  };
}

/** Paketten hâlâ eksik olanlar. Sonradan eklenen modlar listeden düşer. */
export function restLeft(rest, { mods = [], hand = [] }) {
  const names = new Set([...mods, ...hand].map((m) => norm(m.title))), ids = new Set(hand.map((m) => norm(m.id)));
  // v0.9.9 adları "Xaero&#x27;s" diye saklamıştı
  return (Array.isArray(rest) ? rest : []).map((r) => (r && typeof r.title === 'string' ? { ...r, title: word(r.title) } : r)).filter((r) => r && SLUG.test(r.slug) && CLASS[r.kind] && !(r.kind === 'mod' && (names.has(norm(r.title)) || ids.has(norm(r.slug)) || ids.has(norm(r.title))))).map(({ kind, slug, title }) => ({ kind, slug, title: curseTitle(title) }));
}
