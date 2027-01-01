// Kendi alanında oynanan oyunlar: Bomba, Sumo, Tepenin Kralı, Zombi Dalgası ve Daralan Alan.
// Her oyun: begin (alan hazır, herkes yerinde), step (saniyede birkaç kez), bar (üstteki çubuk), isteğe bağlı died ve left.
// slow: saniyede bir bakmak yeter. g: McGames, G: süren oyun, G.at: zeminin ortası [x, y, z]
import { arrow } from './route.js';

export const WAVE_TAG = 'nearlan_dalga';
const FACE = (dx, dz) => (Math.atan2(-dx, dz) * 180) / Math.PI, BOOM = 'minecraft:entity.generic.explode';
/** Ortanın çevresinde eşit aralıklı duruş yerleri, yüz ortaya dönük. */
export const spot = ([x, y, z], i, n, r, up = 1) => { const a = (2 * Math.PI * i) / n, dx = Math.round(Math.cos(a) * r), dz = Math.round(Math.sin(a) * r); return [x + dx + 0.5, y + up, z + dz + 0.5, Math.round(FACE(-dx, -dz)), 0]; };
const mixed = (l, random) => l.map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const all = (g, G, r, up) => { const l = g.of('oyunda'); l.forEach((n, i) => g.enter(n, spot(G.at, i, l.length, r, up))); };
const num = (n) => Math.max(0, Math.ceil(n));

const bomba = {
  /** Bomba sürekli gösterilen kişide durur; dokunulan alır, süre bitince elinde kalan çıkar. */
  begin(g, G) { all(g, G, 9); G.s = { holder: null, from: null, turn: 0, next: g.panel.now() + g.sec(5) }; for (const n of g.of('oyunda')) g.title(n, g.words.hazirOl(), g.words.anlat('bomba')); },
  async step(g, G, t) {
    const { s } = G, men = g.of('oyunda');
    if (men.length < 2) { g.win(men); return; }
    if (s.holder && !men.includes(s.holder)) Object.assign(s, { holder: null, next: t + g.sec(3) });
    if (!s.holder) { if (t >= s.next) this.pass(g, G, t, men[Math.floor(g.random() * men.length)], true); return; }
    if (t >= G.until) { this.burst(g, G, t); return; }
    for (const n of men) if (n !== s.holder && !(n === s.from && t < s.free) && await g.touch(s.holder, n, 2.5)) { if (g.G === G && G.phase === 'oyna') this.pass(g, G, g.panel.now(), n); return; }
  },
  pass(g, G, t, name, fresh = false) {
    const { s } = G, w = g.words;
    if (fresh) { s.turn++; G.full = g.sec(Math.max(8, G.min - 3 * (s.turn - 1))); G.until = t + G.full; } else g.send(`effect clear ${s.holder} minecraft:glowing`, `effect clear ${s.holder} minecraft:speed`);
    Object.assign(s, { from: s.holder, free: t + g.sec(3), holder: name });
    g.send(`effect give ${name} minecraft:glowing 60 0 true`, `effect give ${name} minecraft:speed 60 0 true`);
    g.title(name, w.bombaSende(), w.bombaAt());
    g.panel.tell(w.bombaKimde(name));
    g.panel.changed();
  },
  burst(g, G, t) {
    const { s } = G, who = s.holder;
    g.send(`execute at ${who} run particle minecraft:explosion_emitter ~ ~1 ~`, `execute at ${who} run playsound ${BOOM} master @a`);
    Object.assign(s, { holder: null, from: null, next: t + g.sec(4) });
    g.panel.tell(g.words.bombaPatladi(who));
    g.bench(who);
  },
  bar: (g, G, t) => (G.s.holder ? [g.words.cubukBomba(G.s.holder, num((G.until - t) / g.sec(1))), G.until - t, G.full] : [g.words.hazirOl(), 1, 1]),
};

const sumo = {
  /** Seçilen iki kişi ya da herkes sırayla; kaybeden çıkar, kazanan kuyruğun sonuna geçer. */
  begin(g, G) {
    const men = g.of('oyunda'), pick = [G.pick, G.rival].filter((n) => men.includes(n)), rest = mixed(men.filter((n) => !pick.includes(n)), g.random);
    G.s = { line: G.all ? [...pick, ...rest] : [...pick, ...rest].slice(0, 2), pair: [], wins: {}, r: 6, on: false, next: 0 };
    for (const n of men) g.bench(n, G.s.line.includes(n) ? 'sirada' : 'izliyor');
    this.match(g, G, g.panel.now());
  },
  match(g, G, t) {
    const { s } = G;
    s.line = s.line.filter((n) => G.men.get(n).role === 'sirada');
    if (s.line.length < 2) { g.win(s.line); return; }
    s.pair = s.line.splice(0, 2);
    s.wins = Object.fromEntries(s.pair.map((n) => [n, 0]));
    g.panel.tell(g.words.sumoMac(...s.pair));
    this.round(g, G, t);
  },
  round(g, G, t) {
    const { s } = G;
    if (s.r !== 6) { s.r = 6; g.floor(G, 'sumo'); }
    this.stand(g, G);
    for (const n of s.pair) g.title(n, g.words.hazirOl(), g.words.anlat('sumo'));
    Object.assign(s, { on: false, next: t + g.sec(4) });
    G.full = g.sec(60);
    G.until = s.next + G.full;
    g.panel.changed();
  },
  stand(g, G) { G.s.pair.forEach((n, i) => { g.enter(n, spot(G.at, i, 2, 3)); g.send(`effect give ${n} minecraft:slowness 3 9 true`); }); },
  async step(g, G, t) {
    const { s } = G, gone = s.pair.filter((n) => G.men.get(n).role !== 'oyunda');
    if (gone.length) { this.over(g, G, t, s.pair.find((n) => !gone.includes(n)) ?? null, gone); return; }
    if (!s.on) {
      if (t < s.next) return;
      if (s.pair.some((n) => s.wins[n] >= G.min)) { this.over(g, G, t, s.pair.find((n) => s.wins[n] >= G.min), s.pair.filter((n) => s.wins[n] < G.min)); return; }
      if (s.fell) { s.fell = false; this.round(g, G, t); return; }
      this.stand(g, G);
      for (const n of s.pair) { g.send(`effect clear ${n} minecraft:slowness`); g.title(n, g.words.basla()); }
      Object.assign(s, { on: true, from: t, seen: t + g.sec(1) });
      return;
    }
    const at = s.pair.map((n) => [n, g.where(n)]), low = at.filter(([, p]) => p && t > s.seen && (p.d !== 0 || p.y < G.at[1])).sort((a, b) => a[1].y - b[1].y);
    if (low.length) {
      const lost = low[0][0], won = s.pair.find((n) => n !== lost);
      s.wins[won]++;
      g.panel.tell(g.words.sumoRaunt(won, s.pair.map((n) => s.wins[n]).join(' - ')));
      this.stand(g, G);
      Object.assign(s, { on: false, fell: true, next: t + g.sec(3) });
      g.panel.changed();
      return;
    }
    // Uzayan karşılaşmada platform kenardan küçülür.
    const r = Math.max(2, 6 - Math.max(0, Math.floor((t - s.from) / g.sec(15)) - 1));
    if (r < s.r) { g.send(...g.rim(G, s.r, r)); s.r = r; }
    await g.empty(G, t);
  },
  over(g, G, t, won, lost) {
    const { s } = G;
    for (const n of lost) if (G.men.get(n).role === 'oyunda') g.bench(n);
    s.fell = false;
    if (won) { g.bench(won, 'sirada'); s.line.push(won); }
    s.pair = [];
    this.match(g, G, t);
  },
  bar: (g, G, t) => (G.s.pair.length ? [G.s.pair.map((n) => `${n} ${G.s.wins[n]}`).join(' - '), G.s.on ? G.until - t : 1, G.s.on ? G.full : 1] : [g.words.hazirOl(), 1, 1]),
  score: (G, n) => G.s?.wins[n] ?? null,
};

const tepe = {
  begin(g, G) { all(g, G, 9); G.s = { points: {}, king: null, at: g.panel.now() }; G.full = G.min * g.minute; G.until = g.panel.now() + G.full; for (const n of g.of('oyunda')) g.title(n, g.words.basla(), g.words.anlat('tepe')); },
  async step(g, G, t) {
    const { s } = G, men = g.of('oyunda'), ms = Math.min(g.sec(3), t - s.at);
    s.at = t;
    const best = () => { const top = Math.max(...men.map((n) => s.points[n] ?? 0)); return top > 0 ? men.filter((n) => (s.points[n] ?? 0) === top) : []; };
    if (men.length < 2) { g.win(men); return; }
    if (t >= G.until) { g.win(best()); return; }
    const up = men.filter((n) => { const p = g.where(n); return p?.d === 0 && p.y >= G.at[1] + 4 && Math.abs(p.x - G.at[0] - 0.5) <= 3 && Math.abs(p.z - G.at[2] - 0.5) <= 3; }), king = up.length === 1 ? up[0] : null;
    if (king) s.points[king] = (s.points[king] ?? 0) + ms; // tepede iki kişi varken süre kimseye işlemez
    if (king !== s.king) { s.king = king; if (king) g.panel.tell(g.words.tepeKral(king)); g.panel.changed(); }
  },
  bar: (g, G, t) => [g.words.cubukTepe(G.s.king, G.s.king ? num((G.s.points[G.s.king] ?? 0) / g.sec(1)) : 0, g.clock((G.until - t) / g.minute * 60000)), G.until - t, G.full],
  score: (G, n, g) => (G.s ? num((G.s.points[n] ?? 0) / g.sec(1)) : null),
};

const dalga = {
  slow: true,
  begin(g, G) { all(g, G, 3); G.s = { wave: 0, alive: 0, of: 0, next: g.panel.now() + g.sec(6), look: 0 }; for (const n of g.of('oyunda')) g.title(n, g.words.hazirOl(), g.words.anlat('dalga')); },
  async step(g, G, t) {
    const { s } = G, men = g.of('oyunda');
    if (!men.length) { g.win([], 'zombi'); return; }
    if (s.next) { if (t >= s.next) await this.spawn(g, G, men.length); return; }
    if (t - s.look < g.sec(0.9)) return;
    s.look = t;
    const l = await g.panel.ask(`execute if entity @e[tag=${WAVE_TAG}]`, (x) => { const m = /^Test passed[.,] [Cc]ount: (\d+)$/.exec(x); return m ? { n: Number(m[1]) } : /^Test failed/.test(x) ? { n: 0 } : undefined; });
    if (g.G !== G || G.phase !== 'oyna' || !l) return;
    if (s.alive !== l[0].n) { s.alive = l[0].n; g.panel.changed(); }
    if (!s.alive) {
      if (s.wave >= G.min) { g.win(g.of('oyunda')); return; }
      s.next = t + g.sec(8);
      g.panel.tell(g.words.dalgaBitti(s.wave, G.min));
      g.send(...g.of('oyunda').map((n) => `effect give ${n} minecraft:regeneration 6 2 true`));
    } else if (!s.lit && t - s.from > g.sec(45)) { s.lit = true; g.send(`effect give @e[tag=${WAVE_TAG}] minecraft:glowing 600 0 true`); } // köşede kalan görünsün
  },
  async spawn(g, G, men) {
    const { s } = G, n = Math.min(40, Math.round((3 + 2 * (s.wave + 1)) * (0.6 + 0.4 * men))), mobs = (await g.panel.crate.loot())?.mobs ?? [];
    if (g.G !== G || G.phase !== 'oyna') return;
    Object.assign(s, { wave: s.wave + 1, next: null, of: n, alive: n, lit: false, from: g.panel.now(), look: g.panel.now() });
    // Modlardaki zombiler de karışır; sunucunun çıkaramadığı bir daha denenmez.
    s.mobs ??= mobs;
    const plain = [], body = (i) => { const [x, y, z] = spot(G.at, i, n, 13 - (i % 3)); return `${x} ${y} ${z} {Tags:["${WAVE_TAG}"],PersistenceRequired:1b}`; };
    await g.flush();
    for (let i = 0; i < n; i++) {
      const id = s.wave > 1 && i % 3 === 2 && s.mobs.length ? s.mobs[Math.floor(g.random() * s.mobs.length)] : null;
      if (id) {
        const ok = await g.panel.ask(`summon ${id} ${body(i)}`, (x2) => (/^Summoned new /.test(x2) ? { on: true } : /^Unable to summon/.test(x2) ? { on: false } : undefined), { ms: 1500 });
        if (g.G !== G || G.phase !== 'oyna') return;
        if (ok?.[0].on) continue;
        s.mobs = s.mobs.filter((m) => m !== id);
      }
      plain.push(`summon minecraft:${i % 5 === 4 ? 'zombie' : 'husk'} ${body(i)}`);
    }
    if (g.G !== G || G.phase !== 'oyna') return;
    g.send(...plain);
    for (const x of g.of('oyunda')) g.title(x, g.words.dalgaNo(s.wave), g.words.dalgaKac(n));
    g.panel.changed();
  },
  died: (g, G, n) => { g.panel.tell(g.words.elendi(n)); g.bench(n); },
  bar: (g, G) => (G.s.next ? [g.words.dalgaBekle(G.s.wave + 1, G.min), 1, 1] : [g.words.cubukDalga(G.s.wave, G.min, G.s.alive), G.s.alive, Math.max(1, G.s.of)]),
};

/** Sandıklarda kesin çıkan başlangıç eşyaları; gerisi modların listelerinden gelir. */
const KIT = ['stone_sword', 'iron_sword', 'bow', 'arrow 16', 'shield', 'leather_chestplate', 'iron_axe', 'bread 6', 'golden_apple', 'iron_helmet', 'cooked_beef 5', 'crossbow'].map((x) => `minecraft:${x}`);
export const daralanKit = (random, n) => mixed(KIT, random).slice(0, n);
const daralan = {
  field: true,
  slow: true,
  begin(g, G) {
    const t = g.panel.now(), [x, y, z] = G.at, men = g.of('oyunda');
    G.full = G.min * g.minute;
    G.until = t + G.full;
    G.s = { from: t, size: G.half * 2, seen: new Map(men.map((n) => [n, new Set()])), told: false, wall: 0, hint: 0 };
    g.send(`worldborder center ${x + 0.5} ${z + 0.5}`, `worldborder set ${G.s.size}`, 'worldborder damage amount 0');
    for (const n of men) {
      g.enter(n, [x + 0.5, y + 60, z + 0.5, 0, 0]);
      g.send(`tag ${n} add nearlan_oyun`, `effect give ${n} minecraft:slow_falling 15 0 true`, `effect give ${n} minecraft:resistance 20 4 true`, `effect give ${n} minecraft:instant_health 1 5 true`, `effect give ${n} minecraft:saturation 5 0 true`);
      g.title(n, g.words.basla(), g.words.anlat('daralan'));
    }
    g.send(`spreadplayers ${x} ${z} 5 12 false @a[tag=nearlan_oyun]`, 'tag @a[tag=nearlan_oyun] remove nearlan_oyun');
  },
  async step(g, G, t) {
    const { s } = G, men = g.of('oyunda');
    if (men.length < 2 || t >= G.until + g.sec(120)) { g.win(men); return; }
    const gone = (t - s.from) / G.full, wide = G.half * 2;
    if (gone > 0.4 && t - s.wall >= g.sec(0.9)) {
      s.wall = t;
      if (!s.told) { s.told = true; g.panel.tell(g.words.alanDaraliyor()); for (const n of men) g.title(n, g.words.alanDaraliyor()); }
      const size = Math.round(gone <= 1 ? wide - ((wide - 24) * (gone - 0.4)) / 0.6 : Math.max(6, 24 - (18 * (t - G.until)) / g.sec(60)));
      if (size < s.size) { s.size = size; g.send(`worldborder set ${size}`); }
    }
    if (t - s.hint < g.sec(0.9)) return;
    s.hint = t;
    g.con.ask('execute as @a run data get entity @s Rotation');
    for (const n of men) {
      const p = g.where(n), seen = s.seen.get(n);
      if (p?.d !== 0) continue;
      // Sınırın kendi hasarı kapalı: oyunda olmayan ve evinde duran kişiye de zarar verirdi. Dışarıda kalan oyuncu solar.
      if (Math.max(Math.abs(p.x - G.at[0] - 0.5), Math.abs(p.z - G.at[2] - 0.5)) > s.size / 2 + 1) g.send(`effect give ${n} minecraft:wither 2 1 true`);
      const l = G.crates.map((c, i) => [Math.round(Math.hypot(c[0] + 0.5 - p.x, c[2] + 0.5 - p.z)), c, i]).filter(([d, c, i]) => { if (d <= 4) seen.add(i); return !seen.has(i) && Math.abs(c[0] - G.at[0]) < s.size / 2 && Math.abs(c[2] - G.at[2]) < s.size / 2; }).sort((a, b) => a[0] - b[0])[0];
      if (!l) continue;
      g.actionbar(n, `${arrow(p, { x: l[1][0] + 0.5, z: l[1][2] + 0.5 }, p.yaw)} ${g.words.yakinSandik(l[0])}`);
    }
  },
  died: (g, G, n) => { g.panel.tell(g.words.elendi(n)); g.bench(n); },
  bar: (g, G, t) => [g.words.cubukAlan(g.of('oyunda').length, G.s.size, g.clock(Math.max(0, G.until - t) / g.minute * 60000)), G.until - t, G.full],
};

export const RULES = { bomba, sumo, tepe, dalga, daralan };
