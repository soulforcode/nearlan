// Haritayı önceden hazırlama: oyunda kimse yokken dünyanın çevresi parça parça oluşturulur, gezerken sunucu bununla uğraşmaz.
// Oyunun kendi "forceload" komutu kullanılır; mod gerekmez. Biri girince hemen bırakılır, herkes çıkınca kaldığı yerden sürer.
import fs from 'node:fs/promises';
import path from 'node:path';
import { regions } from './world-map.js';

export const RANGES = [1000, 2000, 3000];
const CELL = 4, IDLE = 60000, MIN_FREE = 5 * 1024 ** 3, MAX_SIZE = 2.2 * 1024 ** 3; // dünya 3 GB'ı geçerse arkadaşa aktarılamaz
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Oluşturulmuş parçalar; bölge dosyalarının yalnız baş kısmı okunur. */
export async function madeChunks(world) {
  const out = new Set(), head = Buffer.alloc(4096);
  for (const r of (await regions(world)).filter((x) => x.d === 0)) {
    const fh = await fs.open(r.file, 'r').catch(() => null);
    try { if (fh && (await fh.read(head, 0, 4096, 0)).bytesRead === 4096) for (let i = 0; i < 1024; i++) if (head.readUInt32BE(i * 4)) out.add(`${r.x * 32 + (i & 31)},${r.z * 32 + (i >> 5)}`); } finally { await fh?.close(); }
  }
  return out;
}
/** Eksik yerler, ortadan dışa doğru: [[x1, z1, x2, z2]] parça olarak. Var olan parçaya dokunulmaz: kişinin sürekli açık tuttuğu yer olabilir. */
export function cells(made, [cx, cz], radius) {
  const r = Math.ceil(radius / 16), a = Math.floor(cx / 16), b = Math.floor(cz / 16), out = [];
  for (let x = a - r; x < a + r; x += CELL) for (let z = b - r; z < b + r; z += CELL) {
    const rows = [];
    for (let k = 0; k < CELL; k++) for (let i = 0, from = null; i <= CELL; i++) {
      const miss = i < CELL && !made.has(`${x + i},${z + k}`);
      if (miss) from ??= i; else if (from !== null) { rows.push([x + from, z + k, x + i - 1, z + k]); from = null; }
    }
    if (rows.length) out.push({ far: Math.hypot(x + 2 - a, z + 2 - b), rows: rows.length === CELL && rows.every(([p, , q]) => q - p === CELL - 1) ? [[x, z, x + CELL - 1, z + CELL - 1]] : rows });
  }
  return out.sort((p, q) => p.far - q.far).flatMap((c) => c.rows);
}
const area = ([a, b, c, d]) => (c - a + 1) * (d - b + 1);

export class Pregen {
  /** panel: komutları soran McPanel. center(world): dünyanın doğma noktası [x, z]. */
  constructor({ panel, center, note = () => {}, idleMs = IDLE, restMs = 60, size = async () => 0 }) { Object.assign(this, { panel, center, note, idleMs, restMs, size }); this.reset(); }
  reset(saved = null) { Object.assign(this, { on: saved?.on === true, r: RANGES.includes(saved?.r) ? saved.r : RANGES[0], done: 0, total: 0, stop: null, finished: saved?.finished === true, seen: Date.now(), left: null, failed: 0 }); }
  data() { return { on: this.on, r: this.r, finished: this.finished }; }
  /** Boşken uyuyan yeni sürümlerde (1.21.2 ve sonrası) sunucu bu iş için uyanık açılmış olmalı. */
  get asleep() { return this.panel.sleeps && !this.panel.mc.now?.awake; }
  view() { return { on: this.on, r: this.r, done: this.done, total: this.total, finished: this.finished, state: !this.on ? null : this.stop ?? (this.asleep ? 'yeniden' : this.working ? 'calisiyor' : 'bekliyor') }; }
  set(r) {
    if (r === null) this.on = false; else {
      if (!RANGES.includes(r)) throw new Error('Geçersiz istek.');
      Object.assign(this, { on: true, r, left: null, stop: null, finished: false, failed: 0 });
    }
    this.panel.save();
  }
  get free() { const P = this.panel; return this.on && !this.stop && P.running && !P.con.people.size && !P.backing && !P.hung && !this.asleep; }
  /** Panelin düzenli işlerinden çağrılır. */
  poke() {
    if (this.panel.con.people.size) this.seen = Date.now();
    if (this.working || !this.free || Date.now() - this.seen < this.idleMs) return;
    this.working = this.run().catch((e) => this.note(`harita hazirlama: ${e.message}`)).finally(() => { this.working = null; this.panel.changed(); });
  }
  async run() {
    const P = this.panel, { dir } = P.mc.now, world = path.join(dir, 'world');
    if (!this.left) {
      this.left = cells(await madeChunks(world), await this.center(world).catch(() => [0, 0]), this.r);
      this.done = 0;
      this.total = this.left.reduce((n, c) => n + area(c), 0);
    }
    for (let i = 0; this.left?.length && this.free; i++) {
      if (i % 200 === 0) {
        const disk = await fs.statfs(dir).catch(() => null);
        this.stop = disk && disk.bavail * disk.bsize < MIN_FREE ? 'disk' : (await this.size(world)) > MAX_SIZE ? 'buyuk' : null;
        if (this.stop) return;
      }
      const c = this.left[0];
      if (await this.make(c)) this.failed = 0; else if (!P.running) return; else if (++this.failed >= 5) { this.stop = 'olmuyor'; return; }
      this.left?.shift();
      this.done += area(c);
      if (P.watched && i % 5 === 0) P.changed();
      await sleep(this.restMs);
    }
    if (this.left && !this.left.length && this.on) { Object.assign(this, { on: false, finished: true, left: null }); P.event({ kind: 'hazirlandi' }); P.save(); }
  }
  async make([a, b, c, d]) {
    const P = this.panel, box = `${a * 16} ${b * 16} ${c * 16} ${d * 16}`, said = /^(Marked |No chunks were marked)/, gone = /^(Unmarked |No chunks were removed)/;
    const ok = await P.ask(`forceload add ${box}`, (s) => (said.test(s) ? { ok: s.startsWith('Marked') } : undefined), { ms: 60000 });
    if (!ok) return false;
    try {
      // Eski sürümler komutu parça hazır olunca yanıtlar; yeniler arka planda hazırlar, bitene kadar sorulur.
      for (const [x, z] of [[a, b], [c, d]]) for (let i = 0; i < 120; i++) { const l = await P.ask(`execute if loaded ${x * 16} 0 ${z * 16}`, (s) => (/^Test passed/.test(s) ? { ok: true } : /^Test failed/.test(s) ? { ok: false } : undefined), { ms: 20000 }); if (!l || l[0].ok) break; await sleep(250); }
    } finally { await P.ask(`forceload remove ${box}`, (s) => (gone.test(s) ? true : undefined), { ms: 20000 }); }
    return true;
  }
}
