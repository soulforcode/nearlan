// Çalışan Minecraft sunucusunun konsolu: kim oyunda, nerede, kurallar ne. Sunucu paneli ve harita buradan beslenir.
// Nearlan'ın kendi soruları günlükte görünmez; kişinin düğmeyle yaptıkları ise yazdığı komutlar gibi görünür.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { atLeast } from './world-info.js';

export const LEVELS = ['peaceful', 'easy', 'normal', 'hard'], GAME_MODES = ['survival', 'creative', 'adventure', 'spectator'];
/** Kuralların 1.21.11'den sonraki ve önceki adı; sunucu hangisini tanırsa o kullanılır. */
const RULES = { esya: ['keep_inventory', 'keepInventory'], zarar: ['mob_griefing', 'mobGriefing'], gun: ['advance_time', 'doDaylightCycle'], dogma: ['spawn_mobs', 'doMobSpawning'], uyku: ['players_sleeping_percentage', 'playersSleepingPercentage'], hayalet: ['spawn_phantoms', 'doInsomnia'], ates: ['fire_spread_radius_around_player', 'doFireTick'], pvp: ['pvp'] };
/** Kuralın çıktığı sürüm; daha eskisine sorulmaz. */
const SINCE = { uyku: '1.17', hayalet: '1.15', pvp: '1.21.9' };
/** Sayı tutan kurallar da ekranda aç-kapa görünür. uyku: uyuması gereken yüzde (10 kişilik sunucuda %10 bir kişidir), ates: oyuncunun çevresinde yayıldığı uzaklık. */
const isOn = (k, v) => (k === 'uyku' ? Number(v) <= 10 : k === 'ates' ? v !== 'false' && v !== '0' : v === 'true');
const ruleValue = (k, name, on) => (k === 'uyku' ? (on ? 1 : 100) : name === 'fire_spread_radius_around_player' ? (on ? 128 : 0) : on);
const DIM = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2, 0: 0, '-1': 1, 1: 2 };
export const LINE = /^\[[^\]]*\] \[[^\]]*\](?: \[[^\]]*\])?: (?:System chat: )?(.*)$/; // 26.4 sunucu yanıtlarının başına "System chat:" yazar
const NUM = '(-?\\d[\\d.]*(?:E-?\\d+)?)d?', POS = new RegExp(`^\\[${NUM}, ?${NUM}, ?${NUM}\\]$`);
const ROT = /^\[(-?\d[\d.]*(?:E-?\d+)?)f, ?-?\d[\d.]*(?:E-?\d+)?f\]$/;
const NAME = /^\w{1,16}$/;
const WINDOW = 3000;

export class McConsole extends EventEmitter {
  constructor({ mc, servers, ruleMs = 60000 }) {
    super();
    Object.assign(this, { mc, servers });
    this.reset();
    servers.hush = (l) => this.hears(l);
    mc.on('typed', (line) => { this.manual = { at: Date.now(), line }; }); // kişinin yazdığı komutun yanıtı günlükte görünür
    servers.on('status', ({ status }) => { if (status === 'calisiyor' && mc.now) this.begin(); else if (['kapali', 'hata', 'basliyor'].includes(status)) this.reset(); });
    this.timer = setInterval(() => { if (this.live) this.refresh(); }, ruleMs);
    this.timer.unref?.();
  }
  reset() { Object.assign(this, { live: false, people: new Map(), rules: {}, names: {}, level: null, ops: [], blind: false, until: 0, manual: { at: 0, line: '' }, turn: 0, asked: null, probed: [] }); clearTimeout(this.soon); }
  stop() { clearInterval(this.timer); clearTimeout(this.soon); }
  begin() { this.live = true; this.refresh(); }
  get running() { return this.live && this.mc.active && this.servers.status === 'calisiyor'; }
  changed() { this.emit('change'); }

  /** Ekrana gösterilmeden sorulur. */
  ask(...lines) {
    if (!this.running) return;
    this.until = Date.now() + WINDOW;
    for (const l of lines) this.servers.sendCommand(l);
  }
  /** Zorluk, kurallar, oyuncular ve yetkililer. */
  refresh() {
    if (!this.running) return;
    this.ask('list', 'difficulty', ...Object.entries(RULES).filter(([k]) => !SINCE[k] || atLeast(this.mc.now?.m?.mc, SINCE[k])).flatMap(([k, n]) => (this.names[k] ? [this.names[k]] : n).map((x) => `gamerule ${x}`)));
    if (this.people.size) this.modes();
    this.readOps().catch(() => {});
  }
  later(ms = 700) { clearTimeout(this.soon); this.soon = setTimeout(() => this.refresh(), ms); this.soon.unref?.(); }
  modes() { if (this.blind) return; this.asked = 'tur'; this.ask('execute as @a run data get entity @s playerGameType'); }
  /** Oyuncuların yerleri. Yanıtlar günlükten okunur. often: saniyede birkaç kez soruluyor, boyut üç seferde bir yeter. */
  look(often = false) {
    if (!this.running || this.blind || !this.people.size) return;
    this.asked = 'yer';
    for (const p of this.probed) p.seen = true; // ölüm yeri soruldu ve yanıtı geldi: bundan sonra değişirse yeni ölmüştür
    const third = this.turn++ % 3 === 0;
    this.probed = third ? [...this.people.values()] : [];
    this.ask('execute as @a run data get entity @s Pos', ...(third || !often ? ['execute as @a run data get entity @s Dimension'] : []), ...(third ? ['execute as @a run data get entity @s LastDeathLocation'] : []));
  }
  async readOps() {
    const { now } = this.mc, l = await fs.readFile(path.join(now.dir, 'ops.json'), 'utf8').then(JSON.parse).catch(() => []);
    const ops = (Array.isArray(l) ? l : []).map((x) => x?.name).filter((n) => typeof n === 'string').slice(0, 200);
    if (JSON.stringify(ops) !== JSON.stringify(this.ops)) { this.ops = ops; this.changed(); }
  }

  // ---- günlük ----
  /** Dönüş true ise satır günlükte gösterilmez. */
  hears(raw) {
    if (!this.live) return false;
    const line = LINE.exec(raw)?.[1];
    if (line === undefined) return false;
    const kind = this.parse(line), typed = Date.now() - this.manual.at < WINDOW ? this.manual.line : null;
    if (!kind || (typed !== null && (kind === 'hata' || typed.includes(kind)))) return false;
    return kind === 'save' ? Boolean(this.mc.now?.light) : Date.now() < this.until;
  }
  who(prefix) {
    if (this.people.has(prefix)) return this.people.get(prefix);
    const found = [...this.people.values()].filter((p) => prefix.split(/[^\w]+/).includes(p.name)); // takım ya da unvan eki
    return found.length === 1 ? found[0] : null;
  }
  parse(line) {
    let m;
    if ((m = /^(\w{1,16})\[\/?([^\]]*)\] logged in with entity id/.exec(line))) { this.join(m[1], /^(\d+\.\d+\.\d+\.\d+):/.exec(m[2])?.[1] ?? null); return null; }
    if ((m = /^(\w{1,16}) (?:lost connection:|left the game$)/.exec(line))) { if (this.people.delete(m[1])) this.changed(); return null; }
    if ((m = /^There are (\d+)(?: of a max(?: of)? |\/)\d+ players online:\s*(.*)$/.exec(line))) { this.listed(m[2], Number(m[1])); return 'list'; }
    if ((m = /^(.{1,60}?) has the following entity data: (.*)$/.exec(line))) { const p = this.who(m[1]); if (p) this.data(p, m[2]); return 'data'; }
    if ((m = /^The difficulty is (\w+)$|^The difficulty has been set to (\w+)$/.exec(line))) { const v = (m[1] ?? m[2]).toLowerCase(); if (LEVELS.includes(v) && v !== this.level) { this.level = v; this.changed(); } return 'difficulty'; }
    if ((m = /^Game ?rule (?:minecraft:)?(\w+) is (?:currently|now|already) set to:? (-?\w+)$/i.exec(line))) {
      const k = Object.keys(RULES).find((x) => RULES[x].includes(m[1])), v = isOn(k, m[2]);
      if (k) { this.names[k] = m[1]; if (this.rules[k] !== v) { this.rules[k] = v; this.changed(); } }
      return 'gamerule';
    }
    // 1.12 ve öncesinde "data" komutu yoktur; konumlar sorulamaz.
    if (/^(Unknown|Incorrect)\b.*(command|argument)|^Unknown game ?rule|<--\[HERE\]$/i.test(line)) { if (/execute as @a run data|^Unknown command\. Try/.test(line)) this.blind = true; return 'hata'; }
    if (/^(Found no elements matching|No (entity|player) was found)/i.test(line)) return 'data';
    if (/^Showing new (action ?bar|title|subtitle)/i.test(line)) return 'title';
    if (/^(Saving the game|Saved the (game|world))/i.test(line)) return 'save';
    return null;
  }
  join(name, ip = null) {
    const had = this.people.get(name);
    this.people.set(name, { ...(had ?? { name, mode: null, d: 0, pos: null, death: null }), ip: ip ?? had?.ip ?? null });
    this.later(1500); // oyuncu dünyaya girmiş olsun
    this.changed();
  }
  listed(text, count) {
    const names = text.split(',').map((x) => x.trim()).filter((n) => NAME.test(n));
    if (names.length !== count) return;
    for (const n of this.people.keys()) if (!names.includes(n)) { this.people.delete(n); this.changed(); }
    for (const n of names) if (!this.people.has(n)) this.join(n);
  }
  data(p, v) {
    let m;
    if ((m = POS.exec(v))) { const pos = m.slice(1, 4).map(Number); if (pos.every((n) => Math.abs(n) < 4e7)) { p.pos = pos.map(Math.floor); p.at = Date.now(); } return; }
    if ((m = ROT.exec(v))) { p.yaw = Number(m[1]); return; }
    if (v.startsWith('{')) {
      const c = /pos: ?\[I; ?(-?\d+), ?(-?\d+), ?(-?\d+)\]/.exec(v), d = /dimension: ?"([\w:./-]+)"/.exec(v)?.[1];
      if (!c || !(d in DIM)) return;
      const death = { d: DIM[d], x: Number(c[1]), y: Number(c[2]), z: Number(c[3]) };
      // İlk görülen ölüm eski olabilir; saati ancak biz bakarken değiştiyse bilinir.
      if (JSON.stringify({ ...p.death, at: undefined }) !== JSON.stringify({ ...death, at: undefined })) p.death = { ...death, at: p.seen ? Date.now() : null };
      return;
    }
    const one = v.replace(/^"|"$/g, '');
    if (this.asked === 'tur' && /^[0-3]$/.test(v)) { if (p.mode !== GAME_MODES[one]) { p.mode = GAME_MODES[one]; this.changed(); } } else p.d = DIM[one] ?? (/^[\w.-]+:/.test(one) ? 3 : p.d); // 3: modun eklediği boyut
  }

  // ---- sunucu paneli ----
  view() { return this.live ? { people: [...this.people.values()].map((p) => ({ name: p.name, mode: p.mode, op: this.ops.includes(p.name) })), level: this.level, rules: this.rules, mode: this.mc.now?.gamemode ?? null, hardcore: this.mc.now?.hardcore === true } : null; }
  /** Yalnız bu listedekiler çalışır; komutun içine dışarıdan yalnızca bilinen değerler girer. */
  press({ is, name, value } = {}) {
    if (!this.running) return false;
    const player = () => { if (!NAME.test(name ?? '') || !this.people.has(name)) throw new Error('OYUNCU_YOK'); return name; };
    const one = (list) => { if (!list.includes(value)) throw new Error('Geçersiz istek.'); return value; };
    const rule = () => { if (!this.names[is] || typeof value !== 'boolean') throw new Error('Geçersiz istek.'); return `gamerule ${this.names[is]} ${ruleValue(is, this.names[is], value)}`; };
    const run = {
      zorluk: () => [`difficulty ${one(LEVELS)}`], tur: () => { one(GAME_MODES); this.mc.now.gamemode = value; return [`defaultgamemode ${value}`, ...(this.people.size ? [`gamemode ${value} @a`] : [])]; },
      kisiTur: () => [`gamemode ${one(GAME_MODES)} ${player()}`], at: () => [`kick ${player()}`], yetki: () => [`${value === true ? 'op' : 'deop'} ${player()}`],
      esya: () => [rule()], zarar: () => [rule()], gun: () => [rule()], uyku: () => [rule()], hayalet: () => [rule()], ates: () => [rule()], pvp: () => [rule()], saat: () => [`time set ${one(['day', 'night'])}`], hava: () => [`weather ${one(['clear', 'rain', 'thunder'])}`],
      yaz: () => { const s = String(value ?? '').replace(/[\p{Cc}§]/gu, ' ').trim().slice(0, 200); return s ? [`say ${s}`] : []; }, kaydet: () => ['save-all'],
    };
    if (!Object.hasOwn(run, is)) throw new Error('Geçersiz istek.');
    const lines = run[is]();
    for (const l of lines) this.mc.command(l);
    if (is === 'at') this.people.get(name).leaving = true;
    this.later(is === 'yetki' ? 1200 : 700);
    this.changed();
    return lines.length > 0;
  }
}
