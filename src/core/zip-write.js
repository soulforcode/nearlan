// Klasörü tek dosyaya (zip) yazar. Okuma tarafı ve güvenlik denetimleri download.js'tedir.
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { crc32, deflateRaw } from 'node:zlib';
import { moveFile } from './disk.js';

const deflate = promisify(deflateRaw);
const MAX_FILES = 60000, MAX_TOTAL = 0xf0000000;

/** Yazılması sürenin adı böyle biter; bilgisayar o sırada kapanırsa yarım dosya gerçek paket sanılmaz. */
export const HALF = '.yarim';

/** entries: [{ name, read: () => Buffer, size }]. Özet ve boyutu verir. */
export async function writeZip(entries, dest, { onProgress, maxTotal = MAX_TOTAL } = {}) {
  if (entries.length > MAX_FILES) throw new Error('DUNYA_BUYUK');
  const all = entries.reduce((s, e) => s + e.size, 0) || 1;
  const tmp = dest + HALF, fh = await fs.open(tmp, 'w');
  const hash = createHash('sha256'), dir = [];
  let off = 0, done = 0;
  const put = async (b) => { off += b.length; if (off > maxTotal) throw new Error('DUNYA_BUYUK'); hash.update(b); await fh.write(b); };
  try {
    for (const e of entries) {
      const data = await e.read(), name = Buffer.from(e.name, 'utf8'), crc = crc32(data);
      const z = await deflate(data, { level: 3 }), packed = z.length < data.length, body = packed ? z : data;
      const h = Buffer.alloc(30);
      h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(packed ? 8 : 0, 8); h.writeUInt16LE(0x21, 12);
      h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26);
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(off, 42);
      dir.push(c, name);
      await put(Buffer.concat([h, name]));
      await put(body);
      done += e.size;
      onProgress?.(done / all);
    }
    const start = off, cd = Buffer.concat(dir), end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(start, 16);
    await put(cd);
    await put(end);
    await fh.close();
    await moveFile(tmp, dest);
    return { size: off, sha256: hash.digest('hex') };
  } catch (e) { await fh.close().catch(() => {}); await fs.rm(tmp, { force: true }); throw e; }
}
