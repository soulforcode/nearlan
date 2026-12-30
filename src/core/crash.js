// Çökme doktoru: Minecraft'ın bıraktığı çökme raporunu okur, hangi modun bozduğunu bulur ve o modu kapatır.
// Rapor bilgisayardan çıkmaz; her şey burada okunur.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { several } from './disk.js';
import { readZipEntries, readZipFile } from './download.js';
import { whole } from './mod-file.js';
import { installLost } from './mod-finder.js';
import { dependants, safeJar, writeAtomic } from './mods.js';

const MAX_TEXT = 1024 * 1024, FRESH = 24 * 3600 * 1000, KEEP_OFF = 30;
/** Oyunun ve yükleyicinin kendi kodu; suçlu sayılmaz. */
const CORE = /^(java|javax|jdk|sun|com\/sun|kotlin|scala|net\/minecraft|com\/mojang|net\/fabricmc\/(loader|api)|net\/minecraftforge|net\/neoforged|cpw\/mods|org\/(spongepowered|lwjgl|objectweb|apache|slf4j)|io\/netty|it\/unimi|com\/google|oshi|joptsimple|com\/llamalad7|assets|data|META-INF)(\/|$)/;
const CORE_ID = /^(minecraft|java|mixinextras|mixin|fabricloader|fabric-loader|forge|neoforge|fml|mcp|unknown|null)$/i;

// ---- modların içindekiler ----
/** Bir mod dosyasının kimliği, içindeki paketler ve mixin ayar dosyaları. */
export async function readMod(file) {
  const fh = await fs.open(file, 'r');
  try { return { file: path.basename(file), ...await readModFrom(fh) }; } finally { await fh.close(); }
}
/** fh: açık dosya ya da onun gibi okunabilen bir şey (mod-finder.js). */
export async function readModFrom(fh) {
  const entries = await readZipEntries(fh), packages = new Set(), mixins = new Set(), ids = new Set();
  let name = null, client = false;
  for (const en of entries) {
    if (en.name.endsWith('.class')) { const d = en.name.slice(0, Math.max(0, en.name.lastIndexOf('/'))); if (d && !CORE.test(d)) packages.add(d); }
    else if (!en.name.includes('/') && /mixin.*\.json$/i.test(en.name)) mixins.add(en.name);
  }
  const text = async (n) => { const en = entries.find((x) => x.name === n); return en ? (await readZipFile(fh, en)).toString('utf8') : null; };
  const fabric = await text('fabric.mod.json').catch(() => null);
  if (fabric) {
    try {
      // Bazı modlar metnin içine satır sonu koyuyor; JSON bunu kabul etmez.
      const j = JSON.parse(fabric.replace(/[\x00-\x1f]+/g, ' '));
      for (const id of [j.id, ...(Array.isArray(j.provides) ? j.provides : [])]) if (typeof id === 'string') ids.add(id.toLowerCase());
      if (typeof j.name === 'string') name = j.name.slice(0, 80);
      client = j.environment === 'client';
      for (const m of Array.isArray(j.mixins) ? j.mixins : []) mixins.add(String(m?.config ?? m));
    } catch { /* ad dosyadan okunur */ }
  }
  const quiet = []; // her yükleyici için: mod "yalnız oyuncuda çalışırım" diyor mu? Gerekenlerinin yanındaki side="CLIENT" bunu göstermez: eşya ekleyen modlar da yanlışlıkla öyle yazıyor (dummmmmmy).
  for (const n of ['META-INF/neoforge.mods.toml', 'META-INF/mods.toml']) {
    const toml = await text(n).catch(() => null);
    if (!toml) continue;
    quiet.push(/^\s*clientSideOnly\s*=\s*true\b/m.test(toml));
    // Bazı modlar gerekenleri kendi adından önce yazar (Fragmentum); yalnız o bölümler atlanır.
    const own = toml.split(/^(?=[ \t]*\[\[)/m).filter((b) => !/^\s*\[\[\s*dependencies/.test(b)).join('');
    for (const m of own.matchAll(/^\s*modId\s*=\s*["']([\w.-]+)["']/gm)) ids.add(m[1].toLowerCase());
    name ??= /^\s*displayName\s*=\s*["'](.+?)["']\s*(#.*)?$/m.exec(own)?.[1]?.slice(0, 80) ?? null;
  }
  return { ids, name, packages, mixins, client: client || (!fabric && quiet.length > 0 && quiet.every(Boolean)) };
}

/** Klasördeki modların dizini. Aynı dosya ikinci kez okunmaz. */
export async function indexMods(dir, cache = new Map()) {
  const got = await several((await fs.readdir(dir).catch(() => [])).filter(safeJar), 8, async (f) => {
    const full = path.join(dir, f), s = await fs.stat(full).catch(() => null);
    if (!s?.isFile()) return null;
    const key = `${full}|${s.size}|${s.mtimeMs}`;
    if (!cache.has(key)) cache.set(key, await readMod(full).catch(() => ({ file: f, ids: new Set(), name: null, packages: new Set(), mixins: new Set(), client: false })));
    return cache.get(key);
  });
  return got.filter(Boolean);
}

// ---- raporu okuma ----
const all = (re, s) => [...s.matchAll(re)];
/**
 * Raporu açıklar. jars: indexMods çıktısı.
 * kind: biyom (modların dünya üretimi çakışıyor; suspects çakışanların hepsi), mod (bir mod bozdu), eksik (gereken mod yok), surum (mod bu sürüme uymuyor), bellek, java, ekran, bilinmiyor
 */
export function explainCrash(text, jars = []) {
  text = text.replace(/\r/g, '').replace(/§[0-9a-fk-or]/gi, ''); // Forge ve NeoForge renk kodu yazar
  const score = new Map(), sure = new Set();
  const byId = (id) => (id && !CORE_ID.test(id) ? jars.find((j) => j.ids.has(id.toLowerCase())) : null);
  const byFile = (f) => jars.find((j) => j.file.toLowerCase() === f.toLowerCase());
  const byMixin = (c) => jars.find((j) => j.mixins.has(c)) ?? byId(c.replace(/[.-]?mixins?.*$/i, ''));
  const blame = (jar, n, certain = false) => { if (!jar) return; score.set(jar, (score.get(jar) ?? 0) + n); if (certain) sure.add(jar); };
  const missing = new Map(); // eksik mod -> onu isteyenler
  const lack = (id, jar) => { const k = id.toLowerCase(); if (!missing.has(k)) missing.set(k, new Set()); if (jar) missing.get(k).add(jar); };
  let kind = null, needs = null;

  // Yükleyicinin açıkça söyledikleri
  for (const m of all(/Mod '([^'\n]+)' \(([\w.-]+)\) [^\n]*?(requires|depends on) ([^\n]*)/g, text)) {
    const what = /of (?:mod )?'?([^',(\n]+?)'?(?: \(([\w.-]+)\))?, (?:which is missing|but)/.exec(m[4]);
    const id = (what?.[2] ?? what?.[1] ?? '').trim();
    kind ??= /which is missing/.test(m[4]) ? 'eksik' : 'surum';
    if (/which is missing/.test(m[4]) && id) lack(id, byId(m[2]));
    if (id && !needs) needs = /^minecraft$/i.test(id) ? 'Minecraft' : /^java$/i.test(id) ? 'Java' : (what[1] ?? id).trim().slice(0, 60);
    blame(byId(m[2]), 100, true);
  }
  for (const m of all(/Mod '([^'\n]+)' \(([\w.-]+)\) [^\n]*?(is incompatible with|breaks|conflicts with)/g, text)) { kind ??= 'surum'; blame(byId(m[2]), 100, true); }
  for (const m of all(/Mod ID: '([\w.-]+)', Requested by: '([\w.-]+)', Expected range: '([^']*)', Actual version: '([^']*)'/g, text)) {
    kind ??= /MISSING/i.test(m[4]) ? 'eksik' : 'surum';
    if (/MISSING/i.test(m[4])) lack(m[1], byId(m[2]));
    needs ??= m[1] === 'minecraft' ? 'Minecraft' : m[1].slice(0, 60);
    blame(byId(m[2]), 100, true);
  }
  // NeoForge'un yeni yazımı: "Mod x requires y 1.0 or above", altında "Currently, y is not installed"
  for (const m of all(/\bMod ([\w.-]+) (?:only supports|requires) ([\w.-]+)[^\n]*\n\s*Currently, [\w.-]+ is (not installed)?/g, text)) {
    kind ??= m[3] ? 'eksik' : 'surum';
    if (m[3]) lack(m[2], byId(m[1]));
    needs ??= m[2] === 'minecraft' ? 'Minecraft' : m[2].slice(0, 60);
    blame(byId(m[1]), 100, true);
  }
  // Kotlin gibi başka dilde yazılmış Forge modları, o dilin kitaplığını böyle ister
  for (const m of all(/Mod File:? ?([^\n]*?) needs language provider ([\w.-]+)(?::[^\n]*?)? to load[^\n]*\n?[^\n]*?We have found (-|\S+)/gi, text)) {
    const none = m[3] === '-', jar = byFile(m[1].trim().split(/[\\/]/).at(-1));
    kind ??= none ? 'eksik' : 'surum';
    if (none) lack(m[2], jar);
    needs ??= m[2].slice(0, 60);
    blame(jar, 100, true);
  }
  for (const m of all(/entrypoint stage '[^']*' due to errors, provided by '([\w.-]+)'/g, text)) blame(byId(m[1]), 90, true);
  for (const m of all(/\(([\w.-]+)\) (?:encountered an error during|has failed to load correctly)/g, text)) blame(byId(m[1]), 90, true);
  for (const m of all(/^\s*Mod File: .*?([^\\/\n]+\.jar)/gm, text)) blame(byFile(m[1]), 70, true);
  for (const m of all(/Suspected Mods?: *([^\n]*(?:\n\s+[^\n]*\([\w.-]+\)[^\n]*)*)/g, text)) for (const x of all(/\(([\w.-]+)\)/g, m[1])) blame(byId(x[1]), 50);

  // Oyunun kendi koduna eklenen parçalar
  if (/Mixin(?:Apply|Transformer|Preprocessor|Prepare)?Error|InvalidMixinException|InvalidInjectionException|Mixin apply .*failed|InjectionError/.test(text)) {
    for (const m of all(/from mod ([\w.-]+)/g, text)) blame(byId(m[1]), 40, true);
    for (const m of all(/([\w.-]*mixins?[\w.-]*\.json)[^\n]*?(?:failed|FAILED|error|ERROR)/g, text)) blame(byMixin(m[1]), 40);
  }

  // Hata satırları: en içteki neden ve en üstteki satır en çok şey söyler
  const errors = text.split(/^-- System Details --$/m)[0].split(/\n(?=Caused by: )/);
  errors.forEach((part, n) => {
    const seen = new Set();
    let rank = 0;
    for (const m of all(/^\s+at (?:[\w.-]+\/+|[\w.-]+@[^/]*\/)*([\w$.]+)\.([\w$<>]+)\(/gm, part)) {
      const inject = /^(?:[a-zA-Z]+)\$[a-z0-9]{3,}\$([\w-]+?)\$/.exec(m[2]);
      const pack = m[1].split('.').slice(0, -1).join('/');
      const owners = CORE.test(pack) || !pack ? [] : jars.filter((j) => j.packages.has(pack));
      const jar = (inject && byId(inject[1])) || (owners.length === 1 ? owners[0] : null);
      if (jar && !seen.has(jar)) { seen.add(jar); blame(jar, Math.max(6, 30 - 8 * rank) + (n === errors.length - 1 ? 8 : 0)); rank++; }
    }
  });

  const list = [...score].sort((a, b) => b[1] - a[1]);
  const top = list[0]?.[1] ?? 0;
  const suspects = list.filter(([j, n]) => sure.has(j) || n >= top * 0.6).slice(0, 4).map(([j]) => ({ file: j.file, name: j.name, sure: sure.has(j) }));

  // Birden çok mod aynı süsleri farklı sırayla istiyor. Hata, suçsuz da olsa ilk hesaplayan modun kodunda görünür.
  const cycle = /Feature order cycle found, involved sources: ([^\n]*)/.exec(text);
  const clash = cycle ? [...new Set(all(/worldgen\/biome \/ ([\w.-]+):/g, cycle[1]).map((m) => byId(m[1])).filter(Boolean))] : [];
  if (clash.length) { kind = 'biyom'; suspects.splice(0, suspects.length, ...clash.slice(0, 8).map((j) => ({ file: j.file, name: j.name, sure: true }))); }

  // Modla ilgisi olmayan nedenler
  if (!kind || !suspects.length) {
    if (/java\.lang\.OutOfMemoryError|There is insufficient memory for the Java Runtime|Out of Memory Error/.test(text)) { kind = 'bellek'; suspects.length = 0; }
    else if (/UnsupportedClassVersionError|compiled by a more recent version of the Java/.test(text)) kind = 'java';
    else if (/Pixel format not accelerated|GLFW error 6554[23]|does not appear to support OpenGL|Problematic frame:\s*\n#\s*C\s+\[(?:atio|amd|nvoglv|ig[\w]*icd|igxelp|ig\d)/i.test(text)) { kind = 'ekran'; suspects.length = 0; }
  }
  kind ??= suspects.length ? 'mod' : 'bilinmiyor';
  const what = /^Description: (.+)$/m.exec(text)?.[1] ?? null;
  const error = (/^(?:Caused by: )?((?:[\w$]+\.)+[\w$]*(?:Error|Exception|Throwable)[^\n]*)/m.exec(errors.at(-1)) ?? /^((?:[\w$]+\.)+[\w$]*(?:Error|Exception)[^\n]*)/m.exec(text))?.[1] ?? null;
  return { kind, needs, missing: [...missing.keys()].filter((id) => !CORE_ID.test(id)).slice(0, 50), askers: Object.fromEntries([...missing].map(([id, jars]) => [id, [...jars].map((j) => j.file)])), suspects, what: what?.slice(0, 160) ?? null, error: error?.slice(0, 200) ?? null };
}

/** Sunucuda bulunmayan ekran kodunu istediği için duran satır. Zararsız uyarılar saatle başlar, bunlara girmez. */
const SCREEN = /(?:invalid dist DEDICATED_SERVER|in environment type SERVER|(?:NoClassDefFoundError|ClassNotFoundException): L?(?:net[./]minecraft[./]client|com[./]mojang[./]blaze3d)[./])/;
const SCREEN_LINE = new RegExp(`^\\s*(?:Caused by(?: \\d+)?: |Exception message: )?(?=(?:[\\w$]+\\.)+[\\w$]*(?:Error|Exception))[^\\n]*${SCREEN.source}`, 'm');
/** Yalnız oyuncuda çalıştığı için sunucuyu açtırmayan modların dosyaları. */
export function screenMods(text, jars) {
  text = text.replace(/\r/g, '').replace(/§[0-9a-fk-or]/gi, '');
  const out = new Set();
  for (const m of all(/\(([\w.-]+)\) (?:encountered an error during|has failed to load correctly)[^\n]*\n([^\n]*)/g, text)) {
    const jar = SCREEN.test(m[2]) && !CORE_ID.test(m[1]) && jars.find((j) => j.ids.has(m[1].toLowerCase()));
    if (jar) out.add(jar.file);
  }
  if (!out.size && SCREEN_LINE.test(text)) { const { suspects: s } = explainCrash(text, jars), x = s.find((y) => y.sure) ?? s[0]; if (x) out.add(x.file); }
  return [...out];
}

/** Günlükte oyunun açılamadığını gösteren satır var mı? (Fabric bu durumda çökme raporu yazmaz.) */
const FAILED = /Incompatible mods found!|Some of your mods are incompatible|Missing or unsupported mandatory dependencies|Could not execute entrypoint stage|A mod crashed on startup|Failed to start the minecraft server/;

async function tail(file, max = MAX_TEXT) {
  const fh = await fs.open(file, 'r');
  try {
    const { size } = await fh.stat(), n = Math.min(size, max), b = Buffer.alloc(n);
    await fh.read(b, 0, n, size - n);
    return b.toString('utf8');
  } finally { await fh.close(); }
}

/** Klasördeki en yeni çökme: { file, at, text } ya da null. */
export async function findCrash(dir, since, quiet = 3000) {
  const found = [];
  const look = async (d, re) => { for (const n of await fs.readdir(d).catch(() => [])) if (re.test(n)) { const s = await fs.stat(path.join(d, n)).catch(() => null); if (s?.isFile() && s.mtimeMs > since) found.push({ file: path.join(d, n), at: s.mtimeMs, size: s.size }); } };
  await look(path.join(dir, 'crash-reports'), /^crash-.*\.txt$/i);
  await look(dir, /^hs_err_pid\d+\.log$/i);
  found.sort((a, b) => b.at - a.at);
  for (const f of found) if (Date.now() - f.at > Math.min(quiet, 1500)) return { file: f.file, at: f.at, text: (await tail(f.file)) };
  const log = path.join(dir, 'logs', 'latest.log'), s = await fs.stat(log).catch(() => null);
  if (s && s.mtimeMs > since && Date.now() - s.mtimeMs > quiet) {
    const text = await tail(log, 512 * 1024);
    if (FAILED.test(text)) return { file: log, at: s.mtimeMs, text };
  }
  return null;
}

export class CrashDoctor extends EventEmitter {
  /** mods: ModManager. */
  constructor({ dataDir, mods, finder = null, every = 4000, quiet = 3000 }) {
    super();
    Object.assign(this, { file: path.join(dataDir, 'cokme.json'), mods, finder, every, quiet });
    this.state = { seen: 0, off: [] }; // off: kapatılanlar { id, title, project?, file?, dir, at }
    this.last = null;
    this.cache = new Map();
  }
  async load() {
    const s = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null);
    this.state.seen = Number.isFinite(s?.seen) ? s.seen : Date.now() - FRESH;
    this.state.off = (Array.isArray(s?.off) ? s.off : []).filter((o) => typeof o?.title === 'string' && typeof o.id === 'string' && (typeof o.project === 'string' || safeJar(o.file)));
    this.timer = setInterval(() => this.check().catch(() => {}), this.every);
    this.timer.unref?.();
  }
  stop() { clearInterval(this.timer); }
  save() { return fs.mkdir(path.dirname(this.file), { recursive: true }).then(() => writeAtomic(this.file, JSON.stringify(this.state, null, 2))); }
  view() { return { last: this.last && { ...this.last, text: undefined }, off: this.state.off.filter((o) => o.dir === this.mods.dir).map(({ id, title }) => ({ id, title })) }; }

  async check() {
    if (this.checking || this.mods.busy) return null;
    this.checking = true;
    try {
      const c = await findCrash(this.mods.dir, Math.max(this.state.seen, Date.now() - FRESH), this.quiet);
      if (!c) return null;
      this.state.seen = c.at;
      await this.save();
      this.last = { at: Math.round(c.at), file: c.file, ...await this.read(c.text, this.mods.modsDir) };
      this.seek(c.text);
      this.emit('change');
      this.emit('crash', this.last);
      return this.last;
    } finally { this.checking = false; }
  }
  /** Raporu bu klasördeki modlarla karşılaştırır, adları Nearlan'ın listesinden tamamlar. */
  async read(text, modsDir) {
    const r = explainCrash(text, await indexMods(modsDir, this.cache));
    const S = this.mods.state;
    r.suspects = r.suspects.map((x) => {
      const sum = S.installed.find((i) => i.file === x.file)?.sha512, m = sum && S.mods.find((y) => y.sha512 === sum);
      const users = m ? dependants(S.mods, m.project).map((y) => y.title) : [];
      return { file: x.file, title: m?.title ?? x.name ?? x.file.replace(/\.jar$/i, ''), project: m?.project ?? null, sure: x.sure, users };
    });
    return r;
  }
  /** Eksik modları arar. Rapor başka bir Minecraft sürümünden kaldıysa öneri yapılmaz. */
  seek(text = null) {
    const { last, finder } = this, { mc, type } = this.mods.state;
    if (!finder || last?.kind !== 'eksik' || !last.missing.length || !mc) return;
    if (text !== null) this.played = /Loading Minecraft ([\d.]+) with|Minecraft Version: ([\d.]+)|--fml\.mcVersion, ([\d.]+)/.exec(text)?.slice(1).find(Boolean);
    if (this.played && this.played !== mc) return;
    const { state: S } = this.mods, name = (f) => { const sum = S.installed.find((i) => i.file === f)?.sha512, m = sum && S.mods.find((y) => y.sha512 === sum); return { title: m?.title ?? last.suspects.find((s) => s.file === f)?.title ?? f.replace(/\.jar$/i, ''), project: m?.project }; };
    const ids = new Map();
    for (const id of last.missing) ids.set(whole(id), [...ids.get(whole(id)) ?? [], ...(last.askers[id] ?? []).map(name)]);
    last.lost = finder.track([...ids].map(([id, by]) => ({ id, by: [...new Set(by.map((b) => b.title))], from: by.map((b) => b.project).filter(Boolean) })), { mc, type }, () => this.emit('change'));
  }
  async install() { await installLost(this.mods, this.last?.lost); this.emit('change'); }
  dismiss() { this.last = null; this.emit('change'); }

  /** Modu kapatır. Nearlan'ın kurduğu mod listeden çıkar, elle konan dosyanın adı değişir; hiçbir şey kaybolmaz. */
  async turnOff(file) {
    const x = this.last?.suspects.find((s) => s.file === file);
    if (!x) throw new Error('COKME_ESKI');
    await this.pause(x);
    x.off = true;
    this.emit('change');
  }
  /** Modu kapatır ve kapatılanlar listesine yazar; oradan yeniden açılabilir. x: { file, title, project } */
  async pause(x) {
    const { file } = x, at = Date.now(), dir = this.mods.dir;
    if (x.project) {
      const gone = await this.mods.turnOff(x.project);
      for (const m of gone) this.state.off.unshift({ id: `${m.project}`, title: m.title, project: m.project, dir, at });
    } else {
      await this.mods.disableFile(file);
      this.state.off.unshift({ id: file, title: x.title, file, dir, at });
    }
    const ids = new Set();
    this.state.off = this.state.off.filter((o) => !ids.has(o.dir + o.id) && ids.add(o.dir + o.id)).slice(0, KEEP_OFF);
    await this.save();
    this.emit('change');
  }
  async turnOn(id) {
    const o = this.state.off.find((x) => x.id === id && x.dir === this.mods.dir);
    if (!o) throw new Error('COKME_ESKI');
    if (o.project) await this.mods.add(o.project); else await this.mods.enableFile(o.file);
    this.state.off = this.state.off.filter((x) => x !== o);
    for (const s of this.last?.suspects ?? []) if (s.project === id || s.file === id) s.off = false;
    await this.save();
    this.emit('change');
  }
  async forget(id) { this.state.off = this.state.off.filter((x) => x.id !== id); await this.save(); this.emit('change'); }
}
