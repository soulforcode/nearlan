// Minecraft'ın veri biçimi (NBT): dosyadan okuma ve yazma, konsolun yazdığı metin hâlini (SNBT) okuma ve yazma.
// Değer: { t: tür, v: değer }. Bileşikte v bir Map, listede v değer dizisi ve of içindekilerin türü. Uzun sayılar (long) BigInt'tir.
import { gunzipSync, gzipSync } from 'node:zlib';

export const T = { byte: 1, short: 2, int: 3, long: 4, float: 5, double: 6, bytes: 7, string: 8, list: 9, compound: 10, ints: 11, longs: 12 };
const DEPTH = 512, MAX = 64 * 1024 * 1024;
const bad = () => new Error('NBT_BOZUK');

// ---- dosya ----
/** Java'nın değiştirilmiş UTF-8'i: sıfır iki bayt, dört baytlık harfler iki parça hâlinde yazılır. */
function decode(b) {
  let s = '';
  for (let i = 0; i < b.length;) {
    const c = b[i];
    if (c < 0x80) { s += String.fromCharCode(c); i++; } else if (c >> 5 === 6) { s += String.fromCharCode(((c & 0x1f) << 6) | (b[i + 1] & 0x3f)); i += 2; } else { s += String.fromCharCode(((c & 0x0f) << 12) | ((b[i + 1] & 0x3f) << 6) | (b[i + 2] & 0x3f)); i += 3; }
  }
  return s;
}
function encode(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c && c < 0x80) out.push(c); else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  if (out.length > 65535) throw bad();
  return Buffer.from(out);
}
/** Dönüş: { name, root, gz } */
export function readNbt(file) {
  const gz = file[0] === 0x1f && file[1] === 0x8b, b = gz ? gunzipSync(file, { maxOutputLength: MAX }) : file;
  let p = 0;
  const need = (n) => { if (n < 0 || p + n > b.length) throw bad(); const a = p; p += n; return a; };
  const count = (size) => { const n = b.readInt32BE(need(4)); if (n < 0 || n * size > b.length - p) throw bad(); return n; };
  const text = () => { const n = b.readUInt16BE(need(2)), a = need(n); return decode(b.subarray(a, a + n)); };
  const read = (t, d) => {
    if (d > DEPTH) throw bad();
    switch (t) {
      case 1: return { t, v: b.readInt8(need(1)) };
      case 2: return { t, v: b.readInt16BE(need(2)) };
      case 3: return { t, v: b.readInt32BE(need(4)) };
      case 4: return { t, v: b.readBigInt64BE(need(8)) };
      case 5: return { t, v: b.readFloatBE(need(4)) };
      case 6: return { t, v: b.readDoubleBE(need(8)) };
      case 7: { const n = count(1), a = need(n); return { t, v: [...b.subarray(a, a + n)].map((x) => (x << 24) >> 24) }; }
      case 8: return { t, v: text() };
      case 9: { const of = b.readUInt8(need(1)), n = count(of ? 1 : 0), v = []; if (!of && n) throw bad(); for (let i = 0; i < n; i++) v.push(read(of, d + 1)); return { t, of, v }; }
      case 10: { const v = new Map(); for (;;) { const k = b.readUInt8(need(1)); if (!k) break; const name = text(); v.set(name, read(k, d + 1)); } return { t, v }; }
      case 11: { const v = []; for (let n = count(4); n; n--) v.push(b.readInt32BE(need(4))); return { t, v }; }
      case 12: { const v = []; for (let n = count(8); n; n--) v.push(b.readBigInt64BE(need(8))); return { t, v }; }
      default: throw bad();
    }
  };
  if (b.readUInt8(need(1)) !== 10) throw bad();
  const name = text();
  return { name, root: read(10, 0), gz };
}
export function writeNbt({ name = '', root, gz = true }) {
  const out = [];
  const num = (n, f) => { const x = Buffer.alloc(n); f(x); out.push(x); }, text = (s) => { const x = encode(s); num(2, (y) => y.writeUInt16BE(x.length)); out.push(x); };
  const len = (n) => num(4, (x) => x.writeInt32BE(n));
  const write = ({ t, v, of }) => {
    switch (t) {
      case 1: return num(1, (x) => x.writeInt8(v));
      case 2: return num(2, (x) => x.writeInt16BE(v));
      case 3: return num(4, (x) => x.writeInt32BE(v));
      case 4: return num(8, (x) => x.writeBigInt64BE(v));
      case 5: return num(4, (x) => x.writeFloatBE(v));
      case 6: return num(8, (x) => x.writeDoubleBE(v));
      case 7: len(v.length); return out.push(Buffer.from(v.map((x) => x & 255)));
      case 8: return text(v);
      case 9: num(1, (x) => x.writeUInt8(v.length ? v[0].t : of ?? 0)); len(v.length); return v.forEach(write);
      case 10: for (const [k, x] of v) { num(1, (y) => y.writeUInt8(x.t)); text(k); write(x); } return num(1, () => {});
      case 11: len(v.length); return v.forEach((n) => num(4, (x) => x.writeInt32BE(n)));
      case 12: len(v.length); return v.forEach((n) => num(8, (x) => x.writeBigInt64BE(n)));
      default: throw bad();
    }
  };
  num(1, (x) => x.writeUInt8(10));
  text(name);
  write(root);
  const all = Buffer.concat(out);
  return gz ? gzipSync(all) : all;
}

// ---- metin ----
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?([bBsSlLfFdD]?)$/, KIND = { b: 1, s: 2, l: 4, f: 5, d: 6 };
function scalar(w) {
  if (w === 'true' || w === 'false') return { t: 1, v: w === 'true' ? 1 : 0 };
  const m = NUMBER.exec(w), k = m?.[1].toLowerCase();
  if (!m) return { t: 8, v: w };
  const n = k ? w.slice(0, -1) : w, whole = /^[+-]?\d+$/.test(n);
  if (k === 'l') return whole ? { t: 4, v: BigInt(n) } : { t: 8, v: w };
  if (k === 'b' || k === 's') return whole ? { t: KIND[k], v: Number(n) } : { t: 8, v: w };
  if (k) return { t: KIND[k], v: Number(n) };
  return whole ? { t: 3, v: Number(n) } : { t: 6, v: Number(n) };
}
/** Konsolun yazdığı değer. Minecraft çok uzun ya da çok iç içe yerleri "<...>" diye kısaltır; öyleyse değer "cut" taşır ve geri yazılamaz. */
export function parseSnbt(s) {
  let p = 0;
  const ws = () => { while (/\s/.test(s[p] ?? '')) p++; }, eat = (c) => { ws(); if (s[p] !== c) throw bad(); p++; }, at = (c) => { ws(); return s[p] === c; };
  const quoted = () => {
    const q = s[p++];
    let out = '';
    for (;;) {
      if (p >= s.length) throw bad();
      const c = s[p++];
      if (c === q) return out;
      if (c !== '\\') { out += c; continue; }
      const e = s[p++];
      if (e === 'u') { out += String.fromCharCode(parseInt(s.slice(p, p + 4), 16)); p += 4; } else out += { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', s: ' ' }[e] ?? e;
    }
  };
  const word = () => { ws(); if (s[p] === '"' || s[p] === "'") return { q: true, w: quoted() }; const a = p; while (p < s.length && !/[\s,:;{}[\]"']/.test(s[p])) p++; if (a === p) throw bad(); return { q: false, w: s.slice(a, p) }; };
  const key = () => { ws(); if (s[p] === '"' || s[p] === "'") return quoted(); const a = p; while (p < s.length && !/[\s:,{}[\]]/.test(s[p])) p++; if (a === p) throw bad(); return s.slice(a, p); };
  const items = (end, one) => { for (ws(); !at(end);) { one(); ws(); if (s[p] === ',') p++; else if (s[p] !== end) throw bad(); } p++; };
  const value = (d) => {
    if (d > DEPTH) throw bad();
    ws();
    if (s[p] === '{') {
      p++;
      const v = new Map();
      let cut = false;
      items('}', () => { ws(); if (s.startsWith('<...>', p)) { p += 5; cut = true; return; } const k = key(); eat(':'); const x = value(d + 1); cut ||= x.cut; v.set(k, x); });
      return cut ? { t: 10, v, cut } : { t: 10, v };
    }
    if (s[p] === '[') {
      p++;
      const m = /^\s*([BIL])\s*;/.exec(s.slice(p, p + 8));
      let cut = false;
      if (m) {
        p += m[0].length;
        const t = { B: 7, I: 11, L: 12 }[m[1]], v = [];
        items(']', () => { ws(); if (s.startsWith('<...>', p)) { p += 5; cut = true; return; } const { w } = word(), n = /^([+-]?\d+)[bBlL]?$/.exec(w); if (!n) throw bad(); v.push(t === 12 ? BigInt(n[1]) : Number(n[1])); });
        return cut ? { t, v, cut } : { t, v };
      }
      const v = [];
      items(']', () => { ws(); if (s.startsWith('<...>', p)) { p += 5; cut = true; return; } const x = value(d + 1); cut ||= x.cut; v.push(x); });
      return cut ? { t: 9, of: v[0]?.t ?? 0, v, cut } : { t: 9, of: v[0]?.t ?? 0, v };
    }
    if (s.startsWith('<...>', p)) { p += 5; return { t: 8, v: '', cut: true }; }
    const { q, w } = word();
    return q ? { t: 8, v: w } : scalar(w);
  };
  const out = value(0);
  ws();
  if (p !== s.length) throw bad();
  return out;
}
const float = (n) => (Number.isFinite(n) ? String(n) : '0');
/** Eski sürümler metinde yalnız tırnağı ve ters bölüyü kaçırabilir; satır sonu taşıyan değer yazılamaz. */
const quote = (s) => { if (/[\r\n]/.test(s)) throw new Error('NBT_YAZILAMAZ'); return `"${s.replace(/[\\"]/g, '\\$&')}"`; };
export function toSnbt(x) {
  if (x.cut) throw new Error('NBT_YAZILAMAZ');
  switch (x.t) {
    case 1: return `${x.v}b`;
    case 2: return `${x.v}s`;
    case 3: return String(x.v);
    case 4: return `${x.v}L`;
    case 5: return `${float(x.v)}f`;
    case 6: return `${float(x.v)}d`;
    case 7: return `[B;${x.v.map((n) => `${n}b`).join(',')}]`;
    case 8: return quote(x.v);
    case 9: return `[${x.v.map(toSnbt).join(',')}]`;
    case 10: return `{${[...x.v].map(([k, v]) => `${/^[\w.+-]+$/.test(k) ? k : quote(k)}:${toSnbt(v)}`).join(',')}}`;
    case 11: return `[I;${x.v.join(',')}]`;
    case 12: return `[L;${x.v.map((n) => `${n}L`).join(',')}]`;
    default: throw bad();
  }
}
/** Bileşikten değer: get(x, 'a', 'b') */
export const get = (x, ...keys) => keys.reduce((y, k) => (y?.t === 10 ? y.v.get(k) : undefined), x);
export const num = (x) => (x && x.t >= 1 && x.t <= 6 ? Number(x.v) : null);
export const str = (x) => (x?.t === 8 ? x.v : null);
