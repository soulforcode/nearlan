// Mod değişiklik günlüğü: hangi mod ne zaman eklendi, çıkarıldı ya da güncellendi. Yalnız bu bilgisayarda durur.
import fs from 'node:fs/promises';
import path from 'node:path';
import { writeAtomic } from './disk.js';

const KEEP = 300, s = (x, n = 80) => String(x ?? '').slice(0, n);
/** Karşılaştırılacak hâl: kimlik → { title, number, version, on } */
export const listOf = ({ mods = [], hand = [] }, open = null) => new Map([...mods.map((m) => [m.project, { title: m.title, number: m.number, version: m.version }]), ...hand.map((h) => [`elle:${h.id}`, { title: h.title, number: h.number, version: h.sha512, off: h.paused === true || (open !== null && !open.has(h.file)) }])]);
/** [tür, ad, eski sürüm, yeni sürüm] */
export function changes(a, b) {
  const out = [];
  for (const [k, y] of b) {
    const x = a.get(k);
    if (!x) out.push(['ekle', s(y.title), null, s(y.number, 40)]);
    else if (x.version !== y.version) out.push(['guncelle', s(y.title), s(x.number, 40), s(y.number, 40)]);
    else if (Boolean(x.off) !== Boolean(y.off)) out.push([y.off ? 'kapat' : 'ac', s(y.title), null, s(y.number, 40)]);
  }
  for (const [k, x] of a) if (!b.has(k)) out.push(['cikar', s(x.title), s(x.number, 40), null]);
  const order = ['ekle', 'guncelle', 'cikar', 'kapat', 'ac'];
  return out.sort((p, q) => order.indexOf(p[0]) - order.indexOf(q[0]) || p[1].localeCompare(q[1]));
}
export class ModLog {
  constructor({ dataDir, now = Date.now }) { Object.assign(this, { file: path.join(dataDir, 'mod-gunluk.json'), now, list: [] }); }
  async load() { const l = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => []); this.list = (Array.isArray(l) ? l : []).filter((x) => Number.isFinite(x?.at) && Array.isArray(x.list)).slice(-KEEP); }
  /** Bir dakika içinde art arda yapılanlar tek kayıtta toplanır. */
  async record(before, after, { mc = null, back = false } = {}) {
    const l = changes(before, after), last = this.list.at(-1), now = this.now();
    if (!l.length) return;
    if (last && now - last.at < 60000 && !back && !last.back && !l.some(([, t]) => last.list.some(([, x]) => x === t))) Object.assign(last, { at: now, list: [...last.list, ...l] });
    else this.list = [...this.list, { at: now, mc, ...(back ? { back: true } : {}), list: l }].slice(-KEEP);
    await writeAtomic(this.file, JSON.stringify(this.list));
  }
  view() { return this.list.slice(-100).reverse(); }
}
