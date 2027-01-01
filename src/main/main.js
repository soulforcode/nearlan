import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, Notification, safeStorage, session as electronSession, shell, Tray } from 'electron';
import fs from 'node:fs/promises';
import { appendFileSync, readFileSync } from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { Session, END_TEXT } from '../core/session.js';
import { HostBridge, ClientBridge, canMeet, describePath } from '../core/bridge.js';
import { SimpleNetwork } from '../core/easytier.js';
import { ServerManager } from '../core/server-manager.js';
import { KINDS, LEVEL, MAX_MEMBERS, cleanChat, cleanName } from '../core/room-host.js';
import { describeRecipe, loadRecipes, resolveOptions } from '../core/recipes.js';
import { ENGINE, engineReady, ensureEngine } from '../core/engine.js';
import { OWN_ID, describeOwn } from '../core/own-server.js';
import { ModManager, exists } from '../core/mods.js';
import { writeAtomic } from '../core/disk.js';
import { HandMods } from '../core/hand-mods.js';
import { CurseApp } from '../core/curse-app.js';
import { CursePacks } from '../core/curse-pack.js';
import { curseUrl } from '../core/curse-names.js';
import { MapStore } from '../core/maps.js';
import { ModShare } from '../core/mod-share.js';
import { ModBrowse } from '../core/mod-browse.js';
import { MyPacks } from '../core/my-packs.js';
import { OLD_MAX_MODS, shareKey } from '../core/mod-list.js';
import { LookManager, SHADER_MODS, isLook, looksKey } from '../core/looks.js';
import { TimeMachine } from '../core/time-machine.js';
import { CrashDoctor, indexMods } from '../core/crash.js';
import { ModCheck, ModFinder } from '../core/mod-finder.js';
import { SCHEME, codeFrom, codeInArgs, inviteLink } from '../core/invite.js';
import { Discord } from '../core/discord.js';
import { Stats } from '../core/stats.js';
import { explain, isBlocked } from '../core/diagnose.js';
import { grade, linkOf } from '../core/live.js';
import { cleanFace } from '../core/face.js';
import { findSkin, readSkin } from '../core/skin.js';
import { pingInternet } from '../core/measure.js';
import { parseCode } from '../core/code.js';
import { PeerNode } from '../core/peer.js';
import { Friends } from '../core/friends.js';
import { FileShare } from '../core/file-share.js';
import { WorldManager } from '../core/worlds.js';
import { EULA, McServer, cleanPrefs, freePort } from '../core/mc-server.js';
import { SafeShutdown } from '../core/shutdown.js';
import { gameWords } from '../core/game-words.js';
import { McPanel } from '../core/mc-panel.js';
import { ModGuard } from '../core/mod-scan.js';
import { McGuide } from '../core/mc-guide.js';
import { BossBook } from '../core/boss-book.js';
import { Ready } from '../core/ready.js';
import { McLag } from '../core/mc-lag.js';
import { ChatPics, Shots, isPic, picType } from '../core/chat-pics.js';
import { ItemIcons, iconJars } from '../core/item-icons.js';
import { Storage } from '../core/storage.js';
import { ModConfig } from '../core/mod-config.js';
import { findUnused } from '../core/mod-usage.js';
import { RecipeBook } from '../core/recipe-book.js';
import { SafeUpdate } from '../core/safe-update.js';
import { Webhook } from '../core/webhook.js';
import { WorldScan } from '../core/world-scan.js';
import { STORE, choose, findLaunchers, usable } from '../core/launchers.js';
import { McHandover } from '../core/mc-handover.js';
import { McConsole } from '../core/mc-console.js';
import { RoomMap } from '../core/room-map.js';
import { WorldSync } from '../core/world-sync.js';
import { MAX_WORLD } from '../core/world-info.js';
import { REPO, Updater, runSwap } from '../core/updater.js';
import { buildReport, withStory } from '../core/report.js';
import { isLang, lang, pickLang, setLang, t, tr } from '../ui/i18n.js';
import { ICONS, frame, isMcTheme, isSkin, isTheme } from '../ui/themes.js';
import { cleanFrame, cleanMove, cleanPhoto } from '../core/photo.js';
import { Moving } from '../core/moving.js';
import { PARTIES } from '../core/party.js';
import { Designs } from '../core/designs.js';
import { cleanLook, cleanLookCard, maxOwn } from '../core/look.js';
import { FullNetwork } from './full-network.js';
import { runHelper } from './helper.js';
import { writesArePrivate } from '../core/store-check.js';

// Davet linkiyle açılışta komut satırı dışarıdan gelir: oda kodundan başka hiçbir şey okunmaz.
const fromLink = process.argv.includes('--davet');
const argOf = (n) => (fromLink ? [] : process.argv).find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const APP_DIR = app.getAppPath();
/** Microsoft Store sürümü (tools/build-store.mjs): yalnız basit bağlantı; yönetici izni, ağ kartı ve kendi güncelleyicisi yoktur. */
const MOD_VIEWS = ['modern', 'legacy'];
const inStore = JSON.parse(readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')).edition === 'store';
const helperPipe = argOf('yardimci-boru'), updateTarget = argOf('guncelle-hedef');

if (helperPipe && !inStore) {
  // Yönetici izinli kopya: pencere açmaz, yalnızca ağı kurar ve temizler.
  app.setPath('userData', path.join(os.tmpdir(), 'nearlan-yardimci'));
  runHelper({ pipe: helperPipe, token: argOf('yardimci-belirtec') });
} else if (updateTarget && app.isPackaged && !inStore) {
  // Yeni sürümün geçici kopyası: eskisi kapanınca dosyaları değiştirir ve onu yeniden açar.
  app.setPath('userData', path.join(os.tmpdir(), 'nearlan-guncelle'));
  runSwap({ from: path.dirname(process.execPath), to: path.resolve(updateTarget), pid: Number(argOf('guncelle-bekle')) || 0 }).catch(() => {}).finally(() => app.exit());
} else start();

function start() {
  const dataDir = process.env.NEARLAN_VERI || path.join(os.homedir(), inStore ? 'Nearlan-Store' : 'Nearlan-Verileri'); // iki sürüm birbirinin dosyalarına dokunmaz
  app.setPath('userData', path.join(dataDir, 'uygulama'));
  const firstCode = codeInArgs(process.argv);
  if (!app.requestSingleInstanceLock({ code: firstCode })) { app.quit(); return; }
  /** Deneme kopyaları Windows'a hiçbir şey kaydetmez; Store sürümünün kayıtlarını paketi yapar. */
  const real = app.isPackaged && !inStore && !process.env.NEARLAN_VERI && !process.env.NEARLAN_GIZLI;

  const engineDir = process.env.NEARLAN_AG || path.join(dataDir, 'ag'); // içerik her durumda hash ile doğrulanır
  const recipeDir = path.join(dataDir, 'tarifler');
  const settingsFile = path.join(dataDir, 'ayarlar.json');
  const servers = new ServerManager({ dataDir, builtinServer: path.join(APP_DIR, 'src', 'core', 'test-server.cjs') });

  const guard = new ModGuard({ dataDir });
  const mods = new ModManager({ dataDir, guard, defaultDir: process.env.NEARLAN_MC || path.join(app.getPath('appData'), '.minecraft'),
    // Minecraft Launcher'ın kendi Java'sı; bulunmazsa Forge ve NeoForge kurulumu için resmî Java iner.
    javaRoots: [path.join(process.env.LOCALAPPDATA ?? '', 'Packages', STORE, 'LocalCache', 'Local', 'runtime'), path.join(app.getPath('appData'), '.minecraft', 'runtime'), path.join(process.env['ProgramFiles(x86)'] ?? '', 'Minecraft Launcher', 'runtime')],
  });

  const packs = new MyPacks({ dataDir, mods });
  const browse = new ModBrowse({ mods });
  const cursePacks = new CursePacks({ mods });
  const curseApp = new CurseApp({ mods, ask: (job) => cursePacks.ask(job), roots: !app.isPackaged && process.env.NEARLAN_CURSE ? [process.env.NEARLAN_CURSE] : [path.join(app.getPath('home'), 'curseforge', 'minecraft', 'Instances'), path.join(app.getPath('documents'), 'Curse', 'Minecraft', 'Instances')] });
  const hand = new HandMods({ mods, has: (sha512) => looks.has(sha512), put: { harita: (it) => maps.add(it), shader: (it) => looks.addFile(it), doku: (it) => looks.addFile(it) }, downloads: () => (!app.isPackaged && process.env.NEARLAN_INDIRILENLER) || app.getPath('downloads') });
  const worlds = new WorldManager({ dataDir, savesDir: () => path.join(mods.dir, 'saves') });
  // Gizli denemeler kişinin Geri Dönüşüm Kutusu'nu doldurmasın.
  const maps = new MapStore({ worlds, found: () => mods.info.found, ...(process.env.NEARLAN_GIZLI ? {} : { trash: (d) => shell.trashItem(d) }) });
  const looks = new LookManager({ dataDir, mods });
  const time = new TimeMachine({ dataDir, worlds });
  const designs = new Designs({ dataDir });
  const finder = new ModFinder({ mods });
  const mc = new McServer({ dataDir, mods, finder, worlds, servers, guard: path.join(APP_DIR, 'src', 'core', 'server-guard.cjs'), javaRoots: mods.installer.javaRoots, note: (l) => note(l), prefs: () => settings.mc ?? {},
    onWorld: (w) => { const a = session?.agent; if (a?.room?.level >= 5 && a.room.kind === 'minecraft') a.shareWorld(w); } });
  if (!app.isPackaged && process.env.NEARLAN_SAHTE_MC) import('../../test/fake-mojang.mjs').then((m) => Object.assign(mc, m.fake)); // uçtan uca deneme
  const con = new McConsole({ mc, servers });
  const crash = new CrashDoctor({ dataDir, mods, finder, official: () => choose(launchers, settings.launcher)?.id === 'resmi', backup: () => backupWorld(), strain: () => (mc.active ? session?.agent?.strain ?? null : null) });
  const check = new ModCheck({ mods, finder, dataDir });
  const stats = new Stats({ dataDir });
  // Gizli denemeler kullanıcının gerçek Discord profiline yazmasın.
  const discord = new Discord(process.env.NEARLAN_DISCORD ? { appId: process.env.NEARLAN_DISCORD } : process.env.NEARLAN_GIZLI ? { appId: '' } : {});
  const updater = app.isPackaged && !inStore ? new Updater({ current: app.getVersion(), dataDir, appDir: path.dirname(process.execPath), feed: process.env.NEARLAN_GUNCELLEME }) : null;
  let update = null; // { version, page, progress, error }

  const logFile = path.join(dataDir, 'uygulama.log'), oldLog = path.join(dataDir, 'uygulama.onceki.log');
  const note = (l) => {
    console.log(l);
    try { appendFileSync(logFile, `${new Date().toISOString()} ${String(l).slice(0, 1000)}\n`); } catch { /* günlük yazılamasa da çalış */ }
  };

  // Yakalanmamış bir hatada Electron'un hata penceresi bütün uygulamayı, dolayısıyla odayı ve sunucuyu dondurur. Günlüğe yazılıp sürdürülür.
  for (const kind of ['uncaughtException', 'unhandledRejection']) process.on(kind, (e) => note(`beklenmeyen hata: ${e?.stack ?? e}`));

  let leavingRoom = null, tray = null, leaving = false, link = firstCode, started = 0;
  let win = null, session = null, recipes = [], recipeErrors = [], quitting = false, joining = false, arriving = null;
  let settings = { name: '', mode: 'tam', lang: null, kind: 'minecraft', approved: [], relayUrls: [], theme: 'grafit', modView: 'modern', icon: ICONS[0], tray: true, trayTold: false, autostart: false, links: true, presence: true, standby: false, mc: null, launcher: null, launcherFile: null, skin: 'nearlan', mcTheme: 'harita', pixelText: true, sounds: true, photo: null, frame: null, move: null, motion: true, party: 'konfeti', askJoin: true, face: null, faceName: null, mapName: null, mapHide: false, guide: false };
  // Seçilmediyse Windows'un dili kullanılır.
  const langNow = () => [settings.lang, process.env.NEARLAN_DIL].find(isLang) ?? pickLang(app.getPreferredSystemLanguages());
  let engine = { ready: false, progress: null, error: null };
  let notice = null;

  // ---- arkadaşlar, dosyalar, dünya ----
  const roomPeers = () => (session?.agent?.room?.members ?? []).filter((m) => m.id !== session.agent.self?.id && m.peer).map((m) => m.peer);
  /** Oyun sürerken hattın en çok dörtte biri (bayt/sn). */
  function calmRate() { const up = session?.agent?.room?.ranking?.find((r) => r.id === session.agent.self?.id)?.upload; return up ? Math.max(300e3, (up * 1e6) / 8 / 4) : 1e6; }
  /** Bizden dosya isteyen kişi; yalnızca o an aynı odadaysa ve yalnızca odaya verileni alabilir. */
  async function serve(peer, req) {
    if (!roomPeers().includes(peer)) throw new Error('YOK');
    if (req.t === 'dosya') return files.serve(String(req.id));
    if (req.t === 'resim') return pics.serve(String(req.id));
    if (req.t === 'hareket') return moving.serve(String(req.ozet));
    if (req.t === 'dunya' && (session.agent.room.world?.id === req.id || session.agent.room.mcs?.id === req.id)) return worlds.offer(req.id, req.rev);
    if (req.t === 'mcsYama' || req.t === 'mcsTam') {
      const R = session.agent.room;
      if (!R.members.some((m) => m.peer === peer && m.standby)) throw new Error('YOK'); // dünya yalnız gönüllülere gider
      const f = await mc.offer(String(req.oturum), req.t === 'mcsTam' ? null : Number(req.no));
      return { ...f, rate: handover.passing ? 0 : calmRate() };
    }
    if (req.t === 'modAyar' && mc.now?.m && servers.status === 'calisiyor') return config.serve(mc.now.m.id);
    if (typeof req.t === 'string' && req.t.startsWith('panel')) return panel.serve(peer, req);
    if (typeof req.t === 'string' && req.t.startsWith('harita')) return map.serve(peer, req, calmRate());
    throw new Error('YOK');
  }
  const friends = new Friends({ dataDir, roomPeers, myName: () => settings.name || 'Oyuncu',
    // Oda biz kopukken başkasına geçtiyse onu haber verecek kişi artık "aynı odada" görünmeyebilir.
    createNode: (o) => new PeerNode({ ...o, allow: (id) => o.allow(id) || Boolean(session?.former?.has(id)), relayUrls: settings.relayUrls, serve }) });
  const files = new FileShare({ saveDir: () => process.env.NEARLAN_INDIRILEN || app.getPath('downloads'), fetch: (...a) => friends.node.fetch(...a) });
  /** Yalnız bu bilgisayardaki dosya burada açılır; arkadaştan gelen resmi pencere (korumalı süreç) çözer. */
  const shrink = (file, w = 760) => { const i = nativeImage.createFromPath(file); if (i.isEmpty()) return null; const { width } = i.getSize(); return (width > w ? i.resize({ width: w, quality: 'good' }) : i).toJPEG(82); };
  const pics = new ChatPics({ dataDir, files, shrink, fetch: (...a) => friends.node.fetch(...a) });
  const myMove = () => { const m = cleanPhoto(settings.photo) && cleanMove(settings.move); return m && moving.has(m.key) ? m : null; };
  const moving = new Moving({ dataDir, fetch: (...a) => friends.node.fetch(...a), mine: () => cleanMove(settings.move)?.key ?? null, changed: () => push() });
  const nightPic = async (b, dir) => {
    const buf = Buffer.from(b ?? []), d = new Date(), p = (n) => String(n).padStart(2, '0');
    if (picType(buf) !== 'image/png' || buf.length > 8 * 1024 * 1024) throw new Error('Geçersiz istek.');
    await fs.mkdir(dir, { recursive: true });
    const f = path.join(dir, `nearlan-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`);
    await fs.writeFile(f, buf);
    return f;
  };
  /** Odadakilerin hareketli fotoğrafları arkada iner; kapatan hiç indirmez. */
  const wantMoves = () => { const a = session?.agent; if (a?.room && settings.motion !== false) moving.want(a.room.members.filter((m) => m.move && m.online && m.id !== a.self?.id).map((m) => ({ key: m.move.key, peer: m.peer }))).catch((e) => note(`hareketli: ${e.message}`)); };
  const shots = new Shots({ dir: () => path.join(mods.dir, 'screenshots'), on: () => session?.agent?.room?.kind === 'minecraft' && session.agent.room.level >= 5 });
  /** Oyunun kendi dil dosyalarının adları. */
const GAME_LANG = { tr: 'tr_tr', de: 'de_de', en: 'en_us', es: 'es_es', fr: 'fr_fr', it: 'it_it', ja: 'ja_jp', ko: 'ko_kr', pt: 'pt_br', ru: 'ru_ru', zh: 'zh_cn' };
const icons = new ItemIcons({ assets: () => path.join(mods.dir, 'assets'), jars: () => iconJars({ dirs: [mc.now?.dir && path.join(mc.now.dir, 'mods'), mods.modsDir].filter(Boolean), versions: path.join(mods.dir, 'versions'), mc: mc.now?.m?.mc ?? session?.agent?.room?.mcs?.mc ?? null }) });
  const recipeBook = new RecipeBook({ icons, note: (l) => note(l) });
  const storage = new Storage({ dataDir, mc, worlds, time, note: (l) => note(l), current: () => session?.agent?.room?.world?.id ?? null, cache: { size: () => electronSession.defaultSession.getCacheSize(), clear: () => electronSession.defaultSession.clearCache() } });
  const modShare = new ModShare({ dataDir, mods, hand, files, fetch: (...a) => friends.node.fetch(...a) });
  const worldSync = new WorldSync({ worlds, note: (l) => note(l), getAgent: () => session?.agent ?? null, busyHere: () => mc.active,
    fetchFrom: (peer, R, dest, onProgress) => friends.node.fetch(peer, { t: 'dunya', id: R.id, rev: R.rev }, { dest, maxSize: Math.min(R.size, MAX_WORLD), onProgress }) });
  const handover = new McHandover({ dataDir, mc, worlds, getAgent: () => session?.agent ?? null, note: (l) => note(l), consent: () => settings.standby === true && settings.eula === true,
    everyMs: Number(process.env.NEARLAN_YEDEK_MS) || undefined, fetchFrom: (peer, req, o) => friends.node.fetch(peer, req, o) });
  const guide = new McGuide({ con });
  const map = new RoomMap({ dataDir, mc, con, worlds, guide, getAgent: () => session?.agent ?? null, note: (l) => note(l), me: () => ({ ad: settings.mapName ?? settings.faceName, gizli: settings.mapHide === true }), fetchFrom: (peer, req, o) => friends.node.fetch(peer, req, o) });
  const lag = new McLag({ dataDir, mc, servers, note: (l) => note(l) });
  const quick = Number(process.env.NEARLAN_PANEL_MS) || 0; // yalnız denemede: ölçümler sık yapılır, uyarı beklemez
const panel = new McPanel({ ...(quick ? { speedMs: quick, bagMs: 2 * quick, warmMs: 5000, bossMs: 20000, nightSec: 0, games: { stepMs: 300, nearMs: 200, minute: 6000, headMs: 3000, hideMs: 3000, hintMs: 4000, lastMs: 6000, endMs: 3000, homeMs: 1000, loadMs: 200 }, crate: { loadMs: 300 } } : {}), gameText: gameWords(t), dataDir, bosses: new BossBook({ dataDir, note: (l) => note(l) }), titles: async (dir) => new Map((await indexMods(dir, hand.jars)).filter((j) => j.name).map((j) => [j.file, j.name])), lag, mc, con, servers, map, time, worlds, getAgent: () => session?.agent ?? null, note: (l) => note(l), fetchFrom: (peer, req, o) => friends.node.fetch(peer, req, o),
    setPref: (o) => actions.mcAyar(o), words: { temizlik: () => t`Yerdeki eşyalar 1 dakika sonra silinecek. Lazım olanları topla.`, birazdan: () => t`Yerdeki eşyalar 10 saniye sonra silinecek.` },
    notify: (kind, name) => (kind === 'takildi' ? attention(t`${name} oyuna giremiyor`, t`Girer girmez düşüyor. Güvenli yere almak için Nearlan'ı aç.`) : kind === 'dondu' ? attention(t`Sunucu donmuş olabilir`, t`Bir süredir yanıt vermiyor. Yeniden başlatmak için Nearlan'ı aç.`) : attention(t`Sunucu yavaşladı`, t`Nedenini Sunucu Paneli'nden görebilirsin.`)) });
  // ---- mod araçları ----
  const serverWorld = () => { const e = settings.lastWorld ? worlds.entry(settings.lastWorld.id) : null; return e?.dir ? e : null; };
  const backupWorld = async () => {
    if (mc.now?.m && servers.status === 'calisiyor') { await panel.backup('elle'); return true; }
    const w = serverWorld();
    if (!w || !(await exists(path.join(w.dir, 'level.dat')))) return false;
    await time.manual(path.basename(w.dir));
    return true;
  };
  const safe = new SafeUpdate({ dataDir, mods, mc, note: (l) => note(l), backup: backupWorld });
  safe.on('change', () => { if (safe.result?.is === 'dondu' && safe.result.auto && !safe.told) { safe.told = true; attention(t`Eski modlara dönüldü`, t`Yeni modlarla sunucu açılmadı. Sunucuyu yeniden açabilirsin.`); } else if (!safe.result) safe.told = false; });
  const config = new ModConfig({ dataDir, mods, note: (l) => note(l),
    target: async () => {
      if (mc.now?.m && mc.now.dir) return { id: mc.now.m.id, name: mc.now.m.name, dir: mc.now.dir, world: servers.status === 'calisiyor' ? path.join(mc.now.dir, 'world') : null, live: true };
      const l = settings.lastWorld, dir = l && path.join(dataDir, 'sunucular', 'minecraft', l.id);
      return dir && await exists(path.join(dir, 'config')) ? { id: l.id, name: l.name, dir, world: null, live: false } : null;
    },
    host: () => { const a = session?.agent, R = a?.room, h = R?.kind === 'minecraft' && R.server.status === 'calisiyor' && R.mcs && R.server.memberId !== a.self?.id ? R.members.find((m) => m.id === R.server.memberId) : null; return h?.online && h.peer ? { peer: h.peer, name: h.name, key: `${h.peer}|${R.mcs.id}` } : null; },
    ask: async (peer) => { const dest = path.join(dataDir, 'mod-ayar', '.gelen.json'); await fs.mkdir(path.dirname(dest), { recursive: true }); try { await friends.node.fetch(peer, { t: 'modAyar' }, { dest, maxSize: 512 * 1024 }); return JSON.parse(await fs.readFile(dest, 'utf8')); } finally { await fs.rm(dest, { force: true }).catch(() => {}); } } });
  let usage = null; // { pct } kullanılmayan modlara bakılırken
  const canSeal = () => { try { return safeStorage.isEncryptionAvailable(); } catch { return false; } };
  const webhook = new Webhook({ file: path.join(dataDir, 'discord-haber.json'), note: (l) => note(l),
    seal: (s) => { if (!canSeal()) throw new Error('HABER_SAKLANMADI'); return safeStorage.encryptString(s).toString('base64'); }, open: (s) => safeStorage.decryptString(Buffer.from(s, 'base64')),
    text: (s) => (s.is === 'deneme' ? t`Nearlan bu kanala bağlandı. Sunucun açılınca burada haber verecek.`
      : s.is === 'acik' ? `🟢 ${t`**${s.world}** sunucusu açıldı`}\n${[s.n ? t`${s.n} kişi oyunda` : t`Şu an oyunda kimse yok`, `Minecraft ${s.mc}`, s.mods ? t`${s.mods} mod` : null].filter(Boolean).join(' · ')}`
        : `⚪ ${t`**${s.world}** sunucusu kapandı`}\n${s.ms < 3600000 ? t`${Math.max(1, Math.round(s.ms / 60000))} dakika açık kaldı` : t`${Math.floor(s.ms / 3600000)} saat ${Math.round((s.ms % 3600000) / 60000)} dakika açık kaldı`}`) });
  /** Sunucu bu bilgisayarda açılınca, kapanınca ve oyuncu sayısı değişince. */
  const news = () => { if (webhook.view().on) webhook.update(mc.now?.m && servers.status === 'calisiyor' ? { world: mc.now.m.name, mc: mc.now.m.mc, mods: mc.now.count ?? 0, n: con.people.size, since: mc.now.at } : null); };
  for (const x of [mc, con]) x.on('change', news);
  servers.on('status', news);
  handover.on('took', () => attention(t`Sunucu artık sende`, t`Minecraft sunucusu bilgisayarında sürüyor. Nearlan ve bilgisayarın açık kalsın.`));
  handover.on('taken', () => attention(t`Sunucun kapatıldı`, t`Sen yokken sunucuyu başka biri devraldı. Senin bilgisayarındaki hâli yedeklendi.`));
  const power = new SafeShutdown({ busy: () => mc.active, note: (l) => note(l), lastMs: () => settings.saveMs ?? null, keepMs: (ms) => { settings.saveMs = ms; saveSettings().catch(() => {}); },
    // Oda sürerken yalnız sunucu kapanır; devredilecek biri varsa dünya ona gider.
    save: async () => { if (power.now?.why !== 'windows' && handover.canPass()) await handover.pass(); if (mc.active) await servers.stop(); while (mc.active) await new Promise((r) => setTimeout(r, 200)); if (servers.status === 'hata') throw new Error('KAYIT'); },
    off: async () => {
      note('bilgisayar kapatiliyor');
      if (process.env.NEARLAN_GIZLI || !app.isPackaged && process.env.NEARLAN_VERI) return; // denemede bilgisayar kapanmaz
      await Promise.race([leave().catch(() => {}), new Promise((r) => setTimeout(r, 15000))]);
      execFile(path.join(process.env.SystemRoot, 'System32', 'shutdown.exe'), ['/s', '/t', '3'], { windowsHide: true }, (e) => { if (e) note(`kapatma: ${e.message}`); });
    },
    quit: async () => { quitting = true; await Promise.race([leave().catch(() => {}), new Promise((r) => setTimeout(r, 8000))]); app.quit(); } });
  const opened = Math.floor(Date.now() / 1000);
  function setSession(s) {
    session = s;
    started = Math.floor(Date.now() / 1000);
    if (!s) { files.clear(); pics.clear(); modShare.clear(); moving.clear().catch(() => {}); stats.end().catch(() => {}); }
    follow();
    friends.setInRoom(Boolean(s));
  }
  /** Pencere önde değilse görev çubuğunda belli olur. */
  function attention(title, body) {
    if (!win || win.isDestroyed() || win.isFocused() || process.env.NEARLAN_GIZLI) return;
    win.flashFrame(true);
    if (body && Notification.isSupported()) { const n = new Notification({ title, body, icon: path.join(APP_DIR, 'src', 'ui', 'icon.ico') }); n.on('click', showWindow); n.show(); }
  }
  /** Oda değiştikçe ve arada bir: istatistik ve Discord yazısı güncellenir. */
  function follow() {
    const a = session?.agent, R = a?.room;
    if (R && a.self && session.stage === 'odada') stats.sample(R, a.self.id, a.live);
    const game = R?.server.game?.options?.program ? R.server.game.name : t`LAN oyunu`;
    discord.set(settings.presence, R ? { details: R.kind === 'minecraft' ? 'Minecraft' : game, state: R.server.status === 'calisiyor' ? t`Arkadaşlarıyla oynuyor` : t`Odada bekliyor`, size: R.members.filter((m) => m.online).length, max: MAX_MEMBERS, start: started } : win && !win.isDestroyed() && win.isVisible() ? { start: opened } : null);
  }
  setInterval(follow, 15000);
  setInterval(() => { if (mc.opening() || power.now) push(); }, 1000).unref?.(); // geçen süre ve yüzde yürüsün

  // ---- görünüm ----
  /** Oyundaki adı odadakinden farklı olanın da yüzü görünsün. */
function panelView() {
  const P = con.view(), R = map.room;
  if (!P || !R) return P;
  const look = map.match(R);
  return { ...P, people: P.people.map((p) => ({ ...p, u: look(p.name).id })) };
}
function view() {
    const a = session?.agent;
    return {
      app: { version: app.getVersion(), dataDir, store: inStore },
      settings: { round: settings.round === true, frame: cleanFrame(settings.frame), move: myMove(), motion: settings.motion !== false, party: PARTIES.includes(settings.party) ? settings.party : 'konfeti', first: settings.guide !== true && !settings.name, name: settings.name, mode: settings.mode, kind: settings.kind, lang: langNow(), theme: settings.theme, modView: settings.modView, icon: settings.icon, tray: settings.tray, autostart: settings.autostart, links: settings.links, presence: settings.presence, sounds: settings.sounds, skin: skinNow(), mcTheme: settings.mcTheme, pixelText: settings.pixelText, photo: cleanPhoto(settings.photo), face: cleanFace(settings.face), faceName: settings.faceName, discordReady: discord.available },
      link: link !== null, designs: designs.view(), looks: looks.view(), time: time.view(), stats: stats.view(), crash: crash.view(), modCheck: check.view(), clashes: check.clashView(), recap: panel.night.result, mc: { ...mc.view(), eula: settings.eula === true, prefs: cleanPrefs(settings.mc ?? {}), panel: panelView(), sp: panel.view(), last: settings.lastWorld ?? null }, launcher: { list: launchers.map(({ id, name, own }) => ({ id, name, own })), pick: choose(launchers, settings.launcher)?.id ?? null }, handover: handover.view(), shaderMod: mods.state.mods.some((m) => Object.values(SHADER_MODS).includes(m.project)),
      safe: safe.view(), config: config.view(), usage, hook: webhook.view(),
      update, friends: friends.node ? friends.view() : null, worlds: worlds.view(),
      engine, notice, joining, asking: arriving?.stage === 'izin' ? arriving.waiting : null, power: power.view(), shot: shots.view(), storage: storage.view(),
      recipes: [describeOwn(), ...recipes.map(describeRecipe)], recipeErrors,
      session: session && {
        stage: leavingRoom ? 'kapaniyor' : session.stage, code: session.code, link: inviteLink(session.code), owner: session.owner, fallback: session.fallback ?? null, netStep: a?.netStep ?? null,
        self: a?.self?.id ?? null, net: a?.netState ?? 'kapali', netError: a?.netError ?? null, mode: a?.network.tun ? 'tam' : 'basit',
        room: a?.room ? { ...a.room, members: a.room.members.map((m) => (m.photo ? { ...m, photo: a.photos.get(m.photo) ?? null, move: m.move && settings.motion !== false && moving.has(m.move.key) ? m.move : null } : m)) } : null, connect: a?.connect ?? null, isHost: Boolean(a?.isHost),
        found: a?.found ?? [], watching: a?.watching ?? null,
        chat: a?.chat ?? [], live: a?.live ?? null, strain: a?.strain ?? null, files: files.view(), modCards: modShare.view(), mine: [...files.mine.keys()], world: worldSync.status,
      },
      fit: ready.view(), mods: mods.view(), hand: hand.view(), packs: packs.view(),
      localServer: { status: servers.status, log: servers.log.slice(-300) },
    };
  }
  let pushTimer = null;
  /** Pencere görünmüyorken (oyun oynanırken) ekran boşuna hazırlanmaz; açılınca son hâl gönderilir. */
  const seen = () => Boolean(process.env.NEARLAN_GIZLI) || (win.isVisible() && !win.isMinimized());
  let pushAt = 0, stale = false, sent = '', sentAt = 0;
  const later = (ms) => {
    const at = Date.now() + ms;
    if (pushTimer && pushAt <= at) return;
    clearTimeout(pushTimer);
    pushAt = at;
    pushTimer = setTimeout(() => {
      pushTimer = null;
      if (!win || win.isDestroyed()) return;
      if (!seen()) { stale = true; return; }
      stale = false;
      // Değişen bir şey yoksa ekran yeniden kurulmaz; "5 dk önce" gibi yazılar için arada bir yine gönderilir.
      const v = view(), key = JSON.stringify(v);
      if (key === sent && Date.now() - sentAt < 15000) return;
      [sent, sentAt] = [key, Date.now()];
      win.webContents.send('durum', v);
    }, ms);
  };
  const push = () => later(40);
  /** Pencerenin süreci çökerse oda ve sunucu sürer; boş kalan pencere yeniden yüklenir. */
  let reloads = 0;
  const revive = (why) => {
    note(`pencere coktu: ${why}`);
    if (quitting || !win || win.isDestroyed() || ++reloads > 3) return;
    setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.reload(); }, 500);
    setTimeout(() => { reloads = 0; }, 600000).unref?.();
  };
  servers.on('log', () => later(250)); // modlu sunucu açılırken saniyede yüzlerce satır yazar
  servers.on('status', push);
  hand.on('found', (it) => attention(t`${it.title} indi`, t`Eklemek için Nearlan'ı aç.`));
  for (const x of [guard, hand, packs, friends, files, modShare, worlds, worldSync, looks, time, stats, crash, check, mc, handover, con, power, panel, lag, shots, storage, safe, config, webhook]) x.on('change', push);
  time.on('bad', ({ name }) => attention(t`Bir yedek bozuk çıktı`, t`${name} dünyasının bir yedeği okunamıyor. Yeni bir yedek al.`));
  crash.on('crash', (c) => { note(`çökme: ${c.kind} ${c.suspects.map((x) => x.file).join(', ')}`); attention(t`Minecraft çöktü`, c.lost ? t`Bir mod eksik. Tamamlamak için Nearlan'ı aç.` : c.suspects.length ? t`Nedeni büyük olasılıkla ${c.suspects[0].title}. Kapatmak için Nearlan'ı aç.` : t`Nedenini görmek için Nearlan'ı aç.`); });
  looks.on('change', () => session?.agent?.reportLooks());
  friends.on('alert', (name) => attention('Nearlan', name && t`${name} seni odasına çağırıyor.`));
  const ready = new Ready({ mods, official: () => choose(launchers, settings.launcher)?.id === 'resmi' });
  const lookReady = () => ready.look().catch((e) => note(`hazir: ${e.message}`));
  ready.on('change', () => { push(); session?.agent?.reportMods(); });
  let modKey = null, modHand = '';
  mods.on('change', () => {
    push();
    const a = session?.agent, key = mods.key(), byHand = [...mods.handOn].join('|');
    if (!mods.busy) lookReady();
    if (mods.busy || (key === modKey && byHand === modHand)) return;
    // Listeyi paylaşan kişi modlarını değiştirirse odadaki liste de yenilenir.
    const sharing = a?.room?.mods && a.room.mods.by === a.self?.id && a.room.mods.key === modKey;
    modKey = key;
    modHand = byHand;
    a?.reportMods();
    if (sharing) a.shareMods(mods.share());
  });

  const saveSettings = async () => {
    await writeAtomic(settingsFile, JSON.stringify(settings, null, 2));
  };
  async function reloadRecipes() {
    await fs.mkdir(recipeDir, { recursive: true });
    const r = await loadRecipes({ builtinDir: path.join(APP_DIR, 'recipes'), userDir: recipeDir, approved: new Set(settings.approved) });
    recipes = r.list;
    recipeErrors = r.errors;
    push();
  }
  let engineJob = null;
  function prepareEngine() {
    engineJob ??= (async () => {
      try {
        engine = { ready: false, progress: 0, error: null };
        push();
        await ensureEngine({ dir: engineDir, noDriver: inStore, cacheDir: path.join(dataDir, 'indirilen'), onProgress: (p) => { engine.progress = Math.floor(p * 100); push(); } });
        engine = { ready: true, progress: null, error: null };
      } catch (e) {
        engine = { ready: false, progress: null, error: e.message === 'AG_DOSYASI_YOK' || e.message === 'HASH_UYUSMADI'
          ? 'Sanal ağ dosyaları doğrulanamadı. Antivirüs silmiş olabilir.' : 'Sanal ağ dosyaları indirilemedi. İnternet bağlantını kontrol edip yeniden dene.' };
        throw e;
      } finally { engineJob = null; push(); }
    })();
    return engineJob;
  }

  // ---- Minecraft'ı başlatma ----
  let launchers = [];
  async function lookForLaunchers() {
    const roaming = app.getPath('appData'), menu = (d) => path.join(d, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    launchers = await findLaunchers({ appData: roaming, localAppData: process.env.LOCALAPPDATA, programFilesX86: process.env['ProgramFiles(x86)'], custom: settings.launcherFile,
      menus: [menu(roaming), menu(process.env.ProgramData ?? '')], desktops: [app.getPath('desktop'), path.join(process.env.PUBLIC ?? '', 'Desktop')] });
    push();
    return launchers;
  }
  async function openLauncher(l) {
    if (process.env.NEARLAN_GIZLI) return note(`launcher açılacaktı: ${l.id}`); // gizli deneme kimsenin ekranında pencere açmaz
    if (l.file) { if (await shell.openPath(l.file)) throw new Error('LAUNCHER_ACILMADI'); return; }
    await new Promise((res, rej) => {
      const p = spawn(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'explorer.exe'), [`shell:AppsFolder\\${STORE}!Minecraft`], { stdio: 'ignore', detached: true });
      p.once('error', () => rej(new Error('LAUNCHER_ACILMADI')));
      p.once('spawn', () => { p.unref(); res(); });
    });
  }

  /** İzin penceresi görünsün diye önce Nearlan öne gelir. */
  function windowHandle() {
    showWindow();
    return win && !win.isDestroyed() && win.isVisible() ? String(win.getNativeWindowHandle().readUInt32LE(0)) : null;
  }
  const createNetwork = (mode) => (mode === 'tam' && !inStore
    ? new FullNetwork({ binDir: engineDir, front: windowHandle, launch: { exe: process.execPath, args: app.isPackaged ? [] : [APP_DIR] } })
    : new SimpleNetwork({ binDir: engineDir, workDir: path.join(dataDir, 'gecici') }));

  async function begin({ name, mode }, action) {
    if (session || joining) throw new Error('Zaten bir odadasın.');
    settings.name = cleanName(name);
    settings.mode = mode === 'basit' || inStore ? 'basit' : 'tam';
    await saveSettings();
    joining = true;
    notice = null;
    push();
    try {
      if (!(await engineReady(engineDir, { noDriver: inStore }))) await prepareEngine();
      const s = new Session({
        name: settings.name, mode: settings.mode, servers, createNetwork, describePath, relayUrls: settings.relayUrls,
        getRecipes: () => recipes, modKey: () => mods.key(), modFit: () => ready.view(), getFace: () => cleanFace(settings.face), getPhoto: () => cleanPhoto(settings.photo), getRound: () => settings.round === true, getFrame: () => cleanFrame(settings.frame), getMove: myMove, hasLooks: (items) => looks.covers(items), peerId: friends.node?.id, hostOptions: { kind: settings.kind, icon: settings.icon, ask: settings.askJoin !== false },
        createBridge: (kind, o) => (kind === 'host' ? new HostBridge(o) : new ClientBridge(o)),
        tell: (peer, m) => friends.node.connect(peer).then(() => friends.node.send(peer, m)),
      });
      s.on('inherited', () => { push(); attention(t`Oda artık sende`, t`Oda sahibi ayrıldı; oda senin bilgisayarında sürüyor.`); });
      s.on('moved', (info) => handover.moved(info).catch((e) => note(`devir: ${e.message}`)));
      const asked = new Set();
      s.on('state', () => {
        push();
        if (session !== s) return;
        follow();
        wantMoves();
        for (const x of s.agent?.room?.asks ?? []) if (!asked.has(x.id)) { asked.add(x.id); attention(t`${x.name} odaya girmek istiyor`, t`Yanıtlamak için Nearlan'ı aç.`); }
      });
      s.on('log', note);
      s.on('chat', (l) => { if (l.length) attention(); });
      let told = 0;
      s.on('strain', () => { if (Date.now() - told < 600000) return; told = Date.now(); attention(t`Sunucu takılabilir`, t`Bilgisayarın zorlanıyor. Ne yapabileceğin Nearlan'da yazıyor.`); });
      s.on('ended', (why) => {
        if (session !== s) return;
        setSession(null);
        notice = END_TEXT[why] ?? 'Oda kapandı.';
        push();
      });
      arriving = s;
      try { await action(s); } catch (e) {
        if (!s.waiting) throw e;
        // Yanıt dakikalar sonra gelebilir: kaybolan bir bildirim yerine ekranda durur.
        if (e.message !== 'IPTAL') { notice = END_TEXT[e.message] ?? END_TEXT.ISTEK_YARIM; attention('Nearlan', tr(notice)); }
        throw new Error('IPTAL', { cause: e });
      }
      if (s.stage === 'odada' || s.stage === 'koptu') setSession(s);
      if (session === s && !s.owner) attention(); // izin verildi
    } finally { joining = false; arriving = null; push(); }
  }
  /** close: oda herkes için kapanır. Yoksa sunucu ve oda sıradaki kişiye devredilir. */
  async function leave({ close = false } = {}) {
    const s = session;
    if (!s || leavingRoom) return leavingRoom;
    leavingRoom = (async () => {
      if (!close) await handover.pass().catch((e) => note(`devir: ${e.message}`));
      await s.leave({ close });
      if (session === s) setSession(null);
    })().finally(() => { leavingRoom = null; push(); });
    push();
    return leavingRoom;
  }

  const need = () => { if (!session?.agent) throw new Error('Bir odada değilsin.'); return session; };
  const needOwner = () => { const s = need(); if (!s.host) throw new Error('Bunu yalnızca oda sahibi yapabilir.'); return s.host; };
  const recipeOf = (id) => { const r = recipes.find((x) => x.recipe.id === id); if (!r) throw new Error('Bu tarif bulunamadı.'); return r; };

  const FRIENDLY = {
    ...END_TEXT,
    SUNUCU_ACIK: 'Önce açık olan sunucuyu durdur.', EN_AZ_IKI_KISI: 'Ölçüm için ağı hazır en az iki kişi gerekli.',
    SEN_SECILMEDIN: 'Sunucuyu açması için sen seçilmedin.', TARIF_YOK: 'Bu oyunun tarifi sende yok ya da farklı. Oda sahibinden aynı tarif dosyasını iste.',
    TARIF_ONAYSIZ: 'Bu tarifi önce onaylaman gerekiyor.', ONAY_GEREKLI: 'Önce oyunun koşullarını kabul etmelisin.',
    GECERSIZ_PORT: 'Port 1024 ile 65535 arasında bir sayı olmalı.', YASAK_PORT: 'Bu port bilgisayarının kendi servislerine ait, güvenlik için açılamaz.',
    ARAYUZ_BOZUK: 'Bu arayüz okunamadı.', ARAYUZ_YOK: 'Bu arayüz artık yok.', ARAYUZ_GITTI: 'Bu arayüzün resmi alınamadı. Gönderen kişinin odada olması gerekiyor.', ARAYUZ_COK: 'En fazla 40 arayüz saklanabilir. Önce kullanmadığın birini sil.',
    MOD_BAGLANTI: 'Mod sitesine ulaşılamadı. İnternet bağlantını kontrol edip yeniden dene.', MOD_YOGUN: 'Mod sitesi şu an çok yoğun. Bir dakika sonra yeniden dene.',
    MOD_SURUM_YOK: 'Bu modun seçili Minecraft sürümü ve yükleyici için dosyası yok.', MOD_BOZUK: 'Bu modun dosya bilgisi güvenli görünmüyor, kurulmadı.', MOD_COK: 'Mod sayısı sınırı aşıldı.', MOD_ZARARLI: 'İnen modda zararlı yazılım izi bulundu. Kurulmadı ve silindi.', MOD_ISTENMEDI: 'Mod kurulmadı.',
    ELLE_MOD_DEGIL: 'Bu dosya mod, harita, mod paketi, shader ya da doku paketi değil ya da yarım inmiş.', HARITA_BOZUK: 'Bu harita okunamadı ya da güvenli görünmüyor, hiçbir şey eklenmedi.', GORUNUM_VAR: 'Bu paket zaten kurulu.', CF_KLASOR_YOK: 'Bu klasörde CurseForge uygulamasıyla kurulmuş bir paket bulunamadı.', CF_BOS: 'Bu pakette henüz mod yok. CurseForge uygulaması indirmeyi bitirince yeniden dene.', PAKET_LISTESIZ: 'Bu paketteki modlar Modrinth\'te bulunamadı. Bu paketi CurseForge\'un kendi uygulamasıyla kurabilirsin.', ELLE_YOK: 'Dosya İndirilenler klasöründe bulunamadı. Yeniden indir.', ELLE_VAR: 'Bu mod zaten kurulu.', ELLE_UYMAZ: 'Bu dosya seçili sürüme uymuyor. Siteden uygun olanı indir.',
    PANEL_YOK: 'Bu panele girmek için sunucuyu açan kişinin sana izin vermesi gerekiyor.', PANEL_SAHIP: 'Bunu yalnız sunucuyu açan kişi yapabilir.', PANEL_KAPALI: 'Sunucu şu an açık değil.', ISTEK_GECERSIZ: 'Bu istek yapılamadı. Yeniden dene.',
    OYUNCU_CIKMADI: 'Oyuncu oyundan çıkmadığı için kaydına dokunulmadı. Çıktıktan sonra yeniden dene.', OYUNDA_DEGILSIN: 'Bunun için senin de oyunda olman gerekiyor.', ESYA_DEGISTI: 'Eşyanın yeri değişmiş, dokunulmadı. Listeye yeniden bak.', ESYA_YERI: 'Bu yerdeki eşyaya uzaktan dokunulamıyor.',
    OLUM_YOK: 'Bu ölümün eşyaları artık kayıtlı değil.', OLUM_VERILDI: 'Bu eşyalar zaten geri verildi.', NBT_YAZILAMAZ: 'Bu eşyanın bilgisi tam okunamadı, bu yüzden verilemiyor.', DUNYA_ODADA: 'Bu dünya odada paylaşılıyor. Önce odadan kaldır.', RESIM_BOZUK: 'Resim açılamadı.', YEDEK_ERKEN: 'Yeni dünyanın ilk yedeği, sunucu ilk kez kapanınca alınır.', KONUM_YOK: 'Dünyanın başlangıç noktası okunamadı, konum silinmedi.', NBT_BOZUK: 'Oyuncunun kaydı okunamadı.',
    DAVET_IZNI: 'Arkadaşını çağırman için oda sahibinin sana izin vermesi gerekiyor.',
    CF_YOK: 'Gönderilecek CurseForge modu bulunamadı.',
    MOD_LISTE_BOZUK: 'Odadaki mod listesi doğrulanamadı, hiçbir şey kurulmadı.', FABRIC_YOK: 'Bu Minecraft sürümü için Fabric bulunamadı.', YUKLEYICI_YOK: 'Bu Minecraft sürümü için seçtiğin mod yükleyici bulunamadı.',
    YUKLEYICI_KURULAMADI: 'Mod yükleyici kurulamadı, Minecraft klasörün değişmedi. İnternetini ve boş disk alanını kontrol edip yeniden dene.', JAVA_YOK: 'Kurulum için gereken Java indirilemedi. Minecraft Launcher\'ı bir kez açıp oyunu başlat, sonra yeniden dene.',
    MC_YOK: 'Bu klasörde Minecraft bulunamadı. Minecraft\'ı bir kez açıp kapat ya da doğru klasörü seç.', MC_ACIK: 'Minecraft açık olduğu için eski modlar silinemedi. Oyunu kapatıp yeniden dene.',
    HASH_UYUSMADI: 'İndirilen dosya doğrulanamadı, kurulmadı.', INDIRME_BAGLANTI: 'İndirme yarıda kaldı. İnternet bağlantını kontrol edip yeniden dene.',
    KAYIT_YOK: 'Henüz yedeklenecek bir kayıt yok.', YEDEK_YOK: 'Bu yedek bulunamadı.', IPTAL: null,
    KISI_YOK: 'Bu kişiye ulaşılamadı. Uygulaması kapalı ya da eski sürüm olabilir.', ARKADAS_COK: 'Arkadaş listen dolu.',
    YOK: 'Bu artık paylaşılmıyor.', DOSYA_YOK: 'Dosya artık yok ya da değişmiş. Gönderen yeniden paylaşmalı.', DOSYA_BUYUK: 'En fazla 4 GB dosya gönderebilirsin.', BOYUT_UYUSMADI: 'Gelen dosya beklenenden farklı, alınmadı.',
    AKTARIM_KOPTU: 'Aktarım yarıda kaldı. Yeniden dene.', AKTARICI_BUYUK: 'Aranızda doğrudan bağlantı kurulamadı. Aktarıcı üzerinden en fazla 100 MB gönderilebilir.',
    DUNYA_YOK: 'Bu dünya bulunamadı.', DUNYA_ACIK: 'Dünya şu an oyunda açık. Oyunda dünyadan çıkıp yeniden dene.', DUNYA_BUYUK: 'Bu dünya aktarmak için çok büyük (en fazla 3 GB).', DUNYA_BOZUK: 'Dünya dosyası okunamadı, hiçbir şey değiştirilmedi.',
    DUNYA_ESKI: 'Odada bu dünyanın daha yeni bir hâli var. Listeden “Odanın dünyası”nı seç.', DUNYA_YENI: 'Bu dünya daha yeni bir Minecraft sürümüyle oynanmış. Eski sürümde açılırsa bozulur.', DUNYA_YUKSELT: 'Bu dünya eski bir sürümden. Yükseltmeyi onaylayıp yeniden dene.', DUNYA_SURUM: 'Bu dünyanın Minecraft sürümü okunamadı. Dünyayı oyunda bir kez açıp kapat.',
    DUNYA_CATAL: 'Bu dünya iki bilgisayarda ayrı ayrı oynanmış. Önce Ortak dünya bölümünden hangisinin kalacağını seç.', SUNUCU_SURUM: 'Bu Minecraft sürümünün resmî sunucusu bulunamadı.', OYUN_FARKLI: 'Oda sahibi başka bir sunucu tarifi seçmiş.',
    DUNYA_KAYNAK_YOK: 'Dünyanın bu hâli şu an odadaki kimseden alınamıyor.',
    PAKET_BOZUK: 'Bu mod paketi okunamadı ya da güvenli görünmüyor, hiçbir şey kurulmadı.', PAKET_YUKLEYICI: 'Bu mod paketinin Fabric, Forge ya da NeoForge için uygun bir sürümü yok.', PAKET_VAR: 'Önce kurulu mod paketini kaldır.',
    LAUNCHER_ACILMADI: 'Launcher açılamadı. Bir kez kendin aç ya da başka bir launcher seç.', LAUNCHER_OLMAZ: 'Bu dosya açılamaz. Launcher\'ın .exe, .jar ya da kısayol dosyasını seç.',
    OYUNCU_YOK: 'Bu oyuncu artık oyunda değil.', OYUNDA_YOK: 'Oyunda göstermek için önce sunucuya gir.', YOL_OLMAZ: 'Bu Minecraft sürümünde oyunda yol gösterilemiyor.', HARITA_YOK: 'Haritanın bu kısmı şu an alınamıyor.', ISARET_COK: 'Çok fazla yer işaretlendi. Eskilerden birkaçını sil.', ISARET_SINIR: 'Herkesin gördüğü en çok 10 yer işaretleyebilirsin. Eskilerden birini sil ya da "Sadece ben göreyim"i seç.',
    HABER_ADRES: 'Bu bir Discord webhook adresi değil ya da silinmiş. Discord\'dan yeniden kopyala.', HABER_GITMEDI: 'Discord\'a ulaşılamadı. İnternet bağlantını kontrol edip yeniden dene.', HABER_SAKLANMADI: 'Adres bu bilgisayarda güvenle saklanamadı, bu yüzden kaydedilmedi.',
    AYAR_YOK: 'Bu ayar dosyası bulunamadı.', AYAR_OKUNAMADI: 'Bu ayar dosyası okunamadı.', AYAR_DEGISTI: 'Bu ayarlar az önce değişti. Yeniden açıp bak.', AYAR_DEGER: 'Bu değer bu ayara yazılamaz.', AYAR_JSON: 'Yazıda bir hata var, bu hâliyle mod açılmaz. Kaydedilmedi.', TARAMA_DURDU: null, TARAMA_DUNYA: 'Bakılacak bir dünya bulunamadı. Önce sunucuyu bir kez açıp kapat.', ISARET_BASKASININ: 'Bu yeri yalnızca işaretleyen, oda sahibi ya da sunucuyu açan silebilir.', GECERSIZ: 'Geçersiz istek.',
    OYUN_SURUYOR: 'Şu an bir oyun sürüyor. Bitince ya da durdurunca yeniden dene.', OYUN_SURUM: 'Bu Minecraft sürümünde oyun oynatılamıyor. En az 1.16 olmalı.', OYUN_PVP: 'Bu oyun için oyuncular birbirine vurabilmeli. Dünya ayarları sekmesinden aç.', OYUN_BARIS: 'Barışçıl zorlukta zombi çıkmaz. Zorluğu değiştirip yeniden dene.', OYUN_AZ: 'Bu oyun için oyunda yeterli kişi yok.', OYUN_YOK: 'Şu an süren bir oyun yok.', SANDIK_VAR: 'Bir erzak sandığı zaten bekliyor.', SANDIK_KIMSE: 'Sandığın düşmesi için normal dünyada en az bir kişi olmalı.', SANDIK_YER: 'Sandık için uygun bir yer bulunamadı. Yeniden dene.',
    DEVIR_YOK: 'Sunucuyu devralmaya hazır kimse yok.',
    MOD_SAYFA_YOK: 'Bu sayfa Modrinth\'te artık yok.', SKIN_AD: 'Minecraft adı en çok 16 harf olur; yalnızca İngilizce harf, rakam ve alt çizgi içerir.', SKIN_YOK: 'Bu adla orijinal bir Minecraft hesabı yok. Aşağıdan hazır bir yüz seçebilirsin.', SKIN_HAZIR: 'Bu hesabın kendi görünüşü yok, oyunun hazır görünüşünü kullanıyor. Aşağıdan bir yüz seçebilirsin.',
    SKIN_BAGLANTI: 'Minecraft\'a ulaşılamadı. İnternet bağlantını kontrol edip yeniden dene.', SKIN_BOZUK: 'Bu resim bir Minecraft görünüşü değil. 64x64 ya da 64x32 piksellik .png dosyası seç.',
    COKME_ESKI: 'Bu mod artık yerinde değil. Modlar bölümüne bak.',
    GORUNUM_BOZUK: 'Bu paketin dosya bilgisi güvenli görünmüyor, kurulmadı.', DISK_DOLU: 'Diskte yeterli boş yer yok, dünya yedeklenmedi.',
    GUNCELLEME_YOK: 'Zaten son sürümü kullanıyorsun.', GUNCELLEME_BAKILAMADI: 'Yeni sürüme bakılamadı. İnternet bağlantını kontrol et.', GUNCELLEME_YAZILAMIYOR: 'Nearlan kendi klasörüne yazamıyor. Yeni sürümü elle indir.', GUNCELLEME_BOZUK: 'İndirilen sürüm doğrulanamadı, kurulmadı.',
  };
  /** Mod paketinin içindeki shader ve doku paketleri de kurulur; Modrinth'ten kaldırılmış olanlar atlanır. */
  const cursePack = (key) => { const it = hand.found.find((f) => f.key === String(key) && f.what === 'paket'); if (!it) throw new Error('ELLE_YOK'); return it; };
  const withLooks = async (r) => { for (let i = 0; i < (r?.looks.length ?? 0); i += 40) await looks.sync(r.looks.slice(i, i + 40), { skipMissing: true }); };
  function readPng(bytes) {
    const img = nativeImage.createFromBuffer(bytes), { width, height } = img.getSize();
    if (!width || width > 1024 || height > 1024) return null;
    const rgba = img.toBitmap(); // BGRA gelir
    for (let i = 0; i < rgba.length; i += 4) [rgba[i], rgba[i + 2]] = [rgba[i + 2], rgba[i]];
    return { width, height, rgba };
  }
  // ---- sorun bildirme ----
  let report = null; // ekranda gösterilen rapor; kopyalanan da budur
  /** Rapordan silinecek adlar ve yerler. */
  function whoIsWho() {
    const people = (session?.agent?.room?.members ?? []).filter((m) => m.id !== session.agent.self?.id), F = friends.node ? friends.view() : null, W = worlds.view();
    return { app: APP_DIR, home: os.homedir(), user: os.userInfo().username, host: os.hostname(), me: [settings.name, settings.faceName, settings.mapName],
      friends: [...people, ...(F ? [...F.list, ...F.requests, ...F.invites] : []), ...stats.view().people.filter((p) => !p.me), ...(con.view()?.people ?? [])].map((p) => p.name),
      worlds: [...W.saves.flatMap((w) => [w.name, w.folder]), ...W.known.flatMap((w) => [w.name, w.folder]), session?.agent?.room?.world?.name] };
  }
  async function makeReport() {
    const read = (f) => fs.readFile(f, 'utf8').then((x) => x.slice(-200000), () => ''), a = session?.agent, R = a?.room, build = Number(os.release().split('.')[2]);
    // Denetim birkaç saniye sürer, o sırada odadan çıkılabilir: oda ve silinecek adlar önceden alınır.
    const room = R ? { people: R.members.length, owner: session.owner, host: a.isHost, net: a.netState, netError: a.netError, server: R.server.status, serverError: R.server.status === 'hata' ? R.server.message : null } : null, kind = R?.kind ?? settings.kind, was = whoIsWho();
    const [check, log, before] = await Promise.all([actions.teshis().catch(() => null), read(logFile), read(oldLog)]);
    const facts = {
      version: app.getVersion(), store: inStore, windows: `Windows ${build >= 22000 ? 11 : 10} (${os.release()})`, ramGb: Math.round(os.totalmem() / 2 ** 30), lang: langNow(), kind, mode: settings.mode,
      engine: engine.ready ? 'ready' : engine.error ? 'failed' : 'not downloaded',
      room,
      mods: { type: mods.state.type, mc: mods.state.mc, count: mods.state.mods.length }, crash: crash.last && { kind: crash.last.kind, files: crash.last.suspects.map((x) => x.file) }, check, log, before,
    }, now = lang(), who = whoIsWho();
    setLang('en'); // rapor ekranın dilinden bağımsız olarak İngilizcedir
    try { return buildReport(facts, { who: { ...who, friends: [...was.friends, ...who.friends], worlds: [...was.worlds, ...who.worlds] }, en: tr }); } finally { setLang(now); }
  }

  servers.friendly = FRIENDLY; // sunucu hatalarının açıklaması odaya da gider
  let screenErrors = 0;
  const actions = {
    durum: () => view(),
    dil: async (code) => {
      if (!isLang(code)) throw new Error('Geçersiz istek.');
      settings.lang = code;
      setLang(code);
      makeTray();
      push();
      await saveSettings();
    },
    odaAc: (o) => begin(o, (s) => s.create()),
    katil: (o) => begin(o, (s) => s.join(codeFrom(o.code))),
    linkKatil: async (o) => {
      if (session) throw new Error('Önce bulunduğun odadan ayrıl.');
      const code = link;
      if (!code) throw new Error('KOD_GECERSIZ');
      await begin(o, (s) => s.join(code));
      link = null;
      push();
    },
    istekIptal: () => arriving?.cancel(),
    izinYanit: ({ id, yes }) => need().agent.answerJoin(String(id), yes === true),
    izinVer: ({ id, what, on }) => needOwner().setMay(id, what, on === true),
    izinSor: async (on) => { needOwner().setAsk(on === true); settings.askJoin = on === true; await saveSettings(); },
    linkSil: () => { link = null; push(); },
    /** İlk açılış rehberi bitti ya da geçildi; bir daha kendiliğinden açılmaz. */
    rehberBitti: async (o) => {
      settings.guide = true;
      if (typeof o?.name === 'string' && o.name.trim()) settings.name = cleanName(o.name);
      if (!inStore && ['tam', 'basit'].includes(o?.mode)) settings.mode = o.mode;
      push();
      await saveSettings();
    },
    ayar: async ({ ad, deger }) => {
      if (ad === 'theme' ? !isTheme(deger) : ad === 'modView' ? !MOD_VIEWS.includes(deger) : ad === 'skin' ? !isSkin(deger) : ad === 'mcTheme' ? !isMcTheme(deger) : ad === 'party' ? !PARTIES.includes(deger) : ad === 'frame' ? deger !== null && !cleanFrame(deger) : !['round', 'motion', 'pixelText', 'sounds', 'tray', 'autostart', 'links', 'presence'].includes(ad) || typeof deger !== 'boolean') throw new Error('Geçersiz istek.');
      settings[ad] = deger;
      if (ad === 'skin') designs.trial = null;
      if (['theme', 'skin', 'mcTheme'].includes(ad)) paint();
      if (ad === 'tray') makeTray();
      if (ad === 'autostart') autostart();
      if (ad === 'links') links();
      if (ad === 'presence') follow();
      if (['round', 'frame'].includes(ad)) session?.agent?.reportPhoto();
      if (ad === 'motion') wantMoves();
      push();
      await saveSettings();
    },
    /** Ad yalnızca burada, kişi istediğinde Mojang'a sorulur. Kaydedilene dek kimse görmez. */
    yuzBul: (name) => findSkin(String(name ?? '').trim(), { decode: readPng }),
    yuzDosya: async () => {
      const r = await dialog.showOpenDialog(win, { title: t`Skin dosyanı seç`, properties: ['openFile', 'dontAddToRecent'], filters: [{ name: 'PNG', extensions: ['png'] }] });
      if (r.canceled || !r.filePaths[0]) return false;
      if ((await fs.stat(r.filePaths[0])).size > 1024 * 1024) throw new Error('SKIN_BOZUK');
      return { face: readSkin(await fs.readFile(r.filePaths[0]), readPng) };
    },
    yuzKaydet: async (o) => {
      const face = cleanFace(o?.face);
      Object.assign(settings, { face, faceName: face && /^\w{1,16}$/.test(o.name ?? '') ? o.name : null });
      push();
      session?.agent?.reportFace();
      await saveSettings();
    },
    /** Fotoğrafı ekran kırpıp küçültür; burada yalnız denetlenir ve bu bilgisayarda saklanır. */
    fotoKaydet: async (o) => {
      const photo = o?.photo ?? null, ms = o?.ms ?? null;
      if (photo !== null && !cleanPhoto(photo)) throw new Error('RESIM_BOZUK');
      const move = photo && o.sheet ? cleanMove({ key: await moving.add(o.sheet instanceof Uint8Array ? Buffer.from(o.sheet) : null), ms }) : null;
      if (photo && o.sheet && !move) throw new Error('RESIM_BOZUK');
      Object.assign(settings, { photo, move });
      push();
      session?.agent?.reportPhoto();
      await saveSettings();
    },
    hareketliFoto: (key) => moving.get(key),
    // ---- kişinin kendi arayüzü ----
    arayuzSayfa: (on) => { plain = on === true; paint(); },
    arayuzResim: (key) => designs.pic(key),
    arayuzResimEkle: (bytes) => designs.addPic(bytes instanceof Uint8Array ? Buffer.from(bytes) : null),
    arayuzKullan: async (id) => { await designs.use(id); await wearDesign(); },
    /** look kaydedilir; use verilirse hemen kullanılır. Dönüş: kimliği */
    arayuzKaydet: async (o) => {
      const id = await designs.put({ id: typeof o?.id === 'string' ? o.id : null, look: o?.look });
      if (o.use === true) { await designs.use(id); await wearDesign(); } else { paint(); push(); }
      return id;
    },
    arayuzSil: async (id) => { await designs.remove(String(id)); paint(); push(); },
    /** Sohbetteki kart: denenir ya da saklanır. Kendi resmi varsa resim gönderenden iner ve özetiyle denetlenir. */
    arayuzAl: async (o) => {
      const a = need().agent, e = a.chat.find((x) => x.no === o?.no && x.look);
      if (!e) throw new Error('YOK');
      const { look, file, size } = e.look, by = e.by === a.self?.id ? null : e.name;
      if (look.pic && !(await designs.hasPic(look.pic))) {
        const from = a.room.members.find((m) => m.id === e.by), dest = path.join(dataDir, `arayuz-${file}.parca`);
        if (!from?.online || !from.peer) throw new Error('ARAYUZ_GITTI');
        try {
          await friends.node.fetch(from.peer, { t: 'dosya', id: file }, { dest, maxSize: Math.min(size, maxOwn(look.bg)) }).catch(() => { throw new Error('ARAYUZ_GITTI'); });
          if (await designs.addPic(await fs.readFile(dest)) !== look.pic) throw new Error('HASH_UYUSMADI');
        } finally { await fs.rm(dest, { force: true }).catch(() => {}); }
      }
      if (o.keep === true) await designs.put({ look, by }); else { designs.trial = { look, by }; paint(); }
      push();
    },
    arayuzBirak: () => { designs.trial = null; paint(); push(); },
    arayuzSakla: async () => {
      const x = designs.trial;
      if (!x) return;
      await designs.use(await designs.put(x));
      await wearDesign();
    },
    arayuzGonder: async (o) => {
      const a = need().agent, look = cleanLook(o?.look);
      if (!(a.room?.level >= (look?.bg === 'video' ? 11 : 10))) throw new Error('Oda sahibinin Nearlan sürümü eski. Bunun için onun da son sürüme geçmesi gerekiyor.');
      if (!look) throw new Error('ARAYUZ_BOZUK');
      const f = look.pic ? await files.offer(await designs.picFile(look.pic) ?? (() => { throw new Error('ARAYUZ_BOZUK'); })()) : null, card = cleanLookCard({ look, thumb: o.thumb, file: f?.id, size: f?.size });
      if (!card) throw new Error('ARAYUZ_BOZUK');
      a.offerLook(card);
    },
    odaSimge: async (icon) => {
      if (!ICONS.includes(icon)) throw new Error('Geçersiz istek.');
      needOwner().setIcon(icon);
      settings.icon = icon;
      await saveSettings();
    },
    istatistikSil: () => stats.reset(),
    /** Yalnızca bakar, hiçbir ayarı değiştirmez. */
    teshis: async () => {
      const a = session?.agent, here = a?.room && a.self;
      const [net, meeting, seen] = await Promise.all([pingInternet({ count: 6, interval: 60, wait: 700 }).catch(() => null), canMeet(settings.relayUrls), here ? a.inspect() : null]);
      let room = null;
      if (seen) {
        const R = a.room, hostId = R.server.memberId ?? R.hostMemberId, line = a.live && hostId ? grade(linkOf(a.live, a.self.id, hostId)) : null;
        room = { ...seen, stage: session?.stage ?? 'koptu', oldOwner: !(R.level >= LEVEL), line: seen.isHost || line === 'iyi' ? null : line,
          blocked: seen.program ? await isBlocked(seen.program) : null, mods: R.kind === 'minecraft' && R.mods ? R.mods.key === mods.key() : null };
      }
      return explain({ internet: Number.isFinite(net?.ms), meeting, engine: engine.ready ? 'hazir' : engine.error ? 'hata' : 'yok', room });
    },
    /** Raporu hazırlar ve ekranda gösterilsin diye döndürür; hiçbir yere göndermez. */
    rapor: async () => { report = await makeReport(); return report; },
    /** Yalnızca panoya kopyalar. ac: GitHub'ın boş bildirim sayfası da açılır; raporun kendisi adrese yazılmaz, kişi yapıştırır. */
    raporKopyala: async (o) => {
      report ??= await makeReport();
      const text = withStory(o?.text, report, whoIsWho()), page = o?.ac === true ? `https://github.com/${REPO}/issues/new?${new URLSearchParams({ body: '<!-- Press Ctrl+V here to paste the report. -->\n' })}` : null;
      if (process.env.NEARLAN_GIZLI) return { text, page }; // gizli deneme kimsenin panosunu değiştirmez, tarayıcısını açmaz
      clipboard.writeText(text);
      if (page) await shell.openExternal(page);
    },
    ayril: (o) => leave({ close: o?.close === true }),
    /** Gönüllü: sunucuyu açan giderse sunucu bu bilgisayarda sürer. */
    mcGonullu: async ({ on, eula }) => {
      if (on === true && eula !== true && settings.eula !== true) throw new Error('ONAY_GEREKLI');
      settings.standby = on === true;
      if (on === true) settings.eula = true;
      push();
      handover.tick();
      await saveSettings();
    },
    mcDevret: async () => { need(); const to = await handover.pass(); if (!to) throw new Error('DEVIR_YOK'); return to; },
    odaTuru: async (kind) => {
      if (!KINDS.includes(kind)) throw new Error('Geçersiz istek.');
      if (session) needOwner().setKind(kind);
      settings.kind = kind;
      push();
      await saveSettings();
    },
    guncelle: async () => {
      if (!updater || !update) throw new Error('GUNCELLEME_YOK');
      if (session || joining) throw new Error('Güncellemeden önce odadan ayrıl.');
      if (update.progress !== null) return;
      Object.assign(update, { progress: 0, error: null });
      push();
      try {
        const exe = await updater.prepare((p) => { const v = Math.floor(p * 100); if (v !== update.progress) { update.progress = v; push(); } });
        if (session || joining) throw new Error('Güncellemeden önce odadan ayrıl.');
        updater.launch(exe);
        quitting = true;
        app.quit();
      } catch (e) { update.progress = null; push(); throw e; }
    },
    guncelleElle: () => { if (update) return shell.openExternal(update.page); },
    kilavuz: () => shell.openExternal(`https://github.com/${REPO}/blob/main/docs/guide/${langNow()}.md`),
    arkadasEkle: (id) => friends.ask(id),
    arkadasYanit: ({ id, yes }) => friends.answer(id, yes === true),
    arkadasSil: (id) => friends.remove(id),
    davetEt: (id) => {
      const s = need(), R = s.agent.room, me = R?.members.find((m) => m.id === s.agent.self?.id);
      if (R?.askJoin && !s.host && !me?.may?.invite) throw new Error('DAVET_IZNI');
      return friends.invite(id, s.code, R?.askJoin ? s.agent.makePass() : null);
    },
    davetSil: (id) => friends.dismiss(id),
    davetKabul: async (id) => {
      const i = friends.invites.get(id);
      if (!i) throw new Error('Bu davetin süresi dolmuş.');
      if (session) throw new Error('Önce bulunduğun odadan ayrıl.');
      await begin({ name: settings.name, mode: settings.mode }, (s) => s.join(i.code, { pass: i.pass }));
      friends.dismiss(id);
    },
    sohbet: (text) => {
      const a = need().agent, clean = cleanChat(text);
      if (!(a.room?.level >= 5)) throw new Error('Oda sahibinin Nearlan sürümü eski. Bunun için onun da son sürüme geçmesi gerekiyor.');
      if (clean) a.say(clean);
    },
    dosyaGonder: async () => {
      const a = need().agent;
      if (!(a.room?.level >= 5)) throw new Error('Oda sahibinin Nearlan sürümü eski. Bunun için onun da son sürüme geçmesi gerekiyor.');
      const chosen = process.env.NEARLAN_GONDER ? [process.env.NEARLAN_GONDER] : (await dialog.showOpenDialog(win, { title: t`Odaya gönderilecek dosyayı seç`, properties: ['openFile'] })).filePaths;
      if (!chosen[0]) return false;
      a.offerFile(await files.offer(chosen[0]));
      return true;
    },
    dosyaAl: async (id) => {
      const a = need().agent, e = a.chat.find((x) => x.file?.id === id), from = a.room.members.find((m) => m.id === e?.by);
      if (!from?.online || !from.peer) throw new Error('YOK');
      await files.download(from.peer, e.file);
    },
    /** CurseForge'dan eklenen açık modların hepsi sohbete kart olarak gider. */
    cfGonder: async () => {
      const a = need().agent;
      if (!(a.room?.level >= 8)) throw new Error('Oda sahibinin Nearlan sürümü eski. Bunun için onun da son sürüme geçmesi gerekiyor.');
      const cards = await modShare.offer();
      for (const c of cards) a.offerMods(c, `CurseForge (${c.list.length}): ${c.list.map((m) => m.title).join(', ')}`);
      return cards.reduce((n, c) => n + c.list.length, 0);
    },
    cfAl: async (no) => {
      const a = need().agent, e = a.chat.find((x) => x.no === no && x.mods), from = a.room.members.find((m) => m.id === e?.by);
      if (!from?.online || !from.peer || from.id === a.self?.id) throw new Error('YOK');
      await modShare.take(from.peer, e.mods);
    },
    cfIptal: (key) => modShare.cancel(String(key)),
    dosyaIptal: (id) => files.cancel(id),
    dosyaGoster: (id) => { const f = files.jobs.get(id)?.file; if (f) shell.showItemInFolder(f); },
    dunyaListe: () => worlds.scan(),
    dunyaPaylas: async (o) => {
      const { agent } = need(), R = agent.room;
      if (!(R?.level >= 5)) throw new Error('Oda sahibinin Nearlan sürümü eski. Bunun için onun da son sürüme geçmesi gerekiyor.');
      const over = o?.over === true ? R.world : null;
      agent.shareWorld(await worlds.share(over ? { id: over.id, over } : { folder: o?.folder }));
    },
    dunyaAl: async () => { const w = need().agent.room?.world; if (!w) throw new Error('DUNYA_YOK'); return worldSync.take(w); },
    dunyaKaldir: () => need().agent.shareWorld(null),
    dunyaOto: ({ id, on }) => worlds.setAuto(id, on),
    hazir: (v) => need().setReady(v === true),
    basit: () => need().useBasic(),
    olc: () => { const h = needOwner(); return h.measure(); },
    oyunSec: ({ id, version, options }) => {
      const h = needOwner();
      if (id === null || id === OWN_ID) return h.selectGame(null);
      const r = recipeOf(id);
      if (!r.approved) throw new Error('TARIF_ONAYSIZ');
      if (!r.recipe.surumler.some((v) => v.id === version)) throw new Error('Bu sürüm tarifte yok.');
      return h.selectGame({ id: r.recipe.id, sha: r.sha, name: r.recipe.ad, version, options: resolveOptions(r.recipe, options) });
    },
    sunucuSec: (id) => needOwner().selectHost(id),
    cikar: (id) => needOwner().kick(id),
    sunucuAc: (o) => need().agent.startServer({ consent: o?.consent === true, own: o?.own ?? null, program: typeof o?.program === 'string' ? o.program : null }),
    mcSurumler: async () => { await mc.versions(); push(); },
    mcPlan: (o) => { const R = need().agent.room; return mc.plan({ kind: o?.kind, folder: o?.folder, plain: o?.plain === true, world: R?.world, roomMods: R?.mods }); },
    mcAc: async (o) => {
      const { agent } = need();
      if (o?.eula !== true) throw new Error('ONAY_GEREKLI');
      if (settings.eula !== true) { settings.eula = true; await saveSettings(); }
      const pick = { kind: ['yeni', 'kayit', 'oda'].includes(o.kind) ? o.kind : 'oda', folder: o.folder, name: o.name, mode: o.mode, difficulty: o.difficulty, mc: o.mc, online: o.online !== false, upgrade: o.upgrade === true, plain: o.plain === true, eula: true };
      await agent.startManaged(freePort, (n) => mc.start(pick, { ...n, room: agent.room, take: (R) => worldSync.take(R) }));
      if (mc.now?.m) { const { id, name, mc: v } = mc.now.m; settings.lastWorld = { id, name, mc: v, mods: mc.now.count ?? 0, online: o.online !== false, plain: o.plain === true, at: Date.now() }; await saveSettings(); push(); }
    },
    /** Ayar değişince: aynı dünya kaydedilip yeniden açılır. */
    mcYeniden: async () => {
      if (!mc.now?.m || servers.status !== 'calisiyor') throw new Error('PANEL_KAPALI');
      const { online } = mc.now.m, { plain } = mc.now;
      if (con.people.size && panel.canSweep && !panel.hung) { panel.tell(t`Sunucu yeniden başlatılıyor. Birazdan yeniden girebilirsin.`); await new Promise((r) => setTimeout(r, 4000)); }
      panel.night.skip = true; // yeniden başlatmak gecenin sonu değildir
      await need().agent.stopServer();
      while (mc.active) await new Promise((r) => setTimeout(r, 100));
      await actions.mcAc({ kind: 'oda', online, plain, eula: settings.eula === true });
    },
    /** Sunucunun RAM'i ve görüş mesafesi; bu bilgisayarda açılacak bütün sunucularda geçerlidir. */
    mcAyar: async (o) => {
      settings.mc = cleanPrefs({ ...settings.mc, ...(o && typeof o === 'object' ? { ram: 'ram' in o ? o.ram : settings.mc?.ram, flow: 'flow' in o ? o.flow : settings.mc?.flow, own: 'own' in o ? o.own : settings.mc?.own } : {}) });
      push();
      await saveSettings();
    },
    /** id: kişinin listeden seçtiği. Hangisinin açılacağı belli değilse null döner, ekranda sorulur. */
    launcherAc: async (id) => {
      const list = await lookForLaunchers();
      if (typeof id === 'string' && list.some((l) => l.id === id)) { settings.launcher = id; await saveSettings(); push(); lookReady(); }
      const l = choose(list, settings.launcher);
      if (!l) return { ask: true };
      await openLauncher(l);
      return { id: l.id, name: l.name, own: l.own };
    },
    launcherBul: async () => { await lookForLaunchers(); },
    launcherSec: async () => {
      const r = await dialog.showOpenDialog(win, { title: t`Launcher'ını seç`, defaultPath: app.getPath('desktop'), properties: ['openFile', 'dontAddToRecent', 'noDereferenceLinks'], filters: [{ name: 'Launcher', extensions: ['exe', 'lnk', 'jar'] }] });
      if (r.canceled || !r.filePaths[0]) return false;
      if (!(await usable(r.filePaths[0]))) throw new Error('LAUNCHER_OLMAZ');
      Object.assign(settings, { launcherFile: r.filePaths[0], launcher: 'kendi' });
      await saveSettings();
      await lookForLaunchers();
      return true;
    },
    /** Sunucu Paneli: sunucu buradaysa buradan, değilse izin veren arkadaştan. */
    spBak: (o) => panel.see(o),
    spYap: (o) => panel.press(o),
    // Gecenin özeti: resmi pencere çizer, yalnız düğmeye basılınca gider ya da kaydedilir.
    geceGizle: () => panel.night.hide(),
    geceGonder: async (b) => {
      const a = need().agent;
      if (!(a.room?.level >= 5)) throw new Error('Oda sahibinin Nearlan sürümü eski. Bunun için onun da son sürüme geçmesi gerekiyor.');
      a.offerFile(await files.offer(await nightPic(b, path.join(dataDir, 'gecici', 'gece'))));
    },
    geceKaydet: async (b) => { const f = await nightPic(b, process.env.NEARLAN_INDIRILEN || app.getPath('downloads')); if (!process.env.NEARLAN_GIZLI) shell.showItemInFolder(f); return path.basename(f); },
    esyaResim: (id) => icons.get(id),
    esyaAd: (ids) => icons.names(ids, GAME_LANG[langNow()] ?? 'en_us'),
    canliAd: (ids) => icons.names(ids, GAME_LANG[langNow()] ?? 'en_us', ['entity']),
    tarifAra: (q) => recipeBook.search(q, GAME_LANG[langNow()] ?? 'en_us'),
    tarifBak: (id) => recipeBook.of(String(id), GAME_LANG[langNow()] ?? 'en_us'),
    // Mod araçları
    guvenliGuncelle: () => safe.start(),
    guncelleGeri: () => safe.undo(),
    guncelleGizle: () => safe.hide(),
    modGunluk: () => mods.log.view(),
    modKullanim: async (folder) => {
      if (usage) return null;
      const live = mc.now?.m && servers.status === 'calisiyor', save = typeof folder === 'string' ? worlds.saves.find((w) => w.folder === folder) : null, own = serverWorld();
      const world = save ? path.join(mods.dir, 'saves', save.folder) : live ? path.join(mc.now.dir, 'world') : own?.dir ?? null, name = save?.name ?? (live ? mc.now.m.name : own?.name);
      if (!world || !(await exists(path.join(world, 'level.dat')))) throw new Error('TARAMA_DUNYA');
      if (live && !save) await mc.save().catch(() => {});
      const U = usage = { pct: 0, stop: false };
      push();
      try { return { name, ...await findUnused({ mods, world, scan: new WorldScan(), on: (a, b) => { const p = Math.floor((100 * a) / b); if (p !== U.pct) { U.pct = p; push(); } return !U.stop; } }) }; } catch (e) { throw U.stop ? new Error('TARAMA_DURDU') : e; } finally { usage = null; push(); }
    },
    modKullanimDur: () => { if (usage) usage.stop = true; },
    /** Kapatılan mod "Kapattığın modlar" listesine girer, oradan geri açılır. */
    modKapat: async (file) => { const it = mods.state.installed.find((i) => i.file === file), m = it && mods.state.mods.find((x) => x.sha512 === it.sha512), h = mods.state.hand.find((x) => x.file === file); if (!m && !h) throw new Error('COKME_ESKI'); await crash.pause({ file, title: (m ?? h).title, project: m?.project }); },
    ayarListe: () => config.list(),
    ayarAc: (rel) => config.open(rel),
    ayarYaz: (o) => config.change(o ?? {}),
    ayarDon: (rel) => config.restore(rel),
    ayarYanit: (o) => config.answer(o),
    haber: async (url) => { await webhook.set(url); news(); },
    // Sohbetteki resimler
    resimBak: ({ id, big } = {}) => {
      const a = need().agent, e = a.chat.find((x) => x.file?.id === id), from = a.room.members.find((m) => m.id === e?.by);
      if (!e) throw new Error('YOK');
      return pics.get(from?.online && from.id !== a.self?.id ? from.peer : null, e.file, big === true);
    },
    /** Pencerenin yeniden çizdiği resim panoya konur; arkadaştan gelen dosya burada açılmaz. */
    resimKopyala: (b) => { const buf = Buffer.from(b ?? []); if (picType(buf) !== 'image/png' || buf.length > 100 * 1024 * 1024) throw new Error('Geçersiz istek.'); clipboard.writeImage(nativeImage.createFromBuffer(buf)); },
    ssListe: () => shots.list(),
    ssResim: (name) => shrink(shots.file(name), 420),
    ssGonder: async (names) => {
      const a = need().agent, l = (Array.isArray(names) ? names : []).filter(isPic).slice(0, 4);
      if (!(a.room?.level >= 5)) throw new Error('Oda sahibinin Nearlan sürümü eski. Bunun için onun da son sürüme geçmesi gerekiyor.');
      for (const n of l) a.offerFile(await files.offer(shots.file(n)));
      shots.hide();
      return l.length;
    },
    ssGizle: () => shots.hide(),
    ssKlasor: () => shell.openPath(path.join(mods.dir, 'screenshots')),
    depoOlc: () => storage.measure(),
    depoTemizle: (k) => storage.clean(k),
    depoEski: (id) => storage.trim(id),
    depoSil: (id) => storage.drop(id),
    kaydetKapat: () => { power.ask(); },
    kaydetKapatma: () => power.keepOn(),
    mcKomut: (line) => mc.command(line),
    /** Sunucu panelinin düğmeleri; yalnız sunucu bu bilgisayarda açıkken çalışır. */
    mcPanel: (o) => con.press(o ?? {}),
    haritaBak: (have) => map.see(have ?? {}),
    haritaKaro: (o) => map.tile(o ?? {}),
    haritaIsaret: (o) => map.mark(o ?? {}),
    haritaYol: async (o) => {
      const xaero = o?.is !== 'dur' && (await indexMods(mods.modsDir, hand.jars)).some((j) => ['xaerominimap', 'xaerominimapfair', 'xaerobetterpvp'].some((k) => j.ids.has(k)));
      return { ...await map.way({ ...o, xaero }), xaero };
    },
    /** Oyundaki ad ve konumu gizleme; ikisi de yalnızca sunucuyu açana gider. */
    haritaAyar: async (o) => {
      if ('ad' in (o ?? {})) settings.mapName = /^\w{1,16}$/.test(o.ad ?? '') ? o.ad : null;
      if (typeof o?.gizli === 'boolean') settings.mapHide = o.gizli;
      map.told = null;
      map.tell().catch(() => {});
      await saveSettings();
    },
    mcModKapat: (file) => mc.skipMod(String(file)),
    mcDuzelt: () => mc.addFix(),
    /** Odadaki liste bu kişininse eksik mod onun listesine de girer; yoksa yalnız sunucuya. */
    mcEksik: () => { const a = session?.agent, l = a?.room?.mods; return mc.addLost(!l || l.by === a.self?.id); },
    mcEksikYine: () => mc.seek(),
    mcKosul: () => shell.openExternal(EULA),
    sunucuDur: () => { const s = need(); return s.agent.isHost ? s.agent.stopServer() : needOwner().requestStop(); },
    yedekler: (id) => servers.listBackups(recipeOf(id).recipe.id),
    yedekAl: (id) => servers.backup(recipeOf(id).recipe),
    yedekYukle: ({ id, name }) => servers.restore(recipeOf(id).recipe, name),
    tarifOnayla: async (sha) => {
      const r = recipes.find((x) => x.sha === sha);
      if (!r) throw new Error('Bu tarif bulunamadı.');
      settings.approved = [...new Set([...settings.approved, sha])];
      await saveSettings();
      await reloadRecipes();
    },
    tarifYenile: reloadRecipes,
    motorDene: prepareEngine,
    kopyala: (x) => clipboard.writeText(String(x).slice(0, 500)),
    adresAc: () => {
      const a = session?.agent?.connect?.address;
      if (a && /^http:\/\/(127\.|10\.)[\d.]+:\d+\/?$/.test(a)) return shell.openExternal(a);
      throw new Error('Bu adres tarayıcıda açılmaz; oyunun içine yaz.');
    },
    kosulAc: (id) => { const u = recipeOf(id).recipe.onay?.url; if (u) return shell.openExternal(u); },
    klasorAc: async ({ which, id }) => {
      let dir = recipeDir;
      if (which !== 'tarif') {
        const { recipe } = recipeOf(id);
        dir = which === 'yedek' ? servers.backupDir(recipe.id) : which === 'mod' && recipe.modlar ? path.join(servers.dir(recipe.id), recipe.modlar.klasor) : servers.dir(recipe.id);
      }
      await fs.mkdir(dir, { recursive: true });
      await shell.openPath(dir);
    },
    modAc: () => mods.open(),
    modGez: (o) => browse.list(o, o?.pack ? packs.get(o.pack) : undefined),
    modKesfet: () => browse.discover(),
    modKonular: (keys) => browse.topics(keys),
    modYukleyiciler: () => browse.loaders(),
    modAra: (o) => mods.search(o?.query, o?.offset, o?.kind, o?.category, o?.pack ? packs.get(o.pack) : undefined),
    /** Mod, paket, shader ya da doku paketinin sayfası. */
    modResimler: (project) => mods.pictures(String(project)),
    modSayfa: (o) => {
      const kind = ['mod', 'paket', 'shader', 'doku'].includes(o?.kind) ? o.kind : 'mod', project = String(o?.project);
      return mods.details(project, { kind, list: o?.pack ? packs.get(o.pack) : undefined, find: isLook(kind) ? () => looks.newest(kind, project) : null });
    },
    modKusku: (yes) => mods.decide(yes === true),
    /** Kurulu olup taramada iz bulunan dosya: güven ya da kapat. */
    modGuven: (sha) => { if (mods.danger().some((x) => x.sha512 === sha && x.k === 'supheli')) guard.trust([sha]); },
    modTehlikeKapat: async (file) => { const x = mods.danger().find((y) => y.file === file); if (!x) throw new Error('COKME_ESKI'); await crash.pause({ file, title: x.title, project: mods.state.mods.find((m) => m.sha512 === x.sha512)?.project }); },
    cakismaSus: (key) => check.hush(String(key)),
    modResim: () => { mods.sweep().catch((e) => note(`tarama: ${e.message}`)); return mods.loadIcons([...mods.state.mods, ...packs.list.flatMap((p) => p.mods)].map((m) => m.project)).catch(() => {}); }, // resim yoksa baş harf görünür
    paketimAc: async (id) => mods.supported(packs.get(id).type),
    paketimYap: (o) => packs.create({ name: o?.name, fill: o?.fill === true }),
    paketimSil: (id) => packs.remove(id),
    paketimEkle: (o) => packs.add(o?.id, String(o?.project)),
    paketimCikar: (o) => packs.drop(o?.id, String(o?.project)),
    paketimSurum: (o) => packs.setVersion(o?.id, o?.mc, { type: o?.type, force: o?.force === true }),
    paketimKullan: (id) => packs.use(id),
    paketimBirak: () => packs.leave(),
    paketBak: (o) => mods.previewPack(String(o?.project), o?.version ?? null),
    paketKur: (version) => mods.addPack(String(version)).then(withLooks),
    paketKaldir: () => mods.removePack(),
    gorunumEkle: ({ kind, project }) => looks.add(kind, String(project)),
    gorunumSil: (project) => looks.remove(project),
    gorunumElleSil: (o) => looks.removeFile(o?.kind, String(o?.file)),
    gorunumKlasor: async (kind) => {
      if (!isLook(kind)) throw new Error('Geçersiz istek.');
      await mods.scan();
      if (!mods.info.found) throw new Error('MC_YOK');
      await fs.mkdir(looks.folder(kind), { recursive: true });
      await shell.openPath(looks.folder(kind));
    },
    /** Shader'lar için gereken mod: Iris ya da Forge'da Oculus. */
    shaderMod: () => mods.needs(SHADER_MODS[mods.state.type]),
    gorunumPaylas: (on) => {
      const a = need().agent;
      if (on === false) return a.shareLooks(null);
      if (!(a.room?.level >= 6)) throw new Error('Oda sahibinin Nearlan sürümü eski. Bunun için onun da son sürüme geçmesi gerekiyor.');
      const list = looks.share();
      if (!list) throw new Error('Önce en az bir shader ya da doku paketi ekle.');
      a.shareLooks(list);
    },
    gorunumOnizle: () => { const l = need().agent.room?.looks; if (!l) throw new Error('Odadaki liste değişti. Yeniden bakıp onayla.'); return looks.preview(l.items); },
    gorunumEsitle: (key) => {
      const l = need().agent.room?.looks;
      if (!l || looksKey(l.items) !== key) throw new Error('Odadaki liste değişti. Yeniden bakıp onayla.');
      return looks.sync(l.items);
    },
    zamanKoru: ({ folder, on }) => time.protect(folder, on),
    zamanAl: (folder) => time.manual(folder),
    zamanDon: ({ key, at }) => time.restore(key, at),
    zamanSil: (key) => time.forget(key),
    /** Mod eklenmeden önce birlikte inecekler ekranda gösterilir. */
    modGerek: (o) => mods.needs(String(o?.project), o?.pack ? packs.get(o.pack) : undefined),
    modEkle: (id) => mods.add(id),
    modSil: (id) => mods.remove(id),
    modTopluSil: (o) => { const l = (x) => (Array.isArray(x) ? x : []).filter((s) => typeof s === 'string').slice(0, 1000); return mods.removeMany({ projects: l(o?.projects), files: l(o?.files) }); },
    modSurum: (o) => mods.setVersion(o?.mc, { type: o?.type, force: o?.force === true }),
    modTara: () => mods.adopt(),
    /** CurseForge kişinin kendi tarayıcısında açılır; indirmeyi o yapar, Nearlan yeni inen dosyayı bekler. o: aranan yazı ya da { kind, q, slug, page } */
    elleBekle: async (o) => {
      const want = o && typeof o === 'object' ? { kind: ['mod', 'paket', 'shader', 'doku', 'harita'].includes(o.kind) ? o.kind : 'mod', q: o.q, slug: o.slug, page: o.page } : { kind: 'mod', q: o };
      await hand.start(want.kind);
      if (!process.env.NEARLAN_GIZLI) await shell.openExternal(curseUrl(want, mods.state));
    },
    /** CurseForge mod paketi: önce içine bakılır, kişi onaylayınca kurulur. */
    cfPaketBak: (key) => (curseApp.has(key) ? curseApp.look(key) : cursePacks.look(cursePack(key))),
    /** CurseForge'un kendi uygulamasıyla kurulmuş paketler. */
    cfUygulama: () => curseApp.list(),
    cfUygulamaSec: async () => {
      const r = await dialog.showOpenDialog(win, { title: t`CurseForge paketinin klasörünü seç`, defaultPath: app.getPath('home'), properties: ['openDirectory', 'showHiddenFiles'] });
      if (r.canceled || !r.filePaths[0]) return null;
      await curseApp.pick(r.filePaths[0]);
      return curseApp.list();
    },
    cfPaketKur: async (key) => { if (curseApp.has(key)) { await curseApp.install(key); return; } await cursePacks.install(cursePack(key)); hand.skip(String(key)); },
    cfKalanGec: () => mods.dropRest(),
    haritaSil: (folder) => maps.remove(String(folder)),
    elleDur: () => hand.stop(),
    elleSec: async () => {
      const r = await dialog.showOpenDialog(win, { title: t`İndirdiğin dosyayı seç`, defaultPath: hand.downloads(), filters: [{ name: 'Minecraft', extensions: ['jar', 'zip'] }], properties: ['openFile'] });
      if (!r.canceled && r.filePaths[0]) await hand.pick(r.filePaths[0]);
    },
    elleEkle: (o) => hand.add(String(o?.key), o?.force === true),
    elleGec: (key) => hand.skip(String(key)),
    elleSil: (file) => mods.removeFile(String(file)),
    modKlasor: async () => {
      await mods.scan();
      if (!mods.info.found) throw new Error('MC_YOK');
      await fs.mkdir(mods.modsDir, { recursive: true });
      await shell.openPath(mods.modsDir);
    },
    modKlasorSec: async () => {
      const r = await dialog.showOpenDialog(win, { title: t`Minecraft klasörünü seç`, defaultPath: mods.dir, properties: ['openDirectory', 'showHiddenFiles'] });
      if (!r.canceled && r.filePaths[0]) { await mods.setDir(r.filePaths[0]); await mods.open(); }
    },
    cokmeModKapat: (file) => crash.turnOff(String(file)),
    cokmeModAc: (id) => crash.turnOn(String(id)),
    cokmeUnut: (id) => crash.forget(String(id)),
    cokmeGizle: () => crash.dismiss(),
    cokmeEksik: () => crash.install(),
    cokmeEksikYine: () => crash.seek(),
    cokmeOzellik: (id) => crash.tweak(String(id)),
    cokmeAyar: () => crash.aside(),
    cokmeBellek: () => crash.memory(),
    cokmeDon: () => crash.restore(),
    takilmaBak: () => crash.lookSlow(),
    surucuSayfasi: (k) => shell.openExternal({ AMD: 'https://www.amd.com/en/support/download/drivers.html', NVIDIA: 'https://www.nvidia.com/en-us/drivers/', Intel: 'https://www.intel.com/content/www/us/en/support/detect.html' }[String(k)] ?? 'ms-settings:windowsupdate'),
    eksikKur: () => check.install(),
    eksikYine: () => check.again(),
    eksikGizle: () => check.hide(),
    cokmeRapor: () => { if (crash.last) shell.showItemInFolder(crash.last.file); },
    modSite: (o) => shell.openExternal(`https://modrinth.com/${o?.site === 'proje' ? 'project' : 'mod'}/${encodeURIComponent(String(o?.id).slice(0, 40))}`),
    modPaylas: (on) => {
      const a = need().agent;
      if (on === false) return a.shareMods(null);
      const list = mods.share();
      if (!list) throw new Error('Önce en az bir mod ekle.');
      if (a.room && !('mods' in a.room)) throw new Error('Oda sahibinin Nearlan sürümü eski. Mod paylaşmak için onun da yeni sürüme geçmesi gerekiyor.');
      if (mods.state.type !== 'fabric' && a.room && !a.room.modLoaders) throw new Error('Oda sahibinin Nearlan sürümü eski. Forge ve NeoForge listesi paylaşmak için onun da son sürüme geçmesi gerekiyor.');
      if (list.mods.length > OLD_MAX_MODS && !(a.room?.level >= 6)) throw new Error('Oda sahibinin Nearlan sürümü eski. Bunun için onun da son sürüme geçmesi gerekiyor.');
      a.reportMods();
      return a.shareMods(list);
    },
    hazirDuzelt: async () => { await ready.fix(); return true; },
    modOnizle: () => { const l = need().agent.room?.mods; if (!l) throw new Error('Odada paylaşılan mod listesi yok.'); return mods.preview(l); },
    modEsitle: (key) => {
      const l = need().agent.room?.mods;
      // Yalnızca ekranda gösterilip onaylanan liste kurulur; bu arada değiştiyse yeniden sorulur.
      if (!l || shareKey(l) !== key) throw new Error('Odadaki liste değişti. Yeniden bakıp onayla.');
      return mods.sync(l).then(withLooks);
    },
    bildirimKapat: () => { notice = null; push(); },
    ekranHatasi: (text) => { if (typeof text === 'string' && screenErrors++ < 5) note(`ekran: ${text.slice(0, 900)}`); }, // sorun bildirirken görülebilsin
  };
  ipcMain.handle('yap', async (e, name, arg) => {
    if (e.senderFrame !== win?.webContents.mainFrame || !Object.hasOwn(actions, name)) return { error: 'Geçersiz istek.' };
    try { return { value: await actions[name](arg) }; } catch (err) {
      note(`${name}: ${err.message}${err.tail ? `\n${err.tail}` : ''}`);
      if (err.message in FRIENDLY) return { error: FRIENDLY[err.message] };
      if (name === 'sunucuAc' || name === 'mcAc') return { error: null }; // ayrıntı zaten sunucu durumunda görünür
      if (name === 'hazir' || name === 'basit') return { error: null };
      return { error: /[ğüşıöçĞÜŞİÖÇ ]/.test(err.message) && err.message.length < 200 ? err.message : 'Bir şeyler ters gitti. Yeniden dene.' };
    }
  });

  // ---- pencere, saat yanındaki simge, Windows kayıtları ----
  const iconFile = path.join(APP_DIR, 'src', 'ui', 'icon.ico');
  function showWindow() {
    if (!win || win.isDestroyed() || process.env.NEARLAN_GIZLI) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
  /** Denenen arayüz kaydedilmez; yalnız görünen değişir. */
  const skinNow = () => (designs.trial ? 'ozel' : settings.skin);
  let plain = false; // arayüz yapılırken pencere sade durur
  const frameNow = () => frame(plain ? { skin: 'nearlan', theme: 'grafit' } : { ...settings, skin: skinNow() }, designs.active());
  async function wearDesign() { settings.skin = 'ozel'; paint(); push(); await saveSettings(); }
  function paint() {
    const { back, bar } = frameNow();
    win?.setBackgroundColor(back);
    win?.setTitleBarOverlay(bar);
  }
  function makeTray() {
    if (process.env.NEARLAN_GIZLI) return;
    if (!settings.tray) { tray?.destroy(); tray = null; return; }
    if (!tray) { tray = new Tray(iconFile); tray.setToolTip('Nearlan'); tray.on('click', showWindow); }
    tray.setContextMenu(Menu.buildFromTemplate([{ label: t`Nearlan'ı aç`, click: showWindow }, { type: 'separator' }, { label: t`Çık`, click: () => { leaving = true; if (session) showWindow(); win.close(); } }]));
  }
  /** nearlan:// linkleri. Yalnızca bu Windows kullanıcısı için kaydedilir; ayardan kapatılınca silinir. */
  function links() {
    if (!real) return;
    const how = [SCHEME, process.execPath, ['--davet', '--']];
    if (settings.links) app.setAsDefaultProtocolClient(...how); else app.removeAsDefaultProtocolClient(...how);
  }
  function autostart() { if (real) app.setLoginItemSettings({ name: 'Nearlan', openAtLogin: settings.autostart, path: process.execPath, args: ['--arka-planda'] }); }
  /** Davet linkine tıklandı. Kendiliğinden girilmez; kişi ekranda onaylar. */
  function incoming(code) {
    if (session?.code === code) return;
    link = code;
    push();
  }

  async function createWindow() {
    win = new BrowserWindow({
      width: 1180, height: 800, minWidth: 820, minHeight: 600, show: false, backgroundColor: frameNow().back, titleBarStyle: 'hidden', titleBarOverlay: frameNow().bar, title: 'Nearlan', autoHideMenuBar: true,
      icon: iconFile,
      webPreferences: { preload: path.join(APP_DIR, 'src', 'main', 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, offscreen: Boolean(process.env.NEARLAN_GIZLI) },
    });
    win.removeMenu();
    if (process.env.NEARLAN_GIZLI) win.webContents.setAudioMuted(true);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.on('render-process-gone', (_, d) => { if (d.reason !== 'clean-exit') revive(d.reason); });
    win.webContents.on('did-start-loading', () => { sent = ''; }); // yeni yüklenen ekrana durum yeniden gider
    win.once('ready-to-show', () => { if (!process.env.NEARLAN_GIZLI && !(tray && process.argv.includes('--arka-planda'))) win.show(); });
    for (const e of ['show', 'hide']) win.on(e, follow);
    for (const e of ['show', 'restore', 'focus']) win.on(e, () => { if (stale) push(); });
    win.on('focus', () => {
      win.flashFrame(false);
      // Oyunda yeni açılan dünya da seçilebilsin.
      if (session?.agent?.room?.kind === 'minecraft') worlds.scan().catch(() => {});
    });
    win.on('close', async (e) => {
      if (quitting) return;
      if (tray && !leaving) {
        // Oda açıksa o da sürer; davetler kaçmaz.
        e.preventDefault();
        win.hide();
        if (!settings.trayTold && Notification.isSupported()) {
          settings.trayTold = true;
          saveSettings().catch(() => {});
          const n = new Notification({ title: 'Nearlan', body: t`Nearlan saatin yanında açık kaldı. Tamamen kapatmak için simgesine sağ tıkla.`, icon: iconFile });
          n.on('click', showWindow);
          n.show();
        }
        return;
      }
      if (!session) { quitting = true; return; }
      e.preventDefault();
      const running = servers.status === 'calisiyor';
      const others = (session.agent?.room?.members.length ?? 1) > 1;
      const stays = (session.agent?.room?.heirs?.length ?? 0) > 0;
      if (running || (session.owner && others)) {
        const { response } = await dialog.showMessageBox(win, {
          type: 'question', buttons: [t`Kapat`, t`Vazgeç`], defaultId: 1, cancelId: 1, noLink: true, title: 'Nearlan',
          message: handover.canPass() ? t`Sunucu ve oda arkadaşlarında sürecek.` : running ? t`Sunucu kapanacak.` : stays ? t`Oda arkadaşlarında sürecek.` : t`Oda herkes için kapanacak.`,
          detail: handover.canPass() ? t`Dünya kaydedilip sıradaki kişiye gönderilecek, sonra uygulama kapanacak.` : running ? t`Dünya kaydedilip yedeklenecek, sonra uygulama kapanacak.` : t`Sanal ağ kapatılıp temizlenecek.`,
        });
        if (response !== 0) { leaving = false; return; }
      }
      quitting = true;
      push();
      await Promise.race([leave(), new Promise((r) => setTimeout(r, mc.active ? 240000 : 45000))]).catch(() => {});
      app.quit();
    });
    // Windows kapanıyor: sunucu açıksa kayıt bitene kadar bekletilir. Pencere görünmezse Windows sormadan kapatır.
    win.on('query-session-end', (e) => {
      if (!power.hold()) return;
      e.preventDefault();
      note('Windows kapaniyor, kayit bekleniyor');
      if (!process.env.NEARLAN_GIZLI) { win.show(); win.setTitle(t`Dünya kaydediliyor, bilgisayarı kapatma`); }
    });
    win.on('session-end', () => { servers.stop().catch(() => {}); });
    await win.loadFile(path.join(APP_DIR, 'src', 'ui', 'index.html'), { hash: frameNow().name });
  }

  app.on('second-instance', (_, __, ___, data) => {
    const code = typeof data?.code === 'string' ? parseCode(data.code) : null;
    if (code) incoming(code);
    showWindow();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => { mods.installer.stop(); guard.stop(); hand.stop(); discord.stop(); time.stop(); crash.stop(); check.stop(); handover.stop(); map.stop(); config.stop(); webhook.stop(); con.stop(); panel.stop(); shots.stop(); mc.stopTimers(); }); // yarım kalan kurulum arkada çalışmasın

  if (!inStore) app.setAppUserModelId('Nearlan'); // Store'da kimliği paket verir
  app.whenReady().then(async () => {
    electronSession.defaultSession.setPermissionRequestHandler((_, __, cb) => cb(false));
    try { settings = { ...settings, ...JSON.parse(await fs.readFile(settingsFile, 'utf8')) }; } catch { /* ilk açılış */ }
    if (!KINDS.includes(settings.kind)) settings.kind = 'minecraft';
    if (!isTheme(settings.theme)) settings.theme = 'grafit';
    if (!isMcTheme(settings.mcTheme)) settings.mcTheme = 'harita';
    if (!isSkin(settings.skin)) settings.skin = 'nearlan';
    await designs.load();
    await moving.load();
    if (!MOD_VIEWS.includes(settings.modView)) settings.modView = 'modern';
    if (!ICONS.includes(settings.icon)) settings.icon = ICONS[0];
    if (inStore) settings.mode = 'basit';
    setLang(langNow());
    if (!Array.isArray(settings.approved)) settings.approved = [];
    if (!Array.isArray(settings.relayUrls)) settings.relayUrls = [];
    await fs.rm(path.join(dataDir, 'gecici'), { recursive: true, force: true }); // çökmeden kalan ayar dosyası
    await fs.rename(logFile, oldLog).catch(() => {}); // bir önceki açılışın günlüğü "Sorun bildir" için durur, daha eskisi silinir
    await reloadRecipes();
    mods.setLocales([app.getSystemLocale(), ...app.getPreferredSystemLanguages()]); // Electron bunları ancak hazır olunca söyler
    await mods.load().catch((e) => note(`modlar: ${e.message}`));
    if (inStore) writesArePrivate(mods.dir).then((p) => note(`appdata: ${p === null ? '?' : p ? 'private' : 'real'}`), () => {});
    await packs.load();
    modKey = mods.key();
    await worlds.load().catch((e) => note(`dünyalar: ${e.message}`));
    await maps.load();
    await looks.load().catch((e) => note(`görünüm: ${e.message}`));
    await panel.load();
    await lag.load();
    await safe.load();
    await config.load();
    await webhook.load();
    await time.load().catch((e) => note(`zaman: ${e.message}`));
    await crash.load().catch((e) => note(`çökme: ${e.message}`));
    check.later();
    await stats.load().catch((e) => note(`istatistik: ${e.message}`));
    await lookForLaunchers().catch((e) => note(`launcher: ${e.message}`));
    lookReady();
    await friends.load().catch((e) => note(`arkadaşlar: ${e.message}`));
    friends.node?.on('message', (id, m) => { session?.peerMessage(id, m)?.catch?.((e) => note(`oda: ${e.message}`)); });
    mc.recover().then((n) => { if (n) note(`kurtarılan dünya: ${n}`); }, (e) => note(`kurtarma: ${e.message}`));
    if (process.argv.includes('--guncellendi')) notice = 'Nearlan güncellendi.';
    if (process.argv.includes('--guncelleme-olmadi')) notice = 'Güncelleme tamamlanamadı, eski sürüm duruyor. Yeniden deneyebilir ya da yeni sürümü elle indirebilirsin.';
    makeTray();
    // Uygulama klasörü taşınmış olabilir; kayıtlar her açılışta şimdiki yere çevrilir.
    if (settings.links) links();
    if (settings.autostart) autostart();
    await createWindow();
    engine.ready = await engineReady(engineDir, { noDriver: inStore });
    push();
    if (updater) {
      const look = () => updater.check().then((r) => { if (r && (!update || update.version !== r.version) && !(update?.progress >= 0 && update.progress !== null)) { update = { version: r.version, page: r.page, progress: null }; push(); } }, (e) => note(`güncelleme: ${e.message}`));
      look();
      setInterval(look, 6 * 3600 * 1000);
      setTimeout(() => updater.cleanup(), process.argv.includes('--guncellendi') ? 8000 : 0); // önceki güncellemeden kalan geçici dosyalar
    }
  });
  console.log(`Nearlan ${app.getVersion()} / EasyTier ${ENGINE.version}`);
}
