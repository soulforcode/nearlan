// İndirilen haritalar (Minecraft Java). Harita, Minecraft'ın saves klasörüne ayrı bir dünya olarak konur; var olan hiçbir dünyaya dokunulmaz.
// İşareti dünyanın içinde durur: dünya odaya verilince ya da başkasında sürünce de harita olduğu bilinir.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { moveFile, sumOf } from './disk.js';
import { unzip } from './download.js';
import { NEVER } from './found-zip.js';
import { readLevel } from './level-dat.js';
import { MAP_MARK } from './world-info.js';
import { folderName, isOpen } from './worlds.js';

const HALF = '.nearlan-harita-', MAX_TOTAL = 8 * 1024 ** 3;
const exists = async (f) => Boolean(await fs.stat(f).catch(() => null));

export class MapStore {
  /** trash(klasör): silinen harita geri alınabilsin diye Geri Dönüşüm Kutusu'na gider. */
  constructor({ worlds, found = () => true, trash = (d) => fs.rm(d, { recursive: true, force: true }) }) { Object.assign(this, { worlds, found, trash }); }
  get root() { return path.dirname(this.worlds.savesDir()); }
  /** Harita açılırken bilgisayar kapandıysa yarım klasör kalmasın. */
  async load() { for (const n of await fs.readdir(this.root).catch(() => [])) if (n.startsWith(HALF)) await fs.rm(path.join(this.root, n), { recursive: true, force: true }).catch(() => {}); }

  /** it: found-zip.js'in okuduğu harita. Dönüş: açılan dünyaların klasörleri. */
  add(it) {
    const { worlds } = this, text = 'Harita yerleştiriliyor';
    return worlds.run(text, async () => {
      if (!this.found()) throw new Error('MC_YOK');
      // Onaylanan dosya ile açılan dosya aynı olmalı.
      if ((await sumOf(it.full, 'sha512').catch(() => null)) !== it.sha512) throw new Error('ELLE_YOK');
      const saves = worlds.savesDir(), out = [], total = it.worlds.reduce((n, w) => n + w.size, 0) || 1;
      let done = 0;
      await fs.mkdir(saves, { recursive: true });
      try {
        for (const w of it.worlds) {
          const half = path.join(this.root, HALF + randomUUID());
          try {
            await unzip(it.full, half, { maxTotal: MAX_TOTAL, onProgress: (n) => worlds.step(text, (done + n) / total),
              select: (n) => { if (!n.startsWith(w.dir)) return null; const rel = n.slice(w.dir.length); return !rel || NEVER.test(rel) || /(^|\/)(session\.lock|__MACOSX|\.DS_Store|Thumbs\.db)(\/|$)/i.test(rel) || /^nearlan-[^/]*$/i.test(rel) ? null : rel; } });
            readLevel(await fs.readFile(path.join(half, 'level.dat')));
            await fs.writeFile(path.join(half, MAP_MARK), JSON.stringify({ at: Date.now(), size: w.size }));
            const base = folderName(w.name);
            let name = base;
            for (let i = 2; await exists(path.join(saves, name)); i++) name = `${base} (${i})`;
            await moveFile(half, path.join(saves, name));
            out.push(name);
            done += w.size;
          } finally { await fs.rm(half, { recursive: true, force: true }).catch(() => {}); }
        }
      } catch (e) {
        for (const n of out) await fs.rm(path.join(saves, n), { recursive: true, force: true }).catch(() => {}); // az önce kendimizin koyduğu
        throw /^(ZIP_|DUNYA_BOZUK)/.test(e.message) || e.code === 'Z_DATA_ERROR' ? new Error('HARITA_BOZUK', { cause: e }) : e;
      } finally { await worlds.scan(); }
      return out;
    });
  }
  remove(folder) {
    const { worlds } = this;
    return worlds.run('Harita kaldırılıyor', async () => {
      const w = worlds.saves.find((x) => x.folder === folder && x.map), dir = w && path.join(worlds.savesDir(), w.folder);
      if (!dir || !(await exists(path.join(dir, MAP_MARK)))) throw new Error('DUNYA_YOK');
      if (await isOpen(dir)) throw new Error('DUNYA_ACIK');
      try { await this.trash(dir); } finally { await worlds.scan(); }
    });
  }
}
