// "Son çalışan düzen": oyun bir süre sorunsuz çalışınca mod listesi hatırlanır. Sonra eklenenler oyunu çökertirse tek tıkla o listeye dönülür.
// Oyunun günlüğünden yalnız başlangıç saati okunur; hiçbir şey bilgisayardan çıkmaz.
import fs from 'node:fs/promises';
import path from 'node:path';
import { writeAtomic } from './disk.js';

const ENOUGH = 10 * 60000, DAY = 864e5, KEEP = 6, SAME = 2, NEAR = 2000, REST = 5 * 60000;
const byName = (a, b) => (a < b ? -1 : 1);
/** Günlüğün ilk satırındaki saatten oyunun açıldığı an. Forge tarihi de yazar, Fabric yalnız saati. */
export function startOf(head, end) {
  const m = /^\[(?:[^\]\s]+ )?(\d{2}):(\d{2}):(\d{2})/.exec(head);
  if (!m) return null;
  const d = new Date(end);
  d.setHours(Number(m[1]), Number(m[2]), Number(m[3]), 0);
  return d.getTime() > end ? d.getTime() - DAY : d.getTime();
}
const signOf = (mods, files) => JSON.stringify([mods.map((m) => `${m.project} ${m.version}`).sort(byName), files.map((f) => f.file.toLowerCase()).sort(byName)]);

export class LastGood {
  constructor({ dataDir, mods, enough = ENOUGH }) { Object.assign(this, { file: path.join(dataDir, 'son-calisan.json'), mods, enough, list: [], seen: 0 }); }
  async load() {
    const l = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null);
    this.list = (Array.isArray(l) ? l : []).filter((x) => typeof x?.key === 'string' && typeof x.sign === 'string' && Number.isFinite(x.run) && Number.isFinite(x.at) && Array.isArray(x.mods) && Array.isArray(x.files)).slice(0, KEEP);
  }
  save() { return fs.mkdir(path.dirname(this.file), { recursive: true }).then(() => writeAtomic(this.file, JSON.stringify(this.list))); }
  /** Başka klasör, sürüm, yükleyici ya da mod paketi ayrı sayılır; geri dönüş bunları değiştirmez. */
  get key() { const { mc, type, pack } = this.mods.state; return [this.mods.dir, mc, type, pack?.version ?? ''].join('|'); }
  /** Nearlan'ın listesinde olmayan ama oyunun yüklediği dosyalar. */
  files() { const { mods: M } = this; return [...M.state.hand.filter((h) => M.handOn?.has(h.file)).map((h) => ({ file: h.file, title: h.title })), ...M.info.foreign.map((file) => ({ file, title: file.replace(/\.jar$/i, '') }))]; }
  get top() { const { key } = this; return this.list.find((x) => x.key === key) ?? null; }

  /** Son oyunun açılış ve en son yazma anı. */
  async run() {
    const f = path.join(this.mods.dir, 'logs', 'latest.log'), s = await fs.stat(f).catch(() => null);
    if (!s?.isFile()) return null;
    const fh = await fs.open(f, 'r');
    try { const b = Buffer.alloc(64), { bytesRead } = await fh.read(b, 0, 64, 0), start = startOf(b.toString('utf8', 0, bytesRead), s.mtimeMs); return start && { start, end: s.mtimeMs }; } finally { await fh.close(); }
  }
  /** Oyun yeterince uzun çalıştıysa listeyi hatırlar. crashed: bilinen son çökmenin anı. */
  async look(crashed = 0) {
    const s = await fs.stat(path.join(this.mods.dir, 'logs', 'latest.log')).catch(() => null);
    if (!s || s.mtimeMs === this.seen || this.mods.busy) return false;
    this.seen = s.mtimeMs;
    const r = await this.run(), changed = this.mods.log.list.at(-1)?.at ?? 0;
    // Oyun açıkken değişen liste denenmiş sayılmaz; çöken oyunun listesi de çalışan sayılmaz.
    if (!r || r.end - r.start < this.enough || changed > r.start || crashed >= r.start) return false;
    if (this.checked?.start === r.start && r.end - this.checked.end < REST) return false; // oyun açıkken klasöre sık sık bakılmaz
    this.checked = r;
    await this.mods.scan().catch(() => {});
    const { mc, type, loader, mods } = this.mods.state, files = this.files(), { key } = this, sign = signOf(mods, files);
    if (!mods.length && !files.length) return false;
    const old = this.list.find((x) => x.key === key && x.sign === sign);
    const next = old ? { ...old, at: r.end } : { key, sign, run: r.start, at: r.end, mc, type, loader, mods: structuredClone(mods), files }, n = new Map();
    this.list = [next, ...this.list.filter((x) => x !== old)].filter((x) => { n.set(x.key, (n.get(x.key) ?? 0) + 1); return n.get(x.key) <= SAME; }).slice(0, KEEP);
    await this.save();
    return true;
  }
  /** Oyun çöktü: liste ilk kez bu oyunda çalışan sayıldıysa artık sayılmaz, bir öncekine dönülür. */
  async crashed(at) {
    const r = await this.run().catch(() => null);
    if (!r || r.start > at) return;
    const left = this.list.filter((x) => Math.abs(x.run - r.start) > NEAR);
    if (left.length !== this.list.length) { this.list = left; await this.save(); }
  }

  /** Şimdiki listeyle son çalışan arasındaki fark. Fark yoksa null. */
  plan() {
    const g = this.top;
    if (!g) return null;
    const S = this.mods.state, files = this.files();
    if (g.sign === signOf(S.mods, files)) return null;
    const was = new Map(g.mods.map((m) => [m.project, m])), now = new Map(S.mods.map((m) => [m.project, m])), low = (l) => new Set(l.map((f) => f.file.toLowerCase())), had = low(g.files), has = low(files), known = new Map(S.hand.map((h) => [h.file.toLowerCase(), h]));
    const gone = S.mods.filter((m) => !was.has(m.project)), back = g.mods.filter((m) => !now.has(m.project)), change = S.mods.filter((m) => was.has(m.project) && was.get(m.project).version !== m.version);
    const off = files.filter((f) => !had.has(f.file.toLowerCase())), missing = g.files.filter((f) => !has.has(f.file.toLowerCase())), on = missing.filter((f) => known.has(f.file.toLowerCase()) || this.mods.off?.has(f.file.toLowerCase()));
    if (!gone.length && !back.length && !change.length && !off.length && !on.length) return null;
    return { good: g, listed: gone.length + back.length + change.length > 0, gone, back, change, off, on, lost: missing.filter((f) => !on.includes(f)) };
  }
  view() {
    const p = this.plan(), names = (l) => { const own = l.filter((m) => !m.auto); return (own.length ? own : l).map((x) => String(x.title).slice(0, 80)); };
    return p && { at: Math.round(p.good.at), gone: names([...p.gone, ...p.off]), back: names([...p.back, ...p.on]), change: names(p.change), lost: names(p.lost) };
  }
}
