// Haritanın odadaki tarafı. Sunucuyu açan kişi haritayı çizer; diğerleri resimleri, konumları ve işaretleri doğrudan ondan alır.
// Karşıdan gelen her şey güvenilmez sayılır ve burada temizlenir. Konumunu gizleyenin yeri sunucuyu açanın bilgisayarından dışarı çıkmaz.
import { EventEmitter } from 'node:events';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { moveFile, writeAtomic } from './disk.js';
import { SIDE } from './region.js';
import { MAX_FILE, MAX_TILES, WorldMap, idOf, tileKey, worldDay } from './world-map.js';
import { cleanWorldName, isRev } from './world-info.js';
import { isOpen } from './worlds.js';

export const MARK_ICONS = ['ev', 'kazma', 'kapi', 'bayrak', 'sandik', 'olum'];
export const MAX_MARKS = 200, MAX_OWN = 10; // MAX_OWN: bir kişinin herkese gösterebileceği işaret sayısı
const FAR = 3e7, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const int = (n, max = FAR) => (Number.isFinite(n) && Math.abs(n) <= max ? Math.floor(n) : null);
export const cleanLabel = (s) => String(s ?? '').normalize('NFC').replace(/[\p{C}<>]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 32);
const mcName = (s) => (/^\w{1,16}$/.test(s ?? '') ? s : null);
const spot = (o) => { const d = int(o?.d, 3), x = int(o?.x), y = int(o?.y, 4096), z = int(o?.z); return d === null || d < 0 || x === null || z === null ? null : { d, x, y, z }; };

/** Yol gösterilecek yer: { name, d, x, y, z } ya da null. */
function target(o) { const p = spot(o), name = cleanLabel(o?.name); return p && p.d < 3 && name ? { name, ...p } : null; }
export function cleanMarks(l) {
  return (Array.isArray(l) ? l : []).slice(0, MAX_MARKS).flatMap((m) => {
    const p = spot(m), name = cleanLabel(m?.name);
    return p && name && /^[0-9a-f]{8}$/.test(m.id) ? [{ id: m.id, name, icon: MARK_ICONS.includes(m.icon) ? m.icon : 'bayrak', ...p, by: cleanLabel(m.by), at: int(m.at, 1e14) ?? 0, ...(/^[0-9a-f]{12}$/.test(m.u ?? '') ? { u: m.u } : {}) }] : [];
  });
}
const cleanTiles = (l) => (Array.isArray(l) ? l : []).slice(0, MAX_TILES).filter((t) => Array.isArray(t) && t.length === 4 && t.every(Number.isInteger) && t[0] >= 0 && t[0] <= 2 && Math.abs(t[1]) < 1e5 && Math.abs(t[2]) < 1e5 && t[3] > 0);
/** Sunucuyu açandan gelen durum. */
export function cleanMap(r) {
  if (!r || !isRev(r.id) || !/^[0-9a-f]{12}$/.test(r.kok)) return null;
  const busy = r.busy && int(r.busy.total, 1e6) ? { done: int(r.busy.done, 1e6) ?? 0, total: int(r.busy.total, 1e6) } : null;
  return {
    id: r.id, kok: r.kok, no: int(r.no, 1e9) ?? 0, name: cleanWorldName(r.name), mc: typeof r.mc === 'string' && /^[\w .+-]{1,40}$/.test(r.mc) ? r.mc : null, day: int(r.day, 1e7), at: int(r.at, 1e14), age: int(r.age, 1e10), busy, live: r.live === true, blind: r.blind === true,
    tiles: r.tiles === null ? null : cleanTiles(r.tiles), marks: cleanMarks(r.marks),
    yol: r.yol && typeof r.yol === 'object' ? { to: target(r.yol.to) } : null,
    people: (Array.isArray(r.people) ? r.people : []).slice(0, 40).flatMap((p) => { const n = mcName(p?.n); return n ? [{ n, u: typeof p.u === 'string' ? p.u.slice(0, 8) : null, hidden: p.hidden === true, pos: spot(p.pos), death: p.death && spot(p.death) ? { ...spot(p.death), age: int(p.death.age, 1e10) } : null }] : []; }),
  };
}
/** Karo gerçekten beklenen boyda bir PNG mi? */
export function isTile(b, small) {
  const side = small ? SIDE / 4 : SIDE;
  return b.length > 60 && b.length <= MAX_FILE && b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR' && b.readUInt32BE(16) === side && b.readUInt32BE(20) === side;
}

export class RoomMap extends EventEmitter {
  /** me(): { ad, gizli } bu bilgisayardaki kişinin oyundaki adı ve tercihi. fetchFrom(peer, istek, { dest, maxSize }) */
  constructor({ dataDir, mc, con, worlds, getAgent, fetchFrom, me = () => ({ ad: null, gizli: false }), note = () => {}, guide = null, map, saveMs = 60000, lookMs = 4000, settleMs = 1500, watchMs = 20000, tellMs = 3000 }) {
    super();
    Object.assign(this, { root: path.join(dataDir, 'harita'), mc, con, worlds, getAgent, fetchFrom, me, note, guide, saveMs, lookMs, settleMs, watchMs });
    this.map = map ?? new WorldMap({ dataDir, note });
    this.prefs = new Map(); // üye -> { ad, gizli }
    this.used = new Map(); // üye -> son işaretlerin saati
    this.answers = 0;
    this.timer = setInterval(() => this.tell().catch(() => {}), tellMs);
    this.timer.unref?.();
  }
  stop() { clearInterval(this.timer); clearInterval(this.ticker); this.guide?.stop(); this.map.stop(); }
  get room() { const R = this.getAgent()?.room; return R?.kind === 'minecraft' ? R : null; }
  get self() { return this.getAgent()?.self?.id ?? null; }

  // ---- sunucuyu açan ----
  /** Haritası çizilecek dünya: Nearlan'ın sunucusu ya da oyunun içinden paylaşılan dünya. */
  async source() {
    const a = this.getAgent(), R = this.room, { now } = this.mc;
    if (!R || !a.isHost || R.server.status !== 'calisiyor') return null;
    if (this.mc.active) return now?.m && this.mc.servers.status === 'calisiyor' ? { id: now.m.id, turn: now.m.session, world: path.join(now.dir, 'world'), name: now.m.name, mc: now.m.mc, live: true } : null;
    if (!a.own) return null;
    if (!this.found || Date.now() - this.found.at > 30000) {
      this.found = { at: Date.now(), src: null };
      const saves = (await this.worlds.scan()).slice(0, 20);
      for (const s of saves) { const dir = path.join(this.worlds.savesDir(), s.folder); if (await isOpen(dir)) { this.found.src = { id: s.id ?? idOf(dir), world: dir, name: s.name, mc: s.mc, live: false }; break; } }
    }
    return this.found.src;
  }
  /** Her açılışta yeniden okunur: dünya arada başkasında oynanmış olabilir. */
  load(src) {
    const key = `${src.id}|${src.world}|${src.turn ?? ''}`;
    if (this.loaded?.key !== key) this.loaded = { key, done: this.read(src).catch((e) => { this.loaded = null; throw e; }) };
    return this.loaded.done;
  }
  async read(src) {
    const own = path.join(this.map.dir(src.id), 'isaretler.json'), read = (f) => fs.readFile(f, 'utf8').then(JSON.parse).then(cleanMarks).catch(() => null);
    // İşaretler dünyayla birlikte taşınır: dünya kimde açılırsa açılsın görünürler. Oyunun açık kaydına ise bir şey yazılmaz.
    const data = { id: src.id, world: src.world, file: src.live ? path.join(src.world, 'nearlan-harita.json') : own, marks: (src.live ? await read(path.join(src.world, 'nearlan-harita.json')) : null) ?? await read(own) ?? [], at: null, day: await worldDay(src.world) };
    await this.map.open(src.id);
    this.map.prune(src.id).catch(() => {});
    return data;
  }
  /** Birisi haritaya bakıyor. Kimse bakmıyorken sunucuya soru sorulmaz, bir şey çizilmez. */
  touch() {
    this.seen = Date.now();
    if (this.ticker) return;
    this.ticker = setInterval(() => this.tick(), this.lookMs);
    this.ticker.unref?.();
    this.tick(true);
  }
  async tick(first = false) {
    if (Date.now() - this.seen > this.watchMs) { clearInterval(this.ticker); this.ticker = null; return; }
    this.con.look();
    if (this.pulling || Date.now() - (this.pulled ?? 0) < (first ? this.saveMs / 4 : this.saveMs)) return;
    this.pulling = this.pull(first).catch((e) => this.note(`harita: ${e.message}`)).finally(() => { this.pulling = null; this.pulled = Date.now(); });
  }
  async pull(first) {
    const near = () => [...this.con.people.values()].filter((p) => p.pos).map((p) => ({ d: p.d, x: p.pos[0], z: p.pos[2] }));
    const once = async () => { const src = await this.source(); if (!src) return; const data = await this.load(src); await this.map.scan({ id: src.id, world: src.world, near: near() }); data.at = Date.now(); data.day = await worldDay(src.world); await this.keep(src, data); };
    if (first) await once(); // diskte olan hemen görünsün
    const src = await this.source();
    if (!src?.live) return first ? undefined : once();
    await this.mc.save();
    await sleep(this.settleMs); // Minecraft bölgeleri arka planda yazar
    await once();
  }
  /** Sunucu kapanınca da bakılabilsin. */
  async keep(src, data) {
    const f = path.join(this.map.dir(src.id), 'son.json');
    await writeAtomic(f, JSON.stringify({ id: src.id, kok: this.map.index.kok, no: this.map.index.no, name: src.name, mc: src.mc, day: data.day, at: data.at, marks: data.marks, tiles: this.map.list(src.id) }));
  }

  /** Oyuncu odadaki kim? Sanal ağdaki adresi, kendi bildirdiği ad ya da odadaki adı. */
  match(R) {
    const out = new Map(), taken = new Set(), all = [...this.con.people.values()], pref = (m) => (m.id === this.self ? this.me() : this.prefs.get(m.id));
    const rules = [(p, m) => p.ip && !p.ip.startsWith('127.') && p.ip === m.ip, (p, m) => pref(m)?.ad?.toLowerCase() === p.name.toLowerCase(), (p, m) => m.name.toLowerCase() === p.name.toLowerCase()];
    for (const rule of rules) for (const p of all) { if (out.has(p.name)) continue; const m = R.members.find((x) => !taken.has(x.id) && rule(p, x)); if (m) { out.set(p.name, m.id); taken.add(m.id); } }
    // Tercihi henüz bilinmeyenin yeri kimseye verilmez. Kim olduğu bilinmeyen oyuncu da, gizlenen ya da tercihi bilinmeyen biri olabilecekse gösterilmez.
    const idle = R.members.filter((m) => !taken.has(m.id)), doubt = idle.some((m) => !pref(m) || pref(m).gizli);
    const look = (n) => {
      const id = out.get(n) ?? null, claims = R.members.filter((m) => pref(m)?.ad?.toLowerCase() === n.toLowerCase());
      const hidden = Boolean((id && pref({ id })?.gizli) || claims.some((m) => pref(m).gizli));
      return { id, hidden, shown: !hidden && (id ? Boolean(pref({ id })) : !doubt) };
    };
    return look;
  }
  /** Üyenin oyundaki adı ya da null. */
  playerOf(id) { const look = this.match(this.room); return [...this.con.people.keys()].find((n) => look(n).id === id) ?? null; }
  /** Oyunda yol gösterme: herkes yalnız kendisi için isteyebilir. */
  lead(src, m, o) {
    if (!src.live || !this.guide?.can) throw new Error('YOL_OLMAZ');
    const n = this.playerOf(m.id), to = target(o);
    if (!n) throw new Error('OYUNDA_YOK');
    if (o?.is === 'dur') { this.guide.finish(n); return; }
    if (!to) throw new Error('GECERSIZ');
    if (Date.now() - (this.led?.get(m.id) ?? 0) < 300) throw new Error('ISARET_COK');
    (this.led ??= new Map()).set(m.id, Date.now());
    this.guide.start(n, to, { xaero: o.xaero === true });
  }
  /** viewer: soran üye; kendi yerini gizlemiş olsa da görür. */
  async state(src, viewer, { id, no, kok } = {}) {
    const data = await this.load(src), R = this.room, look = this.match(R), now = Date.now(), root = this.map.index.kok, same = id === src.id && kok === root && no === this.map.index.no;
    return {
      id: src.id, kok: root, no: this.map.index.no, name: src.name, mc: src.mc, day: data.day, at: data.at, age: data.at ? now - data.at : null, busy: this.map.busy, live: src.live, blind: this.con.blind, tiles: same ? null : this.map.list(src.id), marks: data.marks,
      yol: src.live && this.guide?.can ? { to: this.guide.of(this.playerOf(viewer)) } : null,
      people: src.live ? [...this.con.people.values()].map((p) => {
        const { id: u, hidden: hide, shown } = look(p.name), see = shown || (u !== null && u === viewer);
        return { n: p.name, u, hidden: hide, pos: see && p.pos ? { d: p.d, x: p.pos[0], y: p.pos[1], z: p.pos[2] } : null, death: see && p.death ? { ...p.death, age: p.death.at ? now - p.death.at : null } : null };
      }) : [],
    };
  }
  /** İşareti koyanın değişmeyen imzası: adını değiştiren sınırı aşamaz. */
  sign(m) { return createHash('sha256').update(String(m.peer ?? m.id)).digest('hex').slice(0, 12); }
  async change(src, m, o) {
    const data = await this.load(src), R = this.room;
    if (o?.is === 'sil') {
      const x = data.marks.find((k) => k.id === o.no);
      if (!x) return;
      if ((x.u ? x.u !== this.sign(m) : x.by !== m.name) && m.id !== this.self && !R.members.find((k) => k.id === m.id)?.owner) throw new Error('ISARET_BASKASININ');
      data.marks = data.marks.filter((k) => k !== x);
    } else {
      const p = spot(o), name = cleanLabel(o?.name), recent = (this.used.get(m.id) ?? []).filter((t) => Date.now() - t < 60000);
      if (!p || p.d > 2 || !name || !MARK_ICONS.includes(o.icon)) throw new Error('GECERSIZ');
      if (data.marks.length >= MAX_MARKS || recent.length >= 20) throw new Error('ISARET_COK');
      const u = this.sign(m);
      if (data.marks.filter((k) => (k.u ? k.u === u : k.by === m.name)).length >= MAX_OWN) throw new Error('ISARET_SINIR');
      this.used.set(m.id, [...recent, Date.now()]);
      const h = await this.map.height(src.id, p.d, p.x, p.z);
      data.marks = [...data.marks, { id: randomBytes(4).toString('hex'), name, icon: o.icon, ...p, y: h === null ? null : h + 1, by: m.name, at: Date.now(), u }];
    }
    await writeAtomic(data.file, JSON.stringify(data.marks)); // iki kişi aynı anda işaretlerse sırayla yazılır
    if (data.at) await this.keep(src, data);
  }
  /** Odadaki birinin isteği. rate: oyun sürerken hattın dolmaması için hız sınırı. */
  async serve(peer, req, rate) {
    const R = this.room, m = R?.members.find((x) => x.peer === peer);
    if (!m) throw new Error('YOK');
    if (req.t === 'haritaAyar') { this.prefer(m, req); return this.reply({}); }
    const src = await this.source();
    if (!src) throw new Error('HARITA_YOK');
    if (req.t === 'haritaParca') {
      const { d, x, z } = req;
      if (req.id !== src.id || ![d, x, z].every(Number.isInteger) || !this.map.index?.tiles[tileKey(d, x, z)]?.no) throw new Error('HARITA_YOK');
      const file = this.map.file(src.id, d, x, z, req.k === true);
      return { file, size: (await fs.stat(file)).size, rate };
    }
    if (req.t === 'haritaYol') this.lead(src, m, req); else if (req.t === 'haritaIsaret') await this.change(src, m, req); else { this.prefer(m, req); this.touch(); }
    return this.reply(await this.state(src, m.id, req));
  }
  prefer(m, { ad, gizli }) { this.prefs.set(m.id, { ad: mcName(ad), gizli: gizli === true }); }
  async reply(o) {
    const file = path.join(this.root, `.yanit-${++this.answers}.json`), b = Buffer.from(JSON.stringify(o));
    await fs.mkdir(this.root, { recursive: true });
    await fs.writeFile(file, b);
    return { file, size: b.length, done: () => fs.rm(file, { force: true }).catch(() => {}) };
  }

  // ---- bakan ----
  host() { const R = this.room, h = R?.server.status === 'calisiyor' && R.members.find((m) => m.id === R.server.memberId); return h && h.id !== this.self && h.online && h.peer ? h : null; }
  async ask(req) {
    const h = this.host();
    if (!h) throw new Error('HARITA_YOK');
    const dest = path.join(this.root, `.gelen-${++this.answers}.json`);
    await fs.mkdir(this.root, { recursive: true });
    try { await this.fetchFrom(h.peer, req, { dest, maxSize: MAX_FILE }); return JSON.parse(await fs.readFile(dest, 'utf8')); } finally { await fs.rm(dest, { force: true }).catch(() => {}); }
  }
  prefsOut() { const { ad, gizli } = this.me(); return { ad: mcName(ad) ?? undefined, gizli: gizli === true }; }
  /** Tercih, haritaya hiç bakılmasa da sunucuyu açana bildirilir; bildirilene kadar yerimiz kimseye gösterilmez. */
  async tell() {
    const h = this.host(), p = this.prefsOut(), key = h && JSON.stringify([h.id, this.room.mcs?.oturum, p]);
    if (!key || key === this.told || this.telling) return;
    this.telling = true;
    try { await this.ask({ t: 'haritaAyar', ...p }); this.told = key; } catch (e) { if (e.message === 'YOK') this.told = key; } finally { this.telling = false; } // YOK: eski sürüm, orada harita da yok
  }
  got(r) {
    const m = cleanMap(r);
    if (!m) throw new Error('HARITA_YOK');
    const old = this.last?.id === m.id && this.last.kok === m.kok ? this.last : null;
    if (!m.tiles && !old) return null; // liste bizde yok: bir sonraki bakışta tamamı istenir
    this.last = { ...m, tiles: m.tiles ?? old.tiles, at: m.age === null ? null : Date.now() - m.age, own: false };
    if (m.tiles || old?.marks.length !== m.marks.length) this.saveLast().catch(() => {});
    return this.last;
  }
  gdir(id) { if (!isRev(id)) throw new Error('HARITA_YOK'); return path.join(this.root, `g-${id}`); }
  async saveLast() {
    const { people, busy, ...rest } = this.last, dir = this.gdir(rest.id);
    await writeAtomic(path.join(dir, 'son.json'), JSON.stringify(rest));
  }
  /** Sunucu kapalıyken: odadaki dünyanın bu bilgisayarda kalan son haritası. */
  async offline() {
    const id = this.room?.world?.id;
    if (!isRev(id)) return null;
    if (this.last?.id === id) return this.last;
    const read = async (dir, own) => { const r = await fs.readFile(path.join(dir, 'son.json'), 'utf8').then(JSON.parse).catch(() => null), m = r && cleanMap({ ...r, people: [], age: null, busy: null }); return m?.tiles ? { ...m, own } : null; };
    const all = (await Promise.all([read(this.map.dir(id), true), read(this.gdir(id), false)])).filter(Boolean).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    if (all[0]) this.last = all[0];
    return all[0] ?? null;
  }
  /** Ekranın gördüğü. have: ekrandaki karo listesinin { id, kok, no } değerleri; aynıysa liste yeniden gönderilmez. */
  async see(have = {}) {
    const src = await this.source();
    await this.openSecrets(src?.id ?? this.last?.id ?? this.room?.world?.id);
    const pack = (state, m, why = null) => ({ state, why, self: this.self, me: this.me(), map: m && { ...m, marks: [...m.marks, ...this.secret(m.id).map((k) => ({ ...k, ozel: true }))], tiles: have.id === m.id && have.kok === m.kok && have.no === m.no ? null : m.tiles } });
    if (src) {
      this.touch();
      const m = await this.state(src, this.self);
      this.last = { ...m, own: true };
      return pack('canli', this.last);
    }
    if (this.host()) {
      const L = this.last && !this.last.own ? this.last : null;
      try { const m = this.got(await this.ask({ t: 'harita', ...this.prefsOut(), id: L?.id, kok: L?.kok, no: L?.no })); if (m) return pack('canli', m); this.last = null; return pack('bekle', null); } catch (e) {
        const old = await this.offline();
        return pack(old ? 'son' : 'yok', old && { ...old, people: [], busy: null }, e.message === 'YOK' ? 'eski' : e.message === 'HARITA_YOK' ? 'kapali' : 'ulasilamadi');
      }
    }
    const old = await this.offline();
    return pack(old ? 'son' : 'yok', old && { ...old, people: [], busy: null }, 'kapali');
  }
  /** Karo resmi (PNG). */
  async tile({ d, x, z, k } = {}) {
    const m = this.last, small = k === true, t = m?.tiles.find((q) => q[0] === d && q[1] === x && q[2] === z);
    if (!t) throw new Error('HARITA_YOK');
    if (m.own) return fs.readFile(this.map.file(m.id, d, x, z, small));
    const dir = this.gdir(m.id), file = path.join(dir, `${m.kok}-${t[3]}-${tileKey(d, x, z)}${small ? '.k' : ''}.png`);
    const had = await fs.readFile(file).catch(() => null);
    if (had && isTile(had, small)) return had;
    const part = `${file}.${++this.answers}.parca`, h = this.host();
    if (!h) throw new Error('HARITA_YOK');
    await fs.mkdir(dir, { recursive: true });
    try {
      await this.fetchFrom(h.peer, { t: 'haritaParca', id: m.id, d, x, z, k: small }, { dest: part, maxSize: MAX_FILE });
      const b = await fs.readFile(part);
      if (!isTile(b, small)) throw new Error('HARITA_YOK');
      const end = `-${tileKey(d, x, z)}${small ? '.k' : ''}.png`;
      for (const n of await fs.readdir(dir)) if (n.endsWith(end)) await fs.rm(path.join(dir, n), { force: true }); // eski hâli yer kaplamasın
      await moveFile(part, file);
      return b;
    } finally { await fs.rm(part, { force: true }).catch(() => {}); }
  }
  // "Sadece ben göreyim" işaretleri bu bilgisayardan dışarı çıkmaz, sunucuyu açana da gitmez.
  secret(id) { return this.secrets?.id === id ? this.secrets.marks : []; }
  async openSecrets(id) {
    if (!isRev(id) || this.secrets?.id === id) return;
    const marks = cleanMarks(await fs.readFile(path.join(this.root, `ozel-${id}.json`), 'utf8').then(JSON.parse).catch(() => []));
    if (this.secrets?.id !== id) this.secrets = { id, marks };
  }
  async hide(o) {
    const id = (await this.source())?.id ?? this.last?.id;
    await this.openSecrets(id);
    if (!this.secrets || this.secrets.id !== id) throw new Error('HARITA_YOK');
    const p = spot(o), name = cleanLabel(o?.name);
    if (o.is === 'sil') this.secrets.marks = this.secrets.marks.filter((k) => k.id !== o.no);
    else {
      if (!p || p.d > 2 || !name || !MARK_ICONS.includes(o.icon)) throw new Error('GECERSIZ');
      if (this.secrets.marks.length >= MAX_MARKS) throw new Error('ISARET_COK');
      const h = this.last?.own ? await this.map.height(id, p.d, p.x, p.z) : null;
      this.secrets.marks = [...this.secrets.marks, { id: randomBytes(4).toString('hex'), name, icon: o.icon, ...p, y: h === null ? null : h + 1, by: '', at: Date.now() }];
    }
    await fs.mkdir(this.root, { recursive: true });
    await writeAtomic(path.join(this.root, `ozel-${id}.json`), JSON.stringify(this.secrets.marks));
  }
  /** Kendi ekranımızda yol gösterilsin ya da bırakılsın. */
  async way(o) {
    const src = await this.source(), { is, name, d, x, y, z, xaero } = o ?? {}, q = { is, name, d, x, y: y ?? undefined, z, xaero };
    if (src) this.lead(src, this.room.members.find((m) => m.id === this.self), q); else this.got(await this.ask({ t: 'haritaYol', ...q }));
    return this.see();
  }
  /** İşaret ekler ya da siler; dönüş ekranın yeni hâli. */
  async mark(o) {
    if (o?.ozel === true) { await this.hide(o); return this.see(); }
    const src = await this.source(), R = this.room;
    if (src) await this.change(src, R.members.find((m) => m.id === this.self), o);
    else { const { is, no, name, icon, d, x, z } = o ?? {}; this.got(await this.ask({ t: 'haritaIsaret', is, no, name, icon, d, x, z })); }
    return this.see();
  }
}
