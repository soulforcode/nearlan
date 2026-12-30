// world-scan.js'in işlerini ayrı iş parçacığında yapar. Dosyalar yalnız okunur; "tekrar" işi ise açılmak üzere olan sunucunun kopyasında çalışır ve onu temizler.
import fs from 'node:fs';
import path from 'node:path';
import { parentPort } from 'node:worker_threads';
import zlib from 'node:zlib';
import { cleanRegion } from './corgi-fix.js';
import { crowdIn, eachChunk, livedIn, namesIn } from './world-scan.js';

const size = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
parentPort.on('message', ({ no, kind, file, x, z, limit, poi }) => {
  try {
    const mcc = (i) => path.join(path.dirname(file), `c.${x * 32 + (i & 31)}.${z * 32 + (i >> 5)}.mcc`), external = (i) => { const f = mcc(i); return size(f) < 32 * 1024 * 1024 ? fs.readFileSync(f) : null; };
    const read = () => fs.readFileSync(file);
    let value;
    if (kind === 'bos') {
      // Kapısı olan yer boş sayılmaz: silinirse karşı taraftaki kapının eşi kaybolur.
      let gate = false;
      if (size(poi)) eachChunk(fs.readFileSync(poi), () => null, (raw) => { gate ||= Boolean(raw?.includes('nether_portal')); return !gate; });
      value = gate ? limit : livedIn(read(), external, limit);
    } else if (kind === 'kalabalik') value = crowdIn(read(), x, z, external);
    else if (kind === 'tekrar') { const b = read(), n = cleanRegion(b, external, (i, data) => fs.writeFileSync(mcc(i), data)); if (n) fs.writeFileSync(file, b); value = n; } else if (kind === 'adlar') { const out = new Set(); eachChunk(read(), external, (raw) => { if (raw) namesIn(raw, out); }); value = [...out]; } else if (kind === 'dosya') { let b = read(); if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b, { maxOutputLength: 256 * 1024 * 1024 }); value = [...namesIn(b)]; }
    parentPort.postMessage({ no, value });
  } catch (e) { if (kind === 'bos') parentPort.postMessage({ no, value: Infinity }); else parentPort.postMessage({ no, value: [], skipped: e.message }); }
});
