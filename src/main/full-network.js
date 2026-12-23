// Tam yerel ağ modu: sanal kartı yönetici izinli yardımcı süreç kurar. SimpleNetwork ile aynı arayüz.
import net from 'node:net';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { EasyTierCli, freePort } from '../core/easytier.js';

export class FullNetwork extends EventEmitter {
  /** launch: { exe, args } yardımcıyı başlatacak program (boru ve belirteç eklenir). */
  constructor({ binDir, launch }) {
    super();
    Object.assign(this, { binDir, launch });
    this.tun = true;
    this.pending = new Map();
    this.no = 0;
    this.programs = new Set();
  }
  get bindIp() { return this.ip; }

  async start({ room, ip, listenPort, peerPort, ports }) {
    this.ip = ip;
    if (!this.sock) await this.openHelper();
    this.rpcPort = await freePort();
    await this.call('baslat', {
      room: { networkName: room.networkName, networkSecret: room.networkSecret }, ip, listenPort, peerPort, ports, rpcPort: this.rpcPort, source: this.binDir,
    }, 120000);
    this.cli = new EasyTierCli({ binDir: this.binDir, rpcPort: this.rpcPort });
    await this.allowFile(this.launch.exe); // ölçüm portları için Windows ayrıca sormasın
  }

  async openHelper() {
    const pipe = `\\\\.\\pipe\\nearlan-${randomBytes(16).toString('hex')}`;
    const token = randomBytes(24).toString('hex');
    const server = net.createServer();
    await new Promise((res, rej) => { server.once('error', rej); server.listen(pipe, res); });
    try {
      const connected = new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error('YARDIMCI_ACILMADI')), 120000); // kullanıcı izin penceresini düşünebilir
        server.on('connection', (s) => {
          s.setEncoding('utf8');
          s.on('error', () => {});
          let rest = '', known = false;
          s.on('data', (d) => {
            rest += d;
            const lines = rest.split('\n');
            rest = lines.pop();
            for (const l of lines) {
              let m;
              try { m = JSON.parse(l); } catch { s.destroy(); return; }
              if (!known) {
                if (m.t !== 'merhaba' || m.token !== token) { s.destroy(); return; }
                known = true;
                clearTimeout(t);
                res(s);
              } else this.onMessage(m);
            }
          });
        });
        this.elevate([...this.launch.args, `--yardimci-boru=${pipe}`, `--yardimci-belirtec=${token}`]).catch((e) => { clearTimeout(t); rej(e); });
      });
      this.sock = await connected;
    } finally { server.close(); }
    this.sock.on('close', () => {
      this.sock = null;
      for (const p of this.pending.values()) p.rej(new Error('YARDIMCI_KAPANDI'));
      this.pending.clear();
      if (!this.stopping) this.emit('down');
    });
  }

  /** Windows'un yönetici izni penceresini açar. */
  elevate(args) {
    return new Promise((res, rej) => {
      const ps = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const quoted = args.map((a) => `"${a}"`).join(' ');
      const p = spawn(ps, ['-NoProfile', '-NonInteractive', '-Command',
        "try { Start-Process -FilePath $env:AE_EXE -ArgumentList $env:AE_ARGS -Verb RunAs -WindowStyle Hidden -ErrorAction Stop } catch { exit 5 }"],
      { windowsHide: true, stdio: 'ignore', env: { ...process.env, AE_EXE: this.launch.exe, AE_ARGS: quoted } });
      p.once('error', rej);
      p.once('exit', (c) => (c === 0 ? res() : rej(new Error('YONETICI_REDDEDILDI'))));
    });
  }

  onMessage(m) {
    if (m.t === 'gunluk') return this.emit('log', m.satir);
    if (m.t === 'dustu') return this.emit('down', m.kod);
    const p = this.pending.get(m.no);
    if (!p) return;
    this.pending.delete(m.no);
    if (m.hata) p.rej(new Error(m.hata)); else p.res();
  }
  call(is, veri, timeout = 45000) {
    if (!this.sock) return Promise.reject(new Error('YARDIMCI_KAPANDI'));
    const no = ++this.no;
    return new Promise((res, rej) => {
      const t = setTimeout(() => { this.pending.delete(no); rej(new Error('YARDIMCI_ZAMAN')); }, timeout);
      this.pending.set(no, { res: () => { clearTimeout(t); res(); }, rej: (e) => { clearTimeout(t); rej(e); } });
      this.sock.write(JSON.stringify({ no, is, veri }) + '\n');
    });
  }

  peers() { return this.cli.peers(); }
  setPorts(ports) { return this.call('portlar', { ports }); }
  async endpoint(proto, ip, port) { return { host: ip, port }; }
  async releaseEndpoint() {}
  allowProgram(recipe, servers) {
    return this.allowFile(recipe.calistir.dahili ? servers.runtime : path.join(servers.dir(recipe.id), recipe.calistir.program));
  }
  async allowFile(file) {
    if (this.programs.has(file)) return;
    await this.call('program', { file });
    this.programs.add(file);
  }
  /** Boruyu kapatmak yeterli: yardımcı kartı, kuralları ve süreci temizleyip çıkar. */
  async stop() {
    this.stopping = true;
    this.programs.clear();
    if (!this.sock) return;
    const { sock } = this;
    await this.call('dur', {}, 40000).catch(() => {});
    if (!sock.destroyed) { const gone = new Promise((r) => sock.once('close', r)); sock.end(); await Promise.race([gone, new Promise((r) => setTimeout(r, 3000))]); }
  }
}
