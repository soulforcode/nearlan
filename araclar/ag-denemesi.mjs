// Sanal ağ denemesi (yöneticisiz): aynı bilgisayarda iki ayrı EasyTier + gerçek iroh aktarıcısı.
// Kullanım: node araclar/ag-denemesi.mjs
import net from 'node:net';
import dgram from 'node:dgram';
import path from 'node:path';
import os from 'node:os';
import { generateCode, deriveRoom, memberIp } from '../src/core/code.js';
import { HostBridge, ClientBridge, describePath } from '../src/core/bridge.js';
import { SimpleNetwork, freeUdpPort } from '../src/core/easytier.js';

const binDir = path.resolve('vendor/easytier');
const workDir = path.join(os.tmpdir(), 'nearlan-deneme');
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, extra = '') => { log(ok ? 'GECTI ' : 'KALDI ', name, extra); if (!ok) failed++; };

const tcpEcho = net.createServer((s) => { s.on('error', () => {}); s.pipe(s); });
const secret = net.createServer((s) => { s.on('error', () => {}); s.end('GIZLI'); });
const udpEcho = dgram.createSocket('udp4');
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));

async function tcpAsk({ host, port }, text, ms = 6000) {
  return new Promise((res) => {
    const s = net.connect({ host, port });
    let got = '';
    const done = (v) => { clearTimeout(t); s.destroy(); res(v); };
    const t = setTimeout(() => done(got || null), ms);
    s.on('connect', () => s.write(text));
    s.on('data', (d) => { got += d; if (got.length >= text.length || got.includes('GIZLI')) done(got); });
    s.on('error', () => done(null));
    s.on('close', () => done(got || null));
  });
}
async function udpPing({ host, port }, n) {
  const s = dgram.createSocket('udp4');
  const rtts = [];
  s.on('message', (m) => rtts.push(performance.now() - Number(m.toString().split(':')[1])));
  s.on('error', () => {});
  for (let i = 0; i < n; i++) { s.send(`${i}:${performance.now()}`, port, host); await sleep(30); }
  await sleep(700);
  s.close();
  return rtts;
}

const a = new SimpleNetwork({ binDir, workDir });
const b = new SimpleNetwork({ binDir, workDir });
let host, client;
try {
  const tcpPort = await listen(tcpEcho);
  const secretPort = await listen(secret);
  await new Promise((r) => udpEcho.bind(0, '127.0.0.1', r));
  udpEcho.on('message', (m, r) => udpEcho.send(m, r.port, r.address));
  const udpPort = udpEcho.address().port;

  const room = await deriveRoom(generateCode());
  const ipA = memberIp(room.subnetByte, 1), ipB = memberIp(room.subnetByte, 2);
  const listenPort = await freeUdpPort();
  host = new HostBridge({ room, easytierPort: listenPort });
  await Promise.all([a.start({ room, ip: ipA, listenPort, ports: { tcp: [tcpPort], udp: [udpPort] } }), host.start()]);
  log('oda acildi', ipA);

  // Yanlış kodla kimlik doğrulama
  const badRoom = { ...room, authKey: Buffer.alloc(32, 7) };
  const bad = new ClientBridge({ room: badRoom });
  const rejected = new Promise((r) => host.once('rejected', () => r(true)));
  const badCh = await bad.start();
  bad.run();
  check('yanlis anahtar reddedildi', await Promise.race([rejected, sleep(8000).then(() => false)]));
  badCh.close(); bad.close();

  const joined = new Promise((r) => host.once('member', r));
  client = new ClientBridge({ room });
  const ch = await client.start();
  client.run();
  const m = await joined;
  const reply = new Promise((r) => ch.once('message', r));
  m.channel.send({ t: 'merhaba', ad: 'ğüşiöç' });
  check('oda kanali (iroh)', (await reply).ad === 'ğüşiöç', JSON.stringify(describePath(client.conn)));

  await b.start({ room, ip: ipB, peerPort: client.tunnelPort, ports: {} });
  let peers = [];
  for (let i = 0; i < 40; i++) {
    peers = (await b.peers()).filter((p) => p.ipv4?.startsWith(ipA));
    if (peers.length) break;
    await sleep(500);
  }
  check('EasyTier dugumleri birbirini gordu', peers.length === 1, JSON.stringify(peers[0] ?? null));

  const tcpEp = await b.endpoint('tcp', ipA, tcpPort);
  let echo = null;
  for (let i = 0; i < 5 && echo !== 'selam'; i++) echo = await tcpAsk(tcpEp, 'selam', 4000);
  check('izinli TCP portu', echo === 'selam', echo);
  const rtts = await udpPing(await b.endpoint('udp', ipA, udpPort), 40);
  check('izinli UDP portu', rtts.length >= 36, `${rtts.length}/40, ort ${(rtts.reduce((x, y) => x + y, 0) / rtts.length).toFixed(1)} ms`);

  const blocked = async (label, port) => {
    const r = await tcpAsk(await b.endpoint('tcp', ipA, port), 'x', 3000);
    check(`${label} kapali`, r === null, r ?? '');
  };
  await blocked('izinsiz yerel servis', secretPort);
  await blocked('dosya paylasimi (445)', 445);
  await blocked('RPC (135)', 135);
  await blocked('EasyTier yonetim portu', a.rpcPort);

  await a.setPorts({ tcp: [], udp: [] });
  await sleep(500);
  check('port calisirken kapatildi', (await tcpAsk(tcpEp, 'selam', 3000)) === null);
  await a.setPorts({ tcp: [secretPort], udp: [] });
  await sleep(500);
  check('port calisirken acildi', (await tcpAsk(await b.endpoint('tcp', ipA, secretPort), 'x', 5000)) === 'GIZLI');

  await sleep(6000);
  log('son yol', JSON.stringify((await b.peers()).map((p) => ({ ip: p.ipv4, cost: p.cost, tunel: p.tunnel_proto, nat: p.nat_type, ms: p.lat_ms }))));
} catch (e) {
  failed++;
  log('HATA', e, e.cause ?? '');
} finally {
  await Promise.allSettled([a.stop(), b.stop(), client?.close(), host?.close()]);
  tcpEcho.close(); secret.close(); udpEcho.close();
  log(failed ? `${failed} sorun` : 'hepsi gecti');
  process.exit(failed ? 1 : 0);
}
