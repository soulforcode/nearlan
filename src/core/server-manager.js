// Seçilen kişinin bilgisayarında oyun sunucusunu hazırlar, başlatır, durdurur ve yedekler.
import { spawn, execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { setTimeout as sleep } from 'node:timers/promises';
import { moveFile } from './disk.js';
import { downloadVerified, unzip } from './download.js';
import { fillTemplate, resolveInside, resolveOptions } from './recipes.js';

const LOG_LINES = 1000;
const KEEP_BACKUPS = 10, TRIES = 14; // TRIES: sorunu giderilen sunucunun en çok kaç kez açılacağı
const HUNG = 60000, HUNG_MAX = 5 * 60000; // çöktüğünü yazıp kapanmayan sunucuya tanınan süre

export class ServerManager extends EventEmitter {
  /** dataDir: sunucular, indirilenler ve yedekler. builtinServer: test sunucusunun betiği. */
  constructor({ dataDir, builtinServer, runtime = process.execPath, allowHttp = false }) {
    super();
    Object.assign(this, { dataDir, builtinServer, runtime, allowHttp });
    this.status = 'kapali';
    this.log = [];
  }
  dir(id) { return path.join(this.dataDir, 'sunucular', id); }
  backupDir(id) { return path.join(this.dataDir, 'yedekler', id); }

  set(status, message = null, progress = null) {
    this.status = status;
    this.emit('status', { status, message, progress });
  }
  addLog(line) {
    // Renk kodlarını ve denetim karakterlerini temizle.
    const full = line.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/[^\P{Cc}\t]/gu, ''), clean = full.slice(0, 2000);
    const p = /^nearlan-surec (\d{1,10})$/.exec(clean);
    if (p) { this.pid = Number(p[1]); return; }
    if (this.tap?.(full)) return; // Sunucu Paneli'nin sorduğunun yanıtı; eşya listeleri uzun olabilir
    this.emit('line', clean);
    if (this.hush?.(clean)) return; // Nearlan'ın kendi sorusunun yanıtı
    this.log.push(clean);
    if (this.log.length > LOG_LINES) this.log.shift();
    this.emit('log', clean);
  }

  async start({ recipe, version, options, bindIp, address }) {
    if (!['kapali', 'hata'].includes(this.status)) throw new Error('SUNUCU_ACIK');
    this.log = [];
    this.recipe = recipe;
    this.abort = new AbortController();
    const { signal } = this.abort;
    try {
      this.set('hazirlaniyor', 'Dosyalar hazırlanıyor', 0);
      const opts = resolveOptions(recipe, options);
      const ver = recipe.surumler.find((v) => v.id === version) ?? recipe.surumler[0];
      const dir = this.dir(recipe.id);
      await this.install(recipe, ver, dir, signal);
      const ctx = { recipe, options: opts, bindIp, address, version: ver.id };
      for (const f of recipe.dosyalar) {
        const dest = await resolveInside(dir, f.yol);
        if (!f.hersefer && (await fs.stat(dest).catch(() => null))) continue;
        await fs.mkdir(path.dirname(dest), { recursive: true });
        await fs.writeFile(dest, fillTemplate(f.icerik, ctx));
      }
      await this.checkPorts(recipe, bindIp);
      if (await this.hasSaves(recipe)) await this.backup(recipe, 'acilis');
      if (signal.aborted) throw new Error('IPTAL');

      const args = recipe.calistir.argumanlar.map((a) => fillTemplate(a, ctx));
      const program = recipe.calistir.dahili ? this.runtime : await resolveInside(dir, recipe.calistir.program);
      this.set('basliyor', 'Sunucu açılıyor');
      this.addLog(`— ${recipe.ad} (${ver.ad}) başlatılıyor —`);
      await this.launch(program, recipe.calistir.dahili ? [this.builtinServer, ...args] : args, dir, recipe);
    } catch (e) {
      await this.kill();
      if (e.message === 'IPTAL') this.set('kapali', 'Açma işlemi iptal edildi.');
      else { this.addLog(`— açılamadı: ${e.message} —`); this.set('hata', humanError(e)); }
      throw e;
    }
  }

  /**
   * Tarifsiz sunucu: hazırlığı ve kapandıktan sonrasını çağıran yapar. prepare({ signal, step }) -> { args, cwd }; finish(tamAçıldıMı)
   * Program uygulamanın kendi bekçisidir ve ayrı iş grubunda çalışır; Nearlan birden kapansa da sunucu dünyayı kaydedebilir.
   * failure(hata): açılamadığında, temizlikten önce çağrılır; sorunu giderdiyse true döner ve yeniden açılır.
   */
  async run({ name, ready, failed = null, readyWait, stop, stopWait, prepare, finish, failure = null }) {
    if (!['kapali', 'hata'].includes(this.status)) throw new Error('SUNUCU_ACIK');
    this.log = [];
    this.crashed = false; // açıldıktan sonra kendiliğinden kapandı mı
    this.recipe = { id: null, ad: name, kayitlar: [], portlar: [], hazir: { metin: ready, olmadi: failed, bekle: readyWait }, durdur: { komut: stop, bekle: stopWait }, calistir: { dahili: true }, ayrik: true };
    this.finish = finish;
    this.abort = new AbortController();
    const { signal } = this.abort;
    for (let tries = 1; ; tries++) {
      try {
        this.set('hazirlaniyor', 'Dosyalar hazırlanıyor', 0);
        const { args, cwd } = await prepare({ signal, step: (text, pct) => { if (!signal.aborted) this.set('hazirlaniyor', text, pct); } });
        if (signal.aborted) throw new Error('IPTAL');
        this.set('basliyor', 'Sunucu açılıyor, ilk açılış birkaç dakika sürebilir');
        await this.launch(this.runtime, args, cwd, this.recipe);
        return;
      } catch (e) {
        await this.kill();
        const fixed = !signal.aborted && await Promise.resolve(failure?.(e)).catch(() => false);
        if (fixed && tries < TRIES && !signal.aborted) { this.log = []; continue; }
        await this.settle(false);
        const err = signal.aborted ? new Error('IPTAL') : e;
        if (signal.aborted) this.set('kapali', 'Açma işlemi iptal edildi.');
        else { this.addLog(`— açılamadı: ${e.message} —`); this.set('hata', humanError(e, this.friendly)); }
        throw err;
      }
    }
  }
  /** Kapanan sunucunun dünyası yerine konmadan durum "kapalı" olmaz. */
  async settle(ok) {
    const { finish } = this;
    this.finish = null;
    await finish?.(ok).catch((e) => this.addLog(`— dünya yerine konamadı: ${e.message} —`));
  }

  /** İndirir, doğrular, açar. Aynı sürüm kuruluysa bir şey yapmaz; kayıtlara dokunmaz. */
  async install(recipe, ver, dir, signal) {
    await fs.mkdir(dir, { recursive: true });
    const marker = path.join(dir, '.nearlan-surum.json');
    const want = JSON.stringify({ surum: ver.id, dosyalar: ver.indir.map((d) => [d.sha256, d.hedef]) });
    const exe = recipe.calistir.dahili ? null : await resolveInside(dir, recipe.calistir.program);
    if ((await fs.readFile(marker, 'utf8').catch(() => '')) === want && (!exe || (await fs.stat(exe).catch(() => null)))) return;
    // Sürüm değişecekse önce kayıtları yedekle.
    if (await this.hasSaves(recipe)) await this.backup(recipe, 'surum-oncesi');
    await fs.rm(marker, { force: true });
    const total = ver.indir.reduce((s, d) => s + d.boyut, 0) || 1;
    let before = 0;
    for (const d of ver.indir) {
      const dest = path.join(this.dataDir, 'indirilen', d.sha256);
      let last = -1;
      await downloadVerified({
        ...d, dest, signal, allowHttp: this.allowHttp,
        onProgress: (p) => {
          const pct = Math.min(99, Math.floor((100 * (before + p * d.boyut)) / total));
          if (pct !== last) { last = pct; this.set('hazirlaniyor', 'Sunucu dosyaları indiriliyor', pct); }
        },
      });
      before += d.boyut;
      const saves = recipe.kayitlar.map((k) => k.toLowerCase());
      const isSave = (n) => saves.some((k) => n.toLowerCase() === k || n.toLowerCase().startsWith(k + '/'));
      if (d.tur === 'zip') {
        const root = d.hedef ? await resolveInside(dir, d.hedef) : dir;
        const prefix = d.hedef ? d.hedef + '/' : '';
        const exists = new Set();
        for (const k of recipe.kayitlar) if (await fs.stat(path.join(dir, k)).catch(() => null)) exists.add(k);
        await unzip(dest, root, { select: (n) => (exists.size && isSave(prefix + n) ? null : n) });
      } else {
        const to = await resolveInside(dir, d.hedef);
        await fs.mkdir(path.dirname(to), { recursive: true });
        await fs.copyFile(dest, to);
      }
    }
    await fs.writeFile(marker, want);
  }

  async checkPorts(recipe, host) {
    for (const p of recipe.portlar.filter((x) => x.protokol !== 'udp')) {
      await new Promise((res, rej) => {
        const s = net.createServer();
        s.once('error', (e) => rej(Object.assign(new Error(e.code === 'EADDRINUSE' ? 'PORT_DOLU' : 'PORT_ACILAMADI'), { port: p.port })));
        s.listen({ port: p.port, host, exclusive: true }, () => s.close(res));
      });
    }
  }

  launch(program, args, cwd, recipe) {
    return new Promise((res, rej) => {
      const sys = process.env.SystemRoot;
      // Kabuk kullanılmaz; sunucuya kullanıcının ortam değişkenleri verilmez.
      const child = spawn(program, args, {
        cwd, shell: false, windowsHide: true, detached: Boolean(recipe.ayrik), stdio: ['pipe', 'pipe', 'pipe'],
        env: { SystemRoot: sys, PATH: `${sys}\\System32;${sys}`, TEMP: process.env.TEMP, TMP: process.env.TEMP, USERPROFILE: process.env.USERPROFILE, APPDATA: process.env.APPDATA, LOCALAPPDATA: process.env.LOCALAPPDATA, ...(recipe.calistir.dahili ? { ELECTRON_RUN_AS_NODE: '1' } : {}) },
      });
      this.child = child;
      this.exited = new Promise((r) => { child.once('exit', r); child.once('error', r); });
      let settled = false, stuck = null, hung = null, hungAt = 0;
      const settle = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearTimeout(stuck);
        if (err) return rej(err);
        this.set('calisiyor');
        res();
      };
      const waitMs = recipe.hazir.metin ? recipe.hazir.bekle * 1000 : 3000, from = Date.now();
      let heard = from, timer = null;
      // Yüzlerce modlu sunucu yavaş bilgisayarda sürenin sonunda hâlâ yükleniyor olabilir; günlüğe yazdıkça beklenir.
      const late = () => { if (recipe.ayrik && recipe.hazir.metin && Date.now() - heard < Math.min(60000, waitMs) && Date.now() - from < 3 * waitMs) timer = setTimeout(late, Math.min(15000, waitMs)); else settle(recipe.hazir.metin ? new Error('HAZIR_OLMADI') : null); };
      timer = setTimeout(late, waitMs);
      const reader = () => {
        let rest = '';
        const text = new StringDecoder('utf8'); // Türkçe harf iki parçaya bölünmüş gelebilir
        return (d) => {
          heard = Date.now();
          rest += text.write(d);
          const parts = rest.split(/\r?\n/);
          rest = parts.pop().slice(-1048576);
          for (const l of parts) {
            this.addLog(l);
            if (recipe.hazir.metin && l.includes(recipe.hazir.metin)) settle();
            // Bazı modlar açılamayan sunucuyu açık tutar; günlüğün kalanı gelsin diye biraz beklenir, sonra kapatılır.
            const down = recipe.hazir.olmadi?.test(l);
            if (down && !settled) stuck ??= setTimeout(() => settle(Object.assign(new Error('ERKEN_KAPANDI'), { code: 1 })), 3000);
            // Açıldıktan sonra çöküp kapanmayan sunucu: yazacağını bitirince kapatılır, dünya olağan yoldan kaydedilir.
            else if (down || hung) {
              hungAt ||= Date.now();
              clearTimeout(hung);
              hung = setTimeout(() => { if (this.child === child && this.status === 'calisiyor') this.kill(); }, Math.max(1000, Math.min(this.hungWait ?? HUNG, hungAt + HUNG_MAX - Date.now())));
              hung.unref?.();
            }
          }
        };
      };
      child.stdout.on('data', reader());
      child.stderr.on('data', reader());
      child.stdin.on('error', () => {});
      child.once('error', (e) => settle(new Error('PROGRAM_ACILMADI', { cause: e })));
      child.once('exit', (code) => {
        this.child = null;
        this.pid = null;
        clearTimeout(hung);
        if (!settled) { // son satırlar (kapanma nedeni) okunmadan karar verilmez
          const end = () => settle(this.abort.signal.aborted ? new Error('IPTAL') : Object.assign(new Error('ERKEN_KAPANDI'), { code }));
          child.once('close', end);
          setTimeout(end, 1000);
          return;
        }
        if (this.status === 'calisiyor') {
          this.crashed = true;
          this.addLog(`— sunucu beklenmedik şekilde kapandı (kod ${code}) —`);
          const say = () => this.set('hata', 'Sunucu beklenmedik şekilde kapandı. Ayrıntı günlükte.');
          if (!this.finish) return say();
          this.set('duruyor', 'Sunucu kapandı, dünya kaydediliyor');
          this.settle(true).then(say);
        }
      });
    });
  }

  sendCommand(line) {
    if (!this.child || /[\r\n]/.test(line)) return false;
    this.child.stdin.write(line + '\n');
    return true;
  }

  async stop() {
    if (['hazirlaniyor', 'basliyor'].includes(this.status)) {
      this.abort.abort();
      await this.kill();
      return;
    }
    if (this.status === 'duruyor') return this.stopping;
    if (this.status !== 'calisiyor') return;
    this.stopping = this.stopRunning();
    return this.stopping;
  }
  async stopRunning() {
    const { recipe } = this;
    this.set('duruyor', 'Dünya kaydediliyor ve sunucu kapanıyor');
    const { exited } = this;
    if (recipe.durdur.komut) this.sendCommand(recipe.durdur.komut);
    else this.child?.stdin.end();
    const clean = await Promise.race([exited.then(() => true), sleep(recipe.durdur.bekle * 1000, null, { ref: false }).then(() => false)]);
    if (!clean) { this.addLog('— zamanında kapanmadı, zorla kapatıldı —'); await this.kill(); }
    if (await this.hasSaves(recipe)) await this.backup(recipe, 'kapanis').catch((e) => this.addLog(`— yedek alınamadı: ${e.message} —`));
    await this.settle(true);
    this.addLog('— sunucu kapandı —');
    this.set('kapali');
  }

  /** Süreci çocuklarıyla birlikte kapatır. */
  async kill() {
    const c = this.child;
    if (!c?.pid) return;
    const { exited } = this;
    await new Promise((r) => execFile(path.join(process.env.SystemRoot, 'System32', 'taskkill.exe'), ['/PID', String(c.pid), '/T', '/F'], { windowsHide: true }, r));
    await Promise.race([exited, sleep(5000)]);
  }

  // ---- yedekler ----
  async hasSaves(recipe) {
    for (const k of recipe.kayitlar) if (await fs.stat(path.join(this.dir(recipe.id), k)).catch(() => null)) return true;
    return false;
  }
  async backup(recipe, reason = 'elle') {
    if (!recipe.kayitlar.length || !(await this.hasSaves(recipe))) throw new Error('KAYIT_YOK');
    if (this.status === 'calisiyor' && recipe.yedekOncesi?.komut) {
      this.sendCommand(recipe.yedekOncesi.komut);
      await sleep(recipe.yedekOncesi.bekle * 1000);
    }
    const root = this.backupDir(recipe.id);
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    const base = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}_${reason}`;
    let name = base;
    for (let i = 2; await fs.stat(path.join(root, name)).catch(() => null); i++) name = `${base}-${i}`;
    const tmp = path.join(root, `.${name}.yarim`);
    await fs.mkdir(tmp, { recursive: true });
    for (const k of recipe.kayitlar) {
      const src = await resolveInside(this.dir(recipe.id), k);
      if (await fs.stat(src).catch(() => null)) await fs.cp(src, path.join(tmp, k), { recursive: true });
    }
    await moveFile(tmp, path.join(root, name)); // yarım kalan yedek listede görünmez
    // Yalnızca otomatik yedekler eskitilir; elle alınanlar kalır.
    const auto = (await this.listBackups(recipe.id)).filter((b) => b.reason !== 'elle');
    for (const old of auto.slice(KEEP_BACKUPS)) await fs.rm(path.join(root, old.name), { recursive: true, force: true });
    return name;
  }
  async listBackups(id) {
    const names = await fs.readdir(this.backupDir(id)).catch(() => []);
    return names.map((n) => ({ name: n, m: /^(\d{4}-\d\d-\d\d)_(\d\d)\.(\d\d)\.(\d\d)_([a-z-]+?)(-\d+)?$/.exec(n) }))
      .filter((x) => x.m)
      .map(({ name, m }) => ({ name, date: `${m[1]}T${m[2]}:${m[3]}:${m[4]}`, reason: m[5] }))
      .sort((a, b) => (a.name < b.name ? 1 : -1));
  }
  async restore(recipe, name) {
    if (!['kapali', 'hata'].includes(this.status)) throw new Error('SUNUCU_ACIK');
    if (!(await this.listBackups(recipe.id)).some((b) => b.name === name)) throw new Error('YEDEK_YOK');
    // Geri yüklemeden önce şimdiki hâli de yedekle.
    if (await this.hasSaves(recipe)) await this.backup(recipe, 'geri-yukleme-oncesi');
    for (const k of recipe.kayitlar) {
      const src = path.join(this.backupDir(recipe.id), name, k);
      const dest = await resolveInside(this.dir(recipe.id), k);
      const st = await fs.stat(src).catch(() => null);
      if (!st) continue;
      await fs.rm(dest, { recursive: true, force: true });
      await fs.cp(src, dest, { recursive: true });
    }
  }
}

export function humanError(e, more = {}) {
  if (e.name === 'RecipeError') return `Tarifte sorun var: ${e.message}`;
  const m = {
    HASH_UYUSMADI: 'İndirilen dosya beklenenle aynı değil, güvenlik için silindi. Tarif eski olabilir.',
    INDIRME_BAGLANTI: 'Sunucu dosyaları indirilemedi. İnternet bağlantını kontrol et.',
    INDIRME_GUVENSIZ: 'İndirme adresi güvenli olmayan bir yere yönlendirdi, durduruldu.',
    PORT_DOLU: `${e.port} numaralı port başka bir program tarafından kullanılıyor. O programı (ör. açık kalmış bir sunucuyu) kapatıp yeniden dene.`,
    PORT_ACILAMADI: `${e.port} numaralı port açılamadı.`,
    PROGRAM_ACILMADI: 'Sunucu programı başlatılamadı. Antivirüs engellemiş olabilir.',
    ERKEN_KAPANDI: `Sunucu açılırken kapandı (kod ${e.code}). Ayrıntı günlükte.`,
    HAZIR_OLMADI: 'Sunucu zamanında açılmadı. Ayrıntı günlükte.',
    ENOSPC: 'Diskte yer kalmadı.',
  };
  if (e.message?.startsWith('INDIRME_YANIT')) return 'Sunucu dosyaları indirme adresinde bulunamadı.';
  if (e.message?.startsWith('ZIP_')) return 'İndirilen arşiv açılamadı ya da güvenli değil.';
  return m[e.message] ?? m[e.code] ?? more[e.message] ?? 'Sunucu açılamadı. Ayrıntı günlükte.';
}
