// "Neden laglanıyor?": düğmeye basılınca sunucunun ana iş parçacığı yarım dakika örneklenir, zamanın hangi işe ve hangi moda gittiği bulunur.
// Java'nın kendi kayıt aracı (JFR) kullanılır; sunucuya bir şey eklenmez, ölçüm yalnız düğmeyle başlar.
import { EventEmitter } from 'node:events';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { indexMods } from './crash.js';
import { exists, writeAtomic } from './mods.js';
import { WorldScan } from './world-scan.js';

const SECS = 30, MAX_MODS = 8;
/** İşlerin sınıfları: Mojang adı ve Fabric'in sunucudaki adı. Sıra önemlidir: bir komut canlıları gezse de komuttur. */
const KINDS = [
  ['komut', /\.(ServerFunctionManager|class_2991)\b|\.commands\.functions\./], ['dogma', /\.(NaturalSpawner|class_1948)\b/], ['canli', /\.(EntityTickList|class_5574)\b/],
  ['makine', /TickingBlockEntity\b|\.class_2818\$class_5563\b|\.class_5562\b/], ['harita', /\.(ChunkMap|ServerChunkCache|ChunkGenerator|ThreadedLevelLightEngine|class_3898|class_3215|class_2794)\b/],
];
/** Mixin'in oyunun sınıfına eklediği yöntemlerin adında modun kimliği yazar. */
const MIXED = /\.(?:handler|redirect|wrapOperation|wrapMethod|modify\w*|localvar|constant|args)\$[a-z]{3}\d{3}\$([a-z0-9_-]+)\$/;

/** Örnekleri sayar. lines: "jfr print" çıktısı; jars: indexMods çıktısı. */
export class Samples {
  constructor(jars) {
    this.ids = new Map();
    this.packs = [];
    for (const j of jars) { for (const id of j.ids) this.ids.set(id, j.file); for (const p of j.packages) this.packs.push([p.replaceAll('/', '.'), j.file]); }
    this.packs.sort((a, b) => b[0].length - a[0].length);
    this.seen = new Map();
    Object.assign(this, { total: 0, kinds: {}, mods: new Map(), frames: null, main: false });
  }
  modOf(frame) {
    const id = MIXED.exec(frame)?.[1];
    if (id) return this.ids.get(id) ?? null;
    const cls = frame.split('(')[0];
    if (/^(net\.minecraft|java|jdk|sun|com\.mojang|it\.unimi|io\.netty|com\.google|org\.spongepowered|net\.minecraftforge|net\.neoforged|net\.fabricmc\.loader)\./.test(cls)) return null;
    const pack = cls.split('.').slice(0, -2).join('.');
    if (!this.seen.has(pack)) this.seen.set(pack, this.packs.find(([p]) => pack === p || pack.startsWith(`${p}.`))?.[1] ?? null);
    return this.seen.get(pack);
  }
  line(l) {
    if (/^\s*sampledThread = /.test(l)) { this.main = /"Server thread"/.test(l); return; }
    if (/^\s*stackTrace = \[/.test(l)) { this.frames = []; return; }
    if (!this.frames) return;
    if (/^\s*\]/.test(l)) { if (this.main) this.add(this.frames); this.frames = null; this.main = false; return; }
    if (this.frames.length < 256) this.frames.push(l.trim());
  }
  /** frames: en içteki çağrı başta. */
  add(frames) {
    if (!frames.length) return;
    this.total++;
    const all = frames.join('\n'), kind = KINDS.find(([, re]) => re.test(all))?.[0] ?? 'diger';
    this.kinds[kind] = (this.kinds[kind] ?? 0) + 1;
    for (const f of frames) { const m = this.modOf(f); if (m) { this.mods.set(m, (this.mods.get(m) ?? 0) + 1); return; } }
  }
  result() {
    const pct = (n) => Math.round((1000 * n) / (this.total || 1)) / 10;
    return { samples: this.total, kinds: Object.entries(this.kinds).map(([k, n]) => [k, pct(n)]).sort((a, b) => b[1] - a[1]), mods: [...this.mods].map(([file, n]) => ({ file, pct: pct(n) })).sort((a, b) => b.pct - a.pct).filter((x) => x.pct >= 1).slice(0, MAX_MODS) };
  }
}

/** jcmd ve jfr'nin bulunduğu klasör: sunucunun Java'sı, yoksa Nearlan'ın indirdiği başka bir Java. */
export async function findTools(java, own) {
  const dirs = [java && path.dirname(java), ...(await fs.readdir(own).catch(() => [])).sort().reverse().map((n) => path.join(own, n, 'bin'))].filter(Boolean);
  for (const d of dirs) if (await exists(path.join(d, 'jcmd.exe')) && await exists(path.join(d, 'jfr.exe'))) return d;
  return null;
}
const run = (exe, args, ms) => new Promise((res, rej) => execFile(exe, args, { windowsHide: true, timeout: ms, maxBuffer: 4 * 1024 * 1024 }, (e, out) => (e ? rej(e) : res(String(out)))));
/** Kaydı alır ve satır satır okutur. */
async function record({ tools, pid, file, secs, onLine }) {
  const jcmd = path.join(tools, 'jcmd.exe'), name = `nearlan${Date.now()}`;
  await run(jcmd, [String(pid), 'JFR.start', `name=${name}`, 'settings=profile'], 20000);
  try { await new Promise((r) => setTimeout(r, secs * 1000)); } finally { await run(jcmd, [String(pid), 'JFR.stop', `name=${name}`, `filename=${file}`], 60000); }
  await new Promise((res, rej) => {
    const p = spawn(path.join(tools, 'jfr.exe'), ['print', '--events', 'jdk.ExecutionSample', '--stack-depth', '128', file], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }), t = setTimeout(() => p.kill(), 90000);
    const l = createInterface({ input: p.stdout });
    l.on('line', onLine);
    p.once('error', (e) => { clearTimeout(t); rej(e); });
    l.once('close', () => { clearTimeout(t); res(); });
  });
}

export class McLag extends EventEmitter {
  constructor({ dataDir, mc, servers, note = () => {}, secs = SECS, tools = findTools, take = record, index = indexMods, scan = new WorldScan() }) {
    super();
    Object.assign(this, { dataDir, mc, servers, note, secs, tools, take, index, scan, offFile: path.join(dataDir, 'sunucular', 'kapali-modlar.json') });
    this.report = null;
    this.now = null;
    this.error = null;
    this.closed = []; // panelden kapatılan modlar: [{ key, title }]
    servers.on?.('status', ({ status }) => { if (['kapali', 'hata', 'basliyor'].includes(status)) { this.report = null; this.error = null; } });
  }
  async load() {
    const l = await fs.readFile(this.offFile, 'utf8').then(JSON.parse).catch(() => []);
    this.closed = (Array.isArray(l) ? l : []).filter((x) => typeof x?.key === 'string' && typeof x.title === 'string').slice(0, 200);
    for (const x of this.closed) this.mc.skip.add(x.key);
  }
  view() { return { busy: this.now ? Math.min(99, Math.floor((100 * (Date.now() - this.now)) / (this.secs * 1000 + 6000))) : null, error: this.error, report: this.report, closed: this.closed.map(({ title, key }) => ({ title, key })) }; }
  start(panel) {
    if (this.now) return;
    this.now = Date.now();
    this.error = null;
    this.emit('change');
    this.job = this.measure(panel).catch((e) => { this.note(`lag olcumu: ${e.message}`); this.error = e.message === 'ARAC_YOK' ? 'ARAC_YOK' : 'OLCULEMEDI'; }).finally(() => { this.now = null; this.emit('change'); });
  }
  async measure(panel) {
    const { now } = this.mc, tools = await this.tools(now?.java, path.join(this.dataDir, 'java'));
    if (!tools || !this.servers.pid) throw new Error('ARAC_YOK');
    const jars = await this.index(path.join(now.dir, 'mods')), s = new Samples(jars), file = path.join(this.dataDir, 'panel', `olcum-${Date.now()}.jfr`);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await this.mc.save?.()?.catch?.(() => {}); // kalabalık yerler diske yazılmış dünyadan sayılır
    try { await this.take({ tools, pid: this.servers.pid, file, secs: this.secs, onLine: (l) => s.line(l) }); } finally { await fs.rm(file, { force: true }).catch(() => {}); }
    if (s.total < 20 && !(s.total && panel?.speeds.at(-1)?.ms < 10)) throw new Error('AZ_ORNEK');
    const r = s.result(), last = panel?.speeds.slice(-3) ?? [], by = this.mc.placed ?? new Map(), names = new Map(jars.map((j) => [j.file, j.name]));
    const mean = (k) => { const l = last.map((x) => x[k]).filter((x) => x !== null && x !== undefined); return l.length ? Math.round((10 * l.reduce((a, b) => a + b, 0)) / l.length) / 10 : null; };
    const spots = await this.scan.crowds(path.join(now.dir, 'world')).catch((e) => { this.note(`kalabalik yerler: ${e.message}`); return []; });
    this.report = { at: Date.now(), secs: this.secs, ...r, spots, tps: mean('tps'), ms: mean('ms'), mods: r.mods.map((m) => ({ ...m, title: by.get(m.file)?.title ?? names.get(m.file) ?? m.file.replace(/\.jar$/i, '') })) };
  }
  /** Raporda adı geçen modu bir sonraki açılıştan sonra sunucuda kapatır ya da yeniden açar. */
  async off(value) {
    const old = this.closed.find((x) => x.key === value), m = this.report?.mods.find((x) => x.file === value);
    if (old) { this.closed = this.closed.filter((x) => x !== old); this.mc.skip.delete(old.key); } else if (m) {
      const key = this.mc.placed?.get(m.file)?.project ?? m.file;
      this.closed = [...this.closed.filter((x) => x.key !== key), { key, title: m.title }];
      this.mc.skip.add(key);
      m.off = true;
    } else throw new Error('ISTEK_GECERSIZ');
    await fs.mkdir(path.dirname(this.offFile), { recursive: true });
    await writeAtomic(this.offFile, JSON.stringify(this.closed));
    this.emit('change');
    return { value: old?.title ?? m.title, on: Boolean(old) };
  }
}
