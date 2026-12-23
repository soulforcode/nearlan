// Testlerde kullanılan sahte köprü ve ağ. Ağ, 127.0.0.x adresleriyle gerçek soket kullanır.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { deflateRawSync, crc32 } from 'node:zlib';
import { Session, localPair } from '../src/core/session.js';
import { ServerManager } from '../src/core/server-manager.js';
import { loadRecipes } from '../src/core/recipes.js';

export const ROOT = path.resolve(import.meta.dirname, '..');
export const tmp = (n) => fs.mkdtemp(path.join(os.tmpdir(), `nearlan-${n}-`));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, what, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('beklenen olmadi: ' + what);
    await sleep(20);
  }
}

export class FakeNetwork extends EventEmitter {
  constructor({ tun = false, failStart = null } = {}) { super(); this.tun = tun; this.failStart = failStart; this.log = []; }
  async start({ ip }) { if (this.failStart) throw new Error(this.failStart); this.ip = ip; this.running = true; }
  get bindIp() { return '127.0.0.' + (10 + Number(this.ip.split('.')[3])); }
  async setPorts(p) { this.ports = p; this.log.push(p); }
  async endpoint(proto, ip, port) { return { host: '127.0.0.' + (10 + Number(ip.split('.')[3])), port }; }
  async releaseEndpoint() {}
  async peers() { return Array.from({ length: 10 }, (_, i) => ({ ipv4: this.ip.replace(/\d+$/, String(i + 1)), cost: 'p2p' })); }
  async stop() { this.running = false; }
}

/** Aynı kodla buluşan sahte köprüler. */
export function fakeHub() {
  const hosts = new Map();
  return (kind, { room }) => {
    const b = new EventEmitter();
    b.channels = [];
    b.close = async () => { hosts.get(room.code) === b && hosts.delete(room.code); for (const c of b.channels) c.close('kapandi'); };
    if (kind === 'host') b.start = async () => { hosts.set(room.code, b); };
    else {
      b.tunnelPort = 1;
      b.run = () => {};
      b.connect = b.start = async () => {
        await sleep(150); // gerçek bağlantı da anında kurulmaz
        const h = hosts.get(room.code);
        if (!h || b.offline) throw new Error('ODA_BULUNAMADI');
        const [mine, theirs] = localPair();
        b.channels.push(mine);
        b.current = mine;
        h.emit('member', { channel: theirs, path: () => ({ kind: 'dogrudan', rtt: 1 }) });
        return mine;
      };
    }
    return b;
  };
}

export async function makePlayer(name, { bridge, dataDir, network, retryMs = 1500, hostOptions, mode = 'basit', liveMs } = {}) {
  const games = { list: [] };
  dataDir ??= await tmp(name.toLowerCase().replace(/\W/g, ''));
  const { list } = await loadRecipes({ builtinDir: path.join(ROOT, 'tarifler'), userDir: path.join(dataDir, 'tarifler') });
  const servers = new ServerManager({ dataDir, builtinServer: path.join(ROOT, 'src/core/test-server.cjs') });
  const nets = [];
  const session = new Session({
    name, mode, servers, getRecipes: () => list, createBridge: bridge, retryMs, watchMs: 40, liveMs,
    scanGames: async () => structuredClone(games.list), internet: async () => ({ ms: 10, jitter: 1, loss: 0 }),
    createNetwork: (m) => { const n = network?.(m) ?? new FakeNetwork(); nets.push(n); return n; },
    hostOptions: { graceMs: 400, measure: { pingCount: 12, pingInterval: 10, blastMs: 400, warmupMs: 300, capMbps: 50 }, ...hostOptions },
  });
  session.ended = null;
  session.on('ended', (w) => { session.ended = w; });
  return { session, servers, nets, games, dataDir, recipes: list, get state() { return session.agent?.room; }, me: () => session.agent.self };
}

/** Küçük zip üretir. entries: [[ad, içerik, { symlink }]] */
export function makeZip(entries) {
  const parts = [], cd = [];
  let off = 0;
  for (const [name, content, o = {}] of entries) {
    const n = Buffer.from(name), raw = Buffer.from(content), z = deflateRawSync(raw), crc = crc32(raw);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(8, 8); l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(z.length, 18); l.writeUInt32LE(o.size ?? raw.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(o.symlink ? 0x0314 : 20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(o.size ?? raw.length, 24); c.writeUInt16LE(n.length, 28);
    if (o.symlink) c.writeUInt32LE((0o120777 << 16) >>> 0, 38);
    c.writeUInt32LE(off, 42);
    parts.push(l, n, z);
    cd.push(c, n);
    off += 30 + n.length + z.length;
  }
  const dir = Buffer.concat(cd), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10);
  e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, dir, e]);
}
