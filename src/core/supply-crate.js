// Erzak sandığı: oyunculardan uzak bir yere içi dolu sandık konur, yeri herkese söylenir.
// İçi sunucudaki modların kendi sandık listelerinden dolar; eşya ekleyen mod yoksa Minecraft'ınkilerden.
import { pickList, readLoot } from './loot-book.js';

const SKY = 200, TRIES = 4, REACH = 5, WAITS = 80;
const LOOT = ['simple_dungeon', 'abandoned_mineshaft', 'shipwreck_supply', 'buried_treasure'].map((x) => `minecraft:chests/${x}`);
const FULL = 5, FILLS = 7; // en az 5 göz dolana kadar en çok 7 liste denenir
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class SupplyCrate {
  /** everyMs: kendiliğinden düşmeler arasındaki en kısa ve en uzun süre */
  constructor({ panel, words, everyMs = [40 * 60000, 80 * 60000], loadMs = 500, far = [100, 220], random = Math.random, read = readLoot }) {
    Object.assign(this, { panel, words, everyMs, loadMs, far, random, read });
    this.reset();
  }
  reset(on = false) { Object.assign(this, { on: on === true, busy: false, now: null, book: null }); this.plan(); }
  /** Sunucudaki modların listeleri; sunucu açıkken bir kez okunur. */
  loot() {
    const home = this.panel.mc.now?.dir;
    return (this.book ??= !home ? Promise.resolve(null) : this.read(home, this.panel.note).catch((e) => { this.panel.note(`sandik: ${e.message}`); return null; }).then((b) => { if (b) { this.known = { home, mods: b.mods }; this.panel.changed(); } return b; }));
  }
  plan() { this.next = this.panel.now() + this.everyMs[0] + this.random() * (this.everyMs[1] - this.everyMs[0]); }
  get can() { return this.panel.games.can; }
  set(on) { if (typeof on !== 'boolean') throw new Error('Geçersiz istek.'); if (on && !this.can) throw new Error('OYUN_SURUM'); this.on = on; this.plan(); }
  /** Yalnız normal dünyadakiler sayılır; sandık onlardan birinin çevresine düşer. */
  outside() { return [...this.panel.con.people.values()].filter((p) => p.d === 0 && p.pos); }
  tick() {
    const { panel } = this;
    if (this.now) {
      const { x, y, z } = this.now, by = this.outside().find((p) => Math.hypot(p.pos[0] - x, p.pos[1] - y, p.pos[2] - z) <= REACH);
      if (by) { this.now = null; panel.tell(this.words.sandikAlindi(by.name)); panel.event({ kind: 'sandikAlindi', name: by.name }); panel.changed(); } else panel.con.look();
      return;
    }
    if (!panel.con.people.size) { this.next = Math.max(this.next, panel.now() + this.everyMs[0] / 2); return; } // kimse yokken düşmez
    if (this.on && panel.now() >= this.next && !panel.games.G) { this.plan(); this.drop().catch((e) => panel.note(`sandik: ${e.message}`)); }
  }
  async drop() {
    if (!this.can) throw new Error('OYUN_SURUM');
    if (this.busy || this.now) throw new Error('SANDIK_VAR');
    if (this.panel.games.G) throw new Error('OYUN_SURUYOR');
    if (!this.outside().length) { this.panel.con.look(); await sleep(400); }
    const men = this.outside();
    if (!men.length) throw new Error('SANDIK_KIMSE');
    this.busy = true;
    this.panel.changed();
    try {
      await this.loot();
      for (let i = 0; i < TRIES && this.panel.running; i++) {
        const [cx, , cz] = men[Math.floor(this.random() * men.length)].pos, a = this.random() * 2 * Math.PI, r = this.far[0] + this.random() * (this.far[1] - this.far[0]);
        const at = await this.place(Math.round(cx + Math.cos(a) * r), Math.round(cz + Math.sin(a) * r));
        if (!at) continue;
        this.now = { ...at, at: this.panel.now() };
        this.panel.tell(this.words.sandik(at.x, at.y, at.z));
        this.panel.event({ kind: 'sandik', ...at });
        return;
      }
      throw new Error('SANDIK_YER');
    } finally { this.busy = false; this.panel.changed(); }
  }
  /** Bölge gerçekten yüklenene kadar beklenir: erken bakılırsa sunucu araziyi oyunu dondurarak üretir. */
  async ready(x, z) {
    for (let i = 0; i < WAITS && this.panel.running; i++) { if (i) await sleep(this.loadMs); const n = await this.panel.games.arena.count(`fill ${x - 6} ${SKY} ${z - 6} ${x + 6} ${SKY} ${z + 6} minecraft:air replace minecraft:barrier`); if (n !== -1) return n >= 0; }
    return false;
  }
  /** Yerin en üstü bulunur: görünmez bir askı oraya konur, yeri okunur ve sandık onun durduğu boşluğa yerleşir. Suya ve lava konmaz. */
  /** extra: içinde kesin olacak eşyalar; key: aynı anda birkaç sandık konurken askılar karışmasın. */
  async place(x, z, extra = [], key = '') {
    const TAG = `nearlan_sandik${key}`, STAND = `@e[type=minecraft:armor_stand,tag=${TAG}]`, { panel } = this, { games } = panel, send = (...l) => games.send(...l);
    // Haritayı hazırlayan ya da oyuncu burayı zaten açık tutuyorsa iş bitince bırakılmaz.
    const box = `${x} ${z} ${x} ${z}`, load = await panel.ask(`forceload add ${box}`, (s) => (/^(Marked |No chunks were marked)/.test(s) ? { ours: s.startsWith('Marked') } : undefined));
    if (!load) return null;
    try {
      if (!(await this.ready(x, z))) return null;
      send(`summon minecraft:armor_stand ${x} ${SKY} ${z} {Tags:["${TAG}"],Invisible:1b,NoGravity:1b,Marker:1b}`, `spreadplayers ${x} ${z} 0 6 false ${STAND}`);
      const l = await panel.ask(`data get entity @e[type=minecraft:armor_stand,tag=${TAG},limit=1] Pos`, (s) => { const m = /has the following entity data: \[(-?[\d.]+)d?, ?(-?[\d.]+)d?, ?(-?[\d.]+)d?\]$/.exec(s), p = m?.slice(1).map((v) => Math.floor(Number(v))); return s === 'No entity was found' ? { p: null } : p && Math.abs(p[0] - x) < 12 && Math.abs(p[2] - z) < 12 ? { p } : undefined; });
      const p = l?.[0].p;
      if (!p || p[1] >= SKY) return null;
      send(`setblock ${p.join(' ')} minecraft:chest`);
      if (!(await games.test(`if block ${p.join(' ')} minecraft:chest`))) return null;
      // Önce kesin olacaklar arkadaki gözlere konur, liste kalan boş gözleri doldurur.
      send(...extra.map((id, i) => `item replace block ${p.join(' ')} container.${26 - i} with ${id}`));
      if (await this.fill(p, extra.length)) return { x: p[0], y: p[1], z: p[2] };
      send(`setblock ${p.join(' ')} minecraft:air`);
      return null;
    } finally { send(`kill ${STAND}`, ...(load[0].ours ? [`forceload remove ${box}`] : [])); }
  }
  /** Eşyalar sandığa gerçekten konur (liste sandığa bağlanmaz): böylece herkese ayrı ganimet gösteren modlarda da ilk varan alır. */
  async fill(p, had = 0) {
    const { panel } = this, lists = (await this.loot())?.lists ?? [], at = p.join(' ');
    for (let i = 0, n = 0; i < FILLS && panel.running; i++) {
      const id = (i < FILLS - 1 && pickList(lists, this.random)) || LOOT[Math.floor(this.random() * LOOT.length)];
      await panel.ask(`loot insert ${at} loot ${id}`, (s) => (/^Dropped /.test(s) ? { on: true } : undefined), { ms: 1500 });
      n = (await panel.games.contents(at))?.length ?? 0;
      if (n - had >= FULL) return true;
      if (i === FILLS - 1) return n > 0;
    }
    return false;
  }
  view() { return { mods: this.known?.home === this.panel.mc.now?.dir ? this.known.mods : null, can: this.can, on: this.on, busy: this.busy, now: this.now && { x: this.now.x, y: this.now.y, z: this.now.z } }; }
}
