// CorgiLib ile Oh The Trees You'll Grow, bekleyen işlerini yanlışlıkla aynı listede tutuyor: her parça yüklenişinde liste ikiye katlanıyor ve sunucunun belleği doluyor.
// Yazarları düzeltmeyi yayınlayana kadar listenin adı yalnız sunucudaki CorgiLib kopyasında değiştirilir (yazarların kendi seçtiği adla), dünyada birikmiş tekrarlar da silinir.
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { readZipEntries, readZipFile } from './download.js';
import { writeAtomic } from './disk.js';
import { eachChunk } from './world-scan.js';

export const PAIR = ['corgilib', 'ohthetreesyoullgrow'];
const OLD = 'scheduledRandomTick', NEW = 'corgiLib$scheduledRandomTick', CLASS = /(^|\/)mixin\/chunk\/MixinChunkAccess\.class$/;
const word = (s) => { const b = Buffer.alloc(3 + s.length); b[0] = 1; b.writeUInt16BE(s.length, 1); b.write(s, 3, 'latin1'); return b; };

/** Sınıf dosyasındaki yazılardan biri tam olarak bu mu? Yeri ya da -1. */
function wordAt(cls, s) {
  if (cls.length < 10 || cls.readUInt32BE(0) !== 0xcafebabe) return -1;
  const n = cls.readUInt16BE(8), want = word(s);
  for (let i = 1, p = 10; i < n; i++) {
    const t = cls[p];
    if (t === 1) { const l = 3 + cls.readUInt16BE(p + 1); if (l === want.length && cls.subarray(p, p + l).equals(want)) return p; p += l; } else if (t === 5 || t === 6) { p += 9; i++; } else if ([7, 8, 16, 19, 20].includes(t)) p += 3; else if (t === 15) p += 4; else if ([3, 4, 9, 10, 11, 12, 17, 18].includes(t)) p += 5; else return -1;
  }
  return -1;
}
export function renameField(cls) { const p = wordAt(cls, OLD); return p < 0 ? null : Buffer.concat([cls.subarray(0, p), word(NEW), cls.subarray(p + 3 + OLD.length)]); }

/** Jar'daki tek dosyayı değiştirir: yenisi sona eklenir, içindekiler listesi onu gösterir. */
function swapEntry(jar, name, data) {
  let e = jar.length - 22;
  while (e >= 0 && jar.readUInt32LE(e) !== 0x06054b50) e--;
  const size = jar.readUInt32LE(e + 12), at = jar.readUInt32LE(e + 16), cd = Buffer.from(jar.subarray(at, at + size)), end = Buffer.from(jar.subarray(e)), n = Buffer.from(name), body = zlib.deflateRawSync(data);
  for (let p = 0; p + 46 <= size; p += 46 + cd.readUInt16LE(p + 28) + cd.readUInt16LE(p + 30) + cd.readUInt16LE(p + 32)) {
    if (!cd.subarray(p + 46, p + 46 + cd.readUInt16LE(p + 28)).equals(n)) continue;
    cd.writeUInt16LE(cd.readUInt16LE(p + 8) & 0x800, p + 8);
    cd.writeUInt16LE(8, p + 10);
    cd.writeUInt32LE(zlib.crc32(data), p + 16); cd.writeUInt32LE(body.length, p + 20); cd.writeUInt32LE(data.length, p + 24); cd.writeUInt32LE(at, p + 42);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    cd.copy(h, 4, p + 6, p + 30);
    h.writeUInt16LE(n.length, 26);
    end.writeUInt32LE(at + 30 + n.length + body.length, 16);
    return Buffer.concat([jar.subarray(0, at), h, n, body, cd, end]);
  }
  return null;
}
async function classOf(file) {
  const fh = await fs.open(file, 'r');
  try {
    const all = await readZipEntries(fh), en = all.find((x) => CLASS.test(x.name));
    return en && !all.some((x) => /^META-INF\/[^/]+\.(SF|RSA|DSA)$/i.test(x.name)) ? { name: en.name, data: await readZipFile(fh, en) } : null; // imzalı dosyaya dokunulmaz
  } finally { await fh.close(); }
}
/** İkisi de listeye aynı adı veriyorsa sunucudaki CorgiLib'i düzeltir. Yeni sürümler ayrı ad kullanıyorsa bir şey yapmaz. */
export async function splitLists(corgi, trees) {
  const a = await classOf(corgi), b = await classOf(trees), next = a && b && wordAt(b.data, OLD) >= 0 ? renameField(a.data) : null, jar = next && swapEntry(await fs.readFile(corgi), a.name, next);
  if (!jar) return false;
  await writeAtomic(corgi, jar);
  return true;
}

// ---- dünyadaki tekrarlar ----
const LIST = Buffer.from('\x09\x00\x19scheduled_random_ticks_v2', 'latin1'), LEAST = 64, HUGE = 768 * 1024 * 1024;
/** Kayıt boyu: 10 { X, Y, Z } (1.20 ve öncesi), 11 [x, y, z]. */
const SIZE = { 10: 25, 11: 16 };
const fits = (b, o, type) => (type === 11 ? b.readUInt32BE(o) === 3 : b[o + 24] === 0 && [0, 8, 16].every((k) => b[o + k] === 3 && b.readUInt16BE(o + k + 1) === 1 && b[o + k + 3] >= 88 && b[o + k + 3] <= 90));
/** Parçadaki listelerden aynı yeri gösteren kayıtların fazlasını atar. Tanımadığı bir şey görürse listeye dokunmaz. Dönüş: { raw, cut } */
export function dropRepeats(raw) {
  const parts = [];
  let from = 0, cut = 0;
  for (let i = raw.indexOf(LIST); i >= 0; i = raw.indexOf(LIST, i + LIST.length)) {
    const p = i + LIST.length;
    if (p + 5 > raw.length) break;
    const type = raw[p], n = raw.readInt32BE(p + 1), size = SIZE[type], a = p + 5;
    if (!size || n < LEAST || a + n * size > raw.length) continue;
    const seen = new Set(), keep = [];
    let ok = true;
    for (let k = 0; k < n && ok; k++) {
      const o = a + k * size, key = raw.latin1Slice(o, o + size);
      if (seen.has(key)) continue;
      ok = fits(raw, o, type);
      seen.add(key);
      keep.push(raw.subarray(o, o + size));
    }
    if (!ok || keep.length === n) continue;
    const head = Buffer.alloc(4);
    head.writeInt32BE(keep.length);
    parts.push(raw.subarray(from, p + 1), head, Buffer.concat(keep));
    from = a + n * size;
    cut += n - keep.length;
  }
  return cut ? { raw: Buffer.concat([...parts, raw.subarray(from)]), cut } : { raw, cut: 0 };
}
/** Bölge dosyasını yerinde temizler; parça hep küçüldüğü için kendi yerine sığar. big(i, veri): ayrı dosyadaki büyük parça. Dönüş: atılan kayıt sayısı. */
export function cleanRegion(buf, external = () => null, big = () => {}) {
  let cut = 0;
  eachChunk(buf, external, (raw, i) => {
    if (!raw) return;
    const r = dropRepeats(raw);
    if (!r.cut) return;
    const at = buf.readUIntBE(i * 4, 3) * 4096, room = buf[i * 4 + 3] * 4096, out = zlib.deflateSync(r.raw), far = Boolean(buf[at + 4] & 128);
    if (far) big(i, out); else if (out.length + 5 > room || at + room > buf.length) return;
    if (!far) { buf.writeUInt32BE(out.length + 1, at); out.copy(buf, at + 5); buf.fill(0, at + 5 + out.length, at + room); }
    buf[at + 4] = far ? 130 : 2;
    cut += r.cut;
  }, HUGE);
  return cut;
}
/** Dünyanın bütün bölgeleri; ayrı iş parçacığında. scan: WorldScan */
export async function cleanWorld(world, scan, on = () => {}) {
  const jobs = [];
  for (const e of await fs.readdir(world, { recursive: true, withFileTypes: true }).catch(() => [])) { const m = e.isFile() && path.basename(e.parentPath) === 'region' && /^r\.(-?\d+)\.(-?\d+)\.mca$/.exec(e.name); if (m) jobs.push({ kind: 'tekrar', file: path.join(e.parentPath, e.name), x: Number(m[1]), z: Number(m[2]) }); }
  return jobs.length ? (await scan.run(jobs, on)).reduce((s, n) => s + (Number.isInteger(n) ? n : 0), 0) : 0;
}
