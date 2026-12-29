// Birlikte sorun çıkardığı bilinen modlar. Üç kaynak var: modun kendi dosyasında yazan, Modrinth sayfasında yazan ve aşağıdaki kısa liste.
import { allows } from './mod-file.js';

const bare = (s) => String(s ?? '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]/g, '');
/** Modun kimliği ya da sayfasındaki adı. */
const NAMES = {
  optifine: ['optifine', 'optifabric'], sodium: ['sodium'], embeddium: ['embeddium'], rubidium: ['rubidium'], iris: ['iris', 'irisshaders'], oculus: ['oculus'], lithium: ['lithium'], canary: ['canary'], radium: ['radium', 'radiumreforged'],
  starlight: ['starlight'], phosphor: ['phosphor'], corgilib: ['corgilib'], trees: ['ohthetreesyoullgrow'], divinerpg: ['divinerpg'],
};
/** upTo: sorunun görüldüğü en yeni sürümler; daha yenisinde uyarılmaz. */
const RULES = [
  ...['sodium', 'embeddium', 'rubidium', 'iris', 'oculus'].map((x) => ({ mods: ['optifine', x], why: 'ayni' })),
  { mods: ['rubidium', 'embeddium'], why: 'ayni' }, { mods: ['lithium', 'canary'], why: 'ayni' }, { mods: ['lithium', 'radium'], why: 'ayni' }, { mods: ['canary', 'radium'], why: 'ayni' }, { mods: ['starlight', 'phosphor'], why: 'ayni' }, { mods: ['iris', 'oculus'], why: 'ayni' },
  { mods: ['corgilib', 'trees'], why: 'bellek', upTo: ['4.0.3.6', '1.7.4'] },
  { mods: ['divinerpg'], why: 'portal', upTo: ['1.10.7.5'] },
];
/** "Forge-1.20.1-4.0.3.6" yazısındaki son sürüm numarası. */
const digits = (s) => (String(s ?? '').match(/\d+(?:\.\d+)+/g)?.at(-1) ?? '').split('.').map(Number);
function newer(a, b) { const x = digits(a), y = digits(b); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; }
const isOne = (m, k) => [...(m.ids ?? [])].some((id) => NAMES[k].includes(bare(id))) || NAMES[k].includes(bare(m.title));

/**
 * mods: [{ title, number, file?, project?, ids?, breaks?: [{ id, range }], against?: [Modrinth kimliği] }]
 * Dönüş: [{ key, why, mods: [{ title, file, project }] }]; why: ayni, istemiyor, bellek, portal
 */
export function findClashes(mods) {
  const out = new Map(), add = (why, list) => { const key = `${why}:${list.map((m) => m.project ?? m.file ?? m.title).sort().join('+')}`, pair = list.map((m) => m.title).sort().join('+'); if (![...out.values()].some((x) => x.pair === pair)) out.set(key, { key, why, pair, mods: list.map(({ title, file = null, project = null }) => ({ title, file, project })) }); };
  for (const r of RULES) {
    const got = r.mods.map((k) => mods.find((m) => isOne(m, k)));
    if (got.includes(undefined) || new Set(got).size < got.length || r.upTo?.some((v, i) => newer(got[i].number, v))) continue;
    add(r.why, got);
  }
  for (const m of mods) {
    for (const p of m.against ?? []) { const other = mods.find((x) => x !== m && x.project === p); if (other) add('istemiyor', [m, other]); }
    for (const b of m.breaks ?? []) {
      const other = mods.find((x) => x !== m && x.ids?.has(b.id));
      // Aralık anlaşılamıyorsa kişi boşuna uyarılmaz.
      if (other && (b.range === null || allows(b.range, /^\d+(\.\d+)*/.exec(other.number ?? '')?.[0] ?? '') === true)) add('istemiyor', [m, other]);
    }
  }
  return [...out.values()].map(({ pair, ...x }) => x);
}
