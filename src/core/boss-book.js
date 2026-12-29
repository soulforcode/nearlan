// Boss listesi: hangi modda hangi boss'lar var? Mod dosyalarının içinden okunur, internete sorulmaz, kod çalıştırılmaz.
// Önce modun kendi "bosses" etiketine bakılır; etiketi yoksa boss can çubuğu kullanan canlılar aranır.
import fs from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { writeAtomic } from './disk.js';
import { readZipEntries, readZipFile } from './download.js';
import { readClass } from './mod-scan.js';

const TAG = /^data\/([a-z0-9_.-]+)\/tags\/entity_types?\/(.+)\.json$/, LANG = /^assets\/([a-z0-9_.-]+)\/lang\/en_us\.json$/, WORD = /^entity\.([a-z0-9_-]+)\.([a-z0-9_]+)$/, ID = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;
/** Boss can çubuğunun sınıfı; Fabric'in eski sürümlerinde kısa adıyla geçer. */
const BAR = ['net/minecraft/server/level/ServerBossEvent', 'net/minecraft/class_3213'];
const MAX = 80, RULES = 1;
const full = (s) => (s.includes(':') ? s : `minecraft:${s}`);
const snake = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase();
/** Sınıf adının canlı kimliği olarak denenecek hâlleri: EntityVoidWorm → void_worm */
export function guesses(cls) {
  const s = cls.split('/').pop(), a = s.replace(/^Entity(?=[A-Z])/, '').replace(/Entity$/, ''), b = a.replace(/^Boss(?=[A-Z])/, '').replace(/Boss$/, '');
  return [...new Set([a, s, b, `${b}Boss`].filter(Boolean).map(snake))];
}

/** Dosyadaki boss'ların kimlikleri: ["cataclysm:ignis", …] */
export async function bossesOf(file) {
  const fh = await fs.open(file, 'r');
  try {
    const all = await readZipEntries(fh), tags = new Map(), names = new Map(); // ad alanı -> canlı adları
    for (const e of all) {
      const l = LANG.exec(e.name), g = TAG.exec(e.name);
      if (!l && !g) continue;
      let j;
      try { j = JSON.parse(String(await readZipFile(fh, e, 4 * 1024 * 1024)).replace(/^\uFEFF/, '')); } catch { continue; }
      if (g) { if (Array.isArray(j?.values)) tags.set(`${g[1]}:${g[2]}`, j.values.map((v) => (typeof v === 'string' ? v : v?.id)).filter((v) => typeof v === 'string')); } else for (const k of Object.keys(j ?? {})) { const w = WORD.exec(k); if (w) names.set(w[1], (names.get(w[1]) ?? new Set()).add(w[2])); }
    }
    const flat = (id, d = 0) => (d > 5 ? [] : (tags.get(id) ?? []).flatMap((v) => (v.startsWith('#') ? flat(full(v.slice(1)), d + 1) : [full(v)])));
    // Başka modun ya da oyunun canlısını sayan etiketler alınmaz.
    const own = (id) => ID.test(id) && names.has(id.split(':')[0]) && !id.startsWith('minecraft:');
    const tagged = new Set([...tags.keys()].filter((k) => /(^|\/)bosses$/.test(k.split(':')[1])).flatMap((k) => flat(k)).filter(own));
    if (tagged.size) return [...tagged].slice(0, MAX);
    if (!names.size) return [];
    const up = new Map(), hot = new Set(), plain = new Set();
    for (const e of all) {
      if (!e.name.endsWith('.class') || /(^|\/)(mixins?|client)\//.test(e.name)) continue;
      const c = readClass(await readZipFile(fh, e, 8 * 1024 * 1024).catch(() => Buffer.alloc(0)));
      if (!c?.self) continue;
      up.set(c.self, c.up);
      if (!c.abstract) plain.add(c.self);
      if (c.names.some((n) => BAR.includes(n))) hot.add(c.self);
    }
    const isBoss = (k, d = 0) => d < 12 && k !== undefined && (hot.has(k) || isBoss(up.get(k), d + 1)), out = new Set();
    if (hot.size) for (const k of plain) if (isBoss(k)) for (const g of guesses(k)) { const ns = [...names].find(([, s]) => s.has(g))?.[0]; if (ns && ns !== 'minecraft') { out.add(`${ns}:${g}`); break; } }
    return [...out].slice(0, MAX);
  } finally { await fh.close(); }
}

export class BossBook {
  constructor({ dataDir, note = () => {}, read = null }) {
    Object.assign(this, { file: path.join(dataDir, 'bosslar.json'), note, read, seen: null });
  }
  /** Klasördeki modların boss'ları: [{ file, ids }]. Aynı dosyaya ikinci kez bakılmaz. */
  async list(dir) {
    this.seen ??= await fs.readFile(this.file, 'utf8').then(JSON.parse).then((j) => (j?.v === RULES && j.files && typeof j.files === 'object' ? new Map(Object.entries(j.files)) : new Map())).catch(() => new Map());
    const out = [];
    let fresh = 0, worker = null;
    const inWorker = (f) => { worker ??= new Worker(new URL('./boss-worker.js', import.meta.url)); return new Promise((res, rej) => { const end = (g, v) => { worker.off('message', ok); worker.off('error', bad); g(v); }, ok = (v) => end(res, v), bad = (e) => end(rej, e); worker.on('message', ok); worker.on('error', bad); worker.postMessage(f); }); };
    try {
      for (const n of (await fs.readdir(dir).catch(() => [])).filter((x) => x.endsWith('.jar')).slice(0, 1000)) {
        const f = path.join(dir, n), s = await fs.stat(f).catch(() => null), key = s && `${n}|${s.size}`;
        if (!key) continue;
        if (!this.seen.has(key)) { fresh++; this.seen.set(key, await (this.read ?? inWorker)(f).catch((e) => { this.note(`boss: ${n}: ${e.message}`); return []; })); }
        const ids = this.seen.get(key).filter((x) => typeof x === 'string' && ID.test(x));
        if (ids.length) out.push({ file: n, ids });
      }
    } finally { await worker?.terminate(); }
    if (fresh) await fs.mkdir(path.dirname(this.file), { recursive: true }).then(() => writeAtomic(this.file, JSON.stringify({ v: RULES, files: Object.fromEntries([...this.seen].slice(-3000)) }))).catch(() => {});
    return out;
  }
}
