// Testlerde kullanılan sahte köprü ve ağ. Ağ, 127.0.0.x adresleriyle gerçek soket kullanır.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { deflateRawSync, crc32, gzipSync } from 'node:zlib';
import { Session, localPair } from '../src/core/session.js';
import { ServerManager } from '../src/core/server-manager.js';
import { loadRecipes } from '../src/core/recipes.js';

export const ROOT = path.resolve(import.meta.dirname, '..');
const made = [];
export const tmp = async (n) => { const d = await fs.mkdtemp(path.join(os.tmpdir(), `nearlan-${n}-`)); made.push(d); return d; };
// Testler diskte artık bırakmasın.
process.on('exit', () => { for (const d of made) try { rmSync(d, { recursive: true, force: true, maxRetries: 2 }); } catch { /* kapanan bir süreç hâlâ tutuyor olabilir */ } });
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

const LOCAL = `127.0.${1 + (process.pid % 250)}.`; // aynı anda çalışan test dosyaları birbirinin portuna çarpmasın

export class FakeNetwork extends EventEmitter {
  constructor({ tun = false, failStart = null } = {}) { super(); this.tun = tun; this.failStart = failStart; this.log = []; }
  async start({ ip }) { if (this.failStart) throw new Error(this.failStart); this.ip = ip; this.running = true; }
  get bindIp() { return LOCAL + (10 + Number(this.ip.split('.')[3])); }
  async setPorts(p) { this.ports = p; this.log.push(p); }
  async endpoint(proto, ip, port) { return { host: LOCAL + (10 + Number(ip.split('.')[3])), port }; }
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
        h.channels.push(theirs);
        b.current = mine;
        h.emit('member', { channel: theirs, path: () => ({ kind: 'dogrudan', rtt: 1 }) });
        return mine;
      };
    }
    return b;
  };
}

/** Kişiden kişiye mesaj yerine geçer: tell(kişi, mesaj) o kişinin oturumuna ulaşır. off: interneti olmayanlar */
export function fakePeers() {
  const all = new Map(), off = new Set();
  return { all, off, join(p) { const id = randomBytes(32).toString('hex'); all.set(id, p); return id; },
    tell: (from) => async (to, m) => { if (off.has(from) || off.has(to) || !all.has(to)) throw new Error('KISI_YOK'); all.get(to).session?.peerMessage(from, structuredClone(m)); } };
}

export async function makePlayer(name, { bridge, dataDir, network, retryMs = 1500, hostOptions, mode = 'basit', liveMs, peers, ...more } = {}) {
  const games = { list: [] };
  dataDir ??= await tmp(name.toLowerCase().replace(/\W/g, ''));
  const { list } = await loadRecipes({ builtinDir: path.join(ROOT, 'recipes'), userDir: path.join(dataDir, 'tarifler') });
  const servers = new ServerManager({ dataDir, builtinServer: path.join(ROOT, 'src/core/test-server.cjs') });
  const nets = [], box = {}, peerId = peers?.join(box);
  const session = new Session({
    name, mode, servers, getRecipes: () => list, createBridge: bridge, retryMs, watchMs: 40, liveMs, peerId, tell: peers?.tell(peerId), ...more,
    scanGames: async () => structuredClone(games.list), internet: async () => ({ ms: 10, jitter: 1, loss: 0 }),
    createNetwork: (m) => { const n = network?.(m) ?? new FakeNetwork(); nets.push(n); return n; },
    hostOptions: { graceMs: 400, measure: { pingCount: 12, pingInterval: 10, blastMs: 400, warmupMs: 300, capMbps: 50 }, ...hostOptions },
  });
  box.session = session;
  session.ended = null;
  session.on('ended', (w) => { session.ended = w; });
  return { session, peerId, servers, nets, games, dataDir, recipes: list, get state() { return session.agent?.room; }, me: () => session.agent.self };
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

// ---- küçük level.dat dosyası ----
const str = (s) => { const b = Buffer.from(s), l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]); };
export const tag = (type, name, body) => Buffer.concat([Buffer.from([type]), str(name), body]);
export const comp = (...k) => Buffer.concat([...k, Buffer.from([0])]);
const int = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
export function level(name, { player = 'yeni', extra = 0 } = {}) {
  const who = player === 'yeni' ? [tag(11, 'singleplayer_uuid', Buffer.concat([int(4), int(1), int(2), int(3), int(4)]))]
    : player === 'eski' ? [tag(10, 'Player', comp(tag(9, 'Inventory', Buffer.concat([Buffer.from([10]), int(2), comp(tag(8, 'id', str('minecraft:elmas'))), comp(tag(1, 'Count', Buffer.from([3])))])), tag(6, 'x', Buffer.alloc(8))))] : [];
  return gzipSync(tag(10, '', comp(tag(10, 'Data', comp(tag(3, 'DataVersion', int(4000 + extra)), ...who, tag(9, 'ServerBrands', Buffer.concat([Buffer.from([8]), int(1), str('vanilla')])), tag(10, 'Version', comp(tag(8, 'Name', str('26.4.1')))), tag(8, 'LevelName', str(name)))))));
}
