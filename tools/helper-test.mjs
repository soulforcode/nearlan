// Yardımcıyı yönetici izni istemeden başlatır; hangi adıma kadar gittiğini gösterir.
// İzin olmadığı için kart kurulamaz; amaç bağlantıyı ve ilk adımları görmektir.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { FullNetwork } from '../src/main/full-network.js';
import { deriveRoom, generateCode } from '../src/core/code.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const dev = process.argv.includes('--gelistirme');
const exe = path.join(ROOT, dev ? 'node_modules/electron/dist/electron.exe' : 'paket/Nearlan-win32-x64/Nearlan.exe');
const n = new FullNetwork({ binDir: path.join(ROOT, 'vendor/easytier'), launch: { exe, args: dev ? [ROOT] : [] } });
const t = Date.now(), log = (...a) => console.log(((Date.now() - t) / 1000).toFixed(1), ...a);
n.elevate = async (args) => {
  const c = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  for (const s of [c.stdout, c.stderr]) s.on('data', (d) => log('yardimci>', String(d).trim()));
  c.on('exit', (x) => log('yardimci cikti', x));
};
n.on('log', (l) => log('gunluk', l));
n.on('down', (c) => log('dustu', c));
const orig = n.onMessage.bind(n);
n.onMessage = (m) => { if (m.t !== 'gunluk') log('mesaj', JSON.stringify(m).slice(0, 500)); orig(m); };
const room = await deriveRoom(generateCode());
setTimeout(() => { log('sure doldu'); process.exit(2); }, 40000);
try {
  await n.start({ room, ip: `10.${room.subnetByte}.0.2`, peerPort: 45999, ports: { tcp: [], udp: [] } });
  log('basladi');
} catch (e) { log('HATA', e.message); }
await n.stop();
await new Promise((r) => setTimeout(r, 5000));
process.exit(0);
