// Kullanılmayan modları bulma: eşya ya da blok ekleyen modlardan dünyada hiç izi olmayanlar. Yalnız bakar; silme kararı kişinindir.
import fs from 'node:fs/promises';
import path from 'node:path';
import { readZipEntries } from './download.js';
import { dependants, safeJar } from './mods.js';
import { files } from './worlds.js';

const THING = /^assets\/([a-z0-9_.-]+)\/(blockstates|models\/item|items)\/.+\.json$/, MCA = /(?:^|\/)(region|entities)\/r\.(-?\d+)\.(-?\d+)\.mca$/;
/** Modun eklediği ad alanları → kaç blok ve eşya. */
export async function contentOf(file) {
  const fh = await fs.open(file, 'r').catch(() => null), out = new Map();
  try { if (fh) for (const { name } of await readZipEntries(fh)) { const m = THING.exec(name); if (m && m[1] !== 'minecraft') out.set(m[1], (out.get(m[1]) ?? 0) + 1); } } catch { /* bozuk dosya */ } finally { await fh?.close(); }
  return out;
}
/** Dünyada geçen bütün ad alanları. */
export async function namesInWorld(world, scan, on) {
  const jobs = [], out = new Set();
  for (const f of await files(world)) {
    const n = f.name.replaceAll('\\', '/'), m = MCA.exec(n), dim = /^dimensions\/([a-z0-9_.-]+)\//.exec(n)?.[1];
    if (dim) out.add(dim);
    if (m && f.size > 8192) jobs.push({ kind: 'adlar', file: f.full, x: Number(m[2]), z: Number(m[3]) });
    else if (/\.(dat|nbt)$/.test(n) && f.size < 64 * 1024 * 1024) jobs.push({ kind: 'dosya', file: f.full });
  }
  for (const l of await scan.run(jobs, on)) for (const x of l) out.add(x);
  return out;
}
/** { unused: [{ file, title, project, things, users }], used, plain }; plain: blok ve eşya eklemeyen, bakılamayan modlar. */
export async function findUnused({ mods, world, scan, on }) {
  const { state, modsDir, handOn } = mods, by = new Map(state.installed.map((i) => [i.file, state.mods.find((m) => m.sha512 === i.sha512)])), list = [];
  let plain = 0;
  for (const file of (await fs.readdir(modsDir).catch(() => [])).filter(safeJar)) {
    const m = by.get(file), h = handOn.has(file) ? state.hand.find((x) => x.file === file) : null;
    if (!m && !h) continue;
    const c = await contentOf(path.join(modsDir, file));
    if (!c.size) plain++; else list.push({ file, project: m?.project ?? null, title: (m ?? h).title, names: [...c.keys()], things: [...c.values()].reduce((a, b) => a + b, 0) });
  }
  const seen = list.length ? await namesInWorld(world, scan, on) : new Set(), unused = list.filter((x) => !x.names.some((n) => seen.has(n)));
  return { at: Date.now(), used: list.length - unused.length, plain, unused: unused.map(({ names, ...x }) => ({ ...x, users: x.project ? dependants(state.mods, x.project).map((d) => d.title).slice(0, 5) : [] })).sort((a, b) => a.users.length - b.users.length || a.title.localeCompare(b.title)) };
}
