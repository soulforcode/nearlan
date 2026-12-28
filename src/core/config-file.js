// Mod ayar dosyalarını okur: .toml, .json, .json5, .properties ve .cfg. Yalnız değişen değerin yazıldığı yer değiştirilir; açıklamalar ve düzen aynen kalır.
// Her ayar: { path, key, group, type: 'bool'|'int'|'num'|'text'|'pick', value, note, min, max, options, a, b }; a-b: değerin dosyadaki yeri.

const MAX = 3000, NUM = /^[+-]?(?:\d[\d_]*(?:\.\d[\d_]*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
export const kindOf = (name) => ({ toml: 'toml', json: 'json', json5: 'json', jsonc: 'json', properties: 'prop', cfg: 'prop' })[/\.(\w+)$/.exec(name)?.[1]?.toLowerCase()] ?? null;

/** Açıklamadan sınırlar ve seçenekler çıkarılır; kalan yazı ekranda gösterilir. */
export function hints(lines) {
  const out = { note: '', min: null, max: null, options: null }, keep = [], n = (s) => { const v = Number(String(s).replace(/_/g, '')); return Number.isFinite(v) ? v : null; }, D = '([+-]?[\\d.]+(?:E[+-]?\\d+)?)';
  for (const l of lines.map((x) => x.trim()).filter(Boolean)) {
    let m;
    if ((m = new RegExp(`\\brange:?\\s*\\[?\\s*${D}\\s*(?:~|-|\\.\\.|to|,)\\s*${D}`, 'i').exec(l))) { out.min = n(m[1]); out.max = n(m[2]); if (m[0].length < l.length - 8) keep.push(l.replace(/\s*\[?\brange:[^\]]*\]?/i, '')); } else if ((m = new RegExp(`^range:?\\s*([<>])\\s*(=?)\\s*${D}`, 'i').exec(l))) { if (m[1] === '>') out.min = n(m[3]); else out.max = n(m[3]); } else if ((m = /^(?:allowed|valid|possible) values?:\s*(.+)$/i.exec(l))) { const o = m[1].replace(/[[\]]/g, '').split(',').map((x) => x.trim().replace(/^"|"$/g, '')).filter(Boolean); if (o.length > 1 && o.length <= 60) out.options = o; } else if (!/^default(?: value)?:|^[-=~#*\s]+$/i.test(l)) keep.push(l);
  }
  // Java'nın en büyük sayısı sınır sayılmaz, ekranda da işe yaramaz.
  if (Math.abs(out.min ?? 0) >= 2147483647) out.min = null;
  if (Math.abs(out.max ?? 0) >= 2147483647) out.max = null;
  out.note = keep.join(' ').replace(/\s+/g, ' ').trim().slice(0, 600);
  return out;
}
function typed(raw, h, quoted) {
  if (!quoted && /^(true|false)$/.test(raw)) return { type: 'bool', value: raw === 'true' };
  if (!quoted && NUM.test(raw)) { const value = Number(raw.replace(/_/g, '')); return { type: /[.eE]/.test(raw) ? 'num' : 'int', value }; }
  return h.options?.includes(raw) ? { type: 'pick', value: raw } : { type: 'text', value: raw };
}
const entry = (path, h, raw, a, b, quoted) => { const t = typed(raw, h, quoted); return { path, key: path.at(-1), group: path.slice(0, -1).join(' › '), ...h, ...(t.type === 'int' || t.type === 'num' ? {} : { min: null, max: null }), options: t.type === 'pick' ? h.options : null, ...t, a, b, quoted }; };

function toml(text) {
  const out = [];
  let at = 0, table = [], notes = [], skip = null;
  const name = (s) => [...s.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'|([^.\s"']+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  for (const line of text.split('\n')) {
    const start = at, l = line.replace(/\r$/, '');
    at += line.length + 1;
    if (skip) { skip.open += count(l); if (skip.open <= 0) skip = null; continue; }
    const c = /^\s*#\s?(.*)$/.exec(l), t = /^\s*\[([^[\]]+)\]\s*(?:#.*)?$/.exec(l);
    if (c) { notes.push(c[1]); continue; }
    if (t) { table = name(t[1]); notes = []; continue; }
    if (/^\s*\[\[/.test(l)) { table = null; notes = []; continue; } // tekrarlanan bölümler yalnız metin olarak düzenlenir
    const m = /^(\s*((?:"(?:[^"\\]|\\.)*"|'[^']*'|[\w.-]+)+)\s*=\s*)(.*)$/.exec(l);
    if (!m) { if (l.trim()) notes = []; continue; }
    const h = hints(notes), rest = m[3], from = start + m[1].length;
    notes = [];
    if (/^("""|''')/.test(rest)) { table = null; continue; }
    const q = /^"((?:[^"\\]|\\.)*)"|^'([^']*)'/.exec(rest), plain = /^[^\s#,[\]{}"']+/.exec(rest)?.[0];
    if (/^[[{]/.test(rest)) { const open = count(rest); if (open > 0) skip = { open }; continue; }
    if (!table) continue;
    if (q) { let v; try { v = q[1] === undefined ? q[2] : JSON.parse(`"${q[1]}"`); } catch { continue; } out.push(entry([...table, ...name(m[2])], h, v, from, from + q[0].length, true)); } else if (plain && (/^(true|false)$/.test(plain) || NUM.test(plain))) out.push(entry([...table, ...name(m[2])], h, plain, from, from + plain.length, false));
  }
  return out;
}
const count = (l) => { const s = l.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '').replace(/#.*$/, ''); return (s.match(/[[{]/g)?.length ?? 0) - (s.match(/[\]}]/g)?.length ?? 0); };

function json(text) {
  const out = [];
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0, notes = [];
  const bad = () => { throw new Error('AYAR_OKUNAMADI'); };
  const space = () => {
    for (;;) {
      if (/\s/.test(text[i] ?? '')) i++;
      else if (text.startsWith('//', i)) { const e = text.indexOf('\n', i); notes.push(text.slice(i + 2, e < 0 ? undefined : e)); i = e < 0 ? text.length : e; } else if (text.startsWith('/*', i)) { const e = text.indexOf('*/', i); if (e < 0) bad(); notes.push(...text.slice(i + 2, e).split('\n').map((x) => x.replace(/^\s*\*+/, ''))); i = e + 2; } else return;
    }
  };
  const string = () => { const q = text[i], from = i++; while (i < text.length && text[i] !== q) i += text[i] === '\\' ? 2 : 1; if (text[i++] !== q) bad(); const s = text.slice(from + 1, i - 1); if (q === '"') try { return JSON.parse(text.slice(from, i)); } catch { /* json5 */ } return s.replace(/\\(.)/g, '$1'); };
  const value = (path, h, depth) => {
    if (depth > 30) bad();
    const from = i, c = text[i];
    if (c === '{') {
      i++;
      for (;;) {
        notes = [];
        space();
        if (text[i] === '}') { i++; return; }
        const mine = notes, k = /["']/.test(text[i]) ? string() : (() => { const m = /^[\w$-]+/.exec(text.slice(i, i + 200)); if (!m) bad(); i += m[0].length; return m[0]; })();
        space();
        if (text[i++] !== ':') bad();
        space();
        value(path && [...path, k], hints(mine), depth + 1);
        space();
        if (text[i] === ',') i++; else if (text[i] !== '}') bad();
      }
    }
    if (c === '[') { i++; for (;;) { space(); if (text[i] === ']') { i++; return; } value(null, {}, depth + 1); space(); if (text[i] === ',') i++; else if (text[i] !== ']') bad(); } }
    if (c === '"' || c === "'") { const s = string(); if (path) out.push(entry(path, h, s, from, i, true)); return; }
    const m = /^[^\s,}\]/]+/.exec(text.slice(i, i + 400));
    if (!m) bad();
    i += m[0].length;
    if (path?.length && (/^(true|false)$/.test(m[0]) || NUM.test(m[0]))) out.push(entry(path, h, m[0], from, i, false));
  };
  space();
  value([], {}, 0); // liste içindekilerin yolu olmaz (null); onlar yalnız metin olarak düzenlenir
  return out;
}

function prop(text) {
  const out = [], where = [];
  let at = 0, notes = [];
  for (const line of text.split('\n')) {
    const start = at, l = line.replace(/\r$/, '');
    at += line.length + 1;
    const c = /^\s*[#;!]\s?(.*)$/.exec(l), open = /^\s*"?([^"={}<>]+?)"?\s*\{\s*$/.exec(l);
    if (c) { notes.push(c[1]); continue; }
    if (open) { where.push(open[1]); notes = []; continue; }
    if (/^\s*\}\s*$/.test(l)) { where.pop(); notes = []; continue; }
    if (/^\s*\[(.+)\]\s*$/.test(l)) { where.length = 0; where.push(/\[(.+)\]/.exec(l)[1]); notes = []; continue; }
    const m = /^(\s*(?:[A-Z]:)?("[^"]+"|[^=:\s"<>][^=<>]*?)\s*=\s*)(.*?)\s*$/.exec(l);
    if (!m) { if (l.trim()) notes = []; continue; }
    const from = start + m[1].length;
    // Eski Forge dosyalarında sınır açıklamanın sonunda "[range: 0 ~ 10, default: 5]" diye yazar.
    out.push({ ...entry([...where, m[2].replace(/^"|"$/g, '')], hints(notes), m[3], from, from + m[3].length, false), bare: true });
    notes = [];
  }
  return out;
}

/** Dosyadaki ayarlar; tanınmayan biçimde AYAR_OKUNAMADI. */
export function parseConfig(text, name) {
  const f = { toml, json, prop }[kindOf(name)];
  if (!f) throw new Error('AYAR_OKUNAMADI');
  const l = f(text);
  if (l.length > MAX) l.length = MAX;
  return l;
}
/** Değer bu ayara yazılabilir mi? Dönüş: dosyaya yazılacak hâli. */
function encode(e, v) {
  const bad = () => { throw new Error('AYAR_DEGER'); };
  if (e.type === 'bool') return typeof v === 'boolean' ? String(v) : bad();
  if (e.type === 'int' || e.type === 'num') {
    if (typeof v !== 'number' || !Number.isFinite(v) || (e.type === 'int' && !Number.isSafeInteger(v)) || (e.min !== null && v < e.min) || (e.max !== null && v > e.max)) bad();
    const s = String(v);
    return e.type === 'num' && /^-?\d+$/.test(s) ? `${s}.0` : s; // Forge ondalık beklediği yerde "5" yazılınca ayarı sıfırlar
  }
  if (typeof v !== 'string' || v.length > 1000 || /[\p{Cc}]/u.test(v) || (e.type === 'pick' && !e.options.includes(v))) bad();
  return e.bare ? v : JSON.stringify(v);
}
/** edits: [{ path, value }]. Bulunamayan ayar atlanır; dönüş { text, done }. */
export function changeConfig(text, name, edits) {
  const all = parseConfig(text, name), by = new Map(all.map((e) => [JSON.stringify(e.path), e])), todo = new Map();
  for (const { path, value } of edits) { const e = by.get(JSON.stringify(path)); if (e) todo.set(e, encode(e, value)); }
  let out = text;
  for (const [e, s] of [...todo].sort((x, y) => y[0].a - x[0].a)) out = out.slice(0, e.a) + s + out.slice(e.b);
  return { text: out, done: todo.size };
}
