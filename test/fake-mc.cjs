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
if (fs.existsSync('mods') && fs.readdirSync('mods').includes('takilan.jar')) {
  console.error('[main/ERROR]: Failed to start the minecraft server\njava.lang.RuntimeException: x\n\tat com.takilan.Ana.main(Ana.java:1)');
  setInterval(() => {}, 1000);
  return;
}
if (fs.existsSync('mods') && fs.readdirSync('mods').includes('cakisan.jar') && !fs.readdirSync('mods').includes('recycler.jar')) {
  const b = (x) => `Reference{ResourceKey[minecraft:worldgen/biome / ${x}]=a.Biome@1}`;
  console.error(`java.lang.IllegalStateException: Feature order cycle found, involved sources: [${b('cakisan:orman')}, ${b('minecraft:plains')}, ${b('iyi:cayir')}, ${b('iyi:cayir2')}]\n\tat x.y.Z.a(Z.java:1)`);
  process.exit(1);
}
if (fs.existsSync('mods') && fs.readdirSync('mods').includes('isteyen.jar') && !fs.readdirSync('mods').includes('harita.jar')) {
  console.error("Incompatible mods found!\n\t - Mod 'İsteyen' (isteyen) 1 requires any version of harita, which is missing!");
  process.exit(1);
}
fs.mkdirSync(path.join(world, 'region'), { recursive: true });
if (!fs.existsSync(path.join(world, 'level.dat'))) fs.copyFileSync(process.env.TEMP && process.argv[2] ? path.join(process.cwd(), '..', 'yeni-level.dat') : '', path.join(world, 'level.dat'));
const lock = fs.openSync(path.join(world, 'session.lock'), 'w');
let saving = true, count = fs.existsSync(play) ? Number(fs.readFileSync(play, 'utf8')) : 0;
const save = () => { fs.writeFileSync(play, String(count)); const f = path.join(world, 'region', 'r.0.0.mca'); const b = fs.existsSync(f) ? fs.readFileSync(f) : Buffer.alloc(256 * 1024); b.writeUInt32LE(count, 4096 * (count % 60)); fs.writeFileSync(f, b); };
const say = (t) => console.log(`[12:00:00] [Server thread/INFO]: ${t}`), reply = (t) => say(`System chat: ${t}`);
const s = net.createServer((c) => { c.on('error', () => {}); c.on('data', () => c.write('{}')); });
s.listen(Number(conf['server-port']), conf['server-ip'], () => say('Done (1.234s)! For help, type "help"'));
/** Panelin ve haritanın soruları: gerçek sunucunun (26.4) yanıt biçimiyle. */
const men = new Map(), rules = { keep_inventory: false, mob_griefing: true, advance_time: true };
let level = conf.difficulty ?? 'normal';
const big = (s) => s[0].toUpperCase() + s.slice(1), dims = ['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end'], modes = ['survival', 'creative', 'adventure', 'spectator'];
function ask(l) {
  let m;
  if ((m = /^gir (\w+) (\S+)$/.exec(l))) { men.set(m[1], { pos: [0.5, 64, 0.5], d: 0, mode: 0, death: null }); say(`${m[1]}[/${m[2]}:50000] logged in with entity id 7 at (0.5, 64.0, 0.5)`); return say(`${m[1]} joined the game`); }
  if ((m = /^git (\w+) (\S+) (\S+) (\S+) (\d)$/.exec(l))) { Object.assign(men.get(m[1]), { pos: m.slice(2, 5).map(Number), d: Number(m[5]) }); return reply('oldu'); }
  if ((m = /^ol (\w+)$/.exec(l))) { const p = men.get(m[1]); p.death = { d: p.d, pos: p.pos.map(Math.floor) }; return say(`${m[1]} fell from a high place`); }
  if ((m = /^kick (\w+)/.exec(l))) { men.delete(m[1]); say(`${m[1]} lost connection: Kicked by an operator`); say(`${m[1]} left the game`); return reply(`Kicked ${m[1]}: Kicked by an operator`); }
  if (l === 'list') return reply(`There are ${men.size} of a max of 10 players online: ${[...men.keys()].join(', ')}`);
  if (l === 'difficulty') return reply(`The difficulty is ${big(level)}`);
  if ((m = /^difficulty (\w+)$/.exec(l))) { level = m[1]; return reply(`The difficulty has been set to ${big(level)}`); }
  if ((m = /^gamerule (\w+)(?: (\w+))?$/.exec(l))) {
    if (!(m[1] in rules)) { reply('Incorrect argument for command'); return reply(`${l}<--[HERE]`); }
    if (m[2]) { rules[m[1]] = m[2] === 'true'; return reply(`Game rule ${m[1]} is now set to ${m[2]}`); }
    return reply(`Game rule ${m[1]} is currently set to ${rules[m[1]]}`);
  }
  if ((m = /^gamemode (\w+) (\S+)$/.exec(l))) { for (const [n, p] of men) if (m[2] === '@a' || m[2] === n) { p.mode = modes.indexOf(m[1]); reply(`Set ${n}'s game mode to ${big(m[1])} Mode`); } return undefined; }
  if ((m = /^defaultgamemode (\w+)$/.exec(l))) return reply(`The default game mode is now ${big(m[1])} Mode`);
  if ((m = /^(op|deop) (\w+)$/.exec(l))) { fs.writeFileSync('ops.json', JSON.stringify(m[1] === 'op' ? [{ name: m[2], level: 4 }] : [])); return reply(m[1] === 'op' ? `Made ${m[2]} a server operator` : `Made ${m[2]} no longer a server operator`); }
  if ((m = /^say (.*)$/.exec(l))) return reply(`[Server] ${m[1]}`);
  if ((m = /^execute as @a run data get entity @s (\w+)$/.exec(l))) for (const [n, p] of men) {
    if (m[1] === 'LastDeathLocation' && !p.death) { reply('Found no elements matching LastDeathLocation'); continue; }
    reply(`${n} has the following entity data: ${{ Pos: () => `[${p.pos.map((x) => `${Number.isInteger(x) ? x.toFixed(1) : x}d`).join(', ')}]`, Dimension: () => `"${dims[p.d]}"`, playerGameType: () => String(p.mode), LastDeathLocation: () => `{pos: [I; ${p.death.pos.join(', ')}], dimension: "${dims[p.death.d]}"}` }[m[1]]()}`);
  }
  return undefined;
}
let rest = '';
process.stdin.on('data', (d) => {
  const lines = (rest + d).split('\n');
  rest = lines.pop();
  for (const l of lines.map((x) => x.trim())) {
    if (l === 'stop') { say('Stopping the server'); save(); fs.closeSync(lock); process.exit(0); }
    if (l === 'oyna') { count++; if (saving) save(); say(`oynandi ${count}`); }
    if (l === 'cok') process.exit(9);
    if (l === 'asil') console.error('[12:00:00] [Server thread/ERROR]: This crash report has been saved to: x.txt');
    if (l === 'konus') say('<Ada> This crash report has been saved to: burada');
    if (l === 'yavas') for (const ms of [2300, 2700, 2500]) console.log(`[12:00:00] [Server thread/WARN]: Can't keep up! Is the server overloaded? Running ${ms}ms or ${ms / 50} ticks behind`);
    if (l === 'save-off') { saving = false; reply('Automatic saving is now disabled'); }
    if (l === 'save-on') { saving = true; reply('Automatic saving is now enabled'); }
    if (l.startsWith('save-all')) { save(); reply('Saving the game (this may take a moment!)'); reply('Saved the game'); }
    ask(l);
  }
});
process.stdin.on('end', () => { save(); process.exit(0); });
