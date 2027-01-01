// Sunucu Paneli'nin sunucu tarafı: hız, bellek, oyuncular, eşyalar, olaylar, erişim ve "kim ne yaptı".
// Sunucuyu açan kişinin bilgisayarında çalışır. İzin verilen arkadaş aynı bilgileri oda bağlantısından ister; her isteğin izni burada denetlenir.
import { EventEmitter } from 'node:events';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { gameWords, plain } from './game-words.js';
import { LINE } from './mc-console.js';
import { McGames, SAID } from './mc-games.js';
import { bagsFromText, clearLine, giveLine, isItemId, itemArg, packItem, PLACES, readBags, sameItem, showItem, slotName, unpackItem } from './mc-items.js';
import { writeAtomic } from './mods.js';
import { NightRecap } from './night-recap.js';
import { PARTS, PlayerTrash, allPlayers, bed, facts, knownPlayers, readPlayer, spawn } from './player-data.js';
import { allKills, allStats, cleanDays, sinceWeek, withDay } from './player-stats.js';
import { Pregen } from './pregen.js';
import { createReader } from './strain.js';
import { SupplyCrate } from './supply-crate.js';
import { SIDE } from './region.js';
import { cleanMarks } from './room-map.js';
import { WorldScan } from './world-scan.js';
import { RENEW, renew, sizeOfPlace } from './world-renew.js';
import { applyShrink, planShrink } from './world-shrink.js';
import { files } from './worlds.js';
import { atLeast } from './world-info.js';

export { atLeast };

const NAME = /^\w{1,16}$/, SPEED_MS = 10000, KEEP_SPEED = 30 * 60000, DAY = 86400000;
const SLOW = 15, FINE = 18, AVERAGE = 6, EARLY = 3, EASY = 19.5; // son 1 dakikanın ortalaması 15'in altına inerse uyarılır, 18'i geçince uyarı kalkar
const CALM_MS = 120000, CROWD = 500, TAG = 'nearlan_olum'; // CROWD: yerde bundan çok eşya varsa temizlik başlar
const STUCK = 20000, STUCK_SPAN = 300000; // 5 dakikada 3 kez, girdikten sonra 20 saniye içinde düşen takılmıştır
const DEATH = /^(\w{1,16}) (was |fell |drowned|died|burned|blew up|hit the ground|went up in flames|went off|walked into|starved|suffocated|froze|withered|tried to swim|experienced kinetic|discovered the floor|didn't want to live|left the confines|got )/;
const FEAT = /^(\w{1,16}) has (?:made the advancement|reached the goal|completed the challenge) \[(.{1,120})\]$/;
/** Bu tür satırlar yalnız Nearlan'ın sorularına yanıttır; geç gelirse de günlüğü doldurmaz. */
const ANSWER = /^(?:.{1,80} has the following entity data: |\w+ on .{1,80} after scale factor of |Test (?:passed|failed)|Found no elements matching |The time is \d+$|(?:Dim |Overall).*(?:TPS|tick time)|The game is running|Target tick rate|Average time per tick|Percentiles)/;
/** Tab listesi için verilen komutların yanıtları günlüğü doldurmasın. */
const TAB_SAID = /^(?:Created|Removed|Set|Changed) .{0,60}nearlan_(?:olum|can)\b/;
const TAB = { olum: 'nearlan_olum', can: 'nearlan_can' };
const SHAPE = { Inventory: /^\[(\]|\{)/, EnderItems: /^\[(\]|\{)/, equipment: /^\{(?!.*pos: ?\[I)/ };
const UNKNOWN = /^(?:Unknown or incomplete command|Unknown command|Incorrect argument|Expected |Can't get value|Invalid )/;

/** Hızın nasıl sorulacağı: { cmd, read(satır) → {tps, ms} | {time} | undefined } */
export function speedQuery(mc, type) {
  if (atLeast(mc, '1.20.3')) return { cmd: 'tick query', eat: /^(The game is |Target tick rate|Average time per tick|Percentiles)/, read: (l) => { const m = /^Average time per tick: ([\d.,]+) ?ms/.exec(l); return m && fromMs(m[1]); } };
  if (type === 'forge' || type === 'neoforge') return { cmd: 'forge tps', eat: /tick time|TPS/, read: (l) => { const m = /^Overall\b.*Mean tick time: ([\d.,]+) ?ms/.exec(l); return m && fromMs(m[1]); } };
  return { cmd: 'time query gametime', eat: /^The time is \d+$/, read: (l) => { const m = /^The time is (\d+)$/.exec(l); return m && { time: Number(m[1]) }; } };
}
function fromMs(s) { const ms = Number(s.replace(',', '.')); return { ms, tps: Math.min(20, ms > 0 ? 1000 / ms : 20) }; }

/** Başka bilgisayardan gelen yanıt: yalnız düz değerler, sınırlı boy. */
export function cleanAnswer(x, d = 0) {
  if (x === null || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x))) return x;
  if (typeof x === 'string') return x.slice(0, 2000);
  if (d > 8 || typeof x !== 'object') return null;
  if (Array.isArray(x)) return x.slice(0, 1000).map((y) => cleanAnswer(y, d + 1));
  return Object.fromEntries(Object.entries(x).slice(0, 200).filter(([k]) => k !== '__proto__').map(([k, v]) => [k.slice(0, 80), cleanAnswer(v, d + 1)]));
}

/** Sunucuyu açan kişiden başkasının yapamayacakları: silme, komut, yetki, erişim, ayar. */
const OWNER_ONLY = new Set(['sil', 'al', 'veriSil', 'veriGeri', 'komut', 'erisim', 'yetki', 'ayar', 'olc', 'modKapat', 'temizle', 'paket', 'hazirla', 'onlem', 'kurtar', 'takilanGizle', 'kucultBak', 'kucult', 'kucultVazgec', 'yenile', 'vitrin', 'simge', 'sandik', 'sandikOto']);
const MAX_KIT = 12;
/** Hoş geldin paketi: ilk kez girene verilecekler ve kimlere verildiği. Dünyayla birlikte taşınır. */
export function cleanKit(j) {
  const items = (Array.isArray(j?.items) ? j.items : []).filter((x) => isItemId(x?.id) && Number.isInteger(x.n) && x.n >= 1 && x.n <= 640).slice(0, MAX_KIT).map(({ id, n }) => ({ id, n }));
  return { items, given: (Array.isArray(j?.given) ? j.given : []).filter((n) => NAME.test(n)).slice(-2000) };
}

export class McPanel extends EventEmitter {
  constructor({ dataDir, mc, con, servers, map, time, worlds, lag = null, getAgent, fetchFrom, note = () => {}, now = Date.now, speedMs = SPEED_MS, bagMs = 30000, warmMs = 120000, backupMs = 30 * 60000, hangMs = 60000, cpu = createReader(), memory = memoryOf, setPref = async () => {}, notify = () => {}, scan = new WorldScan(), giftMs = 5000, sweepMs = 60000, words = {}, idleMs = undefined, bosses = null, titles = async () => new Map(), bossMs = 5000, gameText = gameWords(plain), games = {}, crate = {}, nightSec = 300 }) {
    super();
    Object.assign(this, { root: path.join(dataDir, 'panel'), mc, con, servers, map, time, worlds, lag, getAgent, fetchFrom, note, now, speedMs, bagMs, warmMs, backupMs, hangMs, cpu, memory, setPref, notify, scan, giftMs, sweepMs, bosses, titles, bossMs, bossMods: [], words: { temizlik: () => 'Yerdeki eşyalar 1 dakika sonra silinecek.', birazdan: () => 'Yerdeki eşyalar 10 saniye sonra silinecek.', ...words } });
    this.accessFile = path.join(this.root, 'erisim.json');
    this.trash = new PlayerTrash({ root: path.join(this.root, 'silinen'), now });
    this.access = new Map(); // peer → ad; oda dağılsa da aynı kişinin izni kalır
    this.far = null; // başkasının sunucusunda bize izin verildiyse { world }
    this.queue = [];
    this.active = null;
    this.answers = 0;
    this.pregen = new Pregen({ panel: this, note, idleMs, center: async (world) => { const p = await spawn(world); return [p[0], p[2]]; }, size: async (world) => (await files(world)).reduce((s, f) => s + f.size, 0) });
    this.games = new McGames({ panel: this, words: gameText, ...games });
    this.crate = new SupplyCrate({ panel: this, words: gameText, ...crate });
    this.night = new NightRecap({ panel: this, minSec: nightSec });
    this.fresh();
    mc.closing = (o) => this.night.close(o);
    mc.trim = (world, id, step) => this.trim(world, id, step);
    mc.wake = async (id) => (await this.readFile(id)).pre?.on === true;
    servers.tap = (l) => this.hears(l);
    servers.on('line', (l) => this.follow(l));
    servers.on('status', ({ status }) => { if (status === 'calisiyor' && mc.now) this.begin().catch((e) => note(`panel: ${e.message}`)); else if (['kapali', 'hata', 'basliyor', 'duruyor'].includes(status)) this.end(); });
    this.beat = setInterval(() => this.tick().catch((e) => note(`panel: ${e.message}`)), Math.min(speedMs, 5000));
    this.beat.unref?.();
  }
  async load() { const j = await fs.readFile(this.accessFile, 'utf8').then(JSON.parse).catch(() => []); for (const x of Array.isArray(j) ? j.slice(0, 200) : []) if (typeof x?.peer === 'string' && typeof x.name === 'string') this.access.set(x.peer, x.name); }
  stop() { this.games.reset(); clearInterval(this.beat); clearTimeout(this.bossing); clearTimeout(this.saver); }
  fresh() { Object.assign(this, { live: false, since: 0, speeds: [], speedAt: 0, lastTime: null, bags: new Map(), bagAt: 0, looked: new Set(), diedAt: new Map(), stats: new Map(), events: [], log: [], deaths: [], alert: null, hung: null, heardAt: 0, extra: {}, extraAt: 0, sizeAt: 0, noSpeed: false, query: null, missed: 0, openAt: 0, backupAt: null, nextBackup: 0, backing: false, kit: cleanKit(null), days: [], shrink: null, places: null, care: { dogma: true, esya: false }, calm: null, calmMs: CALM_MS, quick: new Map(), kicked: new Map(), stuck: null, sweep: null, sweepLook: 0, day: null, dayAt: 0 }); this.pregen.reset(); this.games.reset(); this.crate.reset(); }
  get sleeps() { return atLeast(this.version, '1.21.2'); }
  readFile(id) { return fs.readFile(path.join(this.root, `${id}.json`), 'utf8').then(JSON.parse).then((j) => j ?? {}).catch(() => ({})); }
  get id() { return this.mc.now?.m?.id ?? null; }
  get version() { return this.mc.now?.m?.mc ?? null; }
  get running() { return this.live && this.mc.active && this.servers.status === 'calisiyor'; }
  changed() { this.emit('change'); }

  // ---- açılış, kapanış, kayıt ----
  async begin() {
    this.fresh();
    this.live = true;
    this.since = this.now();
    this.nextBackup = this.now() + this.backupMs;
    const j = await this.readFile(this.id), list = (x) => (Array.isArray(x) ? x : []);
    this.log = list(j.log).slice(-200);
    this.deaths = list(j.deaths).filter((d) => this.now() - d?.at < 14 * DAY && NAME.test(d.name ?? '') && Array.isArray(d.items)).slice(-100);
    this.days = cleanDays(j.days);
    this.pregen.reset(j.pre);
    for (const k of ['dogma', 'esya']) if (typeof j.care?.[k] === 'boolean') this.care[k] = j.care[k];
    this.crate.reset(j.crate);
    await this.games.begin();
    // Sunucu önlem sürerken kapandıysa kural dünyada kapalı kalmıştır.
    const held = await fs.readFile(this.calmFile(), 'utf8').then(JSON.parse).catch(() => null);
    if (['spawn_mobs', 'doMobSpawning'].includes(held?.rule)) { this.servers.sendCommand(`gamerule ${held.rule} true`); await fs.rm(this.calmFile(), { force: true }); }
    clearTimeout(this.bossing);
    this.bossMods = [];
    this.bossing = setTimeout(() => this.crate.loot().then(() => this.findBosses()).catch((e) => this.note(`boss: ${e.message}`)), this.bossMs); // önce sunucu rahatlasın
    this.bossing.unref?.();
    this.kit = cleanKit(await fs.readFile(this.kitFile(), 'utf8').then(JSON.parse).catch(() => null));
    const cut = this.mc.now?.trimmed;
    this.places = null;
    await this.night.begin().catch((e) => this.note(`ozet: ${e.message}`));
    if (cut?.shrunk) { await fs.rm(this.shrinkFile(this.id), { force: true }); this.event({ kind: 'kucultuldu', n: cut.shrunk.n, size: cut.shrunk.size }); }
    if (cut?.renewed) { await fs.rm(this.renewFile(this.id), { force: true }); for (const name of cut.renewed) this.event({ kind: 'yenilendi', name }); }
    this.changed();
  }
  end() {
    clearTimeout(this.bossing);
    if (!this.live) return;
    this.games.end(this.servers.status === 'duruyor' && Boolean(this.servers.child));
    this.live = false;
    for (const q of [this.active, ...this.queue]) q?.done(null);
    this.queue = [];
    this.active = null;
    this.alert = null;
    this.hung = null;
    this.changed();
  }
  file() { return path.join(this.root, `${this.id}.json`); }
  save() {
    clearTimeout(this.saver);
    const f = this.id && this.file();
    if (!f) return;
    this.saver = setTimeout(() => { fs.mkdir(this.root, { recursive: true }).then(() => writeAtomic(f, JSON.stringify({ log: this.log, deaths: this.deaths, days: this.days, pre: this.pregen.data(), care: this.care, crate: this.crate.on }))).catch((e) => this.note(`panel kaydi: ${e.message}`)); }, 300);
  }

  // ---- konsola sorma ----
  /** Sorular sırayla gider. read(satır): undefined → bu satır bizim değil, false → bizim ama sonuç değil, değer → sonuç. count: beklenen yanıt sayısı. */
  ask(cmd, read, { count = 1, ms = 3000 } = {}) {
    if (!this.running) return Promise.resolve(null);
    return new Promise((res) => { this.queue.push({ cmd, read, count, ms, out: [], res }); this.next(); });
  }
  next() {
    if (this.active || !this.queue.length) return;
    const q = this.active = this.queue.shift();
    q.done = (v) => { clearTimeout(q.timer); if (this.active === q) this.active = null; this.quietUntil = Date.now() + 3000; q.res(v); this.next(); };
    q.timer = setTimeout(() => q.done(q.out.length ? q.out : null), q.ms);
    if (!this.servers.sendCommand(q.cmd)) q.done(null);
  }
  /** true: satır günlüğe yazılmaz. */
  hears(raw) {
    const line = LINE.exec(raw)?.[1], q = this.active;
    if (line === undefined) return false;
    if (q) {
      if (UNKNOWN.test(line)) { q.failed = true; return true; }
      if (/<--\[HERE\]$/.test(line)) { q.done(null); return true; }
      const v = q.read(line);
      if (v !== undefined && v !== null) {
        if (v !== false) { q.out.push(v); if (q.out.length >= q.count) q.done(q.out); }
        return true;
      }
    }
    if (TAB_SAID.test(line)) return true;
    // Sorusu zaman aşımına uğramış yanıt; kişi kendisi sorduysa gösterilir.
    const typed = Date.now() - (this.con.manual?.at ?? 0) < 3000;
    if (!typed && Date.now() < (this.games.quietUntil ?? 0) && SAID.test(line)) return true;
    return !typed && Date.now() < (this.quietUntil ?? 0) && /after scale factor of |^Test (passed|failed)|tick time|TPS|^The time is \d+$|^Average time per tick|^Target tick rate|^Percentiles|^The game is running/.test(line) && ANSWER.test(line);
  }
  /** Herkesin bir verisi: Map ad → metin. scale: sayı istenirse kaçla çarpılacağı. */
  async each(field, scale = null) {
    if (this.con.blind || !this.con.people.size) return new Map();
    const re = scale === null ? /^(.{1,60}?) has the following entity data: (.*)$/ : new RegExp(`^${field} on (.{1,60}?) after scale factor of [\\d.,]+ is (-?\\d+)$`);
    const miss = `Found no elements matching ${field}`, fits = SHAPE[field] ?? /^/; // haritanın aynı anda sorduğu yer ve boyut bizim yanıtımız sanılmasın
    const l = await this.ask(`execute as @a run data get entity @s ${field}${scale === null ? '' : ` ${scale}`}`, (s) => { if (s === miss) return [null, null]; const m = re.exec(s); return m && fits.test(m[2]) ? [m[1], m[2]] : undefined; }, { count: this.con.people.size, ms: 1500 });
    const out = new Map();
    for (const [n, v] of l ?? []) { const p = n && this.con.who(n); if (p) out.set(p.name, v); }
    return out;
  }
  /** Tek oyuncunun verisi, metin olarak; yoksa null. */
  async one(name, field) {
    const l = await this.ask(`data get entity ${name} ${field}`, (s) => { if (s === `Found no elements matching ${field}` || s === 'No entity was found') return { v: null }; const m = /^.{1,60}? has the following entity data: (.*)$/.exec(s); return m && (SHAPE[field] ?? /^/).test(m[1]) ? { v: m[1] } : undefined; });
    return l?.[0]?.v ?? null;
  }

  // ---- düzenli işler ----
  /** Panele birisi bakıyor mu? Eşya ve can yalnız o zaman sık sorulur. */
  get watched() { return this.now() - this.openAt < 15000; }
  async tick() {
    this.reach().catch(() => {});
    if (!this.running || this.ticking) return;
    this.ticking = true;
    try {
      const t = this.now();
      this.pregen.poke();
      if (t - this.speedAt >= this.speedMs - 500) { this.speedAt = t; await this.measure(); }
      if (t - this.bagAt >= this.bagMs || [...this.con.people.keys()].some((n) => !this.looked.has(n))) { this.bagAt = t; await this.readAll(); }
      await this.tidy();
      this.crate.tick();
      if (t - this.dayAt >= 300000 && !this.con.blind) { this.dayAt = t; const l = await this.ask('time query day', (s) => { const m = /^The time is (\d+)$/.exec(s); return m ? { n: Number(m[1]) } : undefined; }); this.day = l?.[0].n ?? this.day; }
      if (this.watched) await this.details();
      if (t >= this.nextBackup) { this.nextBackup = t + this.backupMs; if (this.con.people.size && this.time?.of(this.worlds.entry(this.id)?.dir ?? '')?.on) await this.backup('oyunda').catch((e) => this.note(`panel yedegi: ${e.message}`)); }
    } finally { this.ticking = false; }
  }
  async measure() {
    if (this.noSpeed) return;
    const q = this.query ??= speedQuery(this.version, this.mc.now.m.type), t = this.now();
    const l = await this.ask(q.cmd, (s) => (q.eat.test(s) || q.read(s) ? q.read(s) || false : undefined));
    this.guard(Boolean(l));
    if (!l) { this.missed = (this.missed ?? 0) + 1; if (this.missed >= 3 && !this.speeds.length) { if (q.cmd !== 'time query gametime') { this.query = speedQuery('1.13', 'vanilla'); this.missed = 0; } else this.noSpeed = true; } return; }
    this.missed = 0;
    let v = l[0];
    if ('time' in v) {
      const old = this.lastTime;
      this.lastTime = { time: v.time, t };
      if (!old || t - old.t < 2000) return;
      const d = v.time - old.time;
      if (d <= 0) return; // sunucu boşken durur
      v = { tps: Math.min(20, d / ((t - old.t) / 1000)), ms: null };
    }
    this.speeds = [...this.speeds, { at: t, tps: Math.round(v.tps * 10) / 10, ms: v.ms === null ? null : Math.round(v.ms * 10) / 10 }].filter((s) => t - s.at <= KEEP_SPEED);
    this.warn();
    this.relax();
    if (this.watched) this.changed();
  }
  /** Donma bekçisi: daha önce yanıt veren sunucu bir dakikadır hiçbir soruya yanıt vermiyorsa donmuştur. */
  guard(heard) {
    if (heard) { this.heardAt = this.now(); if (this.hung) { this.hung = null; this.event({ kind: 'cozuldu' }); this.changed(); } return; }
    if (!this.running || !this.heardAt || this.hung || this.backing || this.now() - this.heardAt < this.hangMs) return;
    this.hung = { at: this.heardAt };
    this.event({ kind: 'dondu' });
    this.notify('dondu');
    this.changed();
  }
  /** Sunucu yavaşladıysa uyarır; açılıştaki ilk iki dakika sayılmaz. */
  warn() {
    const last = this.speeds.slice(-AVERAGE), mean = last.reduce((s, x) => s + x.tps, 0) / (last.length || 1);
    if (this.alert) { if (mean >= FINE || !this.con.people.size) { this.alert = null; this.changed(); } else this.alert.tps = Math.round(mean * 10) / 10; return; }
    if (last.length < AVERAGE || this.now() - this.since < this.warmMs || !this.con.people.size || mean >= SLOW) return;
    this.alert = { at: this.now(), tps: Math.round(mean * 10) / 10 };
    this.event({ kind: 'yavas' });
    this.notify('yavas');
    this.changed();
  }
  // ---- yavaşlamadan önlem ----
  calmFile() { return path.join(this.mc.now.dir, 'world', 'nearlan-onlem.json'); }
  /** Hız düşmeye başlayınca yeni canlı doğması durur, düzelince yeniden açılır. Kuralı kişi kendisi kapattıysa karışılmaz. */
  relax() {
    const mean = (n) => { const l = this.speeds.slice(-n); return l.length < n ? null : l.reduce((s, x) => s + x.tps, 0) / n; }, t = this.now();
    if (this.calm) {
      if (this.con.people.size && this.care.dogma && (t - this.calm.at < this.calmMs || mean(AVERAGE) < EASY)) return;
      this.release();
      return;
    }
    if (!this.care.dogma || this.con.rules.dogma !== true || !this.con.people.size || t - this.since < this.warmMs || !((mean(EARLY) ?? 20) < FINE)) return;
    // Açılır açılmaz yeniden yavaşlıyorsa neden canlılardır; bir sonraki sefer daha uzun beklenir.
    this.calmMs = t - (this.calmEnd ?? -Infinity) < 300000 ? Math.min(this.calmMs * 2, 1200000) : CALM_MS;
    const rule = this.con.names.dogma;
    this.calm = { at: t, rule };
    writeAtomic(this.calmFile(), JSON.stringify({ rule })).catch((e) => this.note(`onlem: ${e.message}`)).then(() => { if (this.calm?.rule === rule) this.setRule(rule, false); });
    this.event({ kind: 'onlem' });
    this.changed();
  }
  setRule(rule, v) { this.servers.sendCommand(`gamerule ${rule} ${v}`); this.con.rules.dogma = v; }
  release() {
    const { rule } = this.calm;
    this.calm = null;
    this.calmEnd = this.now();
    this.setRule(rule, true);
    fs.rm(this.calmFile(), { force: true }).catch(() => {});
    this.event({ kind: 'onlemBitti' });
    this.changed();
  }
  // ---- yerdeki eşyalar ----
  get canSweep() { return atLeast(this.version, '1.13') && !this.con.blind; }
  tell(text) { this.servers.sendCommand(`tellraw @a ${JSON.stringify({ text: `[Nearlan] ${text}`, color: 'yellow' }).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}`); }
  async lying() { const l = await this.ask(`execute if entity @e[type=item,tag=!${TAG}]`, (s) => { const m = /^Test passed[.,] [Cc]ount: (\d+)$/.exec(s); return m ? { n: Number(m[1]) } : /^Test (passed|failed)/.test(s) ? { n: 0 } : undefined; }); return l?.[0].n ?? 0; }
  /** Çok eşya birikince bir dakika önceden haber verilir. Ölenlerin düşürdükleri işaretlidir, onlara dokunulmaz. */
  async tidy() {
    const t = this.now(), S = this.sweep;
    if (S) {
      if (!this.care.esya || !this.con.people.size) { this.sweep = null; this.changed(); return; }
      if (t >= S.at - this.sweepMs / 6 && !S.told) { S.told = true; this.tell(this.words.birazdan()); }
      if (t < S.at) return;
      const n = await this.lying();
      this.sweep = null;
      if (n) { this.servers.sendCommand(`kill @e[type=item,tag=!${TAG}]`); this.event({ kind: 'temizlendi', n }); }
      this.changed();
      return;
    }
    if (!this.care.esya || !this.con.people.size || !this.canSweep || t - this.sweepLook < this.sweepMs) return;
    this.sweepLook = t;
    if ((await this.lying()) < CROWD) return;
    this.sweep = { at: this.now() + this.sweepMs, told: false };
    this.tell(this.words.temizlik());
    this.changed();
  }
  care_({ value, on }) {
    if (!['dogma', 'esya'].includes(value) || typeof on !== 'boolean') throw new Error('Geçersiz istek.');
    if (value === 'esya' && on && !this.canSweep) throw new Error('Geçersiz istek.');
    this.care[value] = on;
    if (value === 'dogma' && !on && this.calm) this.release();
    this.save();
  }

  // ---- takılan oyuncu ----
  /** Girer girmez üst üste düşen oyuncu. Atılan ya da kendisi geç çıkan sayılmaz. */
  dropped(name) {
    const q = this.quick.get(name), t = this.now();
    if (!q) return;
    const short = t - q.in < STUCK && !(t - (this.kicked.get(name) ?? -Infinity) < 15000);
    q.falls = short ? [...q.falls.filter((x) => t - x < STUCK_SPAN), t] : [];
    if (q.falls.length < 3 || this.stuck?.name === name) return;
    this.stuck = { name, at: t };
    this.event({ kind: 'takildi', name });
    this.notify('takildi', name);
  }
  async rescue({ name }) {
    const to = await this.away(name, (p, world) => this.trash.rescue(this.id, world, p));
    this.quick.delete(name);
    if (this.stuck?.name === name) this.stuck = null;
    this.event({ kind: 'kurtarildi', name });
    return { to };
  }
  get equip() { return atLeast(this.version, '1.21.5'); }
  /** Ölünce geri verilebilsin diye herkesin üstündekiler yarım dakikada bir ve oyuna girince bellekte tutulur. */
  async readAll() {
    this.looked = new Set(this.con.people.keys());
    if (this.con.rules.esya === true || !this.con.people.size) return;
    const t = this.now(), inv = await this.each('Inventory'), worn = this.equip ? await this.each('equipment') : new Map();
    for (const [n, s] of inv) { if (this.bags.get(n)?.at > t || this.diedAt.get(n) >= t) continue; const { ustunde } = bagsFromText({ inv: s, worn: worn.get(n) }); if (ustunde.length) this.bags.set(n, { at: t, items: ustunde }); else this.bags.delete(n); } // eşyasını sandığa koyana eski listesi geri verilmez
  }
  async details() {
    const t = this.now();
    if (this.con.people.size) {
      this.con.look();
      const [hp, food, xp] = [await this.each('Health', 10), await this.each('foodLevel', 1), await this.each('XpLevel', 1)];
      for (const n of this.con.people.keys()) this.stats.set(n, { hp: hp.has(n) ? Number(hp.get(n)) / 10 : null, food: food.has(n) ? Number(food.get(n)) : null, xp: xp.has(n) ? Number(xp.get(n)) : null });
    }
    if (t - this.extraAt >= 15000) {
      this.extraAt = t;
      const count = async (sel) => { const l = await this.ask(`execute if entity ${sel}`, (s) => { const m = /^Test passed[.,] [Cc]ount: (\d+)$/.exec(s); return m ? { n: Number(m[1]) } : /^Test (passed|failed)/.test(s) ? { n: 0 } : undefined; }); return l?.[0].n ?? null; };
      const clock = async (what) => { const l = await this.ask(`time query ${what}`, (s) => { const m = /^The time is (\d+)$/.exec(s); return m ? { n: Number(m[1]) } : undefined; }); return l?.[0].n ?? null; };
      const [all, items, day, clockNow] = this.con.blind ? [] : [await count('@e'), await count('@e[type=item]'), await clock('day'), await clock('daytime')];
      const mem = this.servers.pid ? await this.memory(this.servers.pid).catch(() => null) : null, c = this.cpu();
      Object.assign(this.extra, { all: all ?? null, items: items ?? null, day: day ?? null, clock: clockNow === undefined || clockNow === null ? null : clockNow % 24000, mem, cpu: c.cpu });
    }
    if (t - this.sizeAt >= 120000 && this.mc.now?.dir) { this.sizeAt = t; this.extra.size = (await files(path.join(this.mc.now.dir, 'world')).catch(() => [])).reduce((s, f) => s + f.size, 0); }
    this.changed();
  }

  // ---- olaylar ----
  event(e) { const x = { at: this.now(), ...e }; this.events = [...this.events, x].slice(-100); this.night.note(x); }
  follow(raw) {
    if (!this.live) return;
    const line = LINE.exec(raw)?.[1];
    if (line === undefined) return;
    let m;
    // Modların kendi ölüm yazıları da olabilir; ada benzeyen her satırda oyuncunun yanındaki eşyalar işaretlenir. Fazladan işaret zararsızdır.
    if (this.care.esya && this.canSweep && (m = /^(\w{1,16}) (?!joined |left |lost |has |moved )/.exec(line)) && this.con.people.has(m[1])) this.servers.sendCommand(`execute at ${m[1]} run tag @e[type=item,distance=..16] add ${TAG}`);
    if ((m = /^(\w{1,16}) joined the game$/.exec(line))) { this.quick.set(m[1], { falls: this.quick.get(m[1])?.falls ?? [], in: this.now() }); this.event({ kind: 'girdi', name: m[1] }); this.greet(m[1]); this.games.joined(m[1]); }
    else if ((m = /^(\w{1,16}) left the game$/.exec(line))) { this.event({ kind: 'cikti', name: m[1] }); this.stats.delete(m[1]); this.dropped(m[1]); } else if ((m = FEAT.exec(line))) this.event({ kind: 'basarim', name: m[1], text: m[2] });
    else if ((m = DEATH.exec(line)) && this.con.people.has(m[1])) this.died(m[1], line.slice(m[1].length + 1, 200));
    else { this.games.hear(line); return; }
    this.changed();
  }
  died(name, text) {
    this.event({ kind: 'oldu', name, text });
    this.games.died(name);
    const bag = this.bags.get(name);
    this.bags.delete(name);
    this.diedAt.set(name, this.now());
    if (!bag || this.con.rules.esya === true) return;
    const mine = this.deaths.filter((d) => d.name === name).slice(-4);
    this.deaths = [...this.deaths.filter((d) => d.name !== name), ...mine, { at: this.now(), seen: bag.at, name, text, items: bag.items.map(packItem), given: null }].sort((a, b) => a.at - b.at);
    this.save();
  }
  record(who, is, extra = {}) { this.log = [...this.log, { at: this.now(), who: who.name, is, ...extra }].slice(-200); this.save(); this.changed(); }

  // ---- hoş geldin paketi ----
  kitFile() { return path.join(this.mc.now.dir, 'world', 'nearlan-paket.json'); }
  async saveKit() { await writeAtomic(this.kitFile(), JSON.stringify(this.kit)); }
  /** Dünyaya ilk kez girene paket verilir. Kişi tam girmiş olsun diye biraz beklenir. */
  greet(name) {
    const { kit } = this;
    if (!kit.items.length || kit.given.some((n) => n.toLowerCase() === name.toLowerCase())) return;
    const t = setTimeout(() => {
      if (!this.running || this.kit.given.includes(name) || !this.con.people.has(name)) return;
      this.kit.given.push(name);
      for (const { id, n } of this.kit.items) this.servers.sendCommand(`give ${name} ${id} ${n}`);
      this.event({ kind: 'paket', name });
      this.saveKit().catch((e) => this.note(`paket: ${e.message}`));
      this.changed();
    }, this.giftMs);
    t.unref?.();
  }
  async setKit(items) {
    const next = cleanKit({ items });
    if (!Array.isArray(items) || next.items.length !== items.length) throw new Error('Geçersiz istek.');
    // Paket ilk açıldığında bu dünyada zaten oynamış olanlar yeni sayılmaz.
    const given = this.kit.items.length ? this.kit.given : [...new Set([...this.kit.given, ...(await knownPlayers(this.mc.now.dir)).map((p) => p.name), ...this.con.people.keys()])];
    this.kit = { items: next.items, given };
    await this.saveKit();
  }

  // ---- istatistik ----
  /** Herkesin toplamı ve bu haftaki payı: [{ name, all: [sn, ölüm, blok, canlı, yürüyüş], week }] */
  async ranking() {
    if (this.ranked && this.now() - this.ranked.at < 20000 && this.ranked.id === this.id) return this.ranked;
    const who = await allStats(path.join(this.mc.now.dir, 'world')), days = withDay(this.days, who, this.now()), week = sinceWeek(days, who, this.now());
    if (days !== this.days) { this.days = days; this.save(); }
    const l = (await knownPlayers(this.mc.now.dir)).filter((p) => who[p.id]).map((p) => ({ name: p.name, all: who[p.id], week: week.who[p.id] ?? who[p.id].map(() => 0) }));
    this.ranked = { id: this.id, at: this.now(), since: week.since, list: l };
    return this.ranked;
  }

  // ---- dünyayı küçültme ----
  shrinkFile(id) { return path.join(this.root, `${id}-kucult.json`); }
  /** Dokunulmayacak noktalar: doğma yeri, işaretler, oyuncuların son yerleri ve yatakları. */
  async keepPoints(world, id) {
    const out = [], D = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 };
    const s = await spawn(world);
    out.push({ d: 0, x: s[0], z: s[2] });
    out.push(...cleanMarks(await fs.readFile(path.join(world, 'nearlan-harita.json'), 'utf8').then(JSON.parse).catch(() => [])));
    await this.map?.openSecrets?.(id);
    out.push(...(this.map?.secret?.(id) ?? []));
    for (const p of await allPlayers(world)) {
      const { root } = await readPlayer(world, p), f = facts(root), b = bed(root);
      if (f.pos && f.dim in D) out.push({ d: D[f.dim], x: f.pos[0], z: f.pos[2] });
      if (b) out.push(b);
    }
    for (const p of this.con.people.values()) if (p.pos) out.push({ d: p.d, x: p.pos[0], z: p.pos[2] });
    return out.filter((p) => p.d < 3);
  }
  /** Önceden hazırlanan alan boş göründüğü için ayrıca korunur. */
  async readyArea(world, id) {
    const { pre } = await this.readFile(id), s = await spawn(world);
    if (!pre?.on && !pre?.finished) return () => false;
    return (r) => r.d === 0 && r.x * SIDE < s[0] + pre.r && (r.x + 1) * SIDE > s[0] - pre.r && r.z * SIDE < s[2] + pre.r && (r.z + 1) * SIDE > s[2] - pre.r;
  }
  lookShrink() {
    if (this.shrink?.busy) return;
    const S = this.shrink = { busy: true, pct: 0, plan: null, error: null }, { id } = this, world = path.join(this.mc.now.dir, 'world');
    (async () => {
      await this.mc.save().catch(() => {});
      S.plan = await planShrink({ world, keep: await this.keepPoints(world, id), skip: await this.readyArea(world, id), scan: this.scan, on: (a, b) => { S.pct = Math.floor((100 * a) / b); return this.shrink === S && this.running; } });
    })().catch((e) => { S.error = 'KUCULTME_OLMADI'; this.note(`kucultme: ${e.message}`); }).finally(() => { S.busy = false; this.changed(); });
  }
  /** Onay: önce dünya yedeklenir, sonra silinecekler bir sonraki açılışa yazılır. */
  async approveShrink() {
    const plan = this.shrink?.plan;
    if (!plan?.list.length) throw new Error('Geçersiz istek.');
    while (this.backing) await new Promise((r) => setTimeout(r, 300));
    await this.backup('elle');
    await fs.mkdir(this.root, { recursive: true });
    await writeAtomic(this.shrinkFile(this.id), JSON.stringify({ at: this.now(), list: plan.list }));
    return { n: plan.list.length };
  }
  /** Sunucu başlamadan önce çağrılır. Dosya, sunucu açılınca silinir; açılamazsa bir sonrakinde yeniden denenir. */
  async trim(world, id, step) {
    const safely = (job, what) => job.catch((e) => { this.note(`${what}: ${e.message}`); return null; });
    const renewed = await safely(this.renewNow(world, id), 'yenileme'), shrunk = await safely(this.shrinkNow(world, id, step), 'kucultme');
    return renewed || shrunk ? { renewed, shrunk } : null;
  }
  async shrinkNow(world, id, step) {
    const j = await fs.readFile(this.shrinkFile(id), 'utf8').then(JSON.parse).catch(() => null);
    if (!Array.isArray(j?.list) || this.now() - j.at > DAY) { if (j) await fs.rm(this.shrinkFile(id), { force: true }); return null; }
    step(0);
    const list = j.list.filter((x) => Array.isArray(x) && x.length === 3 && x.every(Number.isInteger)), safe = await this.readyArea(world, id);
    return applyShrink({ world, list: list.filter(([d, x, z]) => !safe({ d, x, z })), keep: await this.keepPoints(world, id), scan: this.scan, on: (a, b) => { step(Math.floor((100 * a) / b)); } });
  }

  // ---- Nether'ı ve End'i yenileme ----
  renewFile(id) { return path.join(this.root, `${id}-yenile.json`); }
  /** Onaylanan boyutlar; bir günden eski onay geçersizdir. */
  async toRenew(id) {
    const j = await fs.readFile(this.renewFile(id), 'utf8').then(JSON.parse).catch(() => null), ok = Array.isArray(j?.places) && this.now() - j.at < DAY;
    if (j && !ok) await fs.rm(this.renewFile(id), { force: true });
    return ok ? Object.keys(RENEW).filter((p) => j.places.includes(p)) : [];
  }
  /** Onay: önce dünya yedeklenir, boyut bir sonraki açılışta sunucu başlamadan silinir. */
  async approveRenew(place) {
    if (!Object.hasOwn(RENEW, place)) throw new Error('Geçersiz istek.');
    const { id } = this;
    while (this.backing) await new Promise((r) => setTimeout(r, 300));
    await this.backup('elle');
    await fs.mkdir(this.root, { recursive: true });
    await writeAtomic(this.renewFile(id), JSON.stringify({ at: this.now(), places: [...new Set([...await this.toRenew(id), place])] }));
  }
  async renewNow(world, id) {
    const list = await this.toRenew(id);
    for (const p of list) await renew(world, p);
    return list.length ? list : null;
  }
  /** Boyutların boyu; ekran sık sorduğu için yarım dakika saklanır. */
  async placeSizes() {
    if (!this.places || this.now() - this.places.at > 30000) { const world = path.join(this.mc.now.dir, 'world'); this.places = { at: this.now(), nether: await sizeOfPlace(world, 'nether'), end: await sizeOfPlace(world, 'end') }; }
    return { nether: this.places.nether, end: this.places.end };
  }

  // ---- Tab listesi, sunucu listesindeki yazı ve resim ----
  /** value: 'olum', 'can' ya da 'kapali'. Skor dünyada kalır, sunucu yeniden açılınca da görünür. */
  async tabList(value) {
    if (value !== 'kapali' && !Object.hasOwn(TAB, value)) throw new Error('Geçersiz istek.');
    const was = this.mc.now.own?.tab;
    if (value === (was ?? 'kapali')) return;
    if (was) this.line(`scoreboard objectives remove ${TAB[was]}`);
    if (value !== 'kapali') {
      const o = TAB[value];
      this.line(`scoreboard objectives add ${o} ${value === 'olum' ? 'deathCount' : 'health'}`);
      if (value === 'olum') { // önceki ölümler de sayılsın
        await this.mc.save().catch(() => {});
        const who = await allStats(path.join(this.mc.now.dir, 'world'));
        for (const p of (await knownPlayers(this.mc.now.dir)).slice(0, 30)) if (who[p.id]?.[1] > 0) this.line(`scoreboard players set ${p.name} ${o} ${who[p.id][1]}`);
      } else if (atLeast(this.version, '1.13')) this.line(`scoreboard objectives modify ${o} rendertype hearts`);
      this.line(`scoreboard objectives setdisplay list ${o}`);
    }
    await this.mc.setOwn({ tab: value });
  }
  /** Sunucu listesindeki görünüş; yalnız sunucuyu açan görür ve değiştirir. */
  sign() {
    const { own, icon, ownRun, m } = this.mc.now;
    return own && { ad: own.ad, renk: own.renk, asil: `Nearlan: ${m.name}`, resim: icon ? icon.toString('base64') : null, wait: own.ad !== ownRun.ad || (own.ad !== '' && own.renk !== ownRun.renk) || !(icon === ownRun.icon || (icon && ownRun.icon && icon.equals(ownRun.icon))) };
  }

  // ---- yedek ----
  async backup(why = 'elle') {
    const dir = this.worlds.entry(this.id)?.dir;
    if (!dir) throw new Error('YEDEK_ERKEN');
    if (this.backing) return;
    this.backing = true;
    this.changed();
    try { const s = await this.mc.copyWorld((from) => this.time.live(dir, this.mc.now.m.name, from, why)); this.nextBackup = this.now() + this.backupMs; return s; } finally { this.backing = false; this.changed(); }
  }

  // ---- bakma ----
  // ---- boss listesi ----
  /** Sunucudaki modlarda boss yoksa sekme hiç görünmez. */
  async findBosses() {
    const id = this.id, dir = this.mc.now && path.join(this.mc.now.dir, 'mods');
    if (!this.bosses || !dir) return;
    const l = await this.bosses.list(dir), names = l.length ? await this.titles(dir) : new Map();
    if (this.id !== id || !this.live) return;
    this.bossMods = l.map(({ file, ids }) => ({ file, title: names.get(file) ?? file.replace(/\.jar$/i, ''), ids }));
    if (l.length) this.changed();
  }
  async bossView() {
    const kills = await allKills(path.join(this.mc.now.dir, 'world')), names = new Map((await knownPlayers(this.mc.now.dir)).map((p) => [p.id, p.name]));
    return this.bossMods.map(({ file, title, ids }) => ({ file, title, list: ids.map((id) => ({ id, by: Object.entries(kills).flatMap(([u, k]) => (k[id] > 0 && names.has(u) ? [[names.get(u), Math.floor(k[id])]] : [])).sort((a, b) => b[1] - a[1]).slice(0, 10) })) }));
  }
  me(who) { const R = this.getAgent()?.room, look = R && this.map.match(R); return look ? [...this.con.people.keys()].find((n) => look(n).id === who.id) ?? null : null; }
  /** Panelin bir sekmesi. who: { id, name, owner } */
  async look({ tab, name } = {}, who) {
    if (!this.running) throw new Error('PANEL_KAPALI');
    const first = !this.watched;
    this.openAt = this.now();
    if (first) { this.extraAt = 0; this.tick().catch(() => {}); }
    const R = this.getAgent()?.room, match = R ? this.map.match(R) : () => ({ id: null, hidden: false }), { m, gb, flow, chunks, count } = this.mc.now, last = this.speeds.at(-1) ?? null, w = this.time?.of(this.worlds.entry(this.id)?.dir ?? '');
    const people = [...this.con.people.values()].map((p) => { const { id, hidden } = match(p.name); return { name: p.name, u: id, hidden, mode: p.mode, op: this.con.ops.includes(p.name), pos: hidden ? null : p.pos, d: hidden ? null : p.d, ...(this.stats.get(p.name) ?? { hp: null, food: null, xp: null }) }; });
    const base = { owner: who.owner === true, world: m.name, mc: m.mc, type: m.type, up: this.now() - this.since, me: this.me(who), people, alert: this.alert, hung: this.hung && this.now() - this.hung.at, flow, stuck: this.stuck, calm: this.calm && this.now() - this.calm.at, sweep: this.sweep && Math.max(0, this.sweep.at - this.now()), blind: this.con.blind, backing: this.backing, bosses: this.bossMods.length > 0, sim: chunks?.sim ?? null, viewing: chunks?.view ?? null, mods: count ?? 0 };
    const snaps = [...(w?.snaps ?? [])].reverse();
    if (tab === 'genel') return { ...base, speed: last, speeds: this.speeds.map((s) => [this.now() - s.at, s.tps, s.ms]), noSpeed: this.noSpeed, gb, ...this.extra, level: this.con.level, rules: this.con.rules, mode: this.mc.now.gamemode ?? null, hardcore: this.mc.now.hardcore === true, online: m.online, backup: snaps[0]?.at ?? null, next: w?.on ? this.nextBackup : null, events: this.events.slice(-30).reverse(), deaths: this.deaths.filter((d) => !d.given && this.now() - d.at < 3600000).map((d) => ({ at: d.at, name: d.name, n: d.items.length })) };
    if (tab === 'oyuncular') return { ...base, ranks: name ? null : await this.ranking().then(({ since, list }) => ({ since, list })).catch(() => null), known: (await knownPlayers(this.mc.now.dir)).filter((p) => !this.con.people.has(p.name)).map(({ name: n, at }) => ({ name: n, at })), one: name ? await this.person(String(name), match).catch((e) => ({ name: String(name), error: e.message })) : null, trash: who.owner ? (await this.trash.list(this.id)).map(({ at, name: n, parts }) => ({ at, name: n, parts })) : [] };
    if (tab === 'performans') return { ...base, speed: last, speeds: this.speeds.map((s) => [this.now() - s.at, s.tps, s.ms]), noSpeed: this.noSpeed, lag: this.lagView(who), care: { ...this.care, can: this.canSweep, ready: this.con.rules.dogma !== undefined } };
    if (tab === 'ayarlar') return { ...base, level: this.con.level, rules: this.con.rules, mode: this.mc.now.gamemode ?? null, hardcore: this.mc.now.hardcore === true, gb, ...this.pvp(), tab: this.mc.now.own?.tab ?? 'kapali', ...(who.owner ? { places: await this.placeSizes(), sign: this.sign(), kit: this.kit.items, pre: atLeast(this.version, '1.13.1') ? this.pregen.view() : null, shrink: this.shrink && { busy: this.shrink.busy, pct: this.shrink.pct, error: this.shrink.error, plan: this.shrink.plan }, snapOk: Boolean(this.worlds.entry(this.id)?.dir) } : {}) };
    if (tab === 'yedekler') return { ...base, on: w?.on ?? false, backups: snaps.slice(0, 40).map(({ at, why, size, ok }) => ({ at, why, size, ok: ok ?? null })), next: w?.on ? this.nextBackup : null, early: !this.worlds.entry(this.id)?.dir };
    if (tab === 'erisim') return { ...base, members: (R?.members ?? []).map((x) => ({ id: x.id, name: x.name, on: x.id === this.getAgent()?.self?.id ? null : this.access.has(x.peer), can: Boolean(x.peer) })), log: [...this.log].reverse().slice(0, 60) };
    if (tab === 'bosslar') return { ...base, bossMods: await this.bossView() };
    if (tab === 'oyunlar') return { ...base, games: this.games.view(), crate: who.owner ? this.crate.view() : null };
    if (tab === 'gunluk') return { ...base, lines: this.servers.log.slice(-300) };
    return base;
  }
  /** Eski sürümlerde birbirine vurma, kural değil ayardır; değişince sunucunun yeniden açılmasını bekler. */
  pvp() { const { hasPvp, own, ownRun } = this.mc.now; return hasPvp ? { rules: { ...this.con.rules, pvp: own.pvp }, pvpWait: own.pvp !== ownRun.pvp } : {}; }
  /** Kalabalık yerler kişilerin evini belli edebilir; yalnız sunucuyu açan görür. */
  lagView(who) { const v = this.lag?.view() ?? null; return v?.report?.spots && !who.owner ? { ...v, report: { ...v.report, spots: [] } } : v; }
  async person(name, match) {
    if (!NAME.test(name)) throw new Error('OYUNCU_YOK');
    const deaths = this.deaths.filter((d) => d.name === name).map((d) => ({ at: d.at, seen: d.seen, text: d.text, given: d.given, items: d.items.map(({ raw, ...x }) => ({ ...x, cut: raw === null })) })).reverse();
    if (this.con.people.has(name)) {
      if (this.con.blind) return { name, live: true, bags: null, deaths };
      const bags = await this.bagsOf(name);
      return { name, live: true, bags: { ustunde: bags.ustunde.map(showItem), ender: bags.ender.map(showItem) }, deaths, u: match(name).id, hidden: match(name).hidden };
    }
    const p = (await knownPlayers(this.mc.now.dir)).find((x) => x.name === name);
    if (!p) throw new Error('OYUNCU_YOK');
    const { root } = await readPlayer(path.join(this.mc.now.dir, 'world'), p.id), bags = readBags(root), hidden = match(name).hidden, f = facts(root);
    return { name, live: false, at: p.at, bags: { ustunde: bags.ustunde.map(showItem), ender: bags.ender.map(showItem) }, deaths, u: match(name).id, hidden, ...f, pos: hidden ? null : f.pos, d: hidden ? null : { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 }[f.dim] ?? 3 };
  }
  async bagsOf(name) { return bagsFromText({ inv: await this.one(name, 'Inventory'), ender: await this.one(name, 'EnderItems'), worn: this.equip ? await this.one(name, 'equipment') : null }); }

  // ---- yapma ----
  /** Panelin düğmeleri. Hangi işi kimin yapabileceği burada denetlenir. */
  async do(o, who) {
    if (!this.running) throw new Error('PANEL_KAPALI');
    const is = String(o?.is ?? '');
    if (OWNER_ONLY.has(is) && !who.owner) throw new Error('PANEL_SAHIP');
    if (is === 'esya' && this.games.playing) throw new Error('OYUN_SURUYOR'); // oyun bitince kural eski hâline döner
    const run = {
      oyunAc: () => this.games.open(o, who), oyunBasla: () => this.games.hurry(), oyunBitir: () => this.games.stop(), sandik: () => this.crate.drop(), sandikOto: () => { this.crate.set(o.value); this.save(); },
      git: () => this.travel(who, o.name, false), getir: () => this.travel(who, o.name, true), herkes: () => this.gather(who), yerdekiler: () => this.line('kill @e[type=item]'),
      geriVer: () => this.giveBack(o), sil: () => this.take(o), al: () => this.take(o, who), veriSil: () => this.wipe(o), veriGeri: () => this.unwipe(o), kurtar: () => this.rescue(o), takilanGizle: () => { this.quick.delete(this.stuck?.name); this.stuck = null; }, onlem: () => this.care_(o),
      komut: () => { if (!this.mc.command(o.value)) throw new Error('KOMUT_GITMEDI'); }, erisim: () => this.grant(o), ayar: () => this.setPref({ flow: o.value, ...(o.own ? { own: o.own } : {}) }), yedek: () => this.backup(), ...(this.mc.now.hasPvp ? { pvp: () => { if (typeof o.value !== 'boolean') throw new Error('Geçersiz istek.'); return this.mc.setOwn({ pvp: o.value }); } } : {}),
      yenile: () => this.approveRenew(o.value), tab: () => this.tabList(o.value), vitrin: () => this.mc.setOwn({ ...('value' in o ? { ad: String(o.value ?? '') } : {}), ...('renk' in o ? { renk: o.renk } : {}) }), simge: () => this.mc.setIcon(o.value ?? null),
      olc: () => { this.lag.start(this); }, modKapat: () => this.lag.off(o.value), paket: () => this.setKit(o.items), hazirla: () => this.pregen.set(o.value), kucultBak: () => this.lookShrink(), kucult: () => this.approveShrink(), kucultVazgec: () => { this.shrink = null; }, kaydet: () => { this.mc.save().catch(() => {}); },
    };
    const extra = Object.hasOwn(run, is) ? await run[is]() : void (is === 'at' && this.kicked.set(o.name, this.now()), this.con.press(o));
    if (!['kaydet', 'takilanGizle', 'olc', 'kucultBak', 'kucultVazgec'].includes(is)) this.record(who, is, { ...(NAME.test(o.name ?? '') ? { name: o.name } : {}), ...(['string', 'boolean'].includes(typeof o.value) ? { value: String(o.value).slice(0, 200) } : {}), ...(extra && typeof extra === 'object' ? extra : {}) });
    return true;
  }
  line(l) { if (!this.servers.sendCommand(l)) throw new Error('PANEL_KAPALI'); }
  online(name) { if (!NAME.test(name ?? '') || !this.con.people.has(name)) throw new Error('OYUNCU_YOK'); return name; }
  mine(who) { const n = this.me(who); if (!n) throw new Error('OYUNDA_DEGILSIN'); return n; }
  travel(who, name, here) { const a = this.online(name), b = this.mine(who); if (a === b) throw new Error('Geçersiz istek.'); this.mc.command(here ? `tp ${a} ${b}` : `tp ${b} ${a}`); }
  gather(who) { const b = this.mine(who); for (const n of this.con.people.keys()) if (n !== b) this.mc.command(`tp ${n} ${b}`); }
  /** Ölmeden önceki eşyalar. Tam okunamayan eşya verilmez, kaç tane olduğu söylenir. */
  giveBack({ name, at }) {
    this.online(name);
    const d = this.deaths.find((x) => x.name === name && x.at === at);
    if (!d) throw new Error('OLUM_YOK');
    if (d.given) throw new Error('OLUM_VERILDI');
    let n = 0, lost = 0;
    for (const it of d.items) { try { this.line(giveLine(name, unpackItem(it))); n++; } catch (e) { if (e.message !== 'NBT_YAZILAMAZ') throw e; lost++; } }
    if (!n) throw new Error('NBT_YAZILAMAZ');
    d.given = this.now();
    this.save();
    return { n, lost };
  }
  /** Eşyayı siler; to verilirse önce ona aynısı verilir. Listeye bakıldığından beri yeri değiştiyse dokunulmaz. */
  async take({ name, where, slot, item }, to = null) {
    if (!PLACES.includes(where) || !Number.isInteger(slot)) throw new Error('Geçersiz istek.');
    const place = slotName(where, slot);
    this.online(name);
    if (!place) throw new Error('ESYA_YERI');
    const it = (await this.bagsOf(name))[where].find((x) => x.slot === slot);
    if (!sameItem(it, item)) throw new Error('ESYA_DEGISTI');
    if (to) { const me = this.mine(to); if (me === name) throw new Error('Geçersiz istek.'); this.line(`give ${me} ${itemArg(it)} ${it.n}`); }
    this.line(clearLine(name, place, this.version));
    return { item: it.id, n: it.n };
  }
  /** Oyuncu oyundaysa önce çıkarılır; dosyası yazılana kadar beklenir. */
  async away(name, job) {
    if (!NAME.test(name ?? '')) throw new Error('OYUNCU_YOK');
    if (this.con.people.has(name)) {
      this.kicked.set(name, this.now());
      this.line(`kick ${name} Nearlan: 10 s`);
      for (let i = 0; this.con.people.has(name); i++) { if (i > 50) throw new Error('OYUNCU_CIKMADI'); await new Promise((r) => setTimeout(r, 200)); }
      await new Promise((r) => setTimeout(r, 1500));
      if (this.con.people.has(name)) throw new Error('OYUNCU_CIKMADI'); // hemen geri girdi
    }
    const p = (await knownPlayers(this.mc.now.dir)).find((x) => x.name === name);
    if (!p) throw new Error('OYUNCU_YOK');
    return job(p, path.join(this.mc.now.dir, 'world'));
  }
  async wipe({ name, parts }) { const l = PARTS.filter((p) => Array.isArray(parts) && parts.includes(p)); if (!l.length) throw new Error('Geçersiz istek.'); await this.away(name, (p, world) => this.trash.wipe(this.id, world, p, l)); this.bags.delete(name); return { parts: l }; }
  async unwipe({ at }) { const x = (await this.trash.list(this.id)).find((y) => y.at === at); if (!x) throw new Error('YEDEK_YOK'); await this.away(x.name, (_, world) => this.trash.restore(this.id, world, at)); return { name: x.name }; }
  async grant({ id, value }) {
    const m = this.getAgent()?.room?.members.find((x) => x.id === id);
    if (!m?.peer || typeof value !== 'boolean') throw new Error('Geçersiz istek.');
    if (value) this.access.set(m.peer, m.name); else this.access.delete(m.peer);
    await fs.mkdir(this.root, { recursive: true });
    await writeAtomic(this.accessFile, JSON.stringify([...this.access].map(([peer, name]) => ({ peer, name }))));
    return { name: m.name };
  }

  // ---- odadaki kişiyle ----
  /** Başka bilgisayardan gelen istek. İzin her seferinde yeniden bakılır. */
  async serve(peer, req) {
    const m = this.getAgent()?.room?.members.find((x) => x.peer === peer);
    if (!m) throw new Error('YOK');
    const can = this.running && this.access.has(peer);
    let out;
    if (req.t === 'panelIzin') out = { ok: can, world: can ? this.mc.now.m.name : null };
    else {
      if (!can) throw new Error('PANEL_YOK');
      const who = { id: m.id, name: m.name, owner: false };
      try { out = req.t === 'panelYap' ? { ok: await this.do(req.o, who) } : req.t === 'panelBak' ? await this.look({ tab: req.tab, name: req.name }, who) : null; } catch (e) { out = { hata: /^[A-Z_]{3,40}$/.test(e.message) ? e.message : 'ISTEK_GECERSIZ' }; }
      if (!out) throw new Error('YOK');
    }
    const file = path.join(this.root, `.yanit-${++this.answers}.json`), b = Buffer.from(JSON.stringify(out));
    await fs.mkdir(this.root, { recursive: true });
    await fs.writeFile(file, b);
    return { file, size: b.length, done: () => fs.rm(file, { force: true }).catch(() => {}) };
  }
  host() { return this.mc.active ? null : this.map.host(); }
  async askHost(req) {
    const h = this.host();
    if (!h) throw new Error('PANEL_KAPALI');
    const dest = path.join(this.root, `.gelen-${++this.answers}.json`);
    await fs.mkdir(this.root, { recursive: true });
    let r;
    try { await this.fetchFrom(h.peer, req, { dest, maxSize: 4 * 1024 * 1024 }); r = cleanAnswer(JSON.parse(await fs.readFile(dest, 'utf8'))); } finally { await fs.rm(dest, { force: true }).catch(() => {}); }
    if (r?.hata) throw new Error(String(r.hata));
    if (!r || typeof r !== 'object') throw new Error('PANEL_KAPALI');
    return r;
  }
  /** Sunucuyu açan kişi bize izin verdi mi? Arada bir sorulur; eski sürüm bilmiyorsa bir daha sorulmaz. */
  async reach() {
    const h = this.host(), key = h && `${h.id}|${this.map.room?.mcs?.oturum ?? ''}`;
    if (!h) { if (this.far) { this.far = null; this.changed(); } this.oldHost = null; return; }
    if (this.oldHost === key || this.reaching || this.now() - (this.reachAt ?? 0) < Math.min(10000, this.speedMs)) return;
    this.reachAt = this.now();
    this.reaching = true;
    try { const r = await this.askHost({ t: 'panelIzin' }), far = r.ok === true ? { world: String(r.world ?? '') } : null; if (JSON.stringify(far) !== JSON.stringify(this.far)) { this.far = far; this.changed(); } } catch (e) { if (e.message === 'YOK') this.oldHost = key; } finally { this.reaching = false; }
  }
  /** Arayüzün isteği: sunucu buradaysa burada, değilse sunucuyu açan kişiden. */
  self() { const a = this.getAgent(), id = a?.self?.id ?? null; return { id, name: a?.room?.members.find((m) => m.id === id)?.name ?? '', owner: true }; }
  async see(o) { if (this.running) return this.look(o ?? {}, this.self()); return { ...(await this.askHost({ t: 'panelBak', tab: String(o?.tab ?? ''), name: o?.name ? String(o.name) : undefined })), owner: false }; }
  async press(o) { if (this.running) return this.do(o, this.self()); await this.askHost({ t: 'panelYap', o }); return true; }
  view() { return this.running ? { own: true, world: this.mc.now.m.name, alert: this.alert, stuck: this.stuck, hung: this.hung?.at ?? null, tps: this.speeds.at(-1)?.tps ?? null } : this.far ? { own: false, world: this.far.world, alert: null, stuck: null, hung: null, tps: null } : null; }
}

/** Sürecin kullandığı bellek (bayt); Windows'un kendi aracından. */
function memoryOf(pid) {
  return new Promise((res) => execFile(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tasklist.exe'), ['/fi', `PID eq ${Number(pid)}`, '/fo', 'csv', '/nh'], { windowsHide: true, timeout: 5000 }, (e, out) => {
    const m = /"([\d.,\s  ]+) ?[A-Za-z]*"\s*$/.exec(String(out).trim()), n = m && Number(m[1].replace(/\D/g, ''));
    res(!e && n ? n * 1024 : null);
  }));
}
