// Gecenin özeti: sunucu açılırken Minecraft'ın kendi sayıları not edilir, kapanınca aradaki fark gösterilir.
import fs from 'node:fs/promises';
import path from 'node:path';
import { writeAtomic } from './mods.js';
import { knownPlayers } from './player-data.js';
import { allDetails, allKills, allStats } from './player-stats.js';

const SAME_NIGHT = 2 * 60 * 60000, SPREE = 15 * 60000, ZOMBIE = /zomb|husk|drowned/i, ID = /^[a-z0-9_.-]{1,60}:[a-z0-9_./-]{1,90}$/, FEATS = 5;
/** Ünvanlar öncelik sırasıyla; ilk dördü gösterilir. [ad, ölçü, en az] */
const TITLES = [['zombi', (p) => p.zombies, 10], ['avci', (p) => p.kills, 10, 'zombi'], ['maden', (p) => p.mined, 50], ['gezgin', (p) => p.walk, 300], ['talihsiz', (p) => p.deaths, 2], ['emektar', (p) => p.sec, 600]];

/** Gecenin akılda kalacak anı: üst üste ölmeler, kazanılan oyun ya da son başarım. */
export function momentOf(log, names) {
  const mine = log.filter((e) => names.has(e.name) || e.kind === 'oyunBitti');
  let best = null;
  for (const name of names) {
    const l = mine.filter((e) => e.kind === 'oldu' && e.name === name);
    for (let i = 0; i < l.length; i++) {
      const run = l.slice(i).filter((e) => e.at - l[i].at <= SPREE);
      if (run.length < 3 || run.length <= (best?.n ?? 0)) continue;
      const by = new Set(run.map((e) => / by (.{1,60}?)(?: using .*| whil(?:e|st) .*)?$/.exec(e.text ?? '')?.[1] ?? null));
      best = { kind: 'olum', name, n: run.length, min: Math.max(1, Math.round((run.at(-1).at - run[0].at) / 60000)), by: by.size === 1 ? [...by][0] : null };
    }
  }
  if (best) return best;
  const won = mine.filter((e) => e.kind === 'oyunBitti' && e.name).at(-1), feat = mine.filter((e) => e.kind === 'basarim').at(-1);
  return won ? { kind: 'oyun', name: won.name, mode: won.mode, side: won.side } : feat ? { kind: 'basarim', name: feat.name, text: feat.text } : null;
}

/** İki sayım arasında artanlar: [[kimlik, n]] */
const gain = (now, was) => Object.entries(now ?? {}).map(([k, n]) => [k, n - (was?.[k] ?? 0)]).filter(([k, n]) => ID.test(k) && n > 0);
/** Herkesinki toplanınca en çok olan: [kimlik, n] ya da null */
function most(lists) {
  const all = new Map();
  for (const [k, n] of lists.flat()) all.set(k, (all.get(k) ?? 0) + n);
  return [...all].sort((a, b) => b[1] - a[1])[0] ?? null;
}

/** base ve son: { who, kills, more }; players: [{ id, name }]. Kayda değer bir oyun yoksa null. */
export function sumUp({ base, end, players, log = [], ms, minSec = 300 }) {
  const people = players.filter((p) => end.who[p.id]).map(({ id, name }) => {
    const was = base.who[id] ?? [], [sec, deaths, mined, kills, walk] = end.who[id].map((v, i) => Math.max(0, v - (was[i] ?? 0)));
    const slain = gain(end.kills[id], base.kills[id]), of = (k) => gain(end.more?.[id]?.[k], base.more?.[id]?.[k]);
    return { name, sec, deaths, mined, kills, walk, zombies: slain.reduce((s, [k, n]) => s + (ZOMBIE.test(k) ? n : 0), 0), slain, dug: of('mined'), by: of('by') };
  }).filter((p) => p.sec >= Math.min(60, minSec) && p.sec <= ms / 1000 + 300); // kaydı başka kimlikten taşınan kişinin eski sayıları bu geceye yazılmaz
  if (!people.some((p) => p.sec >= minSec)) return null;
  const titles = [];
  for (const [k, of, least, not] of TITLES) {
    if (titles.length === 4 || titles.some((x) => x.k === not)) continue;
    const top = [...people].sort((a, b) => of(b) - of(a) || b.sec - a.sec)[0];
    if (of(top) >= least) titles.push({ k, name: top.name, n: of(top) });
  }
  people.sort((a, b) => b.sec - a.sec);
  const sum = (k) => people.reduce((s, p) => s + p[k], 0), top = (k) => most(people.map((p) => p[k])), names = new Set(people.map((p) => p.name)), feats = log.filter((e) => e.kind === 'basarim' && names.has(e.name));
  return { ms, titles, people: [...names], rows: people.map(({ name, sec, kills, mined, walk, deaths }) => ({ name, sec, kills, mined, walk, deaths })), total: { kills: sum('kills'), mined: sum('mined'), walk: sum('walk'), deaths: sum('deaths') }, most: { kills: top('slain'), mined: top('dug'), by: top('by') }, feats: { n: feats.length, list: feats.slice(-FEATS).map(({ name, text, at }) => ({ name, text, at })) }, moment: momentOf(log, names) };
}

export class NightRecap {
  constructor({ panel, minSec = 300 }) { Object.assign(this, { panel, minSec, result: null, base: null, skip: false }); }
  file(id) { return path.join(this.panel.root, `${id}-gece.json`); }
  async read(world) { return { who: await allStats(world), kills: await allKills(world), more: await allDetails(world) }; }
  /** Sunucu kısa süre önce kapandıysa aynı gece sürer: yeniden başlatınca sayılar sıfırlanmaz. */
  async begin() {
    this.result = null;
    this.skip = false;
    const { panel } = this, { id } = panel, t = panel.now(), dir = panel.mc.now?.dir, j = await fs.readFile(this.file(id), 'utf8').then(JSON.parse).catch(() => null);
    const same = j?.who && j.kills && j.more && Array.isArray(j.log) && t - j.closed < SAME_NIGHT;
    const base = same ? { who: j.who, kills: j.kills, more: j.more, log: j.log.slice(-300), ms: Number(j.ms) || 0 } : { ...await this.read(path.join(dir, 'world')), log: [], ms: 0 };
    if (panel.id === id) this.base = { ...base, id, at: t };
  }
  note(e) { if (this.base && ['oldu', 'basarim', 'oyunBitti'].includes(e.kind)) this.base.log = [...this.base.log, e].slice(-300); }
  /** Sunucu kapandı, dünya henüz yerine konmadı. */
  async close(now) {
    const { base, panel } = this;
    this.base = null;
    if (!base || base.id !== now.m?.id) return;
    const t = panel.now(), ms = base.ms + t - base.at, end = await this.read(path.join(now.dir, 'world'));
    await fs.mkdir(panel.root, { recursive: true });
    await writeAtomic(this.file(base.id), JSON.stringify({ closed: t, ms, who: base.who, kills: base.kills, more: base.more, log: base.log }));
    if (this.skip || now.passing || now.discard) return;
    const r = sumUp({ base, end, players: await knownPlayers(now.dir), log: base.log, ms, minSec: this.minSec }), R = panel.getAgent()?.room, look = R ? panel.map.match(R) : () => ({ id: null });
    if (!r) return;
    this.result = { ...r, at: t, world: now.m.name, day: panel.day ?? null, faces: Object.fromEntries(r.people.map((n) => [n, look(n).id])) };
    panel.changed();
  }
  hide() { this.result = null; this.panel.changed(); }
}
