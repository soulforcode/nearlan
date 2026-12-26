// Minecraft sunucusunun otomatik devri. Sunucuyu çalıştıran düzenli yedek çıkarır; gönüllüler yedekleri alıp hazır bekler.
// Sunucuyu açan kişi giderse oda sıradaki gönüllüyü seçer, o da elindeki son hâlden sunucuyu açar.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { writeAtomic } from './disk.js';
import { unzip } from './download.js';
import { MAX_PATCH, holders, nextHost } from './mc-room.js';
import { freePort } from './mc-server.js';
import { applyPatch } from './snapshots.js';
import { MAX_WORLD } from './world-info.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exists = async (f) => Boolean(await fs.stat(f).catch(() => null));

export class McHandover extends EventEmitter {
  /** getAgent(); fetchFrom(peer, istek, seçenekler); consent(): gönüllü mü ve koşulları kabul etti mi? */
  constructor({ dataDir, mc, worlds, getAgent, fetchFrom, consent, tickMs = 4000, everyMs = 5 * 60000, waitMs = 90000, note = () => {} }) {
    super();
    Object.assign(this, { passing: false, root: path.join(dataDir, 'sunucular', 'devir'), mc, worlds, getAgent, fetchFrom, consent, everyMs, waitMs, note });
    this.have = null; // elimizdeki yedek: { oturum, no }
    this.state = null; // ekrana: { is: 'aliyor'|'hazir'|'devraliyor', pct }
    this.timer = setInterval(() => this.tick(), tickMs);
  }
  stop() { clearInterval(this.timer); }
  view() { return { on: this.consent(), state: this.state, passing: this.passing, can: this.canPass() }; }
  set(s) { if (JSON.stringify(s) !== JSON.stringify(this.state)) { this.state = s; this.emit('change'); } }
  dir(session) { return path.join(this.root, session); }
  room() { const R = this.getAgent()?.room; return R?.level >= 7 && R.kind === 'minecraft' ? R : null; }

  tick() {
    if (this.running) return this.running;
    this.running = this.step().catch((e) => this.note(`devir: ${e.message}`)).finally(() => { this.running = null; });
    return this.running;
  }
  async step() {
    const a = this.getAgent(), R = this.room(), me = a?.self?.id;
    if (!R && !this.mc.active) this.letGo();
    if (!R || !me || !a.channel) { this.told = null; return; }
    const mine = R.members.find((m) => m.id === me);
    if (mine && mine.standby !== this.consent()) a.send({ t: 'mcsGonullu', acik: this.consent() });
    if (this.mc.active) return this.lead(a, R, me);
    await this.follow(a, R, me, mine);
  }

  // ---- sunucuyu çalıştıran ----
  async lead(a, R, me) {
    const { now } = this.mc;
    if (this.passing || !now?.snap || !now.m?.session || this.mc.servers.status !== 'calisiyor') return;
    // Biz yokken sunucu başkasına geçtiyse iki ayrı dünya oluşmasın diye bizimki kapanır; son hâli yedek olarak saklanır.
    const cur = R.mcs;
    if (cur?.oturum === now.m.session && (cur.sira > now.m.epoch || (cur.sira === now.m.epoch && (cur.hostId !== me || cur.devir)))) return this.giveUp(cur.devir?.name ?? R.members.find((m) => m.id === cur.hostId)?.name ?? '');
    const carriers = holders({ ...R, mcs: { hostId: me } });
    now.next ??= Date.now() + Math.min(60000, this.everyMs);
    if (carriers.length && Date.now() >= now.next) {
      now.next = Date.now() + this.everyMs;
      await this.mc.backup();
      this.emit('change');
    }
    const p = this.mc.info(now), key = JSON.stringify(p);
    if (this.mc.now === now && R.hostMemberId === me && (key !== this.told || cur?.oturum !== p.oturum)) { this.told = key; a.send({ t: 'mcs', paket: p }); }
  }
  async giveUp(name = '') {
    this.mc.now.discard = true;
    this.emit('taken', name);
    await this.mc.servers.stop();
  }
  /** Biz yokken oda başkasında sürmüş. info: oradaki sunucunun { oturum, sira } değerleri. */
  async moved(info) {
    const m = this.mc.now?.m;
    if (m?.session && info?.oturum === m.session && info.sira > m.epoch) await this.giveUp();
  }
  /** Şu an devralabilecek biri var mı? */
  canPass() {
    const R = this.room(), a = this.getAgent();
    return Boolean(R && this.mc.active && R.mcs?.active && R.mcs.hostId === a.self?.id && nextHost(R));
  }
  /** Sunucuyu kapatıp son hâliyle başkasına verir. Dönüş: devralanın adı ya da null (kimse alamadı, dünya burada kaldı). */
  async pass() {
    if (!this.canPass() || this.passing) return null;
    const a = this.getAgent();
    this.passing = true;
    this.emit('change');
    let now = null, done = null;
    try {
      a.passing = true; // odaya "kapandı" derken yedeklerin geçerli kaldığı da bildirilir
      await this.running;
      now = await this.mc.pass();
      a.send({ t: 'mcs', paket: this.mc.info(now), devret: true });
      const { session } = now.m, no = now.snap.no, end = Date.now() + this.waitMs;
      while (Date.now() < end && a.channel) {
        const c = this.room()?.mcs;
        if (c?.oturum !== session) break; // kimse açamadı
        const to = this.room().members.find((m) => m.id === (c.devir?.to ?? c.hostId));
        if (to && to.id !== a.self.id && (to.snapNo ?? -1) >= no) { done = to.name; break; }
        await sleep(150);
      }
      return done;
    } finally {
      a.passing = false;
      if (now) await this.mc.passEnd(now, Boolean(done)).catch((e) => this.note(`devir: ${e.message}`));
      this.passing = false;
      this.told = null;
      this.emit('change');
    }
  }

  // ---- hazır bekleyen ----
  async follow(a, R, me, mine) {
    const S = R.mcs;
    if (!S || !this.consent() || (S.hostId === me && !S.devir)) { this.set(null); if (!S) { this.letGo(); await this.clean(null); } return; }
    const chosen = S.devir?.to === me;
    if (!chosen && !holders(R).some((m) => m.id === me)) { this.set(null); return; }
    const goal = S.devir ? S.devir.no : S.anlik.no, from = R.members.find((m) => m.id === S.hostId);
    try {
      if (this.have?.oturum !== S.oturum) { await this.clean(S.oturum); this.have = await this.loadHave(S.oturum); }
      if (!this.have || this.have.no < goal) {
        if (from?.online && from.peer) await this.sync(S, goal, from, R);
        else if (S.devir && !S.devir.ani && Date.now() - S.devir.at < this.waitMs) return; // eski sahibi az sonra dönebilir
      }
    } catch (e) { this.note(`yedek alınamadı: ${e.message}`); if (/YEDEK_BOZUK|HASH|DUNYA_BOZUK/.test(e.message)) { await this.clean(null); } }
    const no = this.have?.oturum === S.oturum ? this.have.no : null;
    if (no !== null && mine?.snapNo !== no) a.send({ t: 'mcsDurum', oturum: S.oturum, no });
    if (no !== null && this.ready !== S.oturum && !chosen) { this.ready = S.oturum; this.mc.prefetch(S); }
    this.set(no === null ? null : { is: 'hazir', at: S.anlik.at || null });
    if (chosen && this.taken !== `${S.oturum}/${S.devir.at}`) {
      if (no === null || (!S.devir.ani && no < goal)) { if (Date.now() - S.devir.at > this.waitMs) { this.taken = `${S.oturum}/${S.devir.at}`; a.send({ t: 'mcsOlmadi' }); } return; }
      this.taken = `${S.oturum}/${S.devir.at}`;
      await this.take(a, S, no);
    }
  }
  /** Oda ya da sunucu bitti: devir için inen dosyalar bırakılır. */
  letGo() { this.ready = null; this.mc.release?.(); }
  /** Sunucuyu elimizdeki yedekten açar. */
  async take(a, S, no) {
    this.set({ is: 'devraliyor' });
    try {
      for (let i = 0; !a.isHost && i < 50; i++) await sleep(100);
      await a.startManaged(freePort, (n) => this.mc.start({ kind: 'devir', eula: true, online: S.online, devir: { mcs: S, no, dir: path.join(this.dir(S.oturum), 'kopya') } }, { ...n, room: a.room }));
      this.emit('took', S.name);
      this.have = null;
      await this.clean(null);
    } catch (e) {
      this.note(`devralınamadı: ${e.message}`);
      a.send({ t: 'mcsOlmadi' });
    } finally { this.set(null); }
  }
  async loadHave(session) {
    const s = await fs.readFile(path.join(this.dir(session), 'durum.json'), 'utf8').then(JSON.parse).catch(() => null);
    return s?.oturum === session && Number.isInteger(s.no) ? s : null; // yarım kalan yama no'yu null bırakır
  }
  async save(session, no) { await writeAtomic(path.join(this.dir(session), 'durum.json'), JSON.stringify({ oturum: session, no })); this.have = no === null ? null : { oturum: session, no }; }
  /** Eksik yedekleri sırayla alır; sıra kopmuşsa bütün dünyayı alır. */
  async sync(S, goal, from, R) {
    const home = this.dir(S.oturum), copy = path.join(home, 'kopya'), part = path.join(home, 'gelen.yama');
    const get = async (req, size, sha256, pct) => {
      await fs.mkdir(home, { recursive: true });
      const r = await this.fetchFrom(from.peer, { oturum: S.oturum, ...req }, { dest: part, maxSize: size ?? MAX_PATCH, onProgress: (p) => this.set({ is: 'aliyor', pct: Math.floor(100 * pct(p)) }) });
      if (sha256 && r.sha256 !== sha256) throw new Error('HASH_UYUSMADI');
    };
    if (!this.have && S.rev && S.anlik.ilk === 0) await this.base(S, from, copy, get, R);
    const chain = this.have && this.have.no >= S.anlik.ilk;
    if (!chain && !(S.anlik.ilk === 0 && S.rev === null)) {
      // Zincirin başı bizde yok: tamamı alınır. Hangi yedeğe denk geldiği dosyanın içinde yazar.
      await get({ t: 'mcsTam' }, null, null, (p) => p);
      await this.save(S.oturum, null);
      await this.save(S.oturum, await applyPatch(copy, part, { from: null }));
    } else if (!this.have) await this.save(S.oturum, 0); // yeni dünya: boş başlar
    for (const p of S.anlik.yamalar.filter((x) => x.no > this.have.no && x.no <= goal).sort((x, y) => x.no - y.no)) {
      await get({ t: 'mcsYama', no: p.no }, p.size, p.sha256, (x) => x);
      const { no } = this.have;
      await this.save(S.oturum, null); // yarıda kalırsa bu kopyaya güvenilmez
      await this.save(S.oturum, await applyPatch(copy, part, { from: no }));
    }
    await fs.rm(part, { force: true });
  }
  /** Başlangıç dünyası çoğu zaman zaten odayla paylaşılmıştır; paketi bizdeyse yeniden inmez. */
  async base(S, from, copy, get) {
    let zip = this.worlds.zipOf(S.id, S.rev);
    if (!(await exists(zip))) {
      zip = path.join(this.dir(S.oturum), 'taban.zip');
      const r = await this.fetchFrom(from.peer, { t: 'dunya', id: S.id, rev: S.rev }, { dest: zip, maxSize: MAX_WORLD, onProgress: (p) => this.set({ is: 'aliyor', pct: Math.floor(p * 100) }) }).catch(() => null);
      if (!r) return; // bütünü alınır
    }
    await fs.rm(copy, { recursive: true, force: true });
    await unzip(zip, path.join(copy, 'world'), { maxTotal: 8 * 1024 ** 3 });
    if (path.basename(zip) === 'taban.zip') await fs.rm(zip, { force: true });
    await this.save(S.oturum, 0);
  }
  /** Biten oturumların kopyaları silinir. */
  async clean(keep) {
    for (const n of await fs.readdir(this.root).catch(() => [])) if (n !== keep) await fs.rm(path.join(this.root, n), { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }).catch(() => {});
    if (keep !== this.have?.oturum) this.have = null;
  }
}
