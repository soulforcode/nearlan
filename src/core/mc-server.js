// Tek tık Minecraft (Java) sunucusu. Resmî sunucuyu indirir, dünyanın bir kopyasını arka planda çalıştırır, kapanınca dünyayı yerine koyar.
// Dünyanın aslına sunucu çalışırken dokunulmaz; yarıda kalan sunucunun dünyası bir sonraki açılışta kurtarılır.
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import dgram from 'node:dgram';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { downloadVerified, unzip } from './download.js';
import { linkFile, linkTree, several, sumOf } from './disk.js';
import { FLOWS, chunksOf, cleanOwn, oneDistance } from './distance.js';
import { PAIR, cleanWorld, splitLists } from './corgi-fix.js';
import { explainCrash, indexMods, readMod, screenMods } from './crash.js';
import { sameMod } from './curse-names.js';
import { opensChannel, readModFile, whole } from './mod-file.js';
import { idsIn } from './mod-finder.js';
import { getJava } from './java.js';
import { ENGLISH } from './jvm-args.js';
import { fetchText, installerUrl, runInstaller } from './mod-loaders.js';
import { readLevel, readRules, withName } from './level-dat.js';
import { LOADERS, cleanOther, isLoaderVersion, shareKey } from './mod-list.js';
import { MODRINTH, exists, fetchJson, safeJar, writeAtomic } from './mods.js';
import { FIXES, cleanFixes } from './mc-room.js';
import { fromOffline, guessOnline, toOffline } from './mc-players.js';
import { HISTORY, MAP_MARK, atLeast, cleanWorldName, isRev } from './world-info.js';
import { Snapshots } from './snapshots.js';
import { WorldScan } from './world-scan.js';
import { files, isOpen, printOf } from './worlds.js';

const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const META = 'https://piston-meta.mojang.com/', DATA = 'https://piston-data.mojang.com/';
const FABRIC = 'https://meta.fabricmc.net/v2/versions/loader/', FABRIC_MAVEN = 'https://maven.fabricmc.net/';
const MAX_SERVER = 300 * 1024 * 1024;
export const EULA = 'https://aka.ms/MinecraftEULA';
const DIFFICULTY = ['peaceful', 'easy', 'normal', 'hard'], MODES = ['survival', 'creative'];
/** Yeni dünya için yeniden kullanılan klasörde kalanlar: sunucu programı ve kitaplıkları. */
const PROGRAM = /^(libraries|versions|\.fabric|[^/]+\.jar|run\.(bat|sh)|user_jvm_args\.txt|nearlan-yukleyici\.txt|nearlan\.json|README\.txt)$/i;
const wipe = (p) => fs.rm(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
/** Mod paketinin sunucuda da geçerli olan ayar klasörleri. */
const PACK_DIRS = /^(config|defaultconfigs|kubejs|scripts|global_packs|datapacks|tacz|customnpcs)\//i;

/** Bilgisayarın RAM'ine ve mod sayısına göre sunucunun belleği (GB). */
export function memoryFor(totalGb, mods = 0, freeGb = totalGb) {
  const want = mods > 120 ? totalGb * 0.4 : mods > 20 ? totalGb * 0.3 : totalGb * 0.25;
  return Math.max(1, Math.min(10, Math.round(Math.min(want, Math.max(freeGb - 1, 2)))));
}
/** Kişinin sunucuya verebileceği en çok RAM; Windows'a ve oyunun kendisine yer kalır. */
export const maxRam = (totalGb) => Math.max(2, Math.min(32, Math.round(totalGb) - 3));
const MANY = 20; // bundan çok modla akıcı ayar kendiliğinden seçilir
/** Kaydedilen seçim: ram null ise belleği, flow null ise akıcılığı Nearlan belirler. own: kişinin yazdığı chunk sayıları, başka ayara geçince de unutulmaz. view: eski sürümlerin ayarı. */
export function cleanPrefs({ ram, flow, view, own } = {}, totalGb = os.totalmem() / 1024 ** 3) {
  const mine = cleanOwn(own), known = Object.hasOwn(FLOWS, flow) || (flow === 'ozel' && mine !== null);
  return { ram: Number.isInteger(ram) && ram >= 1 ? Math.min(ram, maxRam(totalGb)) : null, flow: known ? flow : flow === undefined && view ? (view <= 6 ? 'akici' : view >= 12 ? 'uzak' : null) : null, ...(mine && { own: mine }) };
}
export const flowFor = (flow, mods = 0) => flow ?? (mods > MANY ? 'akici' : 'dengeli');
/** Panelden seçilen ve dünyanın içinde duran ayarlar; sunucu başkasında açılınca da geçerlidir. */
const OWN_FILE = 'nearlan-kural.json', ICON_FILE = 'nearlan-simge.png';
export const COLORS = ['f', 'e', '6', 'a', 'b', '9', 'd', 'c'], TAB = ['olum', 'can'];
/** pvp: birbirine vurma (1.21.9 öncesi), tab: Tab listesinde görünen, ad ve renk: Minecraft'ın sunucu listesindeki yazı. */
export function cleanOwnRules(o) {
  const ad = String(o?.ad ?? '').normalize('NFC').replace(/§./gu, '').replace(/[\p{C}§]/gu, ' ').replace(/\[\/?(MOTD|AD)\]/gi, '').replace(/\s+/g, ' ').trim();
  return { pvp: o?.pvp !== false, tab: TAB.includes(o?.tab) ? o.tab : null, ad: [...ad].slice(0, 45).join(''), renk: COLORS.includes(o?.renk) ? o.renk : 'f' };
}
/** Sunucu listesindeki resim: Minecraft yalnız 64x64 PNG kabul eder. */
export const isIcon = (b) => Buffer.isBuffer(b) && b.length > 33 && b.length <= 64 * 1024 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && b.toString('latin1', 12, 16) === 'IHDR' && b.readUInt32BE(16) === 64 && b.readUInt32BE(20) === 64;
const motdOf = (name, { ad, renk }) => (ad ? `§${renk}${ad}` : `Nearlan: ${name}`);
/** server.properties'e yazılacaklar. */
const distances = ({ sim, view }, mc) => ({ 'view-distance': view, ...(oneDistance(mc) ? {} : { 'simulation-distance': sim }) });
/** Açılışın aşamaları ve sürenin en geç hangi paya geldiği (geçen seferin süresi bilinmiyorsa yüzde bununla yürür). */
export const STAGES = ['dunya', 'program', 'modlar', 'yukleme', 'harita'];
const SHARE = { dunya: [0, 8], program: [8, 20], modlar: [20, 32], yukleme: [32, 75], harita: [75, 97] };
/** Açılışın yüzdesi: geçen sefer biliniyorsa süreye göre, bilinmiyorsa aşamaya göre. */
export function openingPct({ stage, ms, stageMs = 0, last = null, pct = null }) {
  const [a, b] = SHARE[stage] ?? SHARE.dunya, inside = pct != null ? pct / 100 : 1 - Math.exp(-stageMs / 60000);
  const byStage = a + (b - a) * Math.min(1, inside);
  return Math.floor(Math.min(97, last ? Math.max(a / 2, Math.min(97, (100 * ms) / last)) : byStage));
}
const esc = (s) => [...String(s)].map((c) => (/[\\:=#!]/.test(c) ? `\\${c}` : c > '~' || c < ' ' ? [...Array(c.length)].map((_, i) => `\\u${c.charCodeAt(i).toString(16).padStart(4, '0')}`).join('') : c)).join('');
/** Eski ayarlar korunur, Nearlan'ın bildikleri üstüne yazılır. */
export function properties(old, set) {
  const out = new Map();
  for (const l of String(old ?? '').split(/\r?\n/)) { const m = /^([\w.-]+)=(.*)$/.exec(l); if (m) out.set(m[1], m[2]); }
  for (const [k, v] of Object.entries(set)) out.set(k, typeof v === 'string' ? esc(v) : String(v));
  return `${[...out].map(([k, v]) => `${k}=${v}`).join('\n')}\n`;
}
/** Sunucunun açılacağı port: olabiliyorsa Minecraft'ın bilinen portu. */
export async function freePort(host, prefer = 25565) {
  const tryPort = (port) => new Promise((res) => { const s = net.createServer(); s.once('error', () => res(0)); s.listen({ port, host, exclusive: true }, () => { const p = s.address().port; s.close(() => res(p)); }); });
  for (let p = prefer; p < prefer + 10; p++) if (await tryPort(p)) return p;
  return tryPort(0);
}

export class McServer extends EventEmitter {
  /** servers: ServerManager; onWorld(tanım): dünyanın yeni hâli odaya verilir. fetcher, download, text, runInstall testte değiştirilir. */
  constructor({ dataDir, mods, finder = null, worlds, servers, guard, javaRoots = [], fetcher = fetchJson, download = downloadVerified, text = fetchText, runInstall = runInstaller, java = getJava, onWorld = () => {}, note = () => {}, prefs = () => ({}), specs = () => ({ total: os.totalmem() / 1024 ** 3, free: os.freemem() / 1024 ** 3 }) }) {
    super();
    Object.assign(this, { dataDir, root: path.join(dataDir, 'sunucular', 'minecraft'), work: path.join(dataDir, 'sunucular', '.kurulum'), mods, finder, worlds, servers, guard, javaRoots, fetcher, download, text, runInstall, java, onWorld, note, prefs, specs });
    this.now = null; // çalışan sunucu: { dir, m, port, bindIp }
    this.trim = async () => null; // sunucu başlamadan önce onaylı dünya küçültmesini ve boyut yenilemesini yapar (mc-panel.js)
    this.closing = async () => {}; // sunucu kapanınca, dünya yerine konmadan önce (gecenin özeti)
    this.wake = async () => false; // sunucu boşken de uyanık kalsın mı
    this.problem = null; // son açılışta çöktüyse nedeni
    this.skip = new Set(); // sunucuda kapatılan modlar
    this.onlyFile = path.join(dataDir, 'sunucular', 'yalniz-oyuncu.json');
    this.only = null; // yalnız oyuncuda çalıştığı bir açılışta anlaşılan mod dosyaları; ilk gerektiğinde okunur
    this.fixFile = path.join(dataDir, 'sunucular', 'duzeltmeler.json');
    this.fixes = null; // kişinin sunucuya eklediği düzeltmeler (mc-room.js FIXES); ilk gerektiğinde okunur
    this.list = null;
    this.timeFile = path.join(dataDir, 'sunucular', 'sureler.json'); // dünyaların son açılışta kaç ms sürdüğü
    this.servers.on?.('line', (l) => this.hearOpening(l));
  }
  get active() { return Boolean(this.now); }
  pref(total = this.specs().total) { return cleanPrefs(this.prefs(), total); }
  dir(id) { if (!isRev(id)) throw new Error('DUNYA_YOK'); return path.join(this.root, id); }
  view() { return { active: this.active, world: this.now?.m?.name ?? null, mc: this.now?.m?.mc ?? null, type: this.now?.m?.type ?? null, online: this.now?.m?.online ?? null, gb: this.now?.gb ?? null, problem: this.problem, opening: this.opening(), flow: this.now?.flow ?? null, chunks: this.now?.chunks ?? null, address: this.active && this.now.port ? { host: this.now.bindIp, port: this.now.port } : null, versions: this.list?.filter((v) => v.type === 'release').slice(0, 40).map((v) => v.id) ?? null, skipped: [...this.skip] }; }
  /** Açılış sürüyorsa ekranda gösterilecekler. */
  opening() {
    const { now } = this;
    if (!now?.at || now.openMs) return null;
    const t = Date.now(), ms = t - now.at, pct = this.stepPct ?? null;
    now.pct = Math.max(now.pct ?? 0, openingPct({ stage: now.stage, ms, stageMs: t - now.stageAt, last: now.last_ms, pct }));
    return { stage: now.stage, ms, last: now.last_ms ?? null, pct: now.pct, name: now.m?.name ?? now.title ?? null, mods: now.count ?? null, line: now.line ?? null };
  }
  enter(now, stage) { if (now.stage === stage) return; Object.assign(now, { stage, stageAt: Date.now() }); this.stepPct = null; this.emit('change'); }
  /** Açılırken günlükten hangi işin yapıldığı anlaşılır. */
  hearOpening(l) {
    const { now } = this;
    if (!now?.at || now.openMs || !['yukleme', 'harita'].includes(now.stage)) return;
    now.heard = Date.now();
    if (/Preparing (?:level|start region|spawn)|Loading \d+ (?:persistent )?chunks|Selecting (?:global )?(?:world )?spawn/i.test(l)) this.enter(now, 'harita');
    const p = /(?:Preparing spawn area|Loading spawn area).*?(\d{1,3})\s?%/i.exec(l);
    if (p) this.stepPct = Math.min(100, Number(p[1]));
    const who = /\[([A-Za-z][\w' .-]{2,30})(?:\/[A-Z]*)?\]\s*:/.exec(l.replace(/^(?:\[[^\]]*\]\s*){1,2}/, ''))?.[1];
    if (who && !/^(minecraft|server|main|INFO|WARN|ERROR|STDOUT|STDERR)$/i.test(who)) now.line = who;
  }
  async times() { const j = await fs.readFile(this.timeFile, 'utf8').then(JSON.parse).catch(() => null); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; }
  async keepTime(id, ms) {
    const all = Object.entries({ ...(await this.times()), [id]: { ms, at: Date.now() } }).filter(([k, v]) => isRev(k) && v?.ms > 0).sort((a, b) => b[1].at - a[1].at).slice(0, 30);
    await writeAtomic(this.timeFile, JSON.stringify(Object.fromEntries(all)));
  }
  async readMark(dir) { const m = await fs.readFile(path.join(dir, 'nearlan.json'), 'utf8').then(JSON.parse).catch(() => null); return isRev(m?.id) && Array.isArray(m.hist) && Number.isInteger(m.no) ? m : null; }
  mark(dir, m) { return writeAtomic(path.join(dir, 'nearlan.json'), JSON.stringify(m, null, 2)); }

  // ---- hazırlık bilgisi ----
  /** Minecraft sürümleri, yeniden eskiye. */
  async versions() {
    if (!this.list) {
      const j = await this.fetcher(MANIFEST);
      this.list = (Array.isArray(j?.versions) ? j.versions : []).filter((v) => typeof v?.id === 'string' && /^[\w .+-]{1,40}$/.test(v.id) && String(v.url).startsWith(META) && /^[0-9a-f]{40}$/.test(v.sha1));
      if (!this.list.length) { this.list = null; throw new Error('MOD_BAGLANTI'); }
    }
    return this.list;
  }
  /** a, b'den yeni mi? Bilinmeyen sürümde null. */
  async newer(a, b) { const l = await this.versions(), x = l.findIndex((v) => v.id === a), y = l.findIndex((v) => v.id === b); return x < 0 || y < 0 ? null : x < y; }
  /** Sunucunun kullanacağı mod listesi: odadaki, yoksa kişinin kendi listesi. */
  share(roomMods) { return roomMods?.mods?.length ? roomMods : this.mods.share(); }
  /** Seçilen dünya için ekranda gösterilecekler. */
  async plan({ kind, folder, world, roomMods, plain = false }) {
    const list = plain ? null : this.share(roomMods), mc = kind === 'yeni' ? null : world?.mc ?? this.worlds.saves.find((s) => s.folder === folder)?.mc ?? null;
    const dir = kind === 'kayit' ? path.join(this.worlds.savesDir(), folder ?? '') : kind === 'oda' ? this.worlds.entry(world?.id)?.dir : null;
    const online = dir ? await guessOnline(dir) : null;
    const { total, free } = this.specs(), round = (n) => Math.round(n * 10) / 10;
    const target = list?.mc ?? mc ?? (await this.versions()).find((v) => v.type === 'release')?.id ?? null;
    return { mc: target, from: mc, mods: list?.mods.length ?? 0, online, upgrade: Boolean(mc && target !== mc && await this.newer(target, mc)), older: Boolean(mc && target !== mc && await this.newer(mc, target)), ramGb: memoryFor(total, list?.mods.length ?? 0, free), flow: flowFor(this.pref(total).flow, list?.mods.length ?? 0), auto: this.pref(total).flow === null, totalGb: Math.round(total), freeGb: round(free), maxGb: maxRam(total) };
  }

  /** Dünyayla saklanan ayarlar. pvp, ad, renk ve resim sunucu yeniden açılınca geçerli olur. */
  async setOwn(o) {
    const now = this.now;
    if (!this.active || !now.own) throw new Error('PANEL_KAPALI');
    now.own = cleanOwnRules({ ...now.own, ...o });
    await writeAtomic(path.join(now.dir, 'world', OWN_FILE), JSON.stringify(now.own));
  }
  /** bytes: 64x64 PNG ya da null (resmi kaldır). */
  async setIcon(bytes) {
    const now = this.now, b = bytes === null ? null : Buffer.from(bytes instanceof Uint8Array ? bytes : []), f = this.active && now.own && path.join(now.dir, 'world', ICON_FILE);
    if (!f) throw new Error('PANEL_KAPALI');
    if (b && !isIcon(b)) throw new Error('Geçersiz istek.');
    if (b) await writeAtomic(f, b); else await fs.rm(f, { force: true });
    now.icon = b;
  }

  // ---- açma ----
  /**
   * o: { kind: 'yeni'|'kayit'|'oda'|'devir', folder, name, mode, difficulty, mc, online, eula, upgrade, plain }; plain: mod listesi olsa da sunucu modsuz açılır (haritalar için)
   * net: { bindIp, port, allow(exe), announce }; room: { world, mods }; take(): odanın dünyasını bilgisayara alır.
   */
  async start(o, { bindIp, port, allow, announce = false, room = {}, take, ready }) {
    if (this.now) throw new Error('SUNUCU_ACIK');
    if (o.eula !== true) throw new Error('ONAY_GEREKLI');
    this.problem = null;
    const now = this.now = { dir: null, m: null, port, bindIp, ended: false, at: Date.now(), stage: 'dunya', stageAt: Date.now(), title: cleanWorldName(o.name || '') || null };
    this.stepPct = null;
    this.emit('change');
    try {
      await this.servers.run({
        name: 'Minecraft', ready: 'Done (', failed: /(?:^|\]: )(?:Failed to start the minecraft server|This crash report has been saved to)/, readyWait: 900, stop: 'stop', stopWait: 90,
        prepare: async ({ signal, step: say }) => {
          const step = (text, pct) => { this.stepPct = pct; say(text, pct); };
          this.enter(now, 'dunya');
          step('Dünya hazırlanıyor', null);
          await this.recover();
          await this.prep; // devir için önceden inen dosyalar varsa bitsin
          const D = o.kind === 'devir' ? o.devir : null, share = D ? D.mcs.mods : o.plain ? null : this.share(room.mods);
          now.plain = o.plain === true;
          for (const x of D?.mcs.atla ?? []) this.skip.add(x);
          for (const k of D?.mcs.ek ?? []) (await this.readFixes()).add(k);
          await this.readOnly();
          const src = await this.source(o, room.world ?? null, take, share);
          const dir = now.dir = this.dir(src.id), m = now.m = { ...src, type: share ? src.type : 'vanilla', online: o.online !== false, dirty: false };
          now.last_ms = (await this.times())[src.id]?.ms ?? null;
          await fs.mkdir(dir, { recursive: true });
          await this.placeWorld(dir, m, o, step);
          now.placed = true;
          now.awake = await this.wake(src.id);
          Object.assign(m, { session: D?.mcs.oturum ?? randomUUID(), epoch: D ? D.mcs.sira + 1 : 0 });
          now.share = share;
          now.snap = new Snapshots(dir);
          await now.snap.init(D?.no ?? 0);
          // İlk yedekten sonra yapılır: silinenler bir sonraki yedekle sunucuyu devralabilecek kişilere de gider.
          now.trimmed = o.kind === 'oda' ? await this.trim(path.join(dir, 'world'), src.id, (p) => step('Dünya küçültülüyor', p)).catch((e) => { this.note(`kucultme: ${e.message}`); return null; }) : null;
          this.enter(now, 'program');
          const v = await this.versionInfo(m.mc);
          const exe = await this.java({ roots: [...this.javaRoots, path.join(this.mods.dir, 'runtime')], own: path.join(this.dataDir, 'java'), work: this.work, need: v.java, exact: true, fetcher: this.fetcher, download: this.download, step: (t, p) => step(t, p), signal });
          const java = exe.replace(/javaw\.exe$/i, 'java.exe');
          now.java = java;
          const run = await this.software(dir, m, v, java, step, signal);
          this.enter(now, 'modlar');
          const count = now.count = await this.placeMods(dir, share, step, signal, now.must);
          const { flow, own } = this.pref();
          now.flow = flowFor(flow, count);
          now.chunks = chunksOf(now.flow, m.mc, own);
          const world = path.join(dir, 'world');
          if (this.paired) await this.unrepeat(dir, m, !m.fresh && !D, (p) => step('Dünya temizleniyor', p)).catch((e) => this.note(`corgilib: ${e.message}`));
          // Eşleşmeler yedekle birlikte taşınır; dünya başkasında kapanırsa da herkesin eşyası yerine yazılır.
          const before = await readPairs(dir), known = new Set(before.map(([id]) => id));
          m.pairs = m.online ? before : [...before, ...(await toOffline(world, [path.join(this.mods.dir, 'usercache.json'), path.join(dir, 'usercache.json')])).filter(([id]) => !known.has(id))];
          await fs.writeFile(path.join(dir, 'nearlan-oyuncu.json'), JSON.stringify(m.pairs));
          const rules = await fs.readFile(path.join(world, 'level.dat')).then(readRules).catch(() => ({ difficulty: DIFFICULTY.includes(o.difficulty) ? o.difficulty : 'normal', gamemode: MODES.includes(o.mode) ? o.mode : 'survival', hardcore: false }));
          Object.assign(now, { gamemode: rules.gamemode, hardcore: rules.hardcore });
          now.own = cleanOwnRules(await fs.readFile(path.join(world, OWN_FILE), 'utf8').then(JSON.parse).catch(() => null));
          now.icon = await fs.readFile(path.join(world, ICON_FILE)).then((b) => (isIcon(b) ? b : null), () => null);
          now.ownRun = { ...now.own, icon: now.icon };
          now.hasPvp = !atLeast(m.mc, '1.21.9'); // yeni sürümlerde oyunun kuralıdır
          const sign = path.join(dir, 'server-icon.png');
          if (now.icon) await fs.writeFile(sign, now.icon); else await fs.rm(sign, { force: true }); // yoksa Minecraft dünyanın kendi resmini gösterir
          await fs.writeFile(path.join(dir, 'server.properties'), properties(await fs.readFile(path.join(dir, 'server.properties'), 'utf8').catch(() => ''), {
            'server-ip': bindIp, 'server-port': port, 'level-name': 'world', 'online-mode': m.online, 'enforce-secure-profile': false, 'max-players': 10, motd: motdOf(m.name, now.own), 'spawn-protection': 0, 'enable-rcon': false, 'enable-query': false, 'enable-jmx-monitoring': false, 'management-server-enabled': false, 'broadcast-console-to-ops': false,
            'white-list': false, 'allow-flight': true, 'sync-chunk-writes': false, ...distances(now.chunks, m.mc), 'pause-when-empty-seconds': now.awake ? 0 : 60, difficulty: rules.difficulty, gamemode: rules.gamemode, hardcore: rules.hardcore, ...(now.hasPvp ? { pvp: now.own.pvp } : {}), ...(await exists(path.join(world, MAP_MARK)) ? { 'enable-command-block': true } : {}), 'level-seed': m.fresh ? String(o.seed ?? '').slice(0, 40) : '',
          }));
          await fs.writeFile(path.join(dir, 'eula.txt'), 'eula=true\n'); // kişi Nearlan'da koşulları kabul etti
          await allow?.(java);
          m.dirty = true;
          if (!D) m.acildi = false; // hiç açılamayan sunucunun dünyası kurtarılacak dünya sayılmaz; devralınan dünya her zaman saklanır
          m.started = Date.now();
          await this.mark(dir, m);
          const { total, free } = this.specs(), gb = now.gb = this.pref(total).ram ?? memoryFor(total, count, free);
          this.enter(now, 'yukleme');
          return { cwd: dir, args: [this.guard, '90000', java, `-Xmx${gb}G`, '-Xms512M', ...ENGLISH, '-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-Dstderr.encoding=UTF-8', '-Dlog4j2.formatMsgNoLookups=true', ...run, 'nogui'] };
        },
        finish: (ok) => this.finish(now, ok),
        failure: (e) => this.failure(now, e),
      });
      now.openMs = Date.now() - now.at;
      if (this.onlyNew) await this.keepOnly().catch((e) => this.note(`yalniz oyuncu: ${e.message}`));
      if (this.aside?.length) this.servers.addLog?.(`— yalnız oyuncuda çalıştığı için sunucuya konmadı: ${this.aside.map((x) => x.title).join(', ')} —`);
      this.emit('opened');
      await this.keepTime(now.m.id, now.openMs).catch(() => {});
      if (now.m.acildi === false && now.m.dirty) { now.m.acildi = true; await this.mark(now.dir, now.m).catch(() => {}); }
    } catch (e) {
      if (this.now === now) this.now = null;
      if (['ERKEN_KAPANDI', 'HAZIR_OLMADI'].includes(e.message)) this.emit('failed');
      this.emit('change');
      throw e;
    }
    if (announce) this.announce(now);
    ready?.(now);
    this.emit('change');
  }

  /** Dünyanın tanımı; kayıttan geliyorsa önce paketlenir, böylece aslı her durumda geri alınabilir. */
  async source(o, room, take, share) {
    const base = share ? { mc: share.mc, type: share.type ?? /^(neoforge|forge)-/.exec(share.loader)?.[1] ?? 'fabric', loader: share.loader.replace(/^(neoforge|forge)-/, '') } : { mc: null, type: 'vanilla', loader: null };
    if (o.kind === 'yeni') {
      const l = await this.versions(), mc = base.mc ?? l.find((v) => v.id === o.mc && v.type === 'release')?.id ?? l.find((v) => v.type === 'release').id;
      return { ...base, mc, id: await this.spareDir({ ...base, mc }) ?? randomUUID(), rev: null, no: 0, hist: [], name: cleanWorldName(o.name || 'Nearlan'), fresh: true };
    }
    if (o.kind === 'devir') { const { id, rev, no, hist, name, mc, type, loader } = o.devir.mcs; return { id, rev, no, hist, name, mc, type, loader, fresh: false }; }
    let R = room;
    if (o.kind === 'oda') {
      if (!R) throw new Error('DUNYA_YOK');
      const st = await this.worlds.status(R);
      if (st.state === 'catal') throw new Error('DUNYA_CATAL');
      if (st.state === 'degisti' || st.state === 'ileri') { R = await this.worlds.share({ id: R.id }); this.onWorld(R); } // bizde daha yeni hâli var
      else if (!this.worlds.has(R) || !(await exists(this.worlds.zipOf(R.id, R.rev)))) await take(R);
    } else {
      const d = await this.worlds.share({ folder: o.folder });
      if (R?.id === d.id && R.rev !== d.rev && !d.hist.includes(R.rev)) throw new Error('DUNYA_ESKI');
      if (R?.rev !== d.rev) this.onWorld(d);
      R = d;
    }
    const mc = base.mc ?? R.mc;
    if (!mc) throw new Error('DUNYA_SURUM');
    if (R.mc && R.mc !== mc) {
      if (await this.newer(R.mc, mc)) throw new Error('DUNYA_YENI');
      if (o.upgrade !== true) throw new Error('DUNYA_YUKSELT');
    }
    return { ...base, mc, id: R.id, rev: R.rev, no: R.no, hist: R.hist, name: R.name, fresh: false };
  }
  async placeWorld(dir, m, o, step) {
    const world = path.join(dir, 'world'), old = await this.readMark(dir);
    if (o.kind === 'devir') {
      if (old?.dirty) await this.keepAside(dir, old);
      step('Dünya hazırlanıyor', null);
      await fs.rm(world, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      await fs.cp(o.devir.dir, dir, { recursive: true, force: true });
      return;
    }
    if (old?.dirty) throw new Error('DUNYA_ACIK'); // önceki sunucudan kalan hâli henüz yerine konamadı
    for (const n of ['nearlan-oyuncu.json']) await fs.rm(path.join(dir, n), { force: true });
    await fs.rm(world, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    if (m.fresh) return;
    step('Dünya kopyalanıyor', null);
    await unzip(this.worlds.zipOf(m.id, m.rev), world, { maxTotal: 8 * 1024 ** 3 });
    readLevel(await fs.readFile(path.join(world, 'level.dat')).catch(() => { throw new Error('DUNYA_BOZUK'); }));
  }

  // ---- sunucu programı ----
  async versionInfo(mc) {
    const v = (await this.versions()).find((x) => x.id === mc);
    if (!v) throw new Error('SUNUCU_SURUM');
    const file = path.join(this.work, `${v.sha1}.json`);
    await this.download({ url: v.url, sha1: v.sha1, boyut: 5 * 1024 * 1024, dest: file });
    const j = JSON.parse(await fs.readFile(file, 'utf8')), s = j.downloads?.server;
    if (!s || !String(s.url).startsWith(DATA) || !/^[0-9a-f]{40}$/.test(s.sha1) || !(s.size > 0 && s.size < MAX_SERVER)) throw new Error('SUNUCU_SURUM');
    return { server: { url: s.url, sha1: s.sha1, boyut: s.size }, java: Number(j.javaVersion?.majorVersion) || 8 };
  }
  /** Sunucu dosyalarını indirir ve başlatma değerlerini verir. */
  async software(dir, m, v, java, step, signal) {
    const pct = (text) => (p) => step(text, Math.min(99, Math.floor(p * 100)));
    if (m.type === 'forge' || m.type === 'neoforge') return this.installLoader(dir, m, java, step, signal);
    await this.download({ ...v.server, dest: path.join(dir, 'server.jar'), signal, onProgress: pct('Minecraft sunucusu indiriliyor') });
    if (m.type === 'vanilla') return ['-jar', 'server.jar'];
    if (!isLoaderVersion(m.loader)) throw new Error('FABRIC_YOK');
    const p = await this.fetcher(`${FABRIC}${encodeURIComponent(m.mc)}/${m.loader}/server/json`);
    if (!p || !/^net\.fabricmc\.loader\.[\w.]+$/.test(p.mainClass) || !Array.isArray(p.libraries) || !p.libraries.length) throw new Error('FABRIC_YOK');
    const cp = [];
    for (const [i, l] of p.libraries.entries()) {
      const g = /^([\w.-]+):([\w.-]+):([\w.+-]+)$/.exec(l?.name), url = l?.url ?? FABRIC_MAVEN;
      if (!g || url !== FABRIC_MAVEN) throw new Error('FABRIC_YOK');
      const rel = `${g[1].replaceAll('.', '/')}/${g[2]}/${g[3]}/${g[2]}-${g[3]}.jar`;
      const sha256 = /^[0-9a-f]{64}$/.test(l.sha256) ? l.sha256 : (await this.text(`${FABRIC_MAVEN}${rel}.sha256`)).trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('FABRIC_YOK');
      await this.download({ url: FABRIC_MAVEN + rel, sha256, boyut: 50 * 1024 * 1024, dest: path.join(dir, 'libraries', ...rel.split('/')), signal });
      step('Fabric indiriliyor', Math.floor((100 * (i + 1)) / p.libraries.length));
      cp.push(`libraries/${rel}`);
    }
    return ['-Dfabric.gameJarPath=server.jar', '-cp', cp.join(';'), p.mainClass];
  }
  /** Forge ve NeoForge kendi resmî kurulum programlarıyla kurulur. */
  async installLoader(dir, m, java, step, signal) {
    if (!isLoaderVersion(m.loader, m.type)) throw new Error('YUKLEYICI_YOK');
    const full = m.type === 'forge' ? `${m.mc}-${m.loader}` : m.loader, lib = `libraries/${m.type === 'forge' ? 'net/minecraftforge/forge' : 'net/neoforged/neoforge'}/${full}`;
    const args = `${lib}/win_args.txt`, done = path.join(dir, 'nearlan-yukleyici.txt');
    const how = async () => {
      if (await exists(path.join(dir, ...args.split('/')))) return [`@${args}`];
      const jar = (await fs.readdir(dir)).find((n) => n.startsWith(`${m.type}-${full}`) && n.endsWith('.jar') && !n.includes('installer'));
      return jar ? ['-jar', jar] : null; // 1.16.5 ve öncesi
    };
    const ready = async (d) => (await fs.readFile(path.join(d, 'nearlan-yukleyici.txt'), 'utf8').catch(() => '')) === `${m.type}-${full}`;
    if (await ready(dir)) { const h = await how(); if (h) return h; }
    // Aynı sürüm başka bir dünya için kurulduysa oradan alınır: dakikalar süren kurulum ve yüzlerce MB tekrarlanmaz.
    for (const id of await fs.readdir(this.root).catch(() => [])) {
      const from = path.join(this.root, id);
      if (!isRev(id) || from === dir || !(await ready(from))) continue;
      step('Dosyalar hazırlanıyor', null);
      try {
        await linkTree(path.join(from, 'libraries'), path.join(dir, 'libraries'));
        for (const n of await fs.readdir(from)) if (/^(run\.(bat|sh)|[^/]+\.jar)$/i.test(n) && n !== 'kur.jar') await linkFile(path.join(from, n), path.join(dir, n));
        const h = await how();
        if (h) { await fs.writeFile(done, `${m.type}-${full}`); return h; }
      } catch (e) { this.note(`kurulum kopyalanamadi: ${e.message}`); }
    }
    const name = LOADERS[m.type], url = installerUrl(m.type, m.mc, m.loader), jar = path.join(dir, 'kur.jar');
    step(`${name} indiriliyor`, null);
    const sha256 = (await this.text(`${url}.sha256`)).trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('YUKLEYICI_YOK');
    await this.download({ url, sha256, boyut: 100 * 1024 * 1024, dest: jar, signal });
    step(`${name} sunucusu kuruluyor, birkaç dakika sürebilir`, null);
    await fs.mkdir(path.join(dir, 'tmp'), { recursive: true });
    await this.runInstall(java, dir, AbortSignal.any([signal, AbortSignal.timeout(15 * 60000)]), ['--installServer', '.']);
    await fs.rm(jar, { force: true });
    const h = await how();
    if (!h) throw new Error('YUKLEYICI_KURULAMADI');
    await fs.writeFile(done, `${m.type}-${full}`);
    return h;
  }
  /**
   * Sunucuda gereken modları koyar; yalnız oyuncuda çalışan modlar atlanır. Dönüş: mod sayısı.
   * Modrinth'te "sunucuda gerekmez" yazan bir kitaplığı sunucudaki başka bir mod istiyorsa o da konur (ör. Starcatcher → libtooltips).
   * must: önceki açılışta eksik çıkan mod kimlikleri.
   */
  async placeMods(dir, share, step, signal, must = []) {
    const dest = path.join(dir, 'mods');
    await wipe(dest);
    this.left = [];
    this.paired = null;
    this.aside = [];
    this.kept = []; // sunucuya konanlar: { file, ids, needs, content }
    this.spare = async () => new Set();
    if (!share) return 0;
    step('Modlar hazırlanıyor', 0);
    await fs.mkdir(dest, { recursive: true });
    const same = Boolean(this.mods.key()) && this.mods.key() === shareKey(share);
    const mods = same && this.mods.state.mods.every((x) => x.url && x.size) ? this.mods.state.mods : (await this.mods.lookup(share)).mods, clientOnly = new Set();
    for (let i = 0; i < mods.length; i += 100) for (const p of (await this.fetcher(`${MODRINTH}projects?${new URLSearchParams({ ids: JSON.stringify(mods.slice(i, i + 100).map((x) => x.project)) })}`)) ?? []) { this.mods.guard?.learn(p.id, p.downloads); if (p.server_side === 'unsupported') clientOnly.add(p.id); }
    const local = new Map(this.mods.state.installed.map((x) => [x.sha512, x.file]));
    const type = share.type ?? /^(neoforge|forge)-/.exec(share.loader)?.[1] ?? 'fabric', have = new Set(), want = new Set(must.map(whole)), late = [], off = [], on = [];
    // Kapatılan mod ve yalnız oyuncuda çalıştığı anlaşılan mod konmaz.
    const shut = (x) => { if (this.only?.has(x.file)) { this.aside.push({ file: x.file, title: x.title ?? x.file }); return true; } return this.skip.has(x.project) || this.skip.has(x.file); };
    const put = async (src, file, asked = false) => {
      const m = await readMod(src).catch(() => null);
      if (m?.client && !asked) { late.push({ src, file, never: true }); return false; } // sunucudaki bir mod isterse yine konur
      await fs.copyFile(src, path.join(dest, file));
      const { server = {} } = (await readModFile(src).catch(() => null)) ?? {}, ids = [...m?.ids ?? []].map(whole), needs = server[type] ?? (type === 'neoforge' ? server.forge : null) ?? [];
      for (const id of ids) have.add(id);
      for (const id of needs) want.add(id);
      on.push({ file, ids, needs, content: m?.content === true });
      return true;
    };
    const source = async (x) => {
      let src = path.join(this.mods.modsDir, local.get(x.sha512) ?? x.file);
      if (!(await exists(src)) || (await sumOf(src)) !== x.sha512) {
        src = path.join(this.dataDir, 'indirilen', 'modlar', `${x.sha512.slice(0, 40)}.jar`);
        await this.download({ url: x.url, sha512: x.sha512, boyut: x.size, dest: src, signal });
        // Başkasının listesinden gelen mod burada ilk kez çalışacak; o yüzden o da taranır.
        if (this.mods.guard) await this.mods.vet([{ title: x.title ?? x.file, sha512: x.sha512, r: await this.mods.look(x, src) }]);
      }
      return src;
    };
    let n = 0, done = 0;
    this.placed = new Map(mods.map((x) => [x.file, x]));
    for (const x of mods) {
      step('Modlar hazırlanıyor', Math.floor((100 * done++) / mods.length));
      if (signal?.aborted) throw new Error('IPTAL');
      if (shut(x)) { off.push({ file: x.file, src: () => source(x) }); continue; }
      if (clientOnly.has(x.project)) { late.push(x); continue; }
      if (await put(await source(x), x.file)) n++;
    }
    if (same) {
      // Paketin içinden gelen, listede adresi olmayan modlar ve ayar dosyaları
      const inside = [];
      for (const x of this.mods.state.extra) { const src = path.join(this.mods.modsDir, x.file); if (safeJar(x.file) && await exists(src)) { if (shut(x)) off.push({ file: x.file, src: () => src }); else inside.push({ file: x.file, src }); } }
      const quiet = await this.screenOnly(inside);
      for (const x of inside) if (quiet.has(x.file)) late.push(x); else if (await put(x.src, x.file)) n++;
      // Büyük paketlerde on binden çok ayar dosyası olur; tek tek kopyalamak yarım dakika sürerdi.
      await several(this.mods.state.placed.filter((x) => PACK_DIRS.test(x.path)), 16, async (x) => {
        if (signal?.aborted) return;
        const src = path.join(this.mods.dir, ...x.path.split('/')), to = path.join(dir, ...x.path.split('/'));
        if (!(await exists(src)) || await exists(to)) return;
        await fs.mkdir(path.dirname(to), { recursive: true });
        await fs.copyFile(src, to);
      });
      if (signal?.aborted) throw new Error('IPTAL');
    }
    // CurseForge'dan elle eklenenler: listede adı geçen ve bu bilgisayarda olanlar sunucuya da konur.
    const hand = new Set(), listed = new Set(share.other ?? []);
    for (const x of this.mods.state.hand) {
      const src = path.join(this.mods.modsDir, x.file);
      if (!listed.has(cleanOther(x.file)) || !this.mods.handOn.has(x.file) || !safeJar(x.file) || !(await exists(src))) continue;
      hand.add(cleanOther(x.file));
      if (shut(x)) off.push({ file: x.file, src: () => src }); else if (await put(src, x.file)) n++;
    }
    // Forge, ağ kanalı açan mod sunucuda yoksa oyuncuyu içeri almaz; görüntü modu da olsa sunucuya konur.
    if (type !== 'fabric') {
      const talks = await several(late, 4, async (x) => {
        if (x.never || signal?.aborted) return null;
        const src = x.src ?? await source(x).catch(() => null);
        return src && await opensChannel(src).catch(() => false) ? src : null;
      });
      if (signal?.aborted) throw new Error('IPTAL');
      for (const [i, x] of [...late].entries()) if (talks[i] && await put(talks[i], x.file)) { late.splice(late.indexOf(x), 1); n++; this.note?.(`ag kanali actigi icin sunucuya da kondu: ${x.file}`); }
    }
    const missing = () => [...want].some((id) => !have.has(id)), idsOf = async (src) => [...(await readMod(src).catch(() => null))?.ids ?? []].map(whole);
    // Yalnız oyuncuda çalıştığı anlaşılmış bir modu, dünyaya blok ya da eşya ekleyen biri istiyorsa o yine konur: ikisi birden çıksa dünyadaki eşyalar silinirdi.
    for (const o of off.filter((x) => this.only?.has(x.file))) {
      const src = await Promise.resolve(o.src()).catch(() => null);
      if (!src || !askers(on, await idsOf(src)).some((x) => x.content)) continue;
      off.splice(off.indexOf(o), 1);
      this.aside = this.aside.filter((x) => x.file !== o.file);
      if (await put(src, o.file, true)) n++;
    }
    // Atlananlardan, sunucuya konan bir modun istediği varsa eklenir; eklenen de başkasını isteyebilir.
    // Kişinin mods klasörüne Nearlan'sız koyduğu dosyalar da kitaplık olabilir.
    const loose = same ? (this.mods.info?.foreign ?? []).filter((f) => safeJar(f) && !hand.has(cleanOther(f)) && !this.skip.has(f) && !this.only?.has(f)).map((file) => ({ file, src: path.join(this.mods.modsDir, file) })) : [];
    let lib = null;
    const libs = async () => {
      if (lib) return lib;
      lib = [];
      for (const x of [...late, ...loose]) {
        if (signal?.aborted) throw new Error('IPTAL');
        const src = x.src ?? await source(x).catch(() => null), ids = src ? await idsOf(src) : [];
        if (ids.length) lib.push({ x, src, ids });
      }
      return lib;
    };
    this.spare = async () => new Set((await libs()).flatMap((l) => l.ids)); // açılış "mod eksik" derse elde var mı diye bakılır
    if ((late.length || loose.length) && missing()) {
      await libs();
      for (let i; (i = lib.findIndex((l) => l.ids.some((id) => want.has(id) && !have.has(id)))) >= 0;) {
        const [l] = lib.splice(i, 1);
        if (await put(l.src, l.x.file, true)) { n++; this.note?.(`mod sunucuya da kondu: ${l.x.file}`); }
      }
    }
    // Sunucuda kapatılan modu isteyenler onsuz açılamaz; onlar da konmaz.
    if (off.length) {
      const gone = new Set();
      for (const { src } of off) for (const id of await Promise.resolve(src()).then(idsOf, () => [])) if (!have.has(id)) gone.add(id);
      for (let i; (i = on.findIndex((x) => x.needs.some((id) => gone.has(id)))) >= 0;) {
        const [x] = on.splice(i, 1);
        await fs.rm(path.join(dest, x.file), { force: true });
        for (const id of x.ids) { have.delete(id); gone.add(id); }
        n--;
        this.note?.(`mod sunucudan cikarildi: ${x.file}`);
      }
    }
    const extra = [];
    for (const k of await this.readFixes()) {
      // Eksik diye eklenenler, onu isteyen mod bu sunucuda da varsa konur; başka dünyaların sunucusunu ilgilendirmez.
      const lib = k.startsWith('m:'), asker = k.split('<')[1], here = !asker || mods.some((m) => m.project === asker && !this.skip.has(asker));
      if (lib && !here && !missing()) continue;
      const x = await this.fixMod(k, share.mc, type);
      if (!x) { this.note?.(`mod bulunamadi: ${k} ${type} ${share.mc}`); continue; }
      if (this.skip.has(x.project)) continue;
      const src = await source(x), ids = lib ? await idsInFile(src) : await idsOf(src);
      if (ids.some((id) => have.has(id))) continue; // kişi kendisi eklemiş
      extra.push({ x, src, ids, must: !lib || here });
    }
    for (let i; (i = extra.findIndex((e) => (e.must && !e.ids.some((id) => have.has(id))) || e.ids.some((id) => want.has(id) && !have.has(id)))) >= 0;) {
      const [{ x, src, ids }] = extra.splice(i, 1);
      this.placed.set(x.file, x);
      if (await put(src, x.file)) { n++; for (const id of ids) have.add(id); }
    }
    this.kept = on;
    const two = PAIR.map((id) => on.find((x) => x.ids.includes(whole(id)))?.file);
    this.paired = two.every(Boolean) ? two : null;
    this.left = (share.other ?? []).filter((x) => !hand.has(cleanOther(x))).slice(0, 20);
    return n;
  }

  /** CorgiLib'in belleği dolduran hatası (corgi-fix.js). old: dünya önceden oynanmış; bu bilgisayarda temizlenip kapanan dünyaya bir daha bakılmaz. */
  async unrepeat(dir, m, old, step) {
    const [a, b] = this.paired, fixed = await splitLists(path.join(dir, 'mods', a), path.join(dir, 'mods', b));
    if (fixed) this.note(`corgilib: sunucudaki kopyasi duzeltildi (${a})`);
    if (old && (await this.readMark(dir))?.temiz !== m.rev) {
      const n = await cleanWorld(path.join(dir, 'world'), new WorldScan({ rest: 0 }), (i, all) => { step(Math.floor((100 * i) / all)); });
      if (n) this.note(`corgilib: dunyadan ${n} tekrar silindi`);
    }
    m.ayri = true;
  }

  /** Paketin kendi getirdiği modlardan, Modrinth'te "sunucuda çalışmaz" yazanlar. Bakılamazsa hepsi konur. */
  async screenOnly(list) {
    const out = new Set(), meta = await several(list, 8, (x) => readModFile(x.src).catch(() => null)), asked = new Set(), slug = (s) => String(s ?? '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    for (const m of meta) if (m) for (const s of [m.id, slug(m.id), slug(m.title)]) if (/^[\w-]{3,64}$/.test(s ?? '')) asked.add(s);
    const names = [...asked], found = [];
    try { for (let i = 0; i < names.length; i += 100) found.push(...(await this.fetcher(`${MODRINTH}projects?${new URLSearchParams({ ids: JSON.stringify(names.slice(i, i + 100)) })}`)) ?? []); } catch (e) { this.note?.(`paketin modlarina bakilamadi: ${e.message}`); }
    const quiet = found.filter((p) => p.project_type === 'mod' && p.server_side === 'unsupported');
    list.forEach((x, i) => { if (meta[i] && quiet.some((p) => sameMod({ title: meta[i].title, slug: meta[i].id }, p))) out.add(x.file); });
    return out;
  }
  async readOnly() {
    if (!this.only) { const l = await fs.readFile(this.onlyFile, 'utf8').then(JSON.parse).catch(() => []); this.only ??= new Set((Array.isArray(l) ? l : []).filter(safeJar)); }
    return this.only;
  }
  async keepOnly() { await writeAtomic(this.onlyFile, JSON.stringify([...this.only].slice(-300))); this.onlyNew = false; }

  async readFixes() {
    if (!this.fixes) { const l = await fs.readFile(this.fixFile, 'utf8').then(JSON.parse).catch(() => []); this.fixes ??= new Set(cleanFixes(l)); }
    return this.fixes;
  }
  /** Düzelten modun bu sürüme uyan dosyası; yoksa null. */
  async fixMod(kind, mc, type) {
    const id = FIXES[kind] ?? kind.slice(2, 10);
    const l = await this.fetcher(`${MODRINTH}project/${id}/version?${new URLSearchParams({ loaders: JSON.stringify([type]), game_versions: JSON.stringify([mc]) })}`);
    const v = (Array.isArray(l) ? l : []).filter((x) => x?.project_id === id), x = v.find((y) => y.version_type === 'release') ?? v[0];
    return x ? this.mods.toMod(x, FIXES[kind] ? 'Feature Recycler' : null, false, type) : null;
  }
  /** Son çökmeyi düzelten modu sunucuya ekler; sonraki açılışlarda da konur. */
  async addFix() {
    const { problem } = this, f = problem?.fix;
    if (!f) throw new Error('COKME_ESKI');
    await this.keepFixes([problem.kind]);
    this.skip.delete(FIXES[problem.kind]);
    f.on = true;
    this.emit('change');
  }

  async keepFixes(more) {
    const all = cleanFixes([...await this.readFixes(), ...more]);
    await fs.mkdir(path.dirname(this.fixFile), { recursive: true });
    await writeAtomic(this.fixFile, JSON.stringify(all));
    this.fixes = new Set(all);
  }
  /** Sunucunun istediği ama kimsede olmayan modları arar; bulunanı kişi tek tıkla ekler. */
  seek(now = this.sought) {
    this.sought = now;
    const { problem: P, finder } = this;
    if (!finder || P?.kind !== 'eksik' || !P.missing.length || !now?.m?.mc || now.m.type === 'vanilla') return;
    const by = this.placed ?? new Map(), ids = new Map();
    for (const id of P.missing) ids.set(whole(id), [...ids.get(whole(id)) ?? [], ...(P.askers[id] ?? []).map((f) => ({ title: by.get(f)?.title ?? P.suspects.find((s) => s.file === f)?.title ?? f.replace(/\.jar$/i, ''), project: by.get(f)?.project }))]);
    P.same = Boolean(now.share) && this.mods.key() === shareKey(now.share);
    P.lost = finder.track([...ids].map(([id, l]) => ({ id, by: [...new Set(l.map((x) => x.title))], from: l.map((x) => x.project).filter(Boolean) })), { mc: now.m.mc, type: now.m.type }, () => this.emit('change'));
  }
  /** Bulunan eksikleri sunucuya ekler. own: odadaki liste bu kişinin; oyunlar da isteyeceği için onun listesine de girer. */
  async addLost(own) {
    const P = this.problem, list = (P?.lost ?? []).filter((x) => x.state === 'var' && !x.on);
    if (!list.length) throw new Error('COKME_ESKI');
    await this.keepFixes(list.map((x) => `m:${x.project}${/^[A-Za-z0-9]{8}$/.test(x.from[0]) ? `<${x.from[0]}` : ''}`));
    for (const x of list) this.skip.delete(x.project);
    const mine = own && P.same ? list.filter((x) => x.client).map((x) => x.project) : [];
    if (mine.length) await this.mods.addAll(mine).catch((e) => this.note(`eksik mod listeye eklenemedi: ${e.message}`)); // sunucuya yine konur
    for (const x of list) x.on = true;
    this.emit('change');
  }

  /** Devir ihtimali kalmadı: önceden inen dosyaların yeri boşaltılır. */
  release() {
    if (!this.prefetched || this.now) return;
    this.prefetched = null;
    Promise.resolve(this.prep).then(() => this.recover()).catch(() => {});
  }
  /** Devralacak kişi beklemesin diye sunucu dosyaları önceden iner. */
  prefetch(p) {
    this.prefetched = p.id;
    this.prep = (async () => {
      const step = () => {}, dir = this.dir(p.id), m = { mc: p.mc, type: p.type, loader: p.loader };
      await fs.mkdir(dir, { recursive: true });
      const v = await this.versionInfo(p.mc);
      const exe = await this.java({ roots: [...this.javaRoots, path.join(this.mods.dir, 'runtime')], own: path.join(this.dataDir, 'java'), work: this.work, need: v.java, exact: true, fetcher: this.fetcher, download: this.download, step });
      await this.software(dir, m, v, exe, step, new AbortController().signal);
      if (p.mods) await this.placeMods(dir, p.mods, step);
    })().catch((e) => { this.note(`devir hazırlığı: ${e.message}`); return false; });
    return this.prep;
  }
  /** Odaya bildirilecek tanım. */
  info(now = this.now) {
    if (!now?.m || !now.snap) return null;
    const { session, epoch, id, rev, no, hist, name, mc, type, loader, online } = now.m;
    return { oturum: session, sira: epoch, id, rev, no, hist, name, mc, type, loader, online, atla: [...new Set([...this.skip, ...(this.aside ?? []).map((x) => x.file)])], ek: [...this.fixes ?? []], mods: now.share ?? null, anlik: now.snap.view() };
  }
  saved(ms = 120000) {
    return new Promise((res, rej) => {
      const on = (l) => { if (/\bSaved the (game|world)/i.test(l)) end(res); }, t = setTimeout(() => end(() => rej(new Error('ZAMAN_ASIMI'))), ms);
      const end = (f) => { clearTimeout(t); this.servers.off('line', on); f(); };
      this.servers.on('line', on);
    });
  }
  /** Harita tazelensin diye dünya diske yazılır; oyun durmaz. */
  save() {
    const { now } = this;
    if (!now?.dir || this.servers.status !== 'calisiyor') return Promise.resolve();
    if (now.saving) return now.saving;
    now.light ??= (async () => { const done = this.saved(30000); this.servers.sendCommand('save-all'); await done; })().finally(() => { now.light = null; });
    return now.light;
  }
  /** Oyun sürerken yedek: sunucu bir an kaydetmeyi durdurur, değişenler alınır. */
  async backup() {
    const now = this.now;
    if (!now?.snap || this.servers.status !== 'calisiyor') return null;
    now.saving ??= (async () => {
      await now.light?.catch(() => {}); // haritanın kaydı sürüyorsa onun "kaydedildi" satırı bizimki sanılmasın
      try { return await this.still(() => now.snap.take()); } finally { now.saving = null; }
    })();
    return now.saving;
  }
  /** Sunucu kaydedip yazmayı durdurur, iş bitince sürdürür. */
  async still(job) {
    const saved = this.saved();
    this.servers.sendCommand('save-off');
    this.servers.sendCommand('save-all flush');
    try { await saved; return await job(); } finally { this.servers.sendCommand('save-on'); }
  }
  /** Panelin yedeği: job(dünya klasörü) çalışırken dünya dosyaları değişmez. */
  async copyWorld(job) {
    const { now } = this;
    if (!now?.dir || this.servers.status !== 'calisiyor') throw new Error('SUNUCU_KAPALI');
    while (now.saving) await now.saving.catch(() => {});
    now.saving = (async () => { await now.light?.catch(() => {}); try { return await this.still(() => job(path.join(now.dir, 'world'))); } finally { now.saving = null; } })();
    return now.saving;
  }
  /** Sunucuyu kapatır ve son hâlini devre hazırlar; dünya, karşı taraf alana kadar burada da durur. */
  async pass() {
    const { now } = this;
    now.passing = true;
    await now.saving?.catch(() => {});
    await this.servers.stop();
    if (!now.last) throw new Error('YEDEK_BOZUK');
    this.passed = now;
    return now;
  }
  /** ok: devralan son hâli aldı. Alamadıysa dünya burada yerine konur. */
  async passEnd(now, ok) {
    this.passed = null;
    if (ok) { now.m.dirty = false; await this.mark(now.dir, now.m); await wipe(path.join(now.dir, 'world')).catch(() => {}); } else await this.publish(now.dir, now.m);
    await now.snap.clear();
    await wipe(path.join(now.dir, 'mods')).catch(() => {});
  }
  /** Yedeği taşıyanın istediği dosya. no: tek yedek, null: bütün dünya. */
  async offer(session, no) {
    const now = [this.now, this.passed].find((x) => x?.snap && x.m.session === session);
    if (!now) throw new Error('YOK');
    if (no === null) { const f = await now.snap.full(); return { file: f.file, size: f.size }; }
    const p = now.snap.patches.find((x) => x.no === no);
    if (!p) throw new Error('YOK');
    return { file: now.snap.file(no), size: p.size };
  }

  // ---- çalışırken ----
  command(line) {
    const clean = String(line ?? '').replace(/[\p{Cc}]/gu, ' ').trim().replace(/^\//, '').slice(0, 300);
    if (!this.now || !clean || this.servers.status !== 'calisiyor') return false;
    if (/^stop\b/i.test(clean)) { this.servers.stop(); return true; }
    this.emit('typed', clean);
    this.servers.addLog(`> ${clean}`);
    return this.servers.sendCommand(clean);
  }
  /** Oyunun yerel ağ listesinde görünsün diye Minecraft'ın kendi duyurusu taklit edilir; yalnızca sanal ağ kartından gider. */
  announce(now) {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true }), msg = Buffer.from(`[MOTD]${motdOf(now.m.name, now.own)}[/MOTD][AD]${now.port}[/AD]`);
    s.on('error', () => {});
    s.bind(0, now.bindIp, () => {
      try { s.setMulticastInterface(now.bindIp); s.setMulticastTTL(4); } catch { return; }
      now.beat = setInterval(() => s.send(msg, 4445, '224.0.2.60', () => {}), 1500);
    });
    now.quiet = () => { clearInterval(now.beat); try { s.close(); } catch { /* zaten kapalı */ } };
  }
  /**
   * Açılamadı. Eksik olan mod elimizdeyse sunucu onunla bir kez daha açılır. Yalnız oyuncuda çalışan mod sunucuyu durdurduysa
   * o mod konmadan yeniden denenir; büyük paketlerde arka arkaya birkaç tane çıkabilir. Dönüş: yeniden denensin mi?
   */
  async failure(now, e) {
    if (!now.dir || !['ERKEN_KAPANDI', 'HAZIR_OLMADI'].includes(e.message)) return false;
    await this.explain(now).catch((x) => this.note(`sunucu: ${x.message}`));
    const quiet = (now.screen ?? []).filter((f) => !this.only.has(f) && this.harmless(f));
    if (quiet.length && (now.learned ?? 0) < 10) {
      now.learned = (now.learned ?? 0) + 1;
      for (const f of quiet) this.only.add(f);
      this.onlyNew = true; // sunucu açılınca kalıcı olarak yazılır
      this.note(`yalniz oyuncuda calisan mod sunucuya konmayacak: ${quiet.join(', ')}`);
      return this.again(now);
    }
    const ids = this.problem?.kind === 'eksik' ? this.problem.missing.map(whole) : [];
    if (!ids.length) return false;
    const spare = now.must ? null : await this.spare();
    if (!ids.some((id) => spare?.has(id))) { this.seek(now); return false; }
    this.note(`eksik mod eklenip yeniden denenecek: ${ids.join(', ')}`);
    now.must = ids;
    return this.again(now);
  }
  /** Mod kendiliğinden çıkarılabilir mi? Kendisi ya da onu isteyen bir mod dünyaya blok, eşya ekliyorsa hayır: dünyadakiler silinirdi. */
  harmless(file) {
    const kept = this.kept ?? [], me = kept.find((x) => x.file === file), risky = [me, ...askers(kept, me?.ids ?? [])].find((x) => x?.content);
    if (risky) this.note(`sunucudan kendiliginden cikarilmadi: ${file} (${risky.file} dunyaya esya ekliyor)`);
    return !risky;
  }
  async again(now) {
    this.problem = null;
    await this.drop(now);
    Object.assign(now, { dir: null, m: null, snap: null, placed: false, screen: null });
    return true;
  }
  /** Açılamayan sunucunun kopyası atılır; dünyanın aslı yerindedir. Devralınan dünyanın son hâli ise saklanır. */
  async drop({ dir, m, snap }) {
    if (m.acildi === undefined && m.epoch > 0) await this.keepAside(dir, m); else await this.discard(dir, m);
    await snap?.clear();
  }
  async discard(dir, m) {
    m.dirty = false;
    await this.mark(dir, { ...m, acildi: undefined, pairs: undefined, bos: m.fresh === true && m.rev === null });
    for (const n of ['world', 'mods', '.anlik']) await wipe(path.join(dir, n)).catch(() => {});
  }
  /** Açılırken çöken sunucuda hangi modun suçlu olduğunu bulur. */
  async explain(now) {
    const reports = path.join(now.dir, 'crash-reports'), names = (await fs.readdir(reports).catch(() => [])).filter((n) => n.endsWith('.txt')).sort();
    const log = this.servers.log.join('\n');
    let report = '';
    for (const n of names) if ((await fs.stat(path.join(reports, n))).mtimeMs > (now.m?.started ?? 0)) report = `${await fs.readFile(path.join(reports, n), 'utf8')}\n${report}`;
    const jars = await indexMods(path.join(now.dir, 'mods')), r = explainCrash(report + log, jars);
    now.screen = screenMods(report || log, jars);
    const by = this.placed ?? new Map();
    // Düzelten mod zaten varsa işe yaramamış demektir; bir daha önerilmez.
    if (Object.hasOwn(FIXES, r.kind) && !jars.some((j) => j.ids.has('featurerecycler'))) {
      const x = await this.fixMod(r.kind, now.m.mc, now.m.type).catch(() => null);
      if (x) r.fix = { title: x.title, on: false };
    }
    r.suspects = r.suspects.map((x) => ({ file: x.file, title: by.get(x.file)?.title ?? x.name ?? x.file, project: by.get(x.file)?.project ?? null, sure: x.sure, content: jars.find((j) => j.file === x.file)?.content === true, users: [] }));
    if (r.kind !== 'bilinmiyor') this.problem = r;
  }
  /** Açıldıktan sonra kendiliğinden kapandıysa nedeni yine ekrana gelir. */
  async late(now) {
    if (!this.servers.crashed) return;
    await new Promise((r) => setTimeout(r, 300)); // günlüğün son satırları gelsin
    const names = (await fs.readdir(path.join(now.dir, 'crash-reports')).catch(() => [])).filter((n) => n.endsWith('.txt'));
    let crashed = /java\.lang\.OutOfMemoryError|A fatal error has been detected by the Java Runtime/.test(this.servers.log.join('\n'));
    for (const n of names) crashed ||= ((await fs.stat(path.join(now.dir, 'crash-reports', n)).catch(() => null))?.mtimeMs ?? 0) > now.m.started;
    if (crashed) await this.explain(now);
    if (crashed && this.problem) this.problem.late = true;
  }
  /** Çöken modu yalnızca sunucuda kapatır; kişinin kendi modlarına dokunmaz. */
  skipMod(file) {
    const x = this.problem?.suspects.find((s) => s.file === file);
    if (!x) throw new Error('COKME_ESKI');
    this.skip.add(x.project ?? x.file);
    x.off = true;
    this.emit('change');
  }

  // ---- kapanış ----
  /** ok: sunucu en az bir kez tam açıldı. Açılamadıysa kopyası atılır, dünyanın aslı zaten yerindedir. */
  async finish(now, ok) {
    if (now.ended) return;
    now.ended = true;
    now.quiet?.();
    try {
      if (!ok) { if (now.placed) await this.drop(now); return; }
      if (!now.dir || !now.m?.dirty) return;
      await this.late(now).catch((e) => this.note(`sunucu: ${e.message}`));
      await this.closing(now).catch((e) => this.note(`ozet: ${e.message}`));
      if (now.passing) {
        await now.saving?.catch(() => {});
        try { now.last = await now.snap.take(); return; } catch (e) { this.note(`son yedek alinamadi: ${e.message}`); } // devredilemez, dünya burada yerine konur
      }
      if (now.discard) await this.keepAside(now.dir, now.m); else await this.publish(now.dir, now.m);
      await now.snap?.clear();
    } finally {
      if (now.dir && !now.last) await wipe(path.join(now.dir, 'mods')).catch(() => {}); // her açılışta yeniden konur, yüzlerce MB tutmasın
      if (this.now === now) this.now = null;
      this.emit('change');
    }
  }
  /** Sunucudaki dünyayı yeni sürüm yapar: paketlenir, odaya verilir ve Minecraft'ın dünyalarına konur. */
  async publish(dir, m) {
    const world = path.join(dir, 'world');
    if (!(await exists(path.join(world, 'level.dat')))) { m.dirty = false; await this.mark(dir, m); return null; }
    if (!m.next) {
      await fromOffline(world, m.pairs);
      const dat = path.join(world, 'level.dat'), info = readLevel(await fs.readFile(dat));
      // Sunucu yeni dünyaya klasörünün adını ("world") verir; oyunda kişinin yazdığı ad görünsün.
      if (info.name === 'world' && m.name !== 'world') await writeAtomic(dat, withName(await fs.readFile(dat), m.name));
      const list = await files(world), rev = randomUUID();
      const zip = this.worlds.zipOf(m.id, rev);
      await fs.mkdir(path.dirname(zip), { recursive: true });
      const made = await this.worlds.pack(world, list, zip);
      m.next = { id: m.id, rev, no: m.no + 1, hist: [...(m.rev ? [m.rev] : []), ...m.hist].slice(0, HISTORY), name: m.name, mc: info.mc ?? m.mc, ...made };
      await this.mark(dir, m);
    }
    try { await this.worlds.receive(m.next, () => { throw new Error('DUNYA_YOK'); }); } catch (e) {
      // Dünyanın eski kopyası oyunda açıksa beklenir; sunucudaki hâli kaybolmaz.
      this.note(`sunucu dünyası yerine konamadı: ${e.message}`);
      this.later ??= setTimeout(() => { this.later = null; if (!this.now) this.recover().catch(() => {}); }, 30000);
      this.later.unref?.();
      if (!m.told) { m.told = true; this.onWorld(m.next); }
      await this.mark(dir, m);
      return m.next;
    }
    if (!m.told) this.onWorld(m.next);
    const { next } = m;
    await this.mark(dir, { ...m, dirty: false, rev: next.rev, no: next.no, hist: next.hist, temiz: m.ayri ? next.rev : undefined, next: undefined, told: undefined, pairs: undefined });
    await fs.rm(world, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
    return next;
  }
  /** Oda bu dünyayla başka bilgisayarda devam ettiyse bizdeki son hâl yedek olarak saklanır. */
  async keepAside(dir, m) {
    const world = path.join(dir, 'world'), dest = path.join(this.worlds.store, m.id, `yedek-${Date.now()}.zip`);
    if (await exists(path.join(world, 'level.dat'))) { await fs.mkdir(path.dirname(dest), { recursive: true }); await this.worlds.pack(world, await files(world), dest); }
    m.dirty = false;
    await this.mark(dir, { ...m, next: undefined });
    await fs.rm(world, { recursive: true, force: true }).catch(() => {});
  }
  /** Nearlan ya da bilgisayar birden kapandıysa sunucuda kalan dünyalar kurtarılır, işe yaramayan artıklar silinir. */
  recover() {
    this.recovering = (this.recovering ?? Promise.resolve()).catch(() => {}).then(async () => {
      const n = await this.recoverWorlds();
      await this.tidy().catch((e) => this.note(`artiklar silinemedi: ${e.message}`));
      return n;
    });
    return this.recovering;
  }
  /** Bitmiş denemelerden kalanlar. dry: silmeden yalnız ne yapılacağını söyler. */
  async tidy(dry = false) {
    const out = [], fresh = [], busy = new Set([this.now?.dir, this.passed?.dir, this.prefetched && this.dir(this.prefetched)]);
    const drop = async (p, why) => { out.push([path.relative(this.root, p), why]); if (!dry) await wipe(p); };
    for (const id of await fs.readdir(this.root).catch(() => [])) {
      if (!isRev(id) || busy.has(this.dir(id))) continue;
      const dir = this.dir(id), m = await this.readMark(dir), has = (n) => exists(path.join(dir, n));
      // Kişinin yetkili listesi ya da dünyası varsa klasöre dokunulmaz.
      const own = ((await fs.stat(path.join(dir, 'ops.json')).catch(() => null))?.size ?? 0) > 2;
      if (m?.dirty) continue;
      // Bilgisayar kayıt sırasında kapandıysa ara yedekler kalır; dünya yerine konduktan sonra işe yaramazlar.
      if (m && await has('.anlik')) await drop(path.join(dir, '.anlik'), 'ara yedekler');
      if (!m) { if (!own && !(await has('world')) && !(await has('nearlan.json'))) await drop(dir, 'bos'); else if (await has('mods') && !(await has('world'))) await drop(path.join(dir, 'mods'), 'modlar'); continue; }
      // Hiç açılamamış yeni dünya: yayımlanmış hâli yok, kapanmış bir sunucudan kalma dünyası da olamaz.
      if (m.fresh === true && m.rev === null && !own) { fresh.push({ dir, m, at: (await fs.stat(path.join(dir, 'nearlan.json'))).mtimeMs }); continue; }
      if (await has('mods')) await drop(path.join(dir, 'mods'), 'modlar');
    }
    // Sunucu programı yeniden inmesin diye en yenisi bir sonraki yeni dünyaya saklanır.
    fresh.sort((a, b) => b.at - a.at);
    for (const [i, x] of fresh.entries()) {
      if (i) await drop(x.dir, 'acilamayan deneme');
      else if (!x.m.bos || await exists(path.join(x.dir, 'mods')) || await exists(path.join(x.dir, 'world'))) { out.push([path.basename(x.dir), 'saklanan']); if (!dry) await this.discard(x.dir, x.m); }
    }
    return out;
  }
  /** Yeni dünya için hazır duran, aynı sürümün kurulu olduğu boş klasör; yoksa null. */
  async spareDir({ mc, type, loader }) {
    for (const id of await fs.readdir(this.root).catch(() => [])) {
      if (!isRev(id)) continue;
      const dir = this.dir(id), m = await this.readMark(dir);
      if (!m?.bos || m.dirty || m.rev !== null || m.mc !== mc || m.type !== type || (m.loader ?? null) !== (loader ?? null)) continue;
      try { for (const n of await fs.readdir(dir)) if (!PROGRAM.test(n)) await wipe(path.join(dir, n)); return id; } catch (e) { this.note(`klasor kullanilamadi: ${e.message}`); }
    }
    return null;
  }
  async recoverWorlds() {
    let n = 0;
    for (const id of await fs.readdir(this.root).catch(() => [])) {
      if (!isRev(id)) continue;
      const dir = this.dir(id), m = await this.readMark(dir);
      if (!m?.dirty || this.now?.dir === dir) continue;
      // Bekçi sunucuyu hâlâ kapatıyor olabilir.
      if (await stillRunning(path.join(dir, 'world'))) { this.later ??= setTimeout(() => { this.later = null; if (!this.now) this.recover().catch(() => {}); }, 15000); this.later.unref?.(); continue; }
      if (m.acildi === false) { await this.discard(dir, m).catch((e) => this.note(`kopya silinemedi: ${e.message}`)); continue; }
      m.told = false;
      if (await this.publish(dir, m).catch((e) => { this.note(`dünya kurtarılamadı: ${e.message}`); return null; })) n++;
    }
    return n;
  }
  stopTimers() { clearTimeout(this.later); this.now?.quiet?.(); }
}

/** Bu kimlikleri doğrudan ya da başka mod üzerinden isteyen modlar. */
function askers(list, from) {
  const ids = new Set(from), out = new Set();
  for (let x; (x = list.find((y) => !out.has(y) && y.needs.some((id) => ids.has(id))));) { out.add(x); for (const id of x.ids) ids.add(id); }
  return [...out];
}
async function idsInFile(file) {
  const fh = await fs.open(file, 'r');
  try { return [...await idsIn(fh)]; } finally { await fh.close(); }
}
async function readPairs(dir) {
  const l = await fs.readFile(path.join(dir, 'nearlan-oyuncu.json'), 'utf8').then(JSON.parse).catch(() => []);
  return (Array.isArray(l) ? l : []).filter((x) => Array.isArray(x) && x.length === 2 && x.every(isRev)).slice(0, 200);
}

/** Sunucu dünyayı açık tutuyorsa dosyalar hâlâ değişiyor ya da session.lock kilitlidir. */
async function stillRunning(world) {
  if (await isOpen(world)) return true;
  const a = printOf(await files(world).catch(() => []));
  await new Promise((r) => setTimeout(r, 400));
  return a !== printOf(await files(world).catch(() => []));
}
