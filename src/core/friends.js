// Arkadaş listesi, çevrim içi durumu ve davet. Merkezî bir hesap ya da liste yoktur; herkesin listesi kendi bilgisayarındadır.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { writeAtomic } from './disk.js';
import { parseCode } from './code.js';
import { cleanName } from './room-host.js';
import { isPeerId, newSecret } from './peer.js';

export const MAX_FRIENDS = 60;
const INVITE_MS = 10 * 60000;
const RETRY = [15000, 60000, 180000];

export class Friends extends EventEmitter {
  /** createNode({ secret, allow }) -> PeerNode; roomPeers(): o an aynı odada olanların kimlikleri. */
  constructor({ dataDir, createNode, myName, roomPeers, tickMs = 3000, now = Date.now }) {
    super();
    Object.assign(this, { file: path.join(dataDir, 'arkadaslar.json'), createNode, myName, roomPeers, tickMs, now });
    this.list = [];
    this.requests = new Map(); // bize gelen istekler: kimlik -> ad
    this.asked = new Set(); // bizim yolladıklarımız
    this.invites = new Map(); // kimlik -> { code, at }
    this.state = new Map(); // kimlik -> { inRoom, tries, next }
    this.inRoom = false;
  }
  async load() {
    const s = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null);
    this.secret = typeof s?.secret === 'string' && Buffer.from(s.secret, 'base64').length === 32 ? s.secret : null;
    const fresh = !this.secret;
    this.secret ??= newSecret();
    this.list = (Array.isArray(s?.list) ? s.list : []).filter((f) => isPeerId(f?.id)).slice(0, MAX_FRIENDS).map((f) => ({ id: f.id, name: cleanName(f.name) }));
    if (fresh) await this.save();
    this.node = this.createNode({ secret: this.secret, allow: (id) => this.isFriend(id) || this.roomPeers().includes(id) });
    this.node.on('message', (id, m) => this.handle(id, m));
    this.node.on('online', (id) => { this.hello(id); this.changed(); });
    this.node.on('offline', (id) => { this.info(id).inRoom = false; this.info(id).next = this.now() + 3000; this.changed(); });
    this.timer = setInterval(() => this.tick(), this.tickMs);
    this.tick();
  }
  save() {
    return this.saving = writeAtomic(this.file, JSON.stringify({ secret: this.secret, list: this.list }, null, 2), { mode: 0o600 });
  }
  changed() { this.emit('change'); }
  get id() { return this.node.id; }
  isFriend(id) { return this.list.some((f) => f.id === id); }
  info(id) { if (!this.state.has(id)) this.state.set(id, { inRoom: false, tries: 0, next: 0 }); return this.state.get(id); }

  /** Arkadaşı olmayan ve odada bulunmayan kişinin uygulaması ağda hiç görünmez. */
  tick() {
    const needed = this.list.length > 0 || this.inRoom;
    if (!needed) { if (this.node.running) this.node.stop().catch(() => {}); return; }
    this.node.start().catch(() => {});
    const now = this.now();
    for (const [id, i] of this.invites) if (now - i.at > INVITE_MS) { this.invites.delete(id); this.changed(); }
    for (const f of this.list) {
      const s = this.info(f.id);
      if (this.node.isLinked(f.id)) { s.tries = 0; continue; }
      if (s.next > now || s.dialing) continue;
      s.dialing = true;
      this.node.connect(f.id).then(() => { s.tries = 0; }, () => { s.next = this.now() + RETRY[Math.min(s.tries++, RETRY.length - 1)]; }).finally(() => { s.dialing = false; });
    }
  }
  hello(id) { if (this.isFriend(id)) this.node.send(id, { t: 'selam', ad: this.myName(), oda: this.inRoom }); }
  setInRoom(v) {
    if (this.inRoom === v) return;
    this.inRoom = v;
    if (!v) { this.requests.clear(); this.asked.clear(); }
    for (const f of this.list) this.hello(f.id);
    this.tick();
  }

  handle(id, m) {
    const friend = this.list.find((f) => f.id === id);
    switch (m.t) {
      case 'selam': {
        if (!friend) return;
        this.info(id).inRoom = m.oda === true;
        const name = cleanName(m.ad);
        if (friend.name !== name) { friend.name = name; this.save().catch(() => {}); }
        return this.changed();
      }
      case 'istek':
        if (friend) { this.node.send(id, { t: 'kabul', ad: this.myName() }); return; }
        if (!this.roomPeers().includes(id)) return;
        if (this.asked.has(id)) { this.accept(id, m.ad); return; } // ikisi de istemiş
        this.requests.set(id, cleanName(m.ad));
        this.emit('alert');
        return this.changed();
      case 'kabul':
        if (!friend && this.asked.has(id)) this.add(id, m.ad);
        return;
      case 'silindi':
        if (friend) { this.list = this.list.filter((f) => f !== friend); this.invites.delete(id); this.save().catch(() => {}); this.changed(); }
        return;
      case 'davet': {
        const code = friend && parseCode(m.kod);
        if (!code) return;
        this.invites.set(id, { code, pass: typeof m.gecis === 'string' ? m.gecis.slice(0, 64) : null, at: this.now() });
        this.emit('alert', friend.name);
        return this.changed();
      }
      default:
    }
  }
  /** Onay önce gider: karşı taraf bizi listesine almadan yollanan durum bilgisi yok sayılır. */
  accept(id, name) { this.node.send(id, { t: 'kabul', ad: this.myName() }); this.add(id, name); }
  add(id, name) {
    if (!this.isFriend(id)) {
      if (this.list.length >= MAX_FRIENDS) throw new Error('ARKADAS_COK');
      this.list.push({ id, name: cleanName(name) });
    }
    this.asked.delete(id);
    this.requests.delete(id);
    this.save().catch(() => {});
    this.hello(id);
    this.changed();
  }
  /** Yalnızca aynı odadaki kişiye istek yollanır; o kabul edince iki tarafın listesine de girer. */
  async ask(id) {
    if (!isPeerId(id) || id === this.id || !this.roomPeers().includes(id)) throw new Error('KISI_YOK');
    if (this.isFriend(id)) return;
    this.asked.add(id);
    this.changed();
    try { await this.node.connect(id); } catch (e) { this.asked.delete(id); this.changed(); throw e; }
    this.node.send(id, { t: 'istek', ad: this.myName() });
  }
  answer(id, yes) {
    const name = this.requests.get(id);
    if (name === undefined) return;
    this.requests.delete(id);
    if (yes) this.accept(id, name);
    this.changed();
  }
  async remove(id) {
    if (!this.isFriend(id)) return;
    this.node.send(id, { t: 'silindi' });
    this.list = this.list.filter((f) => f.id !== id);
    this.invites.delete(id);
    this.state.delete(id);
    await this.save();
    this.changed();
  }
  async invite(id, code, pass = null) {
    if (!this.isFriend(id)) throw new Error('KISI_YOK');
    await this.node.connect(id);
    this.node.send(id, { t: 'davet', kod: code, gecis: pass ?? undefined });
  }
  dismiss(id) { if (this.invites.delete(id)) this.changed(); }
  view() {
    return {
      id: this.node?.id ?? null,
      list: this.list.map((f) => ({ ...f, online: Boolean(this.node?.isLinked(f.id)), inRoom: this.info(f.id).inRoom })).sort((a, b) => b.online - a.online || a.name.localeCompare(b.name)),
      requests: [...this.requests].map(([id, name]) => ({ id, name })),
      invites: [...this.invites].map(([id, i]) => ({ id, code: i.code, name: this.list.find((f) => f.id === id)?.name ?? '' })),
      asked: [...this.asked],
    };
  }
  async stop() { clearInterval(this.timer); await this.node?.stop(); await this.saving?.catch(() => {}); } // az önce eklenen arkadaş kaybolmasın
}
