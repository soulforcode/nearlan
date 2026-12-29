// Kişinin kendi yaptığı arayüz: yalnızca renkler, seçenekler ve bir resmin özeti. Kod, CSS ya da adres taşımaz.
// Arkadaştan gelen de bu denetimden geçer; bilinmeyen alan atılır, bilinmeyen seçenek varsayılana döner.
import { jpegSize } from './photo.js';

export const BACKS = ['duz', 'gece', 'ada', 'cilek', 'orman', 'taksi', 'dag', 'resim', 'video'];
/** Kişinin kendi resmi ya da videosu; dosyası özetiyle anılır. */
export const isOwn = (bg) => bg === 'resim' || bg === 'video';
export const MOVES = ['yok', 'yildiz', 'kar', 'yagmur', 'yaprak'];
export const OPTIONS = {
  bg: BACKS, move: MOVES,
  corner: ['kare', 'kesik', 'yuvarlak', 'hap'], button: ['duz', 'kabarik', 'cerceve', 'piksel'], box: ['dolu', 'cam', 'cerceveli'], face: ['kisi', 'daire', 'kare'],
  font: ['duz', 'piksel', 'tabela', 'yumusak'],
  people: ['liste', 'yildiz', 'masa', 'metro'], menu: ['sol', 'ust', 'alt'], label: ['simge', 'ikisi', 'yazi'], gap: ['ferah', 'normal', 'siki'],
};
export const RANGES = { dim: [0, 90], blur: [0, 20], near: [0, 100], posx: [0, 100], posy: [0, 100], clear: [0, 80], nav: [0, 100], size: [90, 115], title: [30, 64] };
export const FLAGS = ['same', 'speed', 'hide'];
/** Hazır renkler: zemin, kutular, vurgu, yazı. */
export const PALETTES = [['#1f1638', '#352659', '#ffb84d', '#f7f0ff'], ['#0f2430', '#1a3a4a', '#4fd1c5', '#eafcff'], ['#2a1215', '#451f24', '#ff7a59', '#fff0ea'], ['#14231a', '#22392a', '#c4e05a', '#f3fbe8'],
  ['#ffe9ee', '#ffffff', '#d63d5e', '#5a1c2b'], ['#e9f7f6', '#ffffff', '#0f7a8f', '#0d3b48'], ['#17181a', '#2a2c2f', '#f7c600', '#ffffff'], ['#f2efe6', '#ffffff', '#3d5afe', '#1c2140']];
const colors = ([z, y, v, t]) => ({ z, y, v, t });
export const START = { name: '', ...colors(PALETTES[0]), ok: null, warn: null, line: null, bg: 'gece', pic: null, tone: null, dim: 12, blur: 0, near: 0, posx: 50, posy: 50, move: 'yok', same: true,
  corner: 'yuvarlak', button: 'duz', box: 'dolu', clear: 0, nav: 0, face: 'kisi', font: 'duz', size: 100, title: 46, people: 'liste', menu: 'sol', label: 'ikisi', gap: 'ferah', speed: true, hide: false };
/** Hazır arayüzler; adları ekranda çevrilir. */
export const PRESETS = {
  gece: { ...START, move: 'yildiz', people: 'yildiz' },
  cilek: { ...START, ...colors(PALETTES[4]), bg: 'cilek', dim: 60, corner: 'hap', font: 'yumusak', menu: 'alt', face: 'daire' },
  taksi: { ...START, ...colors(PALETTES[6]), bg: 'taksi', dim: 0, corner: 'kare', font: 'tabela', menu: 'ust', people: 'metro', face: 'kare' },
  ada: { ...START, ...colors(PALETTES[5]), bg: 'ada', dim: 0, corner: 'kesik', button: 'piksel', font: 'piksel' },
  orman: { ...START, ...colors(PALETTES[3]), bg: 'orman', dim: 10, box: 'cam', clear: 30, nav: 30, move: 'yaprak', people: 'masa' },
  dag: { ...START, z: '#2b2140', y: '#3f3259', v: '#ff9f6b', t: '#fff4ec', bg: 'dag', dim: 10, button: 'kabarik', menu: 'alt', gap: 'normal' },
};
export const isPreset = (id) => typeof id === 'string' && id.startsWith('hazir:') && Object.hasOwn(PRESETS, id.slice(6));

const HEX = /^#[0-9a-f]{6}$/, hex = (x) => (typeof x === 'string' && HEX.test(x.toLowerCase()) ? x.toLowerCase() : null);
export const isPicKey = (x) => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
export const cleanLookName = (s) => (typeof s === 'string' ? s.normalize('NFC').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24) : '');

/** Renkleri okunamayan ya da nesne olmayan hiç kabul edilmez (null). */
export function cleanLook(x) {
  if (!x || typeof x !== 'object') return null;
  const o = { name: cleanLookName(x.name) };
  for (const k of ['z', 'y', 'v', 't']) { o[k] = hex(x[k]); if (!o[k]) return null; }
  for (const k of ['ok', 'warn', 'line']) o[k] = hex(x[k]);
  for (const [k, list] of Object.entries(OPTIONS)) o[k] = list.includes(x[k]) ? x[k] : START[k];
  for (const [k, [lo, hi]] of Object.entries(RANGES)) o[k] = typeof x[k] === 'number' && Number.isFinite(x[k]) ? Math.round(Math.max(lo, Math.min(hi, x[k]))) : START[k];
  for (const k of FLAGS) o[k] = typeof x[k] === 'boolean' ? x[k] : START[k];
  const tone = Array.isArray(x.tone) && x.tone.length === 2 ? x.tone.map(hex) : null, own = isOwn(o.bg) && isPicKey(x.pic);
  o.pic = own ? x.pic : null;
  o.tone = own && tone?.every(Boolean) ? tone : null;
  if (isOwn(o.bg) && !own) o.bg = 'duz';
  return Object.fromEntries(Object.keys(START).map((k) => [k, o[k]]));
}

// ---- arka plan resmi ----
export const MAX_PIC = 700 * 1024, MAX_THUMB = 9000;
const fits = (s, max) => Boolean(s) && Math.min(s.width, s.height) >= 32 && Math.max(s.width, s.height) <= max;
/** bytes: Buffer ya da Uint8Array */
export const isPicture = (bytes) => bytes instanceof Uint8Array && bytes.length >= 200 && bytes.length <= MAX_PIC && fits(jpegSize((i) => bytes[i], bytes.length), 2560);
/** Hareketli arka plan: WebM kabı. Ölçüsü açılırken yeniden denetlenir. */
export const MAX_CLIP = 4 * 1024 * 1024;
export const isClip = (b) => b instanceof Uint8Array && b.length >= 200 && b.length <= MAX_CLIP && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 && String.fromCharCode(...b.subarray(4, 64)).includes('webm');
export const maxOwn = (bg) => (bg === 'video' ? MAX_CLIP : MAX_PIC);
export function cleanThumb(s) {
  if (typeof s !== 'string' || s.length < 200 || s.length > MAX_THUMB || s.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return null;
  const b = atob(s);
  return fits(jpegSize((i) => b.charCodeAt(i), b.length), 320) ? s : null;
}
/** Sohbete giden kart. Kendi resmi varsa resmin dosyası ayrıca, gönderenden istenir; özeti look.pic'tir. */
export function cleanLookCard(x) {
  const look = cleanLook(x?.look);
  if (!look) return null;
  if (!look.pic) return { look, thumb: null, file: null, size: 0 };
  const { file, size } = x;
  if (typeof file !== 'string' || !/^[0-9a-f]{32}$/.test(file) || !Number.isInteger(size) || size < 200 || size > maxOwn(look.bg)) return null;
  return { look, thumb: cleanThumb(x.thumb), file, size };
}

// ---- renk hesabı ----
export const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const toHex = (c) => `#${c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')}`;
/** b'den ne kadar: 0 → a, 1 → b */
export const mix = (a, b, k) => { const p = rgb(a), q = rgb(b); return toHex(p.map((x, i) => x + (q[i] - x) * k)); };
export const light = (h) => { const [r, g, b] = rgb(h).map((x) => { const s = x / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const p = light(a), q = light(b); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };
export function toHsv(h) {
  const [r, g, b] = rgb(h).map((x) => x / 255), v = Math.max(r, g, b), d = v - Math.min(r, g, b);
  const a = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [a * 60, v ? d / v : 0, v];
}
export const fromHsv = (h, s, v) => toHex([5, 3, 1].map((n) => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); }));
const worst = (c, backs) => Math.min(...backs.map((b) => contrast(c, b)));
/** Rengi, arkasındakilerin hepsinde okunana kadar yazı rengine, o da yetmezse beyaza ya da siyaha yaklaştırır. */
function ensure(c, backs, need, toward) {
  const end = worst('#ffffff', backs) > worst('#000000', backs) ? '#ffffff' : '#000000';
  let best = c;
  for (const to of [toward, end].filter(Boolean)) for (let k = 0; k <= 1.001; k += 0.05) { const x = mix(c, to, k); if (worst(x, backs) >= need) return x; if (worst(x, backs) > worst(best, backs)) best = x; }
  return best;
}
export const isDark = (look) => light(look.z) < 0.3;

/** Resimlerin en koyu ve en açık yerleri; yazı bunların üstünde de okunmalı. */
const TONES = { gece: ['#1a1236', '#8c4f90'], ada: ['#2a8fb5', '#fff3b8'], cilek: ['#f2738c', '#ffd9e2'], orman: ['#173a30', '#7fa98a'], taksi: ['#17181a', '#17181a'], dag: ['#2f2750', '#e2985f'] };
const tones = (look) => (isOwn(look.bg) ? look.tone ?? ['#202020', '#e0e0e0'] : TONES[look.bg] ?? [look.z]);
const veiled = (look, dim = look.dim) => tones(look).map((c) => mix(c, look.z, dim / 100));
/** Alttaki menünün altından sayfa kayar; o hiç bütünüyle saydam olmaz. */
const navClear = (look) => (look.menu === 'alt' ? look.nav * 0.7 : look.nav) / 100;
/** Yazının iyi okunmadığı yerler. Boşsa sorun yok. */
export function problems(look) {
  const out = [], clear = look.box === 'dolu' ? 0 : look.clear / 100, behind = veiled(look);
  if (worst(look.t, [look.z, look.y]) < 4.5) out.push('yazi');
  // Resmin üstündeki yazının çevresinde zemin renginde bir gölge durur; bu yüzden orada daha azı yeter.
  if (look.bg !== 'duz' && worst(look.t, behind) < 2.2) out.push('resim');
  if (clear && worst(look.t, behind.map((c) => mix(look.y, c, clear))) < 4) out.push('kutu');
  if (look.nav && worst(look.t, behind.map((c) => mix(look.y, c, navClear(look)))) < 2.2) out.push('menu');
  return out;
}
/** Tek tuşla düzeltir; seçilen renklere olabildiğince yakın kalır. */
export function fix(look) {
  const o = { ...look }, has = (k) => problems(o).includes(k);
  if (has('yazi')) {
    for (let k = 0; k < 1; k += 0.1) {
      o.y = mix(look.y, look.z, k);
      const t = ensure(look.t, [o.z, o.y], 4.6);
      if (worst(t, [o.z, o.y]) >= 4.5) { o.t = t; break; }
    }
  }
  while (has('resim') && o.dim < 90) o.dim = Math.min(90, o.dim + 5);
  while (has('kutu') && o.clear > 0) o.clear = Math.max(0, o.clear - 5);
  while (has('menu') && o.nav > 0) o.nav = Math.max(0, o.nav - 5);
  return o;
}

const FONTS = { duz: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif', piksel: '"Nearlan Pixel", "Segoe UI Variable Text", "Segoe UI", sans-serif', tabela: 'Bahnschrift, "Segoe UI", sans-serif', yumusak: 'Candara, "Segoe UI", sans-serif' };
const step = (n) => `polygon(0 ${n}px, ${n}px ${n}px, ${n}px 0, calc(100% - ${n}px) 0, calc(100% - ${n}px) ${n}px, 100% ${n}px, 100% calc(100% - ${n}px), calc(100% - ${n}px) calc(100% - ${n}px), calc(100% - ${n}px) 100%, ${n}px 100%, ${n}px calc(100% - ${n}px), 0 calc(100% - ${n}px))`;
/** Dört renkten bütün ekranın renkleri. Dönüş yalnızca CSS değişkenleri ve değerleri (--ad: değer). */
export function lookVars(look) {
  const { z, y, v, t } = look, dark = isDark(look), backs = [z, y];
  const y2 = mix(y, t, dark ? 0.1 : 0.07), all = [z, y, y2], soft = ensure(mix(y, t, 0.68), all, 4.5, t), ink = worst(mix(v, '#000000', 0.84), [v]) > contrast('#ffffff', v) ? mix(v, '#000000', 0.84) : '#ffffff';
  const ok = ensure(look.ok ?? (dark ? '#6fdcb4' : '#0e7a53'), backs, 4.5, t), warn = ensure(look.warn ?? (dark ? '#ffc46b' : '#8a5a05'), backs, 4.5, t), bad = ensure(dark ? '#ff9c9c' : '#a92a2a', backs, 4.5, t);
  const note = mix(y, warn, 0.16), alarm = mix(y, bad, 0.18), radius = { kare: [0, 0, 0], kesik: [0, 0, 0], yuvarlak: [14, 10, 8], hap: [26, 99, 14] }[look.corner], glass = look.box !== 'dolu' && look.clear > 0;
  return {
    '--zemin': z, '--yuzey-dolu': y, '--yuzey': y, '--yuzey-2': y2, '--cizgi': look.line ?? mix(y, t, 0.2), '--yazi': t, '--yazi-2': soft,
    '--vurgu': v, '--vurgu-2': mix(v, ink === '#ffffff' ? '#000000' : '#ffffff', 0.14), '--vurgu-yazi': ink, '--vurgu-koyu': mix(v, '#000000', 0.32), '--vurgu-ince': ensure(v, backs, 4.5, t),
    '--iyi': ok, '--acik': mix(y, ok, 0.14), '--benim': mix(y, v, 0.2), '--uyari': note, '--uyari-yazi': ensure(mix(warn, t, 0.7), [note], 5, t), '--hata': alarm, '--hata-yazi': ensure(mix(bad, t, 0.7), [alarm], 5, t),
    '--kotu': bad, '--orta': warn, '--kisi-yazi': contrast('#ffffff', ok) > contrast('#0a1a14', ok) ? '#ffffff' : '#0a1a14', '--golge': dark ? '#00000077' : '#1a232933',
    '--kutu': glass ? `color-mix(in srgb, ${y} ${100 - look.clear}%, transparent)` : y, '--cam': glass && look.box === 'cam' ? 'blur(14px)' : 'none', '--cerceve': look.box === 'dolu' ? 'transparent' : look.box === 'cam' ? `color-mix(in srgb, ${t} 22%, transparent)` : look.line ?? mix(y, t, 0.45),
    '--menu': look.nav ? `color-mix(in srgb, ${y} ${Math.round(100 - navClear(look) * 100)}%, transparent)` : y, '--menucam': look.nav && (look.box === 'cam' || look.menu === 'alt') ? 'blur(14px)' : 'none',
    '--r': `${radius[0]}px`, '--r-d': `${radius[1]}px`, '--r-k': `${radius[2]}px`, '--kes': look.corner === 'kesik' ? step(5) : 'none', '--kes-d': look.corner === 'kesik' || look.button === 'piksel' ? step(4) : 'none',
    '--yazitipi': FONTS[look.font], '--govde': look.font === 'piksel' ? FONTS.duz : FONTS[look.font], '--yb': String(look.size / 100), '--baslik': `${look.title}px`, '--baslik-kalin': look.font === 'piksel' ? '400' : '700',
    '--perde': String(look.dim / 100), '--bulanik': `${look.blur}px`, '--yakin': String(1 + look.near / 100), '--yer': `${look.posx}% ${look.posy}%`,
  };
}
/** Biçimi değiştiren seçimler, öğenin data-… alanlarına yazılır. */
export const lookData = (look) => ({ kose: look.corner, dugme: look.button, kutu: look.box, yuz: look.face, yazitipi: look.font, menu: look.menu, menuyazi: look.label, menusaydam: look.nav ? 'evet' : 'hayir', bosluk: look.gap, kisiler: look.people, ayni: look.same ? 'evet' : 'hayir', renk: isDark(look) ? 'koyu' : 'acik' });

// ---- renk üretme ----
/** Resmin noktalarından (RGBA) dört renk ve en koyu, en açık yer. */
export function fromPixels(data) {
  const px = [];
  for (let i = 0; i + 3 < data.length; i += 4) if (data[i + 3] > 128) px.push([data[i], data[i + 1], data[i + 2]]);
  if (!px.length) return null;
  const by = px.map((c) => [light(toHex(c)), c]).sort((a, b) => a[0] - b[0]), mean = (l) => toHex([0, 1, 2].map((i) => l.reduce((n, x) => n + x[1][i], 0) / l.length)), n = by.length, part = (a, b) => by.slice(Math.floor(n * a), Math.max(Math.floor(n * a) + 1, Math.floor(n * b)));
  const tone = [mean(part(0, 0.1)), mean(part(0.9, 1))], dark = light(mean(by)) < 0.3;
  // Vurgu: renklerin en çok bulunan canlı tonu. Canlı renk yoksa zemine yakışan bir turuncu ya da mavi.
  const bins = Array.from({ length: 24 }, () => [0, 0, 0, 0]);
  for (const c of px) { const [h, s, v] = toHsv(toHex(c)), w = s * s * v; if (s < 0.25 || v < 0.25) continue; const b = bins[Math.floor(h / 15) % 24]; b[0] += w; c.forEach((x, i) => { b[i + 1] += x * w; }); }
  const base = mean(part(dark ? 0.05 : 0.6, dark ? 0.4 : 0.95)), [bh, bs] = toHsv(base);
  const pick = bins.map((b, i) => ({ w: b[0] * (Math.abs((((i * 15 + 7 - bh) % 360) + 540) % 360 - 180) > 40 ? 2.5 : 1), b })).sort((a, b) => b.w - a.w)[0];
  const [vh, vs, vv] = pick.w > 0 ? toHsv(toHex([1, 2, 3].map((i) => pick.b[i] / pick.b[0]))) : dark ? [32, 0.7, 1] : [225, 0.75, 0.9];
  const z = dark ? fromHsv(bh, Math.min(bs, 0.6), 0.17) : fromHsv(bh, Math.min(bs, 0.12), 0.97), y = dark ? fromHsv(bh, Math.min(bs, 0.5), 0.29) : '#ffffff';
  const v = dark ? fromHsv(vh, Math.min(vs, 0.75), Math.max(vv, 0.9)) : fromHsv(vh, Math.max(vs, 0.6), Math.min(vv, 0.7)), t = dark ? fromHsv(bh, 0.05, 1) : fromHsv(bh, 0.55, 0.24);
  return { colors: { z, y, v, t }, tone };
}
/** Şaşırt beni: birbirine yakışan ve okunan rastgele bir arayüz. Ad, kendi resmi ve düzeni değiştirmez. */
export function randomLook(look, random = Math.random) {
  const one = (l) => l[Math.floor(random() * l.length)], h = random() * 360, dark = random() < 0.65, vh = (h + one([150, 180, 210, 40, -40]) + 360) % 360;
  const set = dark ? { z: fromHsv(h, 0.35 + random() * 0.3, 0.12 + random() * 0.09), y: fromHsv(h, 0.3 + random() * 0.25, 0.24 + random() * 0.1), v: fromHsv(vh, 0.55 + random() * 0.25, 0.95), t: fromHsv(h, 0.05, 1) }
    : { z: fromHsv(h, 0.05 + random() * 0.08, 0.98), y: '#ffffff', v: fromHsv(vh, 0.65 + random() * 0.25, 0.6 + random() * 0.15), t: fromHsv(h, 0.6, 0.24) };
  const bg = isOwn(look.bg) ? look.bg : one(['duz', ...(dark ? ['gece', 'gece', 'dag'] : ['ada', 'cilek', 'orman'])]), box = one(OPTIONS.box);
  return fix(cleanLook({ ...look, ...set, ok: null, warn: null, line: null, bg, dim: bg === 'duz' ? 0 : 25 + Math.floor(random() * 6) * 5, box, clear: box === 'dolu' ? 0 : 30, corner: one(OPTIONS.corner), button: one(OPTIONS.button), font: one(['duz', 'duz', 'tabela', 'yumusak', 'piksel']), move: bg === 'gece' ? 'yildiz' : one(['yok', 'yok', 'kar', 'yaprak']) }));
}
