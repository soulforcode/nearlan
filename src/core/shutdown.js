// Güvenli kapatma: dünya kaydedilmeden bilgisayar kapanmaz.
// ask(): kişi "Kaydet ve bilgisayarı kapat" dedi. hold(): Windows kapanıyor, kayıt bitene kadar bekletilir.
import { EventEmitter } from 'node:events';

export class SafeShutdown extends EventEmitter {
  /** busy(): kaydedilecek sunucu var mı; save(): sunucuyu kapatır, dünya yerine konunca döner; off(): bilgisayarı kapatır; quit(): Nearlan kapanır. */
  constructor({ busy, save, off, quit = () => {}, lastMs = () => null, keepMs = () => {}, note = () => {}, clock = Date.now }) {
    super();
    Object.assign(this, { busy, save, off, quit, lastMs, keepMs, note, clock });
    this.now = null; // { why: 'kapat'|'windows', at, off, done }
  }
  view() {
    const { now } = this;
    if (!now) return null;
    const ms = this.clock() - now.at, last = this.lastMs();
    return { why: now.why, off: now.off, ms, left: last && last > ms ? last - ms : null, pct: now.done ? 100 : Math.floor(last ? Math.min(97, (100 * ms) / last) : 95 * (1 - Math.exp(-ms / 40000))), failed: now.failed ?? false };
  }
  start(why) {
    if (this.now) return this.now;
    const now = this.now = { why, at: this.clock(), off: true, done: false };
    this.emit('change');
    now.job = (async () => {
      try {
        if (this.busy()) { await this.save(); this.keepMs(this.clock() - now.at); }
        now.done = true;
      } catch (e) { now.failed = true; this.note(`kapatma: ${e.message}`); }
      this.emit('change');
      // Kaydedilemeyen dünyanın üstüne bilgisayar kapatılmaz; kişi görüp karar verir.
      if (!now.failed && now.off) await (why === 'windows' ? this.quit() : this.off());
      if (!now.failed && this.now === now && (why === 'kapat' || !now.off)) { this.now = null; this.emit('change'); }
    })();
    return now;
  }
  /** Kişinin düğmesi. */
  ask() { return this.start('kapat').job; }
  /** Windows kapanıyor. true dönerse kapanış bekletilir. */
  hold() {
    if (this.now) return !this.now.done;
    if (!this.busy()) return false;
    this.start('windows');
    return true;
  }
  /** "Kaydet ama kapatma": kayıt sürer, bilgisayar açık kalır. */
  keepOn() { if (!this.now) return; this.now.off = false; if (this.now.failed || this.now.done) this.now = null; this.emit('change'); }
}
