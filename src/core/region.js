// Minecraft bölge dosyalarından (.mca) kuş bakışı görünüm çıkarır. Dosyalar güvenilmez sayılır: her okuma sınır içinde kalır, bozuk parça atlanır.
import zlib from 'node:zlib';
import { BOS, DOLU, OT, SU, YAPRAK, look, oldLook, tint } from './block-colors.js';

export const SIDE = 512; // bir bölge 32x32 parça, 512x512 blok
export const NONE = -32768;
const MAX_CHUNK = 32 * 1024 * 1024, SIZE = [0, 1, 2, 4, 8, 4, 8];
/** Yalnızca bu adlar okunur, gerisi (sandık içleri, yapılar, ışık) atlanır. */
const WANT = new Set(['', 'DataVersion', 'Level', 'sections', 'Sections', 'Status', 'status', 'Y', 'block_states', 'biomes', 'palette', 'Palette', 'data', 'BlockStates', 'Name', 'id', 'Blocks', 'Data', 'Add']);

/** NBT'den gereken alanlar. Sayı dizileri Buffer olarak kalır. */
export function readNbt(b, want = WANT, most = 8192) {
  let p = 0;
  const str = () => { const n = b.readUInt16BE(p), s = b.toString('utf8', p + 2, p + 2 + n); p += 2 + n; return s; };
  const count = () => { const n = b.readInt32BE(p); p += 4; if (n > b.length) throw new Error('BOZUK'); return Math.max(0, n); };
  const cut = (n) => { if (p + n > b.length) throw new Error('BOZUK'); const s = b.subarray(p, p + n); p += n; return s; };
  const skip = (t, depth) => {
    if (depth > 200) throw new Error('BOZUK');
    if (t === 10) for (let k; (k = b.readUInt8(p++));) { p += 2 + b.readUInt16BE(p); skip(k, depth + 1); }
    else if (t === 9) { const k = b.readUInt8(p++), n = count(); if (SIZE[k]) cut(n * SIZE[k]); else for (let i = 0; i < n && k; i++) skip(k, depth + 1); }
    else if (t === 8) cut(2 + b.readUInt16BE(p));
    else if (t === 7) cut(count()); else if (t === 11) cut(4 * count()); else if (t === 12) cut(8 * count());
    else if (SIZE[t]) cut(SIZE[t]); else throw new Error('BOZUK');
  };
  const read = (t, depth) => {
    if (depth > 20) throw new Error('BOZUK');
    if (t === 10) { const o = {}; for (let k; (k = b.readUInt8(p++));) { const n = str(); if (want.has(n)) o[n] = read(k, depth + 1); else skip(k, 0); } return o; }
    if (t === 9) { const k = b.readUInt8(p++), n = count(), out = []; if (n > most) throw new Error('BOZUK'); for (let i = 0; i < n && k; i++) out.push(read(k, depth + 1)); return out; }
    if (t === 8) return str();
    if (t === 7) return cut(count()); if (t === 11) return cut(4 * count()); if (t === 12) return cut(8 * count());
    const at = p;
    cut(SIZE[t] ?? NaN);
    return t === 1 ? b.readInt8(at) : t === 2 ? b.readInt16BE(at) : t === 3 ? b.readInt32BE(at) : t === 4 ? Number(b.readBigInt64BE(at)) : null;
  };
  if (b.readUInt8(p++) !== 10) throw new Error('BOZUK');
  str();
  return read(10, 0);
}

/** Sıkıştırılmış sayı dizisi: 1.16'dan beri bir değer iki uzun sayıya bölünmez, öncesinde bölünür. */
function unpack(data, bits, total) {
  const n = data.length >> 3, per = Math.floor(64 / bits), whole = n === Math.ceil(total / per), mask = 2 ** bits - 1, w = new Uint32Array(n * 2);
  if (!whole && n * 64 < total * bits) return null;
  for (let i = 0; i < n; i++) { w[i * 2] = data.readUInt32BE(i * 8 + 4); w[i * 2 + 1] = data.readUInt32BE(i * 8); }
  return (i) => {
    const bit = whole ? Math.floor(i / per) * 64 + (i % per) * bits : i * bits, k = bit >>> 5, s = bit & 31;
    let v = w[k] >>> s;
    if (s + bits > 32) v |= w[k + 1] << (32 - s);
    return v & mask;
  };
}
/** Blok adı 26.x'te yalın yazı, özellikliyse { id }; öncesinde { Name }. */
const nameOf = (x) => (typeof x === 'string' ? x : x?.Name ?? x?.id ?? x?.[''] ?? 'air');
const bitsFor = (n) => (n > 1 ? 32 - Math.clz32(n - 1) : 0);

/** Bölümün 4096 bloğuna erişim: { y, at(i) -> [iş, renk], empty, biome(i) } */
function section(s) {
  if (!Number.isInteger(s?.Y) || Math.abs(s.Y) > 128) return null;
  const pal = s.block_states?.palette ?? s.Palette, out = { y: s.Y, biome: () => null };
  if (Array.isArray(pal) && pal.length) {
    const looks = pal.map((x) => look(nameOf(x))), data = s.block_states?.data ?? s.BlockStates, get = pal.length > 1 && data?.length ? unpack(data, Math.max(4, bitsFor(pal.length)), 4096) : null;
    if (looks.every(([k]) => k === BOS)) out.empty = true;
    out.at = get ? (i) => looks[get(i)] ?? looks[0] : () => looks[0];
  } else if (s.Blocks?.length === 4096) {
    const { Blocks: b, Data: d, Add: a } = s, half = (x, i) => (x?.length === 2048 ? (i & 1 ? x[i >> 1] >> 4 : x[i >> 1] & 15) : 0);
    out.at = (i) => oldLook(b[i] | half(a, i) << 8, half(d, i));
  } else return null;
  const bp = s.biomes?.palette;
  if (Array.isArray(bp) && bp.length) { const get = bp.length > 1 && s.biomes.data?.length ? unpack(s.biomes.data, bitsFor(bp.length), 64) : null; out.biome = get ? (i) => nameOf(bp[get(i)] ?? bp[0]) : () => nameOf(bp[0]); }
  return out;
}

/** Parçanın görünümünü yazar. put(x, z, renk, yükseklik). nether: tavanın altına bakılır. Dönüş: çizildi mi? */
export function drawChunk(root, { nether = false }, put) {
  const L = root.Level ?? root, status = root.Status ?? root.status ?? L.Status;
  if (typeof status === 'string' && !/(full|fullchunk|postprocessed)$/.test(status)) return false; // henüz oluşturulmakta olan kenar parçaları
  const list = (L.sections ?? L.Sections ?? []).map(section).filter((s) => s && !(nether && s.y > 7)).sort((a, b) => b.y - a.y);
  let open = Array.from({ length: 256 }, (_, i) => i), last = list[0]?.y ?? 0;
  const air = new Uint8Array(256).fill(nether ? 0 : 1), deep = new Uint8Array(256), top = new Int16Array(256), wet = new Uint32Array(256);
  const sea = (c) => { const k = 1 - 0.52 * (Math.floor(Math.min(1, deep[c] / 14) * 7) / 7); put(c & 15, c >> 4, shade(wet[c], k), top[c]); };
  for (const s of list) {
    if (!open.length) break;
    if (s.empty || last - s.y > 1) for (const c of open) air[c] = 1;
    last = s.y;
    if (s.empty) continue;
    open = open.filter((c) => {
      for (let y = 15; y >= 0; y--) {
        const [kind, color] = s.at(y << 8 | c);
        if (!air[c]) { if (kind === BOS) air[c] = 1; continue; }
        if (deep[c]) { if (kind === SU && deep[c] < 14) { deep[c]++; continue; } sea(c); return false; }
        if (kind === BOS) continue;
        const h = s.y * 16 + y, t = kind === DOLU ? null : tint(s.biome((y >> 2) << 4 | (c >> 6) << 2 | (c & 15) >> 2));
        if (kind === SU) { deep[c] = 1; top[c] = h; wet[c] = t[2]; continue; }
        put(c & 15, c >> 4, kind === OT ? t[0] : kind === YAPRAK ? t[1] : color, h);
        return false;
      }
      return true;
    });
  }
  for (const c of open) if (deep[c]) sea(c); else if (nether) put(c & 15, c >> 4, 0x351516, 0); else put(c & 15, c >> 4, -1, NONE); // End'in boşluğu
  return true;
}
const shade = (c, k) => ((c >> 16 & 255) * k & 255) << 16 | ((c >> 8 & 255) * k & 255) << 8 | ((c & 255) * k & 255);

export const newArea = () => ({ stamp: new Uint32Array(1024), rgb: new Uint8Array(SIDE * SIDE * 3), y: new Int16Array(SIDE * SIDE).fill(NONE) });
/** Bölge dosyasındaki yeni parçaları görünüme işler; değişmeyen parçalar yeniden okunmaz. external(i): çok büyük parçanın ayrı dosyası. Dönüş: işlenen parça sayısı. */
export function drawRegion(buf, area, { nether = false, external = () => null } = {}) {
  if (buf.length < 8192) return 0;
  let done = 0;
  for (let i = 0; i < 1024; i++) {
    const at = buf.readUIntBE(i * 4, 3) * 4096, stamp = buf.readUInt32BE(4096 + i * 4) || 1;
    if (!at || area.stamp[i] === stamp || at + 5 > buf.length) continue;
    try {
      const len = buf.readUInt32BE(at), type = buf[at + 4];
      let raw = type & 128 ? external(i) : buf.subarray(at + 5, at + 4 + len);
      if (!raw || (!(type & 128) && (len < 1 || at + 4 + len > buf.length))) continue;
      const o = { maxOutputLength: MAX_CHUNK };
      raw = (type & 127) === 1 ? zlib.gunzipSync(raw, o) : (type & 127) === 2 ? zlib.inflateSync(raw, o) : (type & 127) === 3 ? raw : null;
      if (!raw) continue;
      const cx = (i & 31) * 16, cz = (i >> 5) * 16, col = new Int32Array(256), hgt = new Int16Array(256);
      if (drawChunk(readNbt(raw), { nether }, (x, z, c, h) => { col[z << 4 | x] = c; hgt[z << 4 | x] = h; })) {
        for (let k = 0; k < 256; k++) { const j = (cz + (k >> 4)) * SIDE + cx + (k & 15), c = col[k]; area.y[j] = hgt[k]; area.rgb[j * 3] = c >> 16 & 255; area.rgb[j * 3 + 1] = c >> 8 & 255; area.rgb[j * 3 + 2] = c & 255; }
        done++;
      }
      area.stamp[i] = stamp;
    } catch { /* yazılmakta olan ya da bozuk parça: sonraki bakışta yeniden denenir */ }
  }
  return done;
}

/** Kabartmalı resim (RGBA). Kuzeyindeki bloktan yüksek olan açık, alçak olan koyu boyanır. north: kuzeydeki bölgenin görünümü. */
export function paintArea(area, north = null) {
  const out = Buffer.alloc(SIDE * SIDE * 4);
  for (let i = 0; i < SIDE * SIDE; i++) {
    const h = area.y[i];
    if (h === NONE) continue;
    const up = i >= SIDE ? area.y[i - SIDE] : north ? north.y[(SIDE - 1) * SIDE + i] : h, k = up === NONE || up === h ? 0.94 : h > up ? 1.07 : 0.79;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.min(255, area.rgb[i * 3 + c] * k);
    out[i * 4 + 3] = 255;
  }
  return out;
}
/** Uzaktan bakış için dörtte bir boy. */
export function shrink(px, by = 4) {
  const n = SIDE / by, out = Buffer.alloc(n * n * 4);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let v = 0; v < by; v++) for (let u = 0; u < by; u++) { const i = ((z * by + v) * SIDE + x * by + u) * 4; if (px[i + 3]) { r += px[i]; g += px[i + 1]; b += px[i + 2]; a++; } }
    if (a * 2 >= by * by) { const o = (z * n + x) * 4; out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; out[o + 3] = 255; }
  }
  return out;
}
export function png(px, side) {
  const rows = Buffer.alloc((side * 4 + 1) * side), line = side * 4;
  for (let y = 0; y < side; y++) { // "yukarıdaki satırdan fark" süzgeci: düz alanlar iyi sıkışır
    const o = y * (line + 1);
    rows[o] = 2;
    for (let x = 0; x < line; x++) rows[o + 1 + x] = px[y * line + x] - (y ? px[(y - 1) * line + x] : 0);
  }
  const part = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(side);
  head.writeUInt32BE(side, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', zlib.deflateSync(rows, { level: 6 })), part('IEND', Buffer.alloc(0))]);
}

const VERSION = 1; // renkler ya da çizim değişirse artırılır, eski görünümler yeniden çizilir
export const saveArea = (a) => zlib.deflateSync(Buffer.concat([Buffer.from([VERSION]), Buffer.from(a.stamp.buffer), Buffer.from(a.rgb.buffer), Buffer.from(a.y.buffer)]), { level: 3 });
export function loadArea(file) {
  const b = zlib.inflateSync(file, { maxOutputLength: 4 * 1024 * 1024 }), n = SIDE * SIDE;
  if (b.length !== 1 + 4096 + n * 3 + n * 2 || b[0] !== VERSION) throw new Error('ESKI');
  const c = Uint8Array.prototype.slice.call(b, 1).buffer;
  return { stamp: new Uint32Array(c.slice(0, 4096)), rgb: new Uint8Array(c.slice(4096, 4096 + n * 3)), y: new Int16Array(c.slice(4096 + n * 3)) };
}
