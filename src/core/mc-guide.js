// Oyunda yol gösterme: isteyen oyuncunun ekranının altında yön oku ve kalan yol yazar. Yalnız o oyuncu görür, oyunda mod gerekmez.
import { EventEmitter } from 'node:events';
import { guideLine, xaeroText } from './route.js';

const NAME = /^\w{1,16}$/, LONGEST = 2 * 60 * 60000;
/** Harfler konsoldan bozulmadan geçsin diye kaçışlı yazılır. */
export const json = (text) => JSON.stringify({ text }).replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

export class McGuide extends EventEmitter {
  constructor({ con, everyMs = 1500, now = Date.now }) {
    super();
    Object.assign(this, { con, everyMs, now, to: new Map() }); // oyuncu adı -> { name, d, x, y, z, at }
  }
  of(name) { return this.to.get(name) ?? null; }
  /** Sürüm konum vermiyorsa gösterilemez. */
  get can() { return this.con.running && !this.con.blind; }
  start(name, target, { xaero = false } = {}) {
    if (!this.can) throw new Error('YOL_OLMAZ');
    if (!NAME.test(name ?? '') || !this.con.people.has(name)) throw new Error('OYUNDA_YOK');
    this.to.set(name, { ...target, at: this.now() });
    if (xaero) this.con.ask(`tellraw ${name} ${json(xaeroText(target))}`);
    if (!this.timer) { this.timer = setInterval(() => this.tick(), this.everyMs); this.timer.unref?.(); }
    this.look();
    this.emit('change');
  }
  finish(name) {
    if (!this.to.delete(name)) return;
    if (this.can && this.con.people.has(name)) this.con.ask(`title ${name} actionbar ""`);
    if (!this.to.size) this.stop();
    this.emit('change');
  }
  stop() { clearInterval(this.timer); this.timer = null; this.to.clear(); }
  look() { for (const n of this.to.keys()) if (this.con.people.has(n)) this.con.ask(...['Pos', 'Rotation', 'Dimension'].map((k) => `execute as ${n} run data get entity @s ${k}`)); }
  tick() {
    if (!this.con.running) { this.stop(); return; }
    for (const [n, to] of this.to) {
      const p = this.con.people.get(n);
      if (this.now() - to.at > LONGEST) { this.finish(n); continue; }
      if (!p?.pos) continue; // oyundan çıktıysa dönünce sürer
      const line = guideLine({ d: p.d, x: p.pos[0], z: p.pos[2], yaw: p.yaw }, to);
      if (!line) continue;
      this.con.ask(`title ${n} actionbar ${json(line.text)}`);
      if (line.there) { this.to.delete(n); this.emit('change'); }
    }
    if (this.to.size) this.look(); else this.stop();
  }
}
