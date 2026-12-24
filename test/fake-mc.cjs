// Testlerde gerçek Minecraft sunucusunun yerine geçer: aynı satırları yazar, aynı komutları anlar, dünyaya dosya yazar.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const conf = Object.fromEntries(fs.readFileSync('server.properties', 'utf8').split('\n').map((l) => l.split(/=(.*)/).slice(0, 2)).filter((x) => x[1] !== undefined));
const world = path.join(process.cwd(), conf['level-name']), play = path.join(world, 'oynandi.txt');
if (fs.readFileSync('eula.txt', 'utf8').trim() !== 'eula=true') process.exit(3);
if (fs.existsSync('mods') && fs.readdirSync('mods').includes('cokert.jar')) {
  console.error('java.lang.RuntimeException: x\n\tat com.cokert.Ana.main(Ana.java:1)');
  process.exit(1);
}
fs.mkdirSync(path.join(world, 'region'), { recursive: true });
if (!fs.existsSync(path.join(world, 'level.dat'))) fs.copyFileSync(process.env.TEMP && process.argv[2] ? path.join(process.cwd(), '..', 'yeni-level.dat') : '', path.join(world, 'level.dat'));
const lock = fs.openSync(path.join(world, 'session.lock'), 'w');
let saving = true, count = fs.existsSync(play) ? Number(fs.readFileSync(play, 'utf8')) : 0;
const save = () => { fs.writeFileSync(play, String(count)); const f = path.join(world, 'region', 'r.0.0.mca'); const b = fs.existsSync(f) ? fs.readFileSync(f) : Buffer.alloc(256 * 1024); b.writeUInt32LE(count, 4096 * (count % 60)); fs.writeFileSync(f, b); };
const say = (t) => console.log(`[12:00:00] [Server thread/INFO]: ${t}`);
const s = net.createServer((c) => { c.on('error', () => {}); c.on('data', () => c.write('{}')); });
s.listen(Number(conf['server-port']), conf['server-ip'], () => say('Done (1.234s)! For help, type "help"'));
let rest = '';
process.stdin.on('data', (d) => {
  const lines = (rest + d).split('\n');
  rest = lines.pop();
  for (const l of lines.map((x) => x.trim())) {
    if (l === 'stop') { say('Stopping the server'); save(); fs.closeSync(lock); process.exit(0); }
    if (l === 'oyna') { count++; if (saving) save(); say(`oynandi ${count}`); }
    if (l === 'cok') process.exit(9);
    if (l === 'save-off') { saving = false; say('Automatic saving is now disabled'); }
    if (l === 'save-on') { saving = true; say('Automatic saving is now enabled'); }
    if (l.startsWith('save-all')) { save(); say('Saved the game'); }
  }
});
process.stdin.on('end', () => { save(); process.exit(0); });
