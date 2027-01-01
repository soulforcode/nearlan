// Herkesin elleri boş başladığı oyunda (Daralan Alan) oyuncuların kendi eşyaları burada durur.
// Eşya oyunun kendi komutuyla iki fıçıya kopyalanır, kopya sayılır, dünya diske yazılır; ancak ondan sonra oyuncunun üstü boşaltılır.
// Geri verirken de fıçılar, eşyalar oyuncuda görülüp dünya kaydedilmeden silinmez. Yarıda kalırsa oyuncu yeniden girince tamamlanır;
// sunucu kapanıp açıldıysa oyuncunun üstü hiç boşaltılmaz, eksikler boş gözlere konur.
import { bagsFromText } from './mc-items.js';

const BARREL = 'minecraft:barrel';
/** Oyuncudaki yer → fıçıdaki yer: [ad, kaçıncı fıçı, göz] */
export const SLOTS = [...Array.from({ length: 9 }, (_, i) => `hotbar.${i}`), ...Array.from({ length: 27 }, (_, i) => `inventory.${i}`), 'armor.feet', 'armor.legs', 'armor.chest', 'armor.head', 'weapon.offhand'].map((s, i) => [s, Math.floor(i / 27), i % 27]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (l) => l.map((x) => `${x.id} ${x.n}`).sort().join('|');

export class GameStash {
  constructor(games) { this.games = games; this.open = new Map(); }
  get panel() { return this.games.panel; }
  spots([x, y, z]) { return [[x, y, z], [x, y + 1, z]].map((p) => p.join(' ')); }
  /** Fıçıların içi; okunamadıysa null. */
  async inside(at) {
    const all = [];
    for (const p of this.spots(at)) { const l = await this.games.contents(p); if (!l) return null; all.push(...l); }
    return all;
  }
  /** Oyuncunun üstündekiler; tam okunamadıysa null. */
  async worn(name) {
    const inv = await this.panel.one(name, 'Inventory');
    if (inv === null) return null;
    const { ustunde } = bagsFromText({ inv, worn: this.panel.equip ? await this.panel.one(name, 'equipment') : null });
    return !ustunde.length && inv.replace(/\s/g, '') !== '[]' ? null : ustunde;
  }
  async save() {
    const { mc } = this.panel;
    while (mc.now?.saving) await mc.now.saving.catch(() => {});
    await mc.now?.light?.catch(() => {});
    const done = mc.saved(60000);
    this.games.send('save-all flush');
    return done.then((v) => v !== false, () => false);
  }
  /** Arka arkaya gelen kaydetme istekleri tek kayıtta toplanır: her kayıt sunucuyu bir an durdurur. */
  saveSoon() { return (this.soon ??= sleep(300).then(() => { this.soon = null; return this.save(); })); }
  /** Aynı bölgede birkaç kişinin fıçısı olabilir; bölge sonuncunun işi bitince bırakılır. */
  async hold(land) {
    const k = land.join(' '), had = this.open.get(k) ?? { n: 0, ours: this.games.arena.hold(land) };
    had.n++;
    this.open.set(k, had);
    await had.ours;
    return async () => { if (--had.n) return; this.open.delete(k); if (await had.ours) this.games.send(`forceload remove ${k}`); };
  }
  /** Kopyalar. Dönüş: fıçıya konan yığın sayısı; olmadıysa null. Oyuncunun üstüne dokunulmaz. */
  async put(name, at) {
    const { games } = this, spots = this.spots(at);
    await games.flush();
    for (const p of spots) { await this.panel.ask(`setblock ${p} ${BARREL} keep`, (s) => (/^(Changed the block|Could not set)/.test(s) ? {} : undefined)); if (!(await games.test(`if block ${p} ${BARREL}`))) return null; }
    const mine = await this.worn(name);
    if (!mine) return null;
    games.send(...SLOTS.map(([s, b, i]) => `item replace block ${spots[b]} container.${i} from entity ${name} ${s}`));
    const copy = await this.inside(at);
    return copy && key(copy) === key(mine) ? copy.length : null;
  }
  empty(name) { this.games.send(`clear ${name}`); }
  lines(name, at) { const spots = this.spots(at); return [`clear ${name}`, ...SLOTS.map(([s, b, i]) => `item replace entity ${name} ${s} from block ${spots[b]} container.${i}`)]; }
  /** Geri verir. Dönüş: tamamlandı mı. Fıçılar okunamıyorsa ya da eksik görünüyorsa oyuncunun üstüne dokunulmaz. */
  give(name, h) { return this.near(h, () => this.back(name, h)); }
  /** Önceki açılıştan kalan fıçılar: eşyalar zaten oyuncudaysa fıçı kalkar, üstü boşsa olduğu gibi, değilse boş gözlere konur. */
  settle(name, h) {
    return this.near(h, async () => {
      const { games, panel } = this, all = await this.read(name, h), now = all && await this.worn(name);
      if (!now) return false;
      if (key(now) !== key(all)) {
        if (!now.length) return this.back(name, h);
        const busy = new Set(now.map((x) => x.slot)), free = SLOTS.slice(0, 36).map((x) => x[0]).filter((_, i) => !busy.has(i)), sum = (l) => { const m = new Map(); for (const x of l) m.set(x.id, (m.get(x.id) ?? 0) + x.n); return m; }, spots = this.spots(h.bag);
        const from = []; for (const p of spots) for (const x of await games.contents(p) ?? []) from.push(`${p} container.${x.slot}`);
        if (from.length !== all.length || free.length < all.length) return false;
        games.send(...from.map((f, i) => `item replace entity ${name} ${free[i]} from block ${f}`));
        const then = sum(await this.worn(name) ?? []);
        for (const [id, n] of sum([...now, ...all])) if ((then.get(id) ?? 0) < n) return false;
      }
      return this.finish(name, h.bag);
    });
  }
  async near(h, job) {
    const c = [h.bag[0] >> 4, h.bag[2] >> 4].map((v) => v * 16), done = await this.hold([...c, ...c]);
    try { return await job(); } finally { await done(); }
  }
  here(name) { return this.panel.running && this.panel.con.people.has(name); }
  async read(name, { bag, n }) {
    let all = null;
    for (let i = 0; i < 40 && this.here(name) && !all; i++) { if (i) await sleep(this.games.loadMs); all = await this.inside(bag); }
    if (all?.length === n) return all;
    this.panel.note(`oyun: ${name} esyalari okunamadi (${all?.length ?? '-'} / ${n})`);
    return null;
  }
  /** Eşyalar oyuncudayken dünya kaydedilir, sonra fıçılar kalkar. */
  async finish(name, bag) {
    if (!(await this.saveSoon()) || !this.here(name)) return false;
    this.games.send(...this.spots(bag).map((p) => `setblock ${p} minecraft:air`));
    return true;
  }
  async back(name, h) {
    const { games } = this, { bag } = h, here = () => this.here(name), all = await this.read(name, h);
    if (!all) return false;
    for (let i = 0; i < 3 && here(); i++) {
      games.send(...this.lines(name, bag));
      const now = await this.worn(name);
      if (!now || key(now) !== key(all)) { await sleep(games.loadMs); continue; }
      return this.finish(name, bag);
    }
    return false;
  }
}
