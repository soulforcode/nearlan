// Sunucudaki mini oyunlar. Oyunda mod gerekmez; her şey sunucunun kendi komutlarıyla yapılır.
// Av, Salgın ve Saklambaç dünyanın kendisinde oynanır. Ötekilerin kuralları arena-games.js'te, geçici alanları game-arena.js'tedir.
// Başlamadan önce herkesin yeri ve değişecek kurallar dünyanın içindeki dosyaya yazılır: sunucu yarıda kapansa da sonraki açılışta her şey eski hâline döner.
import fs from 'node:fs/promises';
import path from 'node:path';
import { RULES, WAVE_TAG, daralanKit } from './arena-games.js';
import { GameArena, PLANS, cleanArena, ring } from './game-arena.js';
import { GameStash } from './game-stash.js';
import { json } from './mc-guide.js';
import { bagsFromText } from './mc-items.js';
import { writeAtomic } from './mods.js';
import { arrow } from './route.js';
import { atLeast } from './world-info.js';

/** Oyun türü → en az kaç kişi */
export const GAMES = { av: 2, salgin: 3, saklambac: 2, bomba: 3, sumo: 2, tepe: 2, dalga: 1, daralan: 2 };
/** Oyunun sayısı: süre (dakika; bombada saniye), sumoda kaç alan kazanır, zombide kaç dalga. */
export const COUNTS = { av: [5, 10, 20], salgin: [5, 10, 20], saklambac: [5, 10, 20], bomba: [20, 30, 45], sumo: [1, 2, 3], tepe: [2, 3, 5], dalga: [5, 10, 15], daralan: [5, 10, 15] };
const WIDE_GAMES = ['av', 'salgin', 'saklambac', 'daralan'], FIGHTS = ['sumo', 'tepe', 'daralan'];
/** Yalnız bu oyunların verdiği etkiler; eve dönerken kaldırılır. */
const FX = ['resistance', 'saturation', 'speed', 'glowing', 'slowness'], MODES = ['survival', 'creative', 'adventure', 'spectator'], WATCHERS = ['elendi', 'sirada', 'izliyor'];
export const SIZES = { kucuk: 150, orta: 300, buyuk: 600 };
const BAR = 'nearlan:oyun', OVER = 'minecraft:overworld', NAME = /^\w{1,16}$/, DIM = /^[a-z0-9_.-]{1,64}:[a-z0-9_./-]{1,128}$/;
const WIDE = 59999968; // Minecraft'ın dokunulmamış dünya sınırı
const REACH = 2.5, CLOSE = 10, NEAR = 18;
const NUM = '(-?\\d[\\d.]*(?:E-?\\d+)?)', POS = new RegExp(`^\\[${NUM}d?, ?${NUM}d?, ?${NUM}d?\\]$`), ROT = new RegExp(`^\\[${NUM}f, ?${NUM}f\\]$`);
/** Oyunların ve erzak sandığının verdiği komutların yanıtları; günlüğü doldurmasın. Kural yanıtları burada yok: onları konsol okuyup gizler. */
export const SAID = /^(?:Created custom bossbar |Removed custom bossbar |Custom bossbar |No bossbar exists |A bossbar already exists |Nothing changed\. |Set the (?:center of the )?world border |Set the world border |(?:Applied|Removed) effect |Target doesn't have the requested effect|Unable to apply this effect|Teleported |Played sound |The sound is too far away|Changed title display times |Showing new |(?:Marked|Unmarked) (?:chunk|\d+ chunks) |No chunks were |Summoned new |Spread \d|Could not (?:spread|set the block)|Changed the block at |Killed |Successfully filled |No blocks were filled|That position is |Set \w+'s game mode |Dropped |Replaced a slot |Removed (?:\d+ item|tag )|Added tag |No items were found on |Displaying particle |The particle was not |Unable to summon |No (?:entity|player) was found|Test (?:passed|failed)|.{1,40} has the following block data: )/i;
const READY = new Set(['hazır', 'hazırım', 'hazir', 'hazirim', 'ready', 'rdy']);
const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

const whole = (l, n) => Array.isArray(l) && l.length === n && l.every((v) => Number.isInteger(v) && Math.abs(v) < 3e7);
/** Dosyadan gelen yerler; komuta girecekleri için tek tek denetlenir. */
export function cleanHomes(o) {
  const ok = (l, n, max) => Array.isArray(l) && l.length === n && l.every((v) => Number.isFinite(v) && Math.abs(v) <= max);
  // mode: oyundan önceki oyun modu, bag ve n: eşyaların durduğu fıçılar ve içindeki yığın sayısı
  return Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 50).filter(([n, h]) => NAME.test(n) && DIM.test(h?.dim ?? '') && ok(h.pos, 3, 3e7) && ok(h.rot, 2, 1e6)).map(([n, { dim, pos, rot, mode, bag, n: count, done }]) => [n, { dim, pos, rot, ...(done === true ? { done } : {}), ...([0, 1, 2, 3].includes(mode) ? { mode } : {}), ...(whole(bag, 3) && Number.isInteger(count) && count >= 0 && count <= 41 ? { bag, n: count } : {}) }]);
}

export class McGames {
  constructor({ panel, words, stepMs = 1000, nearMs = 400, minute = 60000, waitMs = 180000, headMs = 30000, hideMs = 60000, hintMs = 30000, lastMs = 60000, endMs = 6000, homeMs = 3000, freshMs = 600000, loadMs = 1000, random = Math.random }) {
    Object.assign(this, { panel, words, stepMs, nearMs, minute, waitMs, headMs, hideMs, hintMs, lastMs, endMs, homeMs, freshMs, loadMs, random });
    this.arena = new GameArena(this);
    this.stash = new GameStash(this);
    this.reset();
  }
  reset() { clearTimeout(this.timer); Object.assign(this, { G: null, back: new Map(), held: null, last: null, near: false, tidying: false }); }
  get con() { return this.panel.con; }
  /** Daha eski sürümler oyuncunun boyutunu yazıyla söylemez. */
  get can() { return atLeast(this.panel.version, '1.16') && !this.con.blind; }
  /** Bu sürümde oynanamayanlar: eşyaların saklanması 1.17'nin komutunu ister. */
  get off() { return atLeast(this.panel.version, '1.17') ? [] : ['daralan']; }
  /** Oyuncular birbirine vurabiliyor mu? Eski sürümlerde ayardır, yenide kural. */
  get fights() { const { hasPvp, ownRun } = this.panel.mc.now; return hasPvp ? ownRun?.pvp !== false : this.con.rules.pvp !== false; }
  /** Oyun gerçekten sürüyor mu? Hazır olma beklenirken hiçbir kural değişmemiştir. */
  get playing() { return Boolean(this.G && this.G.phase !== 'bekle'); }
  send(...lines) {
    this.quietUntil = Date.now() + 3000;
    this.con.until = Math.max(this.con.until, this.quietUntil);
    for (const l of lines) this.panel.servers.sendCommand(l);
  }
  /** Dakika ölçüsüyle kaç saniye; denemelerde dakika kısadır. */
  sec(n) { return (n * this.minute) / 60; }
  clock(ms) { return clock(ms); }
  /** "execute if …" sorusu; yanıt gelmezse hayır sayılır. */
  async test(what) { const l = await this.panel.ask(`execute ${what}`, (s) => (/^Test passed/.test(s) ? { on: true } : /^(?:Test failed|That position is )/.test(s) ? { on: false } : undefined)); return l?.[0].on === true; }
  /** Önceden gönderilen komutların yanıtları gelene kadar bekler; onların yanıtı sıradaki sorununki sanılmasın. */
  flush() { return this.test('if entity @a[tag=nearlan_yok]'); }
  /** Sandığın ya da fıçının içindeki yığınlar; okunamadıysa null. */
  async contents(at) {
    const l = await this.panel.ask(`data get block ${at} Items`, (s) => { const m = /^-?\d+, -?\d+, -?\d+ has the following block data: (.*)$/.exec(s); return m ? { v: m[1] } : s === 'Found no elements matching Items' ? { v: '[]' } : /^(?:That position is |The target block is not )/.test(s) ? { v: null } : undefined; }), v = l?.[0].v ?? null;
    if (v === null) return null;
    const { ustunde } = bagsFromText({ inv: v });
    return !ustunde.length && v.replace(/\s/g, '') !== '[]' ? null : ustunde;
  }
  of(...roles) { return [...this.G.men].filter(([, m]) => roles.includes(m.role)).map(([n]) => n); }

  // ---- geri alma dosyası ----
  file() { return path.join(this.panel.mc.now.dir, 'world', 'nearlan-oyun.json'); }
  keep() {
    const f = this.file(), text = this.back.size || this.held ? JSON.stringify({ men: Object.fromEntries(this.back), ...this.held }) : null;
    this.writing = (this.writing ?? Promise.resolve()).catch(() => {}).then(() => (text ? writeAtomic(f, text) : fs.rm(f, { force: true })));
    return this.writing;
  }
  /** Sınır, kurallar ve üstteki çubuk eski hâline. rules: false ise kurallar şimdilik kalır. */
  undo(rules = true) {
    const { held } = this;
    if (!held) return;
    this.send(`bossbar remove ${BAR}`, ...(held.wall ? [`worldborder set ${WIDE}`, 'worldborder center 0 0', 'worldborder damage amount 0.2'] : []));
    held.wall = false;
    if (!rules) return;
    this.send(...(held.rule ? [`gamerule ${held.rule} false`] : []), ...(held.respawn ? [`gamerule ${held.respawn} false`] : []));
    if (held.rule) this.con.rules.esya = false;
    Object.assign(held, { rule: null, respawn: null });
    this.settle();
  }
  /** Geri alınacak bir şey kalmadıysa dosya da kalkar. */
  settle() { const { held: h } = this; if (h && !h.rule && !h.respawn && !h.wall && !h.arena && !h.free && !h.chests?.length) this.held = null; }
  /** Oyun modu ve etkiler oyundan önceki hâline; yüksekten gelen düşme hasarı almaz. */
  normal(name, { mode }) { if (mode !== undefined) this.send(...FX.map((x) => `effect clear ${name} minecraft:${x}`), `gamemode ${MODES[mode]} ${name}`, `effect give ${name} minecraft:resistance 6 4 true`, `effect give ${name} minecraft:slow_falling 6 0 true`); }
  /** Eşyası fıçıda duran kişi, eşyaları geri konana kadar izleyici kalır: arada topladığı bir şey silinmesin. */
  async goHome(name) {
    const h = this.back.get(name), go = `execute in ${h.dim} run tp ${name} ${h.pos.join(' ')} ${h.rot.join(' ')}`;
    if (!h.bag) { this.back.delete(name); this.normal(name, h); this.send(go); return; }
    if (h.giving) return;
    h.giving = true;
    if (h.late) {
      // Önceki açılıştan kalmış: oyuncu o arada başka şeyler toplamış olabilir, üstündekilere dokunulmaz.
      if (!h.done) { this.normal(name, h); this.send(go); h.done = true; }
      try { if (await this.stash.settle(name, h)) this.back.delete(name); else if (this.panel.running && this.con.people.has(name)) this.panel.tell(this.words.esyaBekliyor(name)); } finally { delete h.giving; }
      return;
    }
    this.send(`gamemode spectator ${name}`, go);
    try {
      if (!(await this.stash.give(name, h))) { if (this.panel.running && this.con.people.has(name)) this.panel.tell(this.words.esyaBekliyor(name)); return; }
      this.back.delete(name);
      this.normal(name, h);
      this.send(go);
    } finally { delete h.giving; }
  }
  /** Sunucu açılınca: yarıda kalan oyunun değiştirdikleri geri alınır, oyuncular girdikçe eski yerlerine döner. */
  async begin() {
    this.reset();
    const j = await fs.readFile(this.file(), 'utf8').then(JSON.parse).catch(() => null);
    if (!j) return;
    this.back = new Map(cleanHomes(j.men).map(([n, h]) => [n, h.bag ? { ...h, late: true } : h]));
    this.held = { rule: ['keep_inventory', 'keepInventory'].includes(j.rule) ? j.rule : null, respawn: ['immediate_respawn', 'doImmediateRespawn'].includes(j.respawn) ? j.respawn : null, wall: j.wall === true, arena: cleanArena(j.arena), free: whole(j.free, 4) ? j.free : null, chests: (Array.isArray(j.chests) ? j.chests : []).filter((c) => whole(c, 3)).slice(0, 60) };
    this.undo();
    await this.keep();
    if (this.held) this.tidy().catch((e) => this.panel.note(`oyun: ${e.message}`));
  }
  /** Geçici alan, oyunun sandıkları ve açık tutulan bölge kaldırılır. */
  async tidy() {
    this.tidying = true;
    try {
      const { held } = this;
      this.send(`kill @e[tag=${WAVE_TAG}]`);
      if (!(await this.arena.lower())) this.panel.note('oyun: alan silinemedi, sonraki açılışta silinecek');
      if (held.chests?.length) {
        const l = [];
        for (const [x, , z] of held.chests) l.push(await this.arena.hold([x, z, x, z]));
        for (const [i, [x, y, z]] of held.chests.entries()) { await this.arena.loaded(`fill ${x} ${y} ${z} ${x} ${y} ${z} minecraft:air replace minecraft:chest`); if (l[i]) this.send(`forceload remove ${x} ${z} ${x} ${z}`); }
        if (!this.panel.running || this.held !== held) return;
        held.chests = [];
      }
      if (held.free) { this.send(`forceload remove ${held.free.join(' ')}`); held.free = null; }
      this.settle();
      await this.keep();
    } finally { this.tidying = false; }
  }
  /** Sunucu kapanıyor. stopping: hâlâ komut alıyor; çöktüyse dosya durur ve sonraki açılışta geri alınır. */
  end(stopping) {
    clearTimeout(this.timer);
    const on = this.playing;
    this.G = null;
    if (!on || !stopping) return;
    this.undo();
    for (const [n, h] of [...this.back]) {
      if (!this.con.people.has(n)) continue;
      // Eşyalar şimdi geri konur; konduğu görülemeyeceği için fıçılar durur, oyuncu yeniden girince bakılır.
      if (h.bag && h.late) continue;
      if (h.bag) { h.done = true; this.send(...this.stash.lines(n, h.bag)); this.normal(n, h); this.send(`execute in ${h.dim} run tp ${n} ${h.pos.join(' ')} ${h.rot.join(' ')}`); } else this.goHome(n);
    }
    if (this.held?.arena) this.send(`kill @e[tag=${WAVE_TAG}]`, this.arena.wipe(this.held.arena));
    this.keep().catch((e) => this.panel.note(`oyun: ${e.message}`));
  }

  // ---- hazır olma ----
  async open({ value, name = null, rival = null, all = false, min, size = null }, who) {
    if (typeof value !== 'string' || !Object.hasOwn(GAMES, value) || !COUNTS[value].includes(min) || typeof all !== 'boolean') throw new Error('Geçersiz istek.');
    if (WIDE_GAMES.includes(value) ? typeof size !== 'string' || !Object.hasOwn(SIZES, size) : size !== null) throw new Error('Geçersiz istek.');
    if (this.G || this.tidying || [...this.back].some(([n, h]) => h.bag && this.con.people.has(n))) throw new Error('OYUN_SURUYOR');
    if (!this.can || this.off.includes(value)) throw new Error('OYUN_SURUM');
    for (const n of [name, rival]) if (n !== null) this.panel.online(n);
    if (rival !== null && (value !== 'sumo' || rival === name)) throw new Error('Geçersiz istek.');
    if (FIGHTS.includes(value) && !this.fights) throw new Error('OYUN_PVP');
    if (value === 'dalga' && this.con.level === 'peaceful') throw new Error('OYUN_BARIS');
    if (this.con.people.size < GAMES[value]) throw new Error('OYUN_AZ');
    const t = this.panel.now(), me = this.panel.me(who), G = this.G = { mode: value, min, size, pick: name, rival, all, phase: 'bekle', until: t + this.waitMs, ready: new Set(me ? [me] : []), men: new Map(), saved: false };
    this.panel.tell(this.words.davet(value));
    this.backup().catch((e) => this.panel.note(`oyun yedegi: ${e.message}`)).finally(() => { G.saved = true; });
    this.loop();
  }
  /** Oyundan önce dünyanın yedeği; az önce alındıysa yenisi alınmaz. Yeni dünyanın yedeği sunucu ilk kez kapanınca alınabilir. */
  async backup() {
    const { panel } = this, dir = panel.worlds.entry(panel.id)?.dir;
    if (!dir || panel.now() - (panel.time?.of(dir)?.snaps.at(-1)?.at ?? 0) < this.freshMs) return;
    while (panel.backing) await new Promise((r) => setTimeout(r, 300));
    await panel.backup('oyunda');
  }
  loop() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.step().catch((e) => this.panel.note(`oyun: ${e.message}`)).finally(() => { if (this.G) this.loop(); }), this.near ? this.nearMs : this.stepMs);
    this.timer.unref?.();
  }
  async step() {
    const { G, panel } = this;
    if (!G || !panel.running) return;
    if (G.phase === 'bekle') {
      const all = [...this.con.people.keys()];
      if (panel.now() > G.until) this.drop(this.words.vazgec());
      else if (all.length >= GAMES[G.mode] && G.saved && (G.now || all.every((n) => G.ready.has(n)))) await this.start(G);
    } else if (G.phase === 'topla') return; else if (G.phase === 'bitti') { if (panel.now() >= G.until) this.finish(this.words.dondu()); } else if (RULES[G.mode]) await this.act(G); else await this.play(G);
  }
  drop(text) { this.G = null; clearTimeout(this.timer); this.panel.tell(text); this.panel.changed(); }
  /** Kimse beklenmeden başlasın. */
  hurry() { if (this.G?.phase !== 'bekle') throw new Error('OYUN_YOK'); this.G.now = true; }
  stop() {
    if (!this.G) throw new Error('OYUN_YOK');
    if (this.G.phase === 'bekle') this.drop(this.words.iptal()); else this.finish(this.words.durdu());
  }
  /** Oyundaki sohbet: "hazırım" yazan hazır sayılır. */
  hear(line) {
    const { G } = this, m = G?.phase === 'bekle' && /^(?:\[Not Secure\] )?<?([^<>:»]{1,60}?)(?:>|:| »|») ?(.{1,30})$/.exec(line), p = m && this.con.who(m[1].trim());
    if (!p || G.ready.has(p.name) || !READY.has(m[2].toLocaleLowerCase('tr').replace(/[^\p{L}]/gu, ''))) return;
    G.ready.add(p.name);
    const all = [...this.con.people.keys()];
    this.panel.tell(this.words.hazir(p.name, all.filter((n) => G.ready.has(n)).length, all.length));
    this.panel.changed();
  }

  // ---- başlama ----
  async read(name, what, shape) {
    const l = await this.panel.ask(`execute as ${name} run data get entity @s ${what}`, (s) => { const m = /^(.{1,60}?) has the following entity data: (.*)$/.exec(s), v = m && this.con.who(m[1])?.name === name && shape.exec(m[2]); return v ? { v } : undefined; });
    return l?.[0].v ?? null;
  }
  async home(name) {
    const pos = await this.read(name, 'Pos', POS), rot = await this.read(name, 'Rotation', ROT), dim = await this.read(name, 'Dimension', /^"([a-z0-9_.-]+:[a-z0-9_./-]+)"$/), r2 = (v) => Math.round(Number(v) * 100) / 100;
    return cleanHomes(pos && rot && dim ? { [name]: { dim: dim[1], pos: pos.slice(1, 4).map(r2), rot: rot.slice(1, 3).map(r2) } } : {})[0]?.[1] ?? null;
  }
  /** Ölüm ekranında duranlar: canları sıfırdır ama sunucu onları oyunda sayar. */
  async fallen() {
    const l = [];
    for (const n of [...this.con.people.keys()]) { const m = await this.read(n, 'Health', /^(-?\d[\d.]*(?:E-?\d+)?)f$/); if (m && Number(m[1]) <= 0) l.push(n); }
    return l;
  }
  /** Ölen beklemeden dirilsin: ölüm ekranında kalanın eşyası, kural eski hâline dönünce kaybolabilirdi. Kural kapalıysa adı döner. */
  async respawnRule() {
    const name = this.con.names.esya === 'keep_inventory' ? 'immediate_respawn' : 'doImmediateRespawn', l = await this.panel.ask(`gamerule ${name}`, (s) => { const m = /^Game ?rule (?:minecraft:)?(\w+) is (?:currently|now) set to:? (\w+)$/i.exec(s); return m?.[1] === name ? { v: m[2] } : undefined; });
    return l?.[0].v === 'false' ? name : null;
  }
  async start(G) {
    const { panel, con, words } = this, dead = await this.fallen(), names = [...con.people.keys()].filter((n) => !dead.includes(n)), homes = new Map(), ms = G.mode === 'saklambac' ? this.hideMs : this.headMs;
    if (this.G !== G) return;
    if (dead.length && !(G.now && names.length >= GAMES[G.mode])) {
      if (String(G.dead) !== String(dead)) { G.dead = dead; panel.tell(words.olu(dead)); panel.changed(); }
      return;
    }
    G.dead = [];
    for (const n of names) homes.set(n, await this.home(n));
    if (this.G !== G) return;
    if ([...homes.values()].includes(null)) { this.drop(words.olmadi()); return; }
    const over = names.filter((n) => homes.get(n).dim === OVER), first = names.includes(G.pick) ? G.pick : names[Math.floor(this.random() * names.length)];
    if (!over.length) { this.drop(words.disarida()); return; }
    // Kendi sınırı olan dünyada sınıra dokunulmaz; alandan çıkan yine ortaya döner.
    const wide = await panel.ask('worldborder get', (s) => { const m = /^The world border is currently (\d+)/.exec(s); return m ? { n: Number(m[1]) } : undefined; });
    if (this.G !== G) return;
    const quick = await this.respawnRule(), from = homes.get(over.includes(first) ? first : over[0]);
    if (this.G !== G) return;
    if (RULES[G.mode]) { await this.startArena(G, names, homes, from, { wall: wide?.[0].n >= WIDE - 1, quick }); return; }
    const [x, y, z] = from.pos, size = SIZES[G.size], s = Math.round(ms / 1000), hunts = (n) => (G.mode === 'av' ? n !== first : n === first);
    this.back = new Map([...this.back, ...homes]);
    this.held = { rule: con.rules.esya === false ? con.names.esya : null, respawn: quick, wall: wide?.[0].n >= WIDE - 1 };
    await this.keep(); // hiçbir şey değişmeden önce yazılmış olmalı
    if (this.G !== G || !panel.running) return;
    Object.assign(G, { phase: 'kac', at: [x, y, z], half: size / 2, until: panel.now() + ms, full: ms, men: new Map(names.map((n) => [n, { role: hunts(n) ? 'avci' : 'kacan' }])), first });
    this.send(...(this.held.rule ? [`gamerule ${this.held.rule} true`] : []), ...(quick ? [`gamerule ${quick} true`] : []), ...(this.held.wall ? [`worldborder center ${x} ${z}`, `worldborder set ${size}`, 'worldborder damage amount 0'] : []), `bossbar remove ${BAR}`, `bossbar add ${BAR} ${json('Nearlan')}`, `bossbar set ${BAR} color red`);
    if (this.held.rule) con.rules.esya = true;
    for (const [n, { role }] of G.men) {
      this.middle(n);
      const [big, sub] = words.rol(G.mode, role === 'avci', s, first);
      if (role === 'avci') this.send(`effect give ${n} minecraft:blindness ${s} 0 true`, `effect give ${n} minecraft:slowness ${s} 10 true`);
      this.title(n, big, sub);
    }
    this.bar(G, true);
    panel.event({ kind: 'oyunBasladi', mode: G.mode });
    panel.changed();
  }
  middle(n) { const { at, men } = this.G; men.get(n).sent = this.panel.now(); this.send(`execute in ${OVER} run tp ${n} ${at.join(' ')}`); }
  title(n, big, sub = '') { this.send(`title ${n} times 10 70 20`, `title ${n} subtitle ${json(sub)}`, `title ${n} title ${json(big)}`, `execute as ${n} at @s run playsound minecraft:block.note_block.pling master @s`); }
  /** Ekranın üstündeki çubuk: kalan süre. */
  bar(G, first = false) {
    const left = G.until - this.panel.now(), max = Math.max(1, Math.round(G.full / 1000));
    this.send(...(first ? [`bossbar set ${BAR} max ${max}`, `bossbar set ${BAR} players @a`] : []), `bossbar set ${BAR} value ${Math.min(max, Math.max(0, Math.ceil(left / 1000)))}`, `bossbar set ${BAR} name ${json(G.phase === 'kac' ? this.words.cubukBekle(G.mode, Math.max(0, Math.ceil(left / 1000))) : this.words.cubuk(G.mode, this.of('kacan'), clock(left)))}`);
  }

  // ---- oyun ----
  async play(G) {
    const { panel, con, words } = this, t = panel.now();
    for (const [n, m] of G.men) if (m.role !== 'cikti' && !con.people.has(n)) { m.role = 'cikti'; panel.tell(words.cikti(n)); }
    if (this.over(G)) return;
    if (t >= G.until) {
      if (G.phase === 'oyna') { this.close('kacan'); return; }
      Object.assign(G, { phase: 'oyna', full: G.min * this.minute, until: t + G.min * this.minute, hintAt: t + this.hintMs });
      for (const n of this.of('avci', 'kacan')) this.title(n, words.basla());
      this.bar(G, true);
      panel.changed();
    }
    con.look(this.near);
    this.fence(G, t);
    if (t - (G.barAt ?? 0) >= 900) { G.barAt = t; this.bar(G, t - (G.allAt ?? 0) > 10000 && Boolean(G.allAt = t)); }
    if (G.phase !== 'oyna') return;
    if (!G.glow && G.until - t <= this.lastMs) {
      G.glow = true;
      this.send(...this.of('kacan').map((n) => `effect give ${n} minecraft:glowing ${Math.ceil(this.lastMs / 1000)} 0 true`));
      panel.tell(words.parla(G.mode));
    }
    this.hint(G, t);
    await this.chase(G);
  }
  /** Bir taraf bittiyse oyun da biter. */
  over(G) {
    const run = this.of('kacan'), hunt = this.of('avci');
    if (!run.length) this.close('avci'); else if (!hunt.length || (G.mode === 'salgin' && run.length === 1)) this.close('kacan'); else return false;
    return true;
  }
  where(n) { const p = this.con.people.get(n); return p?.pos && p.at ? { d: p.d, x: p.pos[0] + 0.5, y: p.pos[1], z: p.pos[2] + 0.5, yaw: p.yaw } : null; }
  /** Alandan, başka boyuta ya da ölünce yatağına giden ortaya döner. Avcılar beklerken yerinden ayrılamaz. */
  fence(G, t) {
    const [x, , z] = G.at, h = G.half + 2;
    for (const [n, m] of G.men) {
      const p = m.role !== 'cikti' && t - m.sent > 3000 && this.where(n);
      if (p && (p.d !== 0 || Math.abs(p.x - x) > h || Math.abs(p.z - z) > h || (G.phase === 'kac' && m.role === 'avci' && Math.hypot(p.x - x, p.z - z) > 6))) this.middle(n);
    }
  }
  /** Avcılara en yakın kaçanın yönü ve uzaklığı. Saklambaçta yalnız uzaklık. */
  hint(G, t) {
    if (t < G.hintAt - 1500) return;
    if (t > G.hintAt + 4500) { G.hintAt += this.hintMs; return; }
    const run = this.of('kacan').map((n) => this.where(n)).filter((p) => p?.d === 0);
    for (const n of this.of('avci')) {
      this.con.ask(`execute as ${n} run data get entity @s Rotation`);
      const me = this.where(n), far = me?.d === 0 && t >= G.hintAt && run.map((p) => [Math.round(Math.hypot(p.x - me.x, p.z - me.z)), p]).sort((a, b) => a[0] - b[0])[0];
      if (far) this.send(`title ${n} actionbar ${json(`${G.mode === 'saklambac' ? '' : `${arrow(me, far[1], me.yaw)} `}${this.words.ipucu(far[0])}`)}`);
    }
  }
  /** Yakınlaşan çiftler sunucuya sorulur: iki buçuk bloktan yakınsa yakalanmıştır. */
  async chase(G) {
    this.near = false;
    for (const r of this.of('kacan')) for (const n of this.of('avci')) {
      const far = this.apart(r, n);
      if (far > NEAR) continue;
      this.near = true;
      const on = await this.touch(r, n, REACH);
      if (this.G !== G || G.phase !== 'oyna') return;
      if (on) { this.caught(r, n); if (G.phase !== 'oyna') return; break; }
    }
  }
  apart(r, n) { const a = this.where(r), b = this.where(n); return a && b && a.d === b.d ? Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) : Infinity; }
  /** İki oyuncu bu kadar yakın mı? Uzaktalarsa sunucuya sorulmaz. */
  async touch(r, n, reach) { return this.apart(r, n) <= CLOSE && this.test(`at ${r} if entity @a[name=${n},distance=..${reach}]`); }
  caught(r, hunter) {
    const { G } = this;
    this.panel.tell(this.words.yakalandi(G.mode, r, hunter));
    G.men.get(r).role = G.mode === 'saklambac' ? 'bulundu' : G.mode === 'salgin' ? 'avci' : 'yakalandi';
    if (G.glow) this.send(`effect clear ${r} minecraft:glowing`);
    this.over(G);
    this.panel.changed();
  }
  /** Kaçarken ölen yakalanmış sayılır. */
  died(name) { const { G } = this; if (G?.phase === 'oyna' && RULES[G.mode]) { if (G.men.get(name)?.role === 'oyunda') RULES[G.mode].died?.(this, G, name); return; } if (['kac', 'oyna'].includes(this.G?.phase) && this.G.men.get(name)?.role === 'kacan') this.caught(name, null); }

  // ---- kendi alanında oynananlar ----
  async startArena(G, names, homes, from, { wall, quick }) {
    const { panel, con, words } = this, rule = RULES[G.mode], alive = () => this.G === G && G.phase === 'kur' && panel.running;
    if (rule.field && !wall) { this.drop(words.sinirli()); return; }
    for (const n of names) { const m = await this.read(n, 'playerGameType', /^([0-3])$/); if (!m) { this.drop(words.olmadi()); return; } homes.get(n).mode = Number(m[1]); }
    if (this.G !== G) return;
    G.phase = 'kur';
    this.back = new Map([...this.back, ...homes]);
    this.held = { rule: con.rules.esya === false ? con.names.esya : null, respawn: quick, wall: rule.field === true, arena: null, free: null, chests: [] };
    await this.keep(); // hiçbir şey değişmeden önce yazılmış olmalı
    if (!alive()) return;
    Object.assign(G, { from, half: G.size ? SIZES[G.size] / 2 : 0, full: 1, until: panel.now(), men: new Map(names.map((n) => [n, { role: 'oyunda', sent: panel.now() }])) });
    this.send(...(this.held.rule ? [`gamerule ${this.held.rule} true`] : []), ...(quick ? [`gamerule ${quick} true`] : []), `bossbar remove ${BAR}`, `bossbar add ${BAR} ${json('Nearlan')}`, `bossbar set ${BAR} color red`);
    if (this.held.rule) con.rules.esya = true;
    for (const n of names) this.title(n, words.ad(G.mode), words.kuruluyor(rule.field === true));
    panel.event({ kind: 'oyunBasladi', mode: G.mode });
    panel.changed();
    G.job = rule.field ? this.land(G, names, from.pos, alive) : this.arena.raise(G.mode, from.pos, alive);
    const at = await G.job;
    if (!alive()) return;
    if (!at) { this.finish(G.why ?? words.yersiz()); return; }
    G.at = at;
    G.phase = 'oyna';
    rule.begin(this, G);
    if (G.phase === 'oyna') this.arenaBar(G, true);
    panel.changed();
  }
  /** Daralan Alan'ın yeri: evlerden uzakta, karada bir nokta. Sandıklar serpilir, herkesin eşyası saklanır. */
  async land(G, names, [px, , pz], alive) {
    const { panel, held, arena, stash } = this, { crate } = panel;
    await crate.loot();
    let mid = null;
    for (let i = 0; i < 6 && !mid; i++) {
      const a = this.random() * 2 * Math.PI, r = 1200 + G.half + this.random() * 800, x = Math.round(px + Math.cos(a) * r), z = Math.round(pz + Math.sin(a) * r), free = [x - 20, z - 20, x + 20, z + 20];
      if (!alive()) return null;
      held.free = free;
      await this.keep();
      if (await arena.hold(free) === null || await arena.loaded(`fill ${x} 190 ${z} ${x} 190 ${z} minecraft:air replace minecraft:barrier`, 90) < 0 || !alive()) return null;
      const p = await crate.place(x, z, daralanKit(this.random, 3));
      if (p) mid = p; else this.send(`forceload remove ${free.join(' ')}`);
    }
    if (!mid) return null;
    const at = [mid.x, mid.y, mid.z], n = { 150: 10, 300: 16, 600: 24 }[G.half * 2], spots = [[7, 0], [-7, 3], [0, -8], ...Array.from({ length: n }, () => { const a = this.random() * 2 * Math.PI, r = G.half * (0.15 + 0.7 * Math.sqrt(this.random())); return [Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r)]; })];
    G.crates = [at];
    held.chests = [at];
    for (let i = 0; i < spots.length; i += 4) {
      const l = await Promise.all(spots.slice(i, i + 4).map(([dx, dz], j) => crate.place(at[0] + dx, at[2] + dz, daralanKit(this.random, i + j < 3 ? 2 : 1), `_${j}`)));
      const got = l.filter(Boolean).map((p) => [p.x, p.y, p.z]);
      G.crates.push(...got);
      held.chests.push(...got);
      await this.keep();
      if (!alive()) return null;
    }
    // Kopyalanırken kimse eşya toplayıp bırakamasın diye herkes izleyici olur.
    this.send(...names.map((x) => `gamemode spectator ${x}`));
    const y = atLeast(panel.version, '1.18') ? 300 : 245, bags = names.filter((x) => this.con.people.has(x)).map((x, i) => [x, [at[0] - 14 + (i % 14) * 2, y, at[2] + 14 - Math.floor(i / 14) * 2]]), put = new Map();
    for (const [name, spot] of bags) { const c = await stash.put(name, spot); if (c === null || !alive()) break; put.set(name, c); }
    if (put.size !== bags.length || !alive() || !(await stash.save()) || !alive()) {
      this.send(...bags.flatMap(([, spot]) => stash.spots(spot).map((p) => `setblock ${p} minecraft:air`)));
      G.why = this.words.saklanamadi();
      return null;
    }
    for (const [name, spot] of bags) Object.assign(this.back.get(name), { bag: spot, n: put.get(name) });
    await this.keep(); // eşyaların yeri yazılmadan kimsenin üstü boşaltılmaz
    if (!alive()) return null;
    for (const [name] of bags) if (this.con.people.has(name)) stash.empty(name); else G.men.get(name).role = 'cikti';
    return at;
  }
  /** Oyuncuyu alana koyar. to: [x, y, z, yön, eğim] */
  enter(n, to) {
    const m = this.G.men.get(n), field = RULES[this.G.mode].field, safe = !field && this.G.mode !== 'dalga';
    Object.assign(m, { role: 'oyunda', sent: this.panel.now() });
    this.send(`gamemode ${field ? 'survival' : 'adventure'} ${n}`, `execute in ${OVER} run tp ${n} ${to.join(' ')}`, ...(safe ? [`effect give ${n} minecraft:resistance 3600 4 true`, `effect give ${n} minecraft:saturation 3600 0 true`] : []));
  }
  /** Oyunda olmayan yukarıdan izler. */
  bench(n, role = 'elendi') {
    const { G } = this, m = G.men.get(n);
    Object.assign(m, { role, sent: this.panel.now() });
    this.send(`gamemode spectator ${n}`, `effect clear ${n} minecraft:glowing`, `execute in ${OVER} run tp ${n} ${G.at[0] + 0.5} ${G.at[1] + (RULES[G.mode].field ? 25 : 6)} ${G.at[2] + 0.5}`);
    this.panel.changed();
  }
  actionbar(n, text) { this.send(`title ${n} actionbar ${json(text)}`); }
  floor(G, kind) { this.send(...PLANS[kind].build(G.at, this.held.arena.box)); }
  rim(G, big, small) { return ring(G.at, big, small, G.at[1], 'minecraft:air'); }
  /** Sumoda elinde eşya tutan yavaşlar: vuruşu güçlendiren silahla kimse öne geçmesin. */
  async empty(G, t) {
    if (t - (G.handAt ?? 0) < this.sec(1.5)) return;
    G.handAt = t;
    for (const n of G.s.pair) if (await this.test(`if data entity ${n} SelectedItem`) && this.G === G && G.phase === 'oyna') { this.send(`effect give ${n} minecraft:slowness 2 2 true`); this.actionbar(n, this.words.elBosalt()); }
  }
  async act(G) {
    const { panel, con, words } = this, t = panel.now(), rule = RULES[G.mode];
    for (const [n, m] of G.men) if (m.role !== 'cikti' && !con.people.has(n)) { m.role = 'cikti'; panel.tell(words.cikti(n)); panel.changed(); }
    this.near = !rule.slow;
    con.look(this.near);
    this.pen(G, t);
    await rule.step(this, G, t);
    if (this.G === G && G.phase === 'oyna' && t - (G.barAt ?? 0) >= 900) { G.barAt = t; this.arenaBar(G, t - (G.allAt ?? 0) > 10000 && Boolean(G.allAt = t)); }
  }
  arenaBar(G, first) {
    const [name, value, max] = RULES[G.mode].bar(this, G, this.panel.now()), k = max > 100 ? 1000 : max, top = Math.max(1, Math.round(k)), at = Math.min(top, Math.max(0, Math.round((value / max) * k))), was = first ? {} : G.shown;
    this.send(...(first ? [`bossbar set ${BAR} players @a`] : []), ...(was.top !== top ? [`bossbar set ${BAR} max ${top}`] : []), ...(was.at !== at || was.top !== top ? [`bossbar set ${BAR} value ${at}`] : []), ...(was.name !== name ? [`bossbar set ${BAR} name ${json(name)}`] : []));
    G.shown = { name, at, top };
  }
  /** Alandan çıkan ya da ölüp başka yerde dirilen geri gelir. */
  pen(G, t) {
    const [x, y, z] = G.at, { field } = RULES[G.mode], plan = PLANS[G.mode];
    for (const [n, m] of G.men) {
      const p = m.role !== 'cikti' && t - m.sent > 3000 && this.where(n);
      if (!p) continue;
      const far = p.d !== 0 ? Infinity : Math.max(Math.abs(p.x - x - 0.5), Math.abs(p.z - z - 0.5));
      if (WATCHERS.includes(m.role)) { if (far > (field ? G.half + 60 : plan.r + 40) || (!field && p.y < y - 40)) this.bench(n, m.role); } else if (field) { if (far > G.half + 40) this.enter(n, [x + 0.5, y + 1, z + 0.5, 0, 0]); } else if (G.mode !== 'sumo' && (far > plan.r + 2 || p.y < y - 1 || p.y > y + plan.high + 2)) this.enter(n, [x + 4.5, y + 1, z + 0.5, 90, 0]);
    }
  }
  win(names, side = 'oyun') {
    const { G, words } = this, t = this.panel.now();
    this.last = { mode: G.mode, side, win: names, at: t };
    this.near = false;
    this.send(`bossbar remove ${BAR}`);
    for (const [n, m] of G.men) if (m.role !== 'cikti') this.title(n, words.bitti(G.mode, side, names), words.donus());
    Object.assign(G, { phase: 'bitti', until: t + this.endMs });
    this.panel.event({ kind: 'oyunBitti', mode: G.mode, side, name: names.join(', ') });
    this.panel.changed();
  }
  /** Herkes evine ve eşyasına kavuşur, sonra alan silinir. Bitene kadar yeni oyun açılamaz. */
  async pack(G, text) {
    const { panel, con } = this, mine = () => this.G === G && panel.running;
    G.phase = 'topla';
    panel.changed();
    try {
      await G.job?.catch(() => {}); // kurulum yarıdaysa önce o dursun
      if (!mine()) return;
      this.undo(false); // sınır önce açılır: evine dönen sınırın dışında kalıp hasar almasın
      // Alanda yere düşen eşyalar kaybolmasın diye evin oraya gider.
      const { from } = G, box = this.held?.arena?.box, items = box && [`execute as @e[type=minecraft:item,x=${box[0]},y=${box[1]},z=${box[2]},dx=${box[3] - box[0]},dy=${box[4] - box[1]},dz=${box[5] - box[2]}] in ${from.dim} run tp @s ${from.pos.join(' ')}`];
      await Promise.all([...this.back.keys()].filter((n) => con.people.has(n)).map((n) => this.goHome(n)));
      if (!mine()) return;
      if (items) this.send(...items);
      this.undo();
      await this.keep();
      if (this.held) await this.tidy();
    } finally {
      if (this.G === G) {
        this.G = null;
        this.near = false;
        clearTimeout(this.timer);
        if (panel.running) { this.keep().catch((e) => panel.note(`oyun: ${e.message}`)); panel.tell(text); }
        panel.changed();
      }
    }
  }

  // ---- bitiş ----
  close(side) {
    const { G, words } = this, win = side === 'avci' ? [...G.men].filter(([n, m]) => m.role === 'avci' && (G.mode !== 'saklambac' || n === G.first)).map(([n]) => n) : this.of('kacan'), t = this.panel.now();
    this.last = { mode: G.mode, side, win, at: t };
    this.near = false;
    this.send(`bossbar remove ${BAR}`);
    for (const [n, m] of G.men) if (m.role !== 'cikti') this.title(n, words.bitti(G.mode, side, win), words.donus());
    if (G.phase === 'kac') this.free(G);
    Object.assign(G, { phase: 'bitti', until: t + this.endMs });
    this.panel.event({ kind: 'oyunBitti', mode: G.mode, side, name: win.join(', ') });
    this.panel.changed();
  }
  free(G) { for (const [n, m] of G.men) if (m.role === 'avci') this.send(`effect clear ${n} minecraft:blindness`, `effect clear ${n} minecraft:slowness`); }
  finish(text) {
    const { G } = this;
    clearTimeout(this.timer);
    if (G.phase === 'topla') return;
    if (RULES[G.mode]) { this.pack(G, text).catch((e) => this.panel.note(`oyun: ${e.message}`)); return; }
    if (G.phase === 'kac') this.free(G);
    if (G.glow) this.send(...this.of('kacan', 'yakalandi').map((n) => `effect clear ${n} minecraft:glowing`));
    this.undo();
    for (const n of [...this.back.keys()]) if (this.con.people.has(n)) this.goHome(n);
    this.G = null;
    this.near = false;
    this.keep().catch((e) => this.panel.note(`oyun: ${e.message}`));
    this.panel.tell(text);
    this.panel.changed();
  }
  /** Oyun yarıdayken çıkan, dönünce eski yerine gider. */
  joined(name) {
    if (!this.back.has(name)) return;
    const t = setTimeout(() => {
      const role = this.G?.men.get(name)?.role;
      if (!this.panel.running || !this.back.has(name) || !this.con.people.has(name) || (role && role !== 'cikti')) return;
      this.goHome(name).then(() => this.keep()).catch((e) => this.panel.note(`oyun: ${e.message}`));
    }, this.homeMs);
    t.unref?.();
  }
  view() {
    const { G, last } = this, t = this.panel.now(), all = [...this.con.people.keys()];
    return { can: this.can, off: this.off, fights: this.fights, calm: this.con.level === 'peaceful', busy: this.tidying, last, now: G && { mode: G.mode, min: G.min, size: G.size, phase: G.phase, left: Math.max(0, G.until - t), saved: G.saved, ready: all.filter((n) => G.ready.has(n)), wait: all.filter((n) => !G.ready.has(n)), dead: G.dead ?? [], men: [...G.men].map(([name, { role }]) => ({ name, role: role === 'oyunda' && G.s?.holder === name ? 'bomba' : role, n: RULES[G.mode]?.score?.(G, name, this) ?? null })), wave: G.mode === 'dalga' && G.s ? [G.s.wave, G.s.alive] : null } };
  }
}
