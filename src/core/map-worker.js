// Haritayı ayrı iş parçacığında çizer; oyun ve Nearlan'ın ekranı beklemez. Dünyanın dosyaları yalnız okunur.
import fs from 'node:fs';
import path from 'node:path';
import { parentPort } from 'node:worker_threads';
import { SIDE, drawRegion, loadArea, newArea, paintArea, png, saveArea, shrink } from './region.js';

const load = (f) => { try { return loadArea(fs.readFileSync(f)); } catch { return null; } };
const write = (f, b) => { fs.writeFileSync(`${f}.yeni`, b); fs.renameSync(`${f}.yeni`, f); return b.length; };

/** { no, file, x, z, nether, out, north } -> out.png, out.k.png (küçük), out.ham (yeniden çizmeden güncellemek için) */
parentPort.on('message', ({ no, file, x, z, nether, out, north, fresh }) => {
  try {
    const area = (fresh ? null : load(`${out}.ham`)) ?? newArea(), dir = path.dirname(file);
    const external = (i) => { const f = path.join(dir, `c.${x * 32 + (i & 31)}.${z * 32 + (i >> 5)}.mcc`); return fs.statSync(f).size < 32 * 1024 * 1024 ? fs.readFileSync(f) : null; };
    const done = drawRegion(fs.readFileSync(file), area, { nether, external });
    if (done) {
      const px = paintArea(area, north ? load(`${north}.ham`) : null);
      write(`${out}.png`, png(px, SIDE));
      write(`${out}.k.png`, png(shrink(px), SIDE / 4));
      write(`${out}.ham`, saveArea(area));
    }
    parentPort.postMessage({ no, done });
  } catch (e) { parentPort.postMessage({ no, error: e.message }); }
});
