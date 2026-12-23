// Dil desteği. Türkçe metnin kendisi anahtardır: t`Beklenen: ${ad}` -> "Beklenen: {0}" anahtarı.
// Odadan ve ana süreçten gelen hazır Türkçe yazılar tr() ile her kişinin kendi ekranında çevrilir;
// böylece aynı odada herkes kendi dilini görür, eski sürümlü oda sahibinin yazıları da çevrilir.
import en from './languages/en.js';
import es from './languages/es.js';
import pt from './languages/pt.js';
import de from './languages/de.js';
import fr from './languages/fr.js';
import it from './languages/it.js';
import ru from './languages/ru.js';
import ja from './languages/ja.js';
import ko from './languages/ko.js';
import zh from './languages/zh.js';

export const DICTS = { en, es, pt, de, fr, it, ru, ja, ko, zh };
/** [kod, kendi dilindeki adı, sayı ve tarih biçimi] */
export const LANGS = [
  ['tr', 'Türkçe', 'tr-TR'], ['en', 'English', 'en-US'], ['es', 'Español', 'es-ES'], ['pt', 'Português (Brasil)', 'pt-BR'],
  ['de', 'Deutsch', 'de-DE'], ['fr', 'Français', 'fr-FR'], ['it', 'Italiano', 'it-IT'], ['ru', 'Русский', 'ru-RU'],
  ['ja', '日本語', 'ja-JP'], ['ko', '한국어', 'ko-KR'], ['zh', '简体中文', 'zh-CN'],
];
export const isLang = (c) => LANGS.some(([k]) => k === c);
/** Windows'un dil listesinden ilk desteklenen; hiçbiri yoksa İngilizce. */
export const pickLang = (locales) => locales.map((l) => String(l).slice(0, 2).toLowerCase()).find(isLang) ?? 'en';

let cur = 'tr', dict = null, patterns = [];
export const lang = () => cur;
export const locale = () => LANGS.find(([k]) => k === cur)[2];
export function setLang(code) {
  cur = isLang(code) ? code : 'en';
  dict = DICTS[cur] ?? null;
  // Yalnızca tr() için: "{0} odaya girdi." gibi kalıplar. En çok sabit metni olan önce denenir.
  const fixed = (k) => k.replace(/\{\d\}/g, '');
  patterns = Object.keys(dict ?? {}).filter((k) => k.includes('{') && fixed(k).replace(/[^\p{L}]/gu, '').length > 3)
    .sort((a, b) => fixed(b).length - fixed(a).length)
    .map((k) => [k, new RegExp(`^${k.split(/\{\d\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`, 'su')]);
}

const fill = (s, args) => s.replace(/\{(\d)\}/g, (_, i) => args[i] ?? '');
const get = (key) => (dict && Object.hasOwn(dict, key) ? dict[key] : key);
export const t = (parts, ...args) => fill(get(parts.reduce((s, p, i) => `${s}{${i - 1}}${p}`)), args);

function match(text, arg = (x) => x) {
  if (Object.hasOwn(dict, text)) return dict[text];
  for (const [key, re] of patterns) {
    const m = re.exec(text);
    if (m) return fill(dict[key], m.slice(1).map(arg));
  }
  return null;
}
/** Hazır Türkçe yazıyı çevirir; tanımadığını olduğu gibi bırakır. */
export const tr = (text) => (dict && text ? match(String(text), (x) => (x === 'başka bir mod' ? get(x) : x)) ?? text : text);

/** "12,5" gibi Türkçe yazılmış sayıyı seçili dilin biçimine getirir. */
const num = (x) => (/^[\d.]+(,\d+)?$/.test(x) ? Number(x.replaceAll('.', '').replace(',', '.')).toLocaleString(locale(), { maximumFractionDigits: 1 }) : x);
export const trNumbers = (text) => (dict && text ? match(text, num) ?? text : text);

/** Sıralama gerekçesi birkaç cümle ve virgüllü parçalardan oluşur; hepsi ayrı ayrı çevrilir. */
export function trReason(text) {
  if (!dict || !text) return text;
  const list = (s) => {
    const parts = s.split(', ').map((p) => match(p, num));
    return parts.includes(null) ? null : parts.reduce((a, b) => t`${a}, ${b}`);
  };
  const upper = (s) => s[0].toLocaleUpperCase(locale()) + s.slice(1);
  const sentence = (s) => {
    const lead = /^(En uygun: |Eksiği: |İkiniz arasında en iyi seçenek, ama |Bu grupta en iyi seçenek, ama )(.+)\.$/su.exec(s);
    if (lead) { const l = list(lead[2]); return l && fill(get(`${lead[1]}{0}.`), [l]); }
    const behind = /^O da uygun; (.+) bir üsttekinden biraz geride\.$/u.exec(s);
    if (behind) return fill(get('O da uygun; {0} bir üsttekinden biraz geride.'), [get(behind[1])]);
    const whole = match(s);
    if (whole) return whole;
    const l = list(s[0].toLocaleLowerCase('tr-TR') + s.slice(1).replace(/\.$/, ''));
    return l && upper(t`${l}.`);
  };
  const out = text.split(/(?<=\.) (?=\p{Lu})/u).map(sentence);
  return out.includes(null) ? text : out.join(/^(ja|zh)$/.test(cur) ? '' : ' ');
}
