// Denemeler için uydurma Minecraft bölge dosyaları.
import zlib from 'node:zlib';
import { comp, tag } from './helpers.js';

const str = (s) => { const b = Buffer.from(s), n = Buffer.alloc(2); n.writeUInt16BE(b.length); return Buffer.concat([n, b]); };
export const i32 = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
export const list = (type, items) => Buffer.concat([Buffer.from([type]), i32(items.length), ...items]);
const longs = (values, bits, spans) => {
  const per = Math.floor(64 / bits), n = spans ? Math.ceil((values.length * bits) / 64) : Math.ceil(values.length / per), out = Array(n).fill(0n);
  values.forEach((v, i) => { const at = spans ? i * bits : Math.floor(i / per) * 64 + (i % per) * bits, k = at >> 6, s = BigInt(at & 63); out[k] |= BigInt(v) << s; if (Number(s) + bits > 64) out[k + 1] |= BigInt(v) >> (64n - s); });
  const b = Buffer.alloc(n * 8);
  out.forEach((v, i) => b.writeBigUInt64BE(v & 0xffffffffffffffffn, i * 8));
  return Buffer.concat([i32(n), b]);
};
/** Bölüm: block(x, y, z) blok adını verir. kind: '26' yalın ad, '118' { Name }, '113' eski anahtarlar ve bölünen sayılar */
export function section(Y, block, kind = '118', biome = 'minecraft:plains') {
  const names = [], at = [];
  for (let i = 0; i < 4096; i++) { const n = `minecraft:${block(i & 15, i >> 8, (i >> 4) & 15)}`; let k = names.indexOf(n); if (k < 0) k = names.push(n) - 1; at.push(k); }
  while (names.length > 1 && names.length < 17) names.push(`minecraft:dolgu${names.length}`); // 5 bitlik sıkıştırma sınansın
  const bits = Math.max(4, Math.ceil(Math.log2(names.length))), y = tag(1, 'Y', Buffer.from([Y & 255]));
  if (kind === '113') return comp(y, tag(9, 'Palette', list(10, names.map((n) => comp(tag(8, 'Name', str(n)))))), tag(12, 'BlockStates', longs(at, bits, true)));
  const pal = kind === '26' ? list(10, names.map((n, i) => (i % 2 ? comp(tag(8, '', str(n))) : comp(tag(8, 'id', str(n)), tag(10, 'properties', comp()))))) : list(10, names.map((n) => comp(tag(8, 'Name', str(n)), tag(10, 'Properties', comp(tag(8, 'axis', str('y')))))));
  return comp(y, tag(10, 'block_states', comp(tag(9, 'palette', pal), ...(names.length > 1 ? [tag(12, 'data', longs(at, bits, false))] : []))), tag(10, 'biomes', comp(tag(9, 'palette', list(8, [str(biome)])))), tag(7, 'SkyLight', Buffer.concat([i32(4), Buffer.alloc(4)])));
}
export const chunk = (sections, kind = '118', status = 'minecraft:full') => {
  const body = kind === '113' ? [tag(10, 'Level', comp(tag(9, 'Sections', list(10, sections)), tag(8, 'Status', str(status))))] : [tag(9, 'sections', list(10, sections)), tag(8, kind === '26' ? 'status' : 'Status', str(status)), tag(9, 'block_entities', list(10, [comp(tag(8, 'id', str('chest')), tag(9, 'Items', list(3, [i32(5)])))]))];
  return Buffer.concat([Buffer.from([10, 0, 0]), tag(3, 'DataVersion', i32(3955)), ...body, Buffer.from([0])]);
};
/** chunks: [[x, z, nbt, saat]] */
export function region(chunks) {
  const head = Buffer.alloc(8192), parts = [head];
  let at = 2;
  for (const [x, z, nbt, stamp = 1] of chunks) {
    const z1 = zlib.deflateSync(nbt), size = Math.ceil((z1.length + 5) / 4096), b = Buffer.alloc(size * 4096);
    b.writeUInt32BE(z1.length + 1);
    b[4] = 2;
    z1.copy(b, 5);
    const i = z * 32 + x;
    head.writeUIntBE(at, i * 4, 3);
    head[i * 4 + 3] = size;
    head.writeUInt32BE(stamp, 4096 + i * 4);
    parts.push(b);
    at += size;
  }
  return Buffer.concat(parts);
}
/** Çimenli küçük arazi: bir köşesinde su, üstünde birkaç tahta. */
export const ground = (x, y, z) => (y > 9 ? 'air' : x === 3 && z === 2 ? (y > 5 ? 'water' : 'sand') : y === 9 ? (x === 5 ? 'short_grass' : x === 6 ? 'oak_planks' : 'air') : y === 8 ? 'grass_block' : 'stone');
