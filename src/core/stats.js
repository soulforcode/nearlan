// Grup istatistikleri. Yalnızca bu bilgisayarda tutulur, kimseye gönderilmez.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { cleanName } from './room-host.js';
import { isPeerId } from './peer.js';

const MAX_GAP = 60000; // bilgisayar uyuduysa aradaki süre sayılmaz
const num = (x) => (Number.isFinite(x) && x >= 0 ? x : 0);

export class Stats extends EventEmitter {
  constructor({ dataDir, now = Date.now }) {
    super();
    Object.assign(this, { file: path.join(dataDir, 'istatistik.json'), now });
    this.clear();
  }
  clear() { Object.assign(this, { people: new Map(), since: null, mine: null, at: null, status: null, savedAt: 0 }); }
  async load() {
    const s = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null);
    this.since = num(s?.since) || null;
    for (const p of Array.isArray(s?.people) ? s.people : []) if (isPeerId(p?.id)) this.people.set(p.id, { name: cleanName(p.name), ms: num(p.ms), opened: num(p.opened), ping: num(p.ping), pings: num(p.pings) });
  }
  async save() {
    this.savedAt = this.now();
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify({ since: this.since, people: [...this.people].map(([id, p]) => ({ id, ...p })) }));
  }
  async reset() { const mine = this.mine; this.clear(); this.mine = mine; await this.save(); this.emit('change'); }

  /** Odanın o anki hâli. Süre yalnızca sunucu açıkken ve en az iki kişi varken işler. */
  sample(room, selfId, live) {
    const now = this.now(), gap = this.at === null ? 0 : Math.min(now - this.at, MAX_GAP);
    const { status, memberId } = room.server, before = this.status;
    this.at = now;
    this.status = status;
    const on = room.members.filter((m) => m.online && isPeerId(m.peer));
    this.mine = room.members.find((m) => m.id === selfId)?.peer ?? this.mine;
    if (status !== 'calisiyor' || on.length < 2) return;
    this.since ??= now;
    for (const m of on) {
      if (!this.people.has(m.peer)) this.people.set(m.peer, { name: m.name, ms: 0, opened: 0, ping: 0, pings: 0 });
      const p = this.people.get(m.peer), net = live?.[m.id]?.net?.[0];
      p.name = m.name;
      if (before === 'calisiyor') p.ms += gap;
      // Kısa kopmadan dönen sunucu yeniden açılmış sayılmaz.
      if (m.id === memberId && before !== null && before !== 'calisiyor' && before !== 'koptu') p.opened++;
      if (Number.isFinite(net) && live[m.id] !== p.seen) { p.ping = (p.ping * p.pings + net) / (p.pings + 1); p.pings = Math.min(p.pings + 1, 5000); }
      Object.defineProperty(p, 'seen', { value: live?.[m.id], writable: true, configurable: true, enumerable: false }); // aynı ölçüm iki kez sayılmasın
    }
    if (now - this.savedAt > 60000) this.save().catch(() => {});
  }
  /** Odadan çıkınca. */
  end() { const had = this.at !== null; Object.assign(this, { at: null, status: null }); return had && this.people.size ? this.save() : Promise.resolve(); }

  view() {
    return { since: this.since, people: [...this.people].map(([id, p]) => ({ id, name: p.name, me: id === this.mine, ms: Math.round(p.ms), opened: p.opened, ping: p.pings ? Math.round(p.ping) : null })).sort((a, b) => b.ms - a.ms) };
  }
}
