import { app, BrowserWindow, clipboard, dialog, ipcMain, session as electronSession, shell } from 'electron';
import fs from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Session, END_TEXT } from '../core/session.js';
import { HostBridge, ClientBridge, describePath } from '../core/bridge.js';
import { SimpleNetwork } from '../core/easytier.js';
import { ServerManager } from '../core/server-manager.js';
import { cleanName } from '../core/room-host.js';
import { describeRecipe, loadRecipes, resolveOptions } from '../core/recipes.js';
import { ENGINE, engineReady, ensureEngine } from '../core/engine.js';
import { OWN_ID, describeOwn } from '../core/own-server.js';
import { ModManager } from '../core/mods.js';
import { shareKey } from '../core/mod-list.js';
import { FullNetwork } from './full-network.js';
import { runHelper } from './yardimci.js';

const argOf = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const APP_DIR = app.getAppPath();
const helperPipe = argOf('yardimci-boru');

if (helperPipe) {
  // Yönetici izinli kopya: pencere açmaz, yalnızca ağı kurar ve temizler.
  app.setPath('userData', path.join(os.tmpdir(), 'nearlan-yardimci'));
  runHelper({ pipe: helperPipe, token: argOf('yardimci-belirtec') });
} else start();

function start() {
  const dataDir = process.env.NEARLAN_VERI || path.join(os.homedir(), 'Nearlan-Verileri');
  app.setPath('userData', path.join(dataDir, 'uygulama'));
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }

  const engineDir = process.env.NEARLAN_AG || path.join(dataDir, 'ag'); // içerik her durumda hash ile doğrulanır
  const recipeDir = path.join(dataDir, 'tarifler');
  const settingsFile = path.join(dataDir, 'ayarlar.json');
  const servers = new ServerManager({ dataDir, builtinServer: path.join(APP_DIR, 'src', 'core', 'test-server.cjs') });

  const mods = new ModManager({ dataDir, defaultDir: process.env.NEARLAN_MC || path.join(app.getPath('appData'), '.minecraft'),
    // Minecraft Launcher'ın kendi Java'sı; bulunmazsa Forge ve NeoForge kurulumu için resmî Java iner.
    javaRoots: [path.join(process.env.LOCALAPPDATA ?? '', 'Packages', 'Microsoft.4297127D64EC6_8wekyb3d8bbwe', 'LocalCache', 'Local', 'runtime'), path.join(app.getPath('appData'), '.minecraft', 'runtime'), path.join(process.env['ProgramFiles(x86)'] ?? '', 'Minecraft Launcher', 'runtime')],
  });

  const logFile = path.join(dataDir, 'uygulama.log');
  const note = (l) => {
    console.log(l);
    try { appendFileSync(logFile, `${new Date().toISOString()} ${String(l).slice(0, 1000)}\n`); } catch { /* günlük yazılamasa da çalış */ }
  };

  let win = null, session = null, recipes = [], recipeErrors = [], quitting = false, joining = false;
  let settings = { name: '', mode: 'tam', approved: [], relayUrls: [] };
  let engine = { ready: false, progress: null, error: null };
  let notice = null;

  // ---- görünüm ----
  function view() {
    const a = session?.agent;
    return {
      app: { version: app.getVersion(), dataDir },
      settings: { name: settings.name, mode: settings.mode },
      engine, notice, joining,
      recipes: [describeOwn(), ...recipes.map(describeRecipe)], recipeErrors,
      session: session && {
        stage: session.stage, code: session.code, owner: session.owner, fallback: Boolean(session.fallback),
        self: a?.self?.id ?? null, net: a?.netState ?? 'kapali', netError: a?.netError ?? null, mode: a?.network.tun ? 'tam' : 'basit',
        room: a?.room ?? null, connect: a?.connect ?? null, isHost: Boolean(a?.isHost),
        found: a?.found ?? [], watching: a?.watching ?? null,
      },
      mods: mods.view(),
      localServer: { status: servers.status, log: servers.log.slice(-300) },
    };
  }
  let pushTimer = null;
  const push = () => { pushTimer ??= setTimeout(() => { pushTimer = null; if (win && !win.isDestroyed()) win.webContents.send('durum', view()); }, 40); };
  servers.on('log', push);
  servers.on('status', push);
  let modKey = null;
  mods.on('change', () => {
    push();
    const a = session?.agent, key = mods.key();
    if (mods.busy || key === modKey) return;
    // Listeyi paylaşan kişi modlarını değiştirirse odadaki liste de yenilenir.
    const sharing = a?.room?.mods && a.room.mods.by === a.self?.id && a.room.mods.key === modKey;
    modKey = key;
    a?.reportMods();
    if (sharing) a.shareMods(mods.share());
  });

  const saveSettings = async () => {
    await fs.mkdir(dataDir, { recursive: true });
    await fs.writeFile(settingsFile, JSON.stringify(settings, null, 2));
  };
  async function reloadRecipes() {
    await fs.mkdir(recipeDir, { recursive: true });
    const r = await loadRecipes({ builtinDir: path.join(APP_DIR, 'tarifler'), userDir: recipeDir, approved: new Set(settings.approved) });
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
        await ensureEngine({ dir: engineDir, cacheDir: path.join(dataDir, 'indirilen'), onProgress: (p) => { engine.progress = Math.floor(p * 100); push(); } });
        engine = { ready: true, progress: null, error: null };
      } catch (e) {
        engine = { ready: false, progress: null, error: e.message === 'AG_DOSYASI_YOK' || e.message === 'HASH_UYUSMADI'
          ? 'Sanal ağ dosyaları doğrulanamadı. Antivirüs silmiş olabilir.' : 'Sanal ağ dosyaları indirilemedi. İnternet bağlantını kontrol edip yeniden dene.' };
        throw e;
      } finally { engineJob = null; push(); }
    })();
    return engineJob;
  }

  const createNetwork = (mode) => (mode === 'tam'
    ? new FullNetwork({ binDir: engineDir, launch: { exe: process.execPath, args: app.isPackaged ? [] : [APP_DIR] } })
    : new SimpleNetwork({ binDir: engineDir, workDir: path.join(dataDir, 'gecici') }));

  async function begin({ name, mode }, action) {
    if (session || joining) throw new Error('Zaten bir odadasın.');
    settings.name = cleanName(name);
    settings.mode = mode === 'basit' ? 'basit' : 'tam';
    await saveSettings();
    joining = true;
    notice = null;
    push();
    try {
      if (!(await engineReady(engineDir))) await prepareEngine();
      const s = new Session({
        name: settings.name, mode: settings.mode, servers, createNetwork, describePath, relayUrls: settings.relayUrls,
        getRecipes: () => recipes, modKey: () => mods.key(),
        createBridge: (kind, o) => (kind === 'host' ? new HostBridge(o) : new ClientBridge(o)),
      });
      s.on('state', push);
      s.on('log', note);
      s.on('ended', (why) => {
        if (session !== s) return;
        session = null;
        notice = END_TEXT[why] ?? 'Oda kapandı.';
        push();
      });
      await action(s);
      session = s;
    } finally { joining = false; push(); }
  }
  async function leave() {
    const s = session;
    if (!s) return;
    await s.leave();
    if (session === s) session = null;
    push();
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
    MOD_BAGLANTI: 'Mod sitesine ulaşılamadı. İnternet bağlantını kontrol edip yeniden dene.', MOD_YOGUN: 'Mod sitesi şu an çok yoğun. Bir dakika sonra yeniden dene.',
    MOD_SURUM_YOK: 'Bu modun seçili Minecraft sürümü ve yükleyici için dosyası yok.', MOD_BOZUK: 'Bu modun dosya bilgisi güvenli görünmüyor, kurulmadı.', MOD_COK: 'Mod sayısı sınırı aşıldı.',
    MOD_LISTE_BOZUK: 'Odadaki mod listesi doğrulanamadı, hiçbir şey kurulmadı.', FABRIC_YOK: 'Bu Minecraft sürümü için Fabric bulunamadı.', YUKLEYICI_YOK: 'Bu Minecraft sürümü için seçtiğin mod yükleyici bulunamadı.',
    YUKLEYICI_KURULAMADI: 'Mod yükleyici kurulamadı, Minecraft klasörün değişmedi. İnternetini ve boş disk alanını kontrol edip yeniden dene.', JAVA_YOK: 'Kurulum için gereken Java indirilemedi. Minecraft Launcher\'ı bir kez açıp oyunu başlat, sonra yeniden dene.',
    MC_YOK: 'Bu klasörde Minecraft bulunamadı. Minecraft\'ı bir kez açıp kapat ya da doğru klasörü seç.', MC_ACIK: 'Minecraft açık olduğu için eski modlar silinemedi. Oyunu kapatıp yeniden dene.',
    HASH_UYUSMADI: 'İndirilen dosya doğrulanamadı, kurulmadı.', INDIRME_BAGLANTI: 'İndirme yarıda kaldı. İnternet bağlantını kontrol edip yeniden dene.',
    KAYIT_YOK: 'Henüz yedeklenecek bir kayıt yok.', YEDEK_YOK: 'Bu yedek bulunamadı.', IPTAL: null,
  };
  const actions = {
    durum: () => view(),
    odaAc: (o) => begin(o, (s) => s.create()),
    katil: (o) => begin(o, (s) => s.join(o.code)),
    ayril: leave,
    hazir: (v) => need().setReady(v === true),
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
    kopyala: (t) => clipboard.writeText(String(t).slice(0, 500)),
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
    modAra: (o) => mods.search(o?.query, o?.offset),
    modEkle: (id) => mods.add(id),
    modSil: (id) => mods.remove(id),
    modSurum: (o) => mods.setVersion(o?.mc, { type: o?.type, force: o?.force === true }),
    modTara: () => mods.adopt(),
    modKlasor: async () => {
      await mods.scan();
      if (!mods.info.found) throw new Error('MC_YOK');
      await fs.mkdir(mods.modsDir, { recursive: true });
      await shell.openPath(mods.modsDir);
    },
    modKlasorSec: async () => {
      const r = await dialog.showOpenDialog(win, { title: 'Minecraft klasörünü seç', defaultPath: mods.dir, properties: ['openDirectory', 'showHiddenFiles'] });
      if (!r.canceled && r.filePaths[0]) { await mods.setDir(r.filePaths[0]); await mods.open(); }
    },
    modSite: (o) => shell.openExternal(o?.site === 'curseforge'
      ? `https://www.curseforge.com/minecraft/search?${new URLSearchParams({ class: 'mc-mods', search: String(o.query ?? '').slice(0, 80) })}`
      : `https://modrinth.com/mod/${encodeURIComponent(String(o?.id).slice(0, 40))}`),
    modPaylas: (on) => {
      const a = need().agent;
      if (on === false) return a.shareMods(null);
      const list = mods.share();
      if (!list) throw new Error('Önce en az bir mod ekle.');
      if (a.room && !('mods' in a.room)) throw new Error('Oda sahibinin Nearlan sürümü eski. Mod paylaşmak için onun da yeni sürüme geçmesi gerekiyor.');
      if (mods.state.type !== 'fabric' && a.room && !a.room.modLoaders) throw new Error('Oda sahibinin Nearlan sürümü eski. Forge ve NeoForge listesi paylaşmak için onun da son sürüme geçmesi gerekiyor.');
      a.reportMods();
      return a.shareMods(list);
    },
    modOnizle: () => { const l = need().agent.room?.mods; if (!l) throw new Error('Odada paylaşılan mod listesi yok.'); return mods.preview(l); },
    modEsitle: (key) => {
      const l = need().agent.room?.mods;
      // Yalnızca ekranda gösterilip onaylanan liste kurulur; bu arada değiştiyse yeniden sorulur.
      if (!l || shareKey(l) !== key) throw new Error('Odadaki liste değişti. Yeniden bakıp onayla.');
      return mods.sync(l);
    },
    bildirimKapat: () => { notice = null; push(); },
  };
  ipcMain.handle('yap', async (e, name, arg) => {
    if (e.senderFrame !== win?.webContents.mainFrame || !Object.hasOwn(actions, name)) return { error: 'Geçersiz istek.' };
    try { return { value: await actions[name](arg) }; } catch (err) {
      note(`${name}: ${err.message}${err.tail ? `\n${err.tail}` : ''}`);
      if (err.message in FRIENDLY) return { error: FRIENDLY[err.message] };
      if (name === 'sunucuAc') return { error: null }; // ayrıntı zaten sunucu durumunda görünür
      if (name === 'hazir') return { error: null };
      return { error: /[ğüşıöçĞÜŞİÖÇ ]/.test(err.message) && err.message.length < 200 ? err.message : 'Bir şeyler ters gitti. Yeniden dene.' };
    }
  });

  // ---- pencere ----
  async function createWindow() {
    win = new BrowserWindow({
      width: 1180, height: 800, minWidth: 820, minHeight: 600, show: false, backgroundColor: '#101415', titleBarStyle: 'hidden', titleBarOverlay: { color: '#101415', symbolColor: '#a3b0ae', height: 48 }, title: 'Nearlan', autoHideMenuBar: true,
      icon: path.join(APP_DIR, 'src', 'ui', 'simge.ico'),
      webPreferences: { preload: path.join(APP_DIR, 'src', 'main', 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    win.removeMenu();
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.once('ready-to-show', () => { if (!process.env.NEARLAN_GIZLI) win.show(); });
    win.on('close', async (e) => {
      if (quitting || !session) return;
      e.preventDefault();
      const running = servers.status === 'calisiyor';
      const others = (session.agent?.room?.members.length ?? 1) > 1;
      if (running || (session.owner && others)) {
        const { response } = await dialog.showMessageBox(win, {
          type: 'question', buttons: ['Kapat', 'Vazgeç'], defaultId: 1, cancelId: 1, noLink: true, title: 'Nearlan',
          message: session.owner && others ? 'Oda herkes için kapanacak.' : 'Sunucu kapanacak.',
          detail: running ? 'Dünya kaydedilip yedeklenecek, sonra uygulama kapanacak.' : 'Sanal ağ kapatılıp temizlenecek.',
        });
        if (response !== 0) return;
      }
      quitting = true;
      push();
      await Promise.race([leave(), new Promise((r) => setTimeout(r, 45000))]).catch(() => {});
      app.quit();
    });
    await win.loadFile(path.join(APP_DIR, 'src', 'ui', 'index.html'));
  }

  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  // Windows kapanırken de dünyayı kaydetmeye çalış.
  app.on('will-quit', () => mods.installer.stop()); // yarım kalan kurulum arkada çalışmasın
  app.on('session-end', () => { servers.stop().catch(() => {}); });

  app.whenReady().then(async () => {
    electronSession.defaultSession.setPermissionRequestHandler((_, __, cb) => cb(false));
    try { settings = { ...settings, ...JSON.parse(await fs.readFile(settingsFile, 'utf8')) }; } catch { /* ilk açılış */ }
    if (!Array.isArray(settings.approved)) settings.approved = [];
    if (!Array.isArray(settings.relayUrls)) settings.relayUrls = [];
    await fs.rm(path.join(dataDir, 'gecici'), { recursive: true, force: true }); // çökmeden kalan ayar dosyası
    await fs.rm(logFile, { force: true }).catch(() => {}); // yalnızca son açılışın günlüğü tutulur
    await reloadRecipes();
    await mods.load().catch((e) => note(`modlar: ${e.message}`));
    modKey = mods.key();
    await createWindow();
    engine.ready = await engineReady(engineDir);
    push();
  });
  console.log(`Nearlan ${app.getVersion()} / EasyTier ${ENGINE.version}`);
}
