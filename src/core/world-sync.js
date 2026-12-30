// Odadayken dünyayı kendiliğinden güncel tutar: oynanıp kapatılınca yeni hâli odaya verir, başkasının verdiğini alır.
// İlk alış her zaman kullanıcının düğmesiyle olur. İki tarafta ayrı ayrı oynanmışsa karar kullanıcıya kalır.
import { EventEmitter } from 'node:events';

const ACTIVE = ['hazirlaniyor', 'basliyor', 'calisiyor', 'duruyor', 'koptu'];

export class WorldSync extends EventEmitter {
  /** getAgent(): odadaki taraf; fetchFrom(peer, R, dest, onProgress): paketi o kişiden indirir. */
  constructor({ worlds, getAgent, fetchFrom, tickMs = 6000, retryMs = 45000, note = () => {}, busyHere = () => false }) {
    super();
    Object.assign(this, { worlds, getAgent, fetchFrom, retryMs, note, busyHere });
    this.status = null;
    this.timer = setInterval(() => this.tick().catch((e) => note(`dünya: ${e.message}`)), tickMs);
  }
  stop() { clearInterval(this.timer); }
  room() { const r = this.getAgent()?.room; return r?.kind === 'minecraft' && r.world ? r : null; }
  set(s) { if (JSON.stringify(s) !== JSON.stringify(this.status)) { this.status = s; this.emit('change'); } }

  async tick() {
    if (this.running) return;
    this.running = true;
    try { await this.step(); } finally { this.running = false; }
  }
  async step() {
    const a = this.getAgent(), room = this.room();
    if (!room) { this.sent = this.told = null; this.set(null); return; }
    // Nearlan'ın çalıştırdığı sunucu açıkken dünyanın güncel hâli sunucudadır; saves içindeki kopya paylaşılmaz.
    const other = this.busyHere() || ACTIVE.includes(room.server.status) && room.server.memberId !== a.self?.id;
    // Oyun sürerken binlerce dosyaya birkaç saniyede bir bakılmaz.
    const R = room.world, L = this.worlds.entry(R.id), key = `${R.rev}|${L?.rev}`, fresh = other && this.seen?.key === key && Date.now() - this.seen.at < 30000;
    const st = fresh ? this.seen.st : await this.worlds.status(R);
    if (!fresh) this.seen = other ? { key, st, at: Date.now() } : null;
    this.set({ rev: R.rev, ...st, other, error: this.error ?? null });
    const have = this.worlds.has(R) ? R.rev : null, told = `${a.self?.id}/${have}`;
    const me = room.members.find((m) => m.id === a.self?.id);
    if (told !== this.told || (have && me && !me.world)) { this.told = told; a.reportWorld(have); }
    if (!L || L.auto === false || st.open || this.worlds.busy || Date.now() < (this.next ?? 0)) { this.quiet = null; return; }
    try {
      if ((st.state === 'degisti' || st.state === 'ileri') && !other) {
        // Oyun dünyayı yazmayı bitirmiş olsun: iki bakışta da aynı olmalı.
        const now = `${R.rev}/${st.state}`;
        if (st.changed && this.quiet !== now) { this.quiet = now; return; }
        this.quiet = null;
        const pack = await this.worlds.share({ id: R.id });
        if (this.room()?.world.rev === R.rev && this.sent !== pack.rev) { this.sent = pack.rev; this.getAgent().shareWorld(pack); }
      } else if (st.state === 'eski') await this.take(R);
      this.error = null;
    } catch (e) {
      this.error = e.message;
      this.next = Date.now() + this.retryMs;
      this.note(`dünya: ${e.message}`);
    }
  }
  /** Odadaki dünyayı, elinde olan bir üyeden alır. */
  async take(R) {
    const { members } = this.room() ?? { members: [] }, self = this.getAgent()?.self?.id;
    const from = members.filter((m) => m.online && m.world && m.peer && m.id !== self).sort((x, y) => (y.id === R.by) - (x.id === R.by));
    if (!from.length) throw new Error('DUNYA_KAYNAK_YOK');
    const folder = await this.worlds.receive(R, async (dest, onProgress) => {
      let last;
      for (const m of from) { try { return await this.fetchFrom(m.peer, R, dest, onProgress); } catch (e) { last = e; } }
      throw last;
    });
    this.error = null;
    this.next = 0;
    this.tick().catch(() => {});
    return folder;
  }
}
