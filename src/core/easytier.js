// EasyTier'i yapılandırır, başlatır ve yerel yönetim portundan (yalnız 127.0.0.1) sorgular.
import { spawn, execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import net from 'node:net';
import dgram from 'node:dgram';
import path from 'node:path';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isListening } from './own-server.js';

/** Sanal kartın adı bununla başlar; sonuna her açılışta yeni bir ek gelir. */
export const ADAPTER_NAME = 'Nearlan';

// NAT türünü anlamak için kullanılır; bu sunucular yalnızca IP adresini görür.
const STUN = ['stun.l.google.com:19302', 'stun1.l.google.com:19302', 'stun.cloudflare.com:3478'];

const isPort = (p) => Number.isInteger(p) && p >= 1 && p <= 65535;
const q = (s) => JSON.stringify(String(s)); // TOML temel dizgileri JSON kaçışlarıyla uyumlu

export function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.once('error', rej);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  });
}

export function freeUdpPort() {
  return new Promise((res, rej) => {
    const s = dgram.createSocket('udp4');
    s.once('error', rej);
    s.bind(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  });
}

/** Gelen her şey kapalı; yalnız verilen portlar (ve ping) açık. */
export function buildAcl({ tcp = [], udp = [] } = {}, ip) {
  for (const p of [...tcp, ...udp]) if (!isPort(p)) throw new Error('GECERSIZ_PORT');
  const lines = [
    '[acl.acl_v1]',
    '[[acl.acl_v1.chains]]',
    'name = "gelen"', 'chain_type = 1', 'enabled = true', 'default_action = 2',
  ];
  let prio = 1000;
  const rule = (name, protocol, ports) => lines.push(
    '[[acl.acl_v1.chains.rules]]',
    `name = ${q(name)}`, `priority = ${prio--}`, 'enabled = true', 'action = 1',
    `protocol = ${protocol}`, `ports = [${ports.map((p) => q(p)).join(', ')}]`,
  );
  if (tcp.length) rule('oyun-tcp', 1, tcp);
  if (udp.length) rule('oyun-udp', 2, udp);
  rule('ping', 3, []);
  // Bu bilgisayar üzerinden başka ağlara geçiş yok. EasyTier herkese giden duyuruları da "geçiş" sayar;
  // oyunların LAN listesi çalışsın diye yalnızca açık UDP portlarına gelen duyurular geçer.
  lines.push('[[acl.acl_v1.chains]]', 'name = "gecis"', 'chain_type = 3', 'enabled = true', 'default_action = 2');
  if (udp.length && ip) {
    rule('duyuru', 2, udp);
    lines.push(`destination_ips = ["224.0.0.0/4", "255.255.255.255/32", ${q(ip.split('.').slice(0, 2).join('.') + '.255.255/32')}]`);
  }
  return lines.join('\n') + '\n';
}

export function buildConfig({ room, ip, listenPort, peerPort, tun, acl, adapter = ADAPTER_NAME }) {
  if (!/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip)) throw new Error('GECERSIZ_IP');
  return [
    `instance_name = "nearlan"`,
    `instance_id = ${q(randomUUID())}`,
    `hostname = ${q('o' + ip.split('.').slice(2).join('-'))}`, // takma ad ağa yazılmaz
    `ipv4 = ${q(ip + '/16')}`,
    'dhcp = false',
    `listeners = [${listenPort ? q(`udp://127.0.0.1:${listenPort}`) : ''}]`,
    `stun_servers = [${STUN.map(q).join(', ')}]`,
    'stun_servers_v6 = []',
    '[network_identity]',
    `network_name = ${q(room.networkName)}`,
    `network_secret = ${q(room.networkSecret)}`,
    ...(peerPort ? ['[[peer]]', `uri = "udp://127.0.0.1:${peerPort}"`] : []),
    '[flags]',
    `no_tun = ${!tun}`,
    ...(tun ? [`dev_name = ${q(adapter)}`] : []),
    'enable_encryption = true',
    'private_mode = true',
    'relay_network_whitelist = ""',
    'mtu = 1280', // iroh datagramına çoğunlukla bölünmeden sığsın
    'disable_upnp = true', // modemde port açılmaz
    'enable_exit_node = false',
    'accept_dns = false',
    'bind_device = false', // yerel iroh tüneline (127.0.0.1) bağlanabilmek için
    'enable_ipv6 = true',
    acl,
  ].join('\n');
}

export async function writeConfig(dir, text) {
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `ag-${randomUUID()}.toml`);
  await fs.writeFile(file, text, { mode: 0o600 });
  return file;
}

/** Süreci başlatır. Ana süreç ölürse Windows iş nesnesi (libuv) bu çocuğu da kapatır. */
export function spawnCore({ binDir, configFile, rpcPort, onLine }) {
  const child = spawn(path.join(binDir, 'easytier-core.exe'), [
    '--config-file', configFile,
    '--rpc-portal', `127.0.0.1:${rpcPort}`,
    '--rpc-portal-whitelist', '127.0.0.1/32',
    '--disable-env-parsing',
  ], {
    cwd: binDir,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { SystemRoot: process.env.SystemRoot, PATH: process.env.SystemRoot + '\\System32', TEMP: process.env.TEMP, NO_COLOR: '1' },
  });
  let rest = '';
  const feed = (d) => {
    rest += d.toString('utf8');
    const parts = rest.split(/\r?\n/);
    rest = parts.pop().slice(-4096);
    for (const l of parts) if (l.trim()) onLine?.(l);
  };
  child.stdout.on('data', feed);
  child.stderr.on('data', feed);
  return child;
}

export class EasyTierCli {
  constructor({ binDir, rpcPort }) { Object.assign(this, { binDir, rpcPort }); }
  run(args, { json = false, timeout = 8000 } = {}) {
    const full = ['-p', `127.0.0.1:${this.rpcPort}`, ...(json ? ['-o', 'json'] : []), ...args];
    return new Promise((res, rej) => {
      execFile(path.join(this.binDir, 'easytier-cli.exe'), full,
        { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' },
        (e, out, err) => {
          if (e) return rej(new Error('EASYTIER_CLI: ' + (err || e.message).trim().slice(0, 400)));
          if (!json) return res(out);
          try { res(JSON.parse(out)); } catch { rej(new Error('EASYTIER_CLI: anlasilmayan yanit')); }
        });
    });
  }
  async waitReady(timeoutMs = 20000) {
    const end = Date.now() + timeoutMs;
    for (;;) {
      try { return await this.run(['node'], { json: true, timeout: 3000 }); } catch (e) {
        if (Date.now() > end) throw e;
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  }
  peers() { return this.run(['peer'], { json: true }); }
  /** EasyTier listeyi ara sıra "ACL update failed" diye geri çevirir; kısa aralıkla yinelenir. İstekler sıraya girer ki yinelenen eski liste yenisinin üstüne yazmasın. */
  setAcl(ports, ip, wait = 400) {
    const job = (this.aclJob ?? Promise.resolve()).catch(() => {}).then(async () => {
      for (let i = 1; ; i++) {
        try { return await this.run(['acl', 'set', buildAcl(ports, ip)]); } catch (e) {
          if (i === 4) throw e;
          await new Promise((r) => setTimeout(r, wait * i));
        }
      }
    });
    this.aclJob = job;
    return job;
  }
  addForward(proto, local, dst) { return this.run(['port-forward', 'add', proto, local, dst]); }
  removeForward(proto, local, dst) { return this.run(['port-forward', 'remove', proto, local, dst]); }
}

/** Yöneticisiz (basit) modda EasyTier; tam mod aynı arayüzü yardımcı süreçle sağlar. */
export class SimpleNetwork extends EventEmitter {
  constructor({ binDir, workDir }) {
    super();
    Object.assign(this, { binDir, workDir });
    this.tun = false;
    this.forwards = new Map();
  }
  async start({ room, ip, listenPort, peerPort, ports }) {
    this.ip = ip;
    this.rpcPort = await freePort();
    // EasyTier çalışırken yapılan değişiklikleri bu dosyaya yazar; oturum bitince silinir.
    this.configFile = await writeConfig(this.workDir, buildConfig({ room, ip, listenPort, peerPort, tun: false, acl: buildAcl(ports, ip) }));
    this.child = spawnCore({ binDir: this.binDir, configFile: this.configFile, rpcPort: this.rpcPort, onLine: (l) => this.emit('log', l) });
    this.child.once('exit', (code) => { this.exited = true; if (!this.stopping) this.emit('down', code); });
    this.child.once('error', () => { this.exited = true; });
    this.cli = new EasyTierCli(this);
    try { await this.cli.waitReady(); } catch (e) { await this.stop(); throw e; }
  }
  peers() { return this.cli.peers(); }
  setPorts(ports) { return this.cli.setAcl(ports, this.ip); }
  /** Karşı tarafın portuna ulaşılacak yerel adres. */
  async endpoint(proto, ip, port, preferredLocal) {
    const key = `${proto}/${ip}:${port}`;
    const had = this.forwards.get(key);
    if (had) return { host: '127.0.0.1', port: had };
    // Bu bilgisayarda aynı portta zaten bir sunucu varsa ona dokunma, boş bir port kullan.
    if (preferredLocal && proto === 'tcp' && await isListening(['127.0.0.1'], preferredLocal)) preferredLocal = null;
    const local = preferredLocal ?? await (proto === 'udp' ? freeUdpPort() : freePort());
    await this.cli.addForward(proto, `127.0.0.1:${local}`, `${ip}:${port}`);
    this.forwards.set(key, local);
    return { host: '127.0.0.1', port: local };
  }
  async releaseEndpoint(proto, ip, port) {
    const key = `${proto}/${ip}:${port}`;
    const local = this.forwards.get(key);
    if (!local) return;
    this.forwards.delete(key);
    await this.cli.removeForward(proto, `127.0.0.1:${local}`, `${ip}:${port}`).catch(() => {});
  }
  /** Sunucuların dinleyeceği adres. */
  get bindIp() { return '127.0.0.1'; }
  async stop() {
    this.stopping = true;
    this.forwards.clear();
    if (this.child && !this.exited) {
      const gone = new Promise((r) => this.child.once('exit', r));
      this.child.kill();
      await Promise.race([gone, new Promise((r) => setTimeout(r, 4000))]);
    }
    if (this.configFile) await fs.rm(this.configFile, { force: true }); // parola diskte kalmasın
  }
}
