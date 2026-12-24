// Uçtan uca denemede gerçek Minecraft'ı açar. Oyunun kendisi bilgisayardaki resmî kurulumdan gelir (yalnız okunur, kopyası alınır);
// hesap bilgisine bakılmaz, sahte oyuncu adı yalnız denemenin kendi sunucusuna girer. Tuşlar yalnız bu pencereye yollanır.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const HOME = path.join(process.env.APPDATA, '.minecraft');
const JAVA = path.join(process.env.LOCALAPPDATA, 'Packages', 'Microsoft.4297127D64EC6_8wekyb3d8bbwe', 'LocalCache', 'Local', 'runtime');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const has = (f) => fs.stat(f).then(() => true, () => false);
const json = async (f) => JSON.parse(await fs.readFile(f, 'utf8'));
const libPath = (n) => { const [g, a, v, c] = n.split(':'); return `${g.replaceAll('.', '/')}/${a}/${v}/${a}-${v}${c ? `-${c}` : ''}.jar`; };
const KEY = { w: [0x57, 0x11], t: [0x54, 0x14], g: [0x47, 0x22], h: [0x48, 0x23], enter: [0x0d, 0x1c], f2: [0x71, 0x3c], esc: [0x1b, 0x01] };

export class Client {
  /** dir: denemenin .minecraft klasörü; shared: iki istemcinin ortak kullandığı kopya. */
  constructor({ dir, name, shared, log }) { Object.assign(this, { dir, name, shared, log, out: '' }); }
  async prepare() {
    const profile = (await json(path.join(this.dir, 'launcher_profiles.json'))).profiles.nearlan.lastVersionId;
    const top = await json(path.join(this.dir, 'versions', profile, `${profile}.json`)), base = await json(path.join(HOME, 'versions', top.inheritsFrom, `${top.inheritsFrom}.json`));
    this.version = profile;
    this.assets = path.join(this.shared, 'assets');
    if (!(await has(this.assets))) await fs.cp(path.join(HOME, 'assets'), this.assets, { recursive: true });
    const cp = new Map(), ok = (l) => !l.rules || l.rules.reduce((v, r) => (!r.os || r.os.name === 'windows' ? r.action === 'allow' : v), false);
    for (const l of [...base.libraries, ...top.libraries].filter(ok)) {
      const [g, a, , c] = l.name.split(':'), rel = l.downloads?.artifact?.path ?? libPath(l.name);
      if (c && !/^natives-windows$/.test(c)) continue;
      let f = path.join(HOME, 'libraries', rel);
      if (!(await has(f))) {
        f = path.join(this.shared, 'libraries', rel);
        if (!(await has(f))) {
          const url = l.downloads?.artifact?.url ?? new URL(rel, l.url).href, r = await fetch(url);
          if (!r.ok) throw new Error(`kitaplık inmedi: ${url}`);
          await fs.mkdir(path.dirname(f), { recursive: true });
          await fs.writeFile(f, Buffer.from(await r.arrayBuffer()));
        }
      }
      cp.set(`${g}:${a}:${c ?? ''}`, f); // yükleyicininki öncekinin yerine geçer
    }
    const jar = path.join(this.shared, `${top.inheritsFrom}.jar`);
    if (!(await has(jar))) await fs.copyFile(path.join(HOME, 'versions', top.inheritsFrom, `${top.inheritsFrom}.jar`), jar);
    Object.assign(this, { base, top, cp: [...cp.values(), jar] });
    const opt = (await fs.readFile(path.join(HOME, 'options.txt'), 'utf8').catch(() => '')).match(/^version:\d+/m)?.[0];
    await fs.writeFile(path.join(this.dir, 'options.txt'), [opt, 'onboardAccessibility:false', 'skipMultiplayerWarning:true', 'joinedFirstServer:true', 'tutorialStep:none', 'pauseOnLostFocus:false', 'soundCategory_master:0.0', 'narrator:0', 'maxFps:60', 'renderDistance:6', 'fullscreen:false', 'key_key.attack:key.keyboard.g', 'key_key.use:key.keyboard.h'].filter(Boolean).join('\n') + '\n');
  }
  async start(address = null) {
    const n = path.join(this.shared, 'natives-' + this.name), flat = (l) => l.flatMap((x) => (typeof x === 'string' ? [x] : []));
    await fs.mkdir(n, { recursive: true });
    const id = createHash('md5').update(`OfflinePlayer:${this.name}`).digest('hex');
    const vars = { auth_player_name: this.name, version_name: this.version, game_directory: this.dir, assets_root: this.assets, assets_index_name: this.base.assetIndex.id, auth_uuid: id, auth_access_token: '0', clientid: '0', auth_xuid: '0', version_type: 'test', natives_directory: n, launcher_name: 'nearlan-test', launcher_version: '1', classpath: this.cp.join(';') };
    const fill = (l) => l.map((x) => x.replace(/\$\{(\w+)\}/g, (_, k) => vars[k] ?? ''));
    const args = [...fill([...flat(this.base.arguments.jvm), ...flat(this.top.arguments?.jvm ?? [])]), '-Xmx3G', this.top.mainClass, ...fill([...flat(this.base.arguments.game), ...flat(this.top.arguments?.game ?? [])]), '--width', '854', '--height', '480', ...(address ? ['--quickPlayMultiplayer', address] : [])];
    const exe = path.join(JAVA, this.base.javaVersion.component, 'windows-x64', this.base.javaVersion.component, 'bin', 'javaw.exe');
    this.out = '';
    this.proc = spawn(exe, args, { cwd: this.dir, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const s of [this.proc.stdout, this.proc.stderr]) s.on('data', (d) => { this.out += d; });
    this.code = undefined;
    this.exited = new Promise((r) => this.proc.once('exit', (c) => { this.code = c; r(c); }));
    this.log(`   oyun açılıyor: ${this.name}${address ? ` -> ${address}` : ''}`);
  }
  async until(re, what, ms = 120000) {
    for (const end = Date.now() + ms; ;) {
      if (re.test(this.out)) return;
      if (this.code !== undefined || Date.now() > end) throw new Error(`${this.name} oyunu: beklenen olmadı: ${what} (çıkış ${this.code})\n${this.out.slice(-3500)}`);
      await sleep(200);
    }
  }
  /** steps: [['w', 1500]] tuşu basılı tutar; ['yaz', 'metin'] yazı yollar. */
  keys(steps) {
    const cmds = steps.map(([k, v = 60]) => (k === 'yaz' ? [...v].map((c) => `[void][K.N]::PostMessage($h,0x102,[IntPtr]${c.charCodeAt(0)},[IntPtr]1);Start-Sleep -m 15`).join(';')
      : `[void][K.N]::PostMessage($h,0x100,[IntPtr]${KEY[k][0]},[IntPtr]${(KEY[k][1] << 16) | 1});Start-Sleep -m ${v};[void][K.N]::PostMessage($h,0x101,[IntPtr]${KEY[k][0]},[IntPtr][int64]${0xc0000001 + KEY[k][1] * 65536})`)).join(';Start-Sleep -m 250;');
    return execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -Namespace K -Name N -MemberDefinition '[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l); [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();'; $h=(Get-Process -Id ${this.proc.pid}).MainWindowHandle; ${cmds}; "$h odak=$([K.N]::GetForegroundWindow() -eq $h)"`], { encoding: 'utf8' }).trim();
  }
  /** Yalnız bu pencerenin görüntüsü. */
  async capture(file) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    return execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Drawing; Add-Type -Namespace K -Name P -MemberDefinition '[DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h,IntPtr d,uint f); [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,int[] r); [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'; [void][K.P]::SetProcessDPIAware(); $h=(Get-Process -Id ${this.proc.pid}).MainWindowHandle; $r=New-Object int[] 4; [void][K.P]::GetWindowRect($h,$r); $b=New-Object Drawing.Bitmap ($r[2]-$r[0]),($r[3]-$r[1]); $g=[Drawing.Graphics]::FromImage($b); $d=$g.GetHdc(); $ok=[K.P]::PrintWindow($h,$d,2); $g.ReleaseHdc($d); $b.Save('${file}'); "$ok $($b.Width)x$($b.Height)"`], { encoding: 'utf8' }).trim();
  }
  async stop() { if (this.proc && this.code === undefined) { this.proc.kill(); await this.exited; } }
}
