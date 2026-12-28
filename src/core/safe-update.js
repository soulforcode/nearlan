// Güvenli mod güncelleme: önce dünya yedeklenir, sonra modların hepsi güncellenir. Yeni modlarla sunucu açılmazsa eski modlara kendiliğinden dönülür.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { writeAtomic } from './disk.js';

export class SafeUpdate extends EventEmitter {
  /** backup(): dünyayı yedekler; yedeklenecek dünya yoksa false döner. */
  constructor({ dataDir, mods, mc, backup, note = () => {}, now = Date.now }) {
    super();
    Object.assign(this, { file: path.join(dataDir, 'mod-guncelleme.json'), mods, mc, backup, note, now, trial: null, result: null, busy: false });
    mc.on('opened', () => this.opened().catch((e) => note(`guncelleme: ${e.message}`)));
    mc.on('failed', () => { this.back = this.failed().catch((e) => note(`guncelleme: ${e.message}`)); });
  }
  async load() { const j = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null); if (Array.isArray(j?.old?.mods) && typeof j.key === 'string') this.trial = j; }
  save() { return this.trial ? writeAtomic(this.file, JSON.stringify(this.trial)) : fs.rm(this.file, { force: true }); }
  view() { return { busy: this.busy, trial: this.trial && { at: this.trial.at, n: this.trial.n, saved: this.trial.saved }, result: this.result }; }
  hide() { this.result = null; this.emit('change'); }
  async start() {
    if (this.busy) return null;
    Object.assign(this, { busy: true, result: null });
    this.emit('change');
    try {
      const { mc, type, loader, mods } = this.mods.state, old = this.trial?.old ?? structuredClone({ mc, type, loader, mods }); // denenmemiş güncellemenin üstüne yenisi gelirse en son çalışan liste kalır
      const saved = await this.backup();
      const n = await this.mods.updateAll();
      if (!n) return 0;
      this.trial = { at: this.now(), key: this.mods.key(), n, saved: saved !== false, old };
      await this.save();
      return n;
    } finally { this.busy = false; this.emit('change'); }
  }
  /** Denenen liste gerçekten sunucuda çalışan mı? Kişi bu arada modlarını değiştirdiyse geri dönülmez, onun seçimi kalır. */
  get current() { return this.trial && this.trial.key === this.mods.key(); }
  async opened() {
    if (!this.trial) return;
    if (this.current && this.mc.now?.count) this.result = { is: 'oldu', n: this.trial.n };
    this.trial = null;
    await this.save();
    this.emit('change');
  }
  async failed() { if (this.current) await this.undo(true); }
  /** auto: sunucu açılmadığı için; değilse kişi istedi. */
  async undo(auto = false) {
    const { trial } = this;
    if (!trial) throw new Error('YEDEK_YOK');
    this.busy = true;
    this.emit('change');
    try {
      await this.mods.restoreList(trial.old);
      this.trial = null;
      await this.save();
      if (auto) this.mc.problem = null; // çökmenin nedeni artık kurulu olmayan sürümler
      this.result = { is: 'dondu', n: trial.n, auto };
    } catch (e) { this.result = { is: 'donemedi', n: trial.n, open: e.message === 'MC_ACIK' }; if (!auto) throw e; } finally { this.busy = false; this.emit('change'); }
  }
}
