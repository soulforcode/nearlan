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
for (const id of ['ekranci', 'pencere', 'bloklu']) if (fs.existsSync('mods') && fs.readdirSync('mods').includes(`${id}.jar`)) {
  fs.appendFileSync(path.join(process.cwd(), '..', 'cokmeler.txt'), `${id}\n`);
  console.error(`java.lang.RuntimeException: Could not execute entrypoint stage 'main' due to errors, provided by '${id}'!\nCaused by: java.lang.RuntimeException: Cannot load class net.minecraft.client.gui.screens.Screen in environment type SERVER\n\tat com.${id}.Ana.main(Ana.java:1)`);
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
const men = new Map(), rules = { keep_inventory: false, mob_griefing: true, advance_time: true, spawn_mobs: true, players_sleeping_percentage: 100, spawn_phantoms: true, fire_spread_radius_around_player: 128, pvp: true };
let lying = 0;
let level = conf.difficulty ?? 'normal', ms = 20, frozen = false;
const big = (s) => s[0].toUpperCase() + s.slice(1), dims = ['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end'], modes = ['survival', 'creative', 'adventure', 'spectator'];
function ask(l) {
  let m;
  if ((m = /^gir (\w+) (\S+)$/.exec(l))) { men.set(m[1], { pos: [0.5, 64, 0.5], d: 0, mode: 0, death: null, inv: '[]', ender: '[]' }); say(`${m[1]}[/${m[2]}:50000] logged in with entity id 7 at (0.5, 64.0, 0.5)`); return say(`${m[1]} joined the game`); }
  if ((m = /^git (\w+) (\S+) (\S+) (\S+) (\d)$/.exec(l))) { Object.assign(men.get(m[1]), { pos: m.slice(2, 5).map(Number), d: Number(m[5]) }); return reply('oldu'); }
  if ((m = /^ol (\w+)$/.exec(l))) { const p = men.get(m[1]); p.death = { d: p.d, pos: p.pos.map(Math.floor) }; p.inv = '[]'; return say(`${m[1]} fell from a high place`); }
  if ((m = /^dus (\w+)$/.exec(l))) { men.delete(m[1]); say(`${m[1]} lost connection: Disconnected`); return say(`${m[1]} left the game`); }
  if ((m = /^bak (\w+) (\S+)$/.exec(l))) { men.get(m[1]).yaw = Number(m[2]); return undefined; }
  if ((m = /^execute as (\w+) run data get entity @s (Pos|Rotation|Dimension)$/.exec(l))) { const p = men.get(m[1]); return p && reply(`${m[1]} has the following entity data: ${{ Pos: `[${p.pos.map((x) => `${Number.isInteger(x) ? x.toFixed(1) : x}d`).join(', ')}]`, Rotation: `[${(p.yaw ?? 0).toFixed(1)}f, 3.5f]`, Dimension: `"${dims[p.d]}"` }[m[2]]}`); }
  if ((m = /^title (\w+) actionbar (.*)$/.exec(l))) { fs.appendFileSync('baslik.txt', `${m[1]} ${JSON.parse(m[2]).text ?? ''}\n`); return reply(`Showing new actionbar title for ${m[1]}`); }
  if ((m = /^tellraw (\w+) (.*)$/.exec(l))) { fs.appendFileSync('baslik.txt', `${m[1]} > ${JSON.parse(m[2]).text}\n`); return undefined; }
  if ((m = /^kick (\w+)/.exec(l))) { men.delete(m[1]); say(`${m[1]} lost connection: Kicked by an operator`); say(`${m[1]} left the game`); return reply(`Kicked ${m[1]}: Kicked by an operator`); }
  if ((m = /^ekle (\w+) (inv|ender) (.*)$/.exec(l))) { const p = men.get(m[1]); p[m[2]] = p[m[2]] === '[]' ? `[${m[3]}]` : `${p[m[2]].slice(0, -1)}, ${m[3]}]`; return undefined; }
  if ((m = /^esya (\w+) (inv|ender) (.*)$/.exec(l))) { men.get(m[1])[m[2]] = m[3]; return undefined; }
  if ((m = /^data get entity (\w+) (\w+)$/.exec(l))) { const p = men.get(m[1]), v = p && { Inventory: p.inv, EnderItems: p.ender }[m[2]]; return reply(!p ? 'No entity was found' : v ? `${m[1]} has the following entity data: ${v}` : `Found no elements matching ${m[2]}`); }
  if ((m = /^execute as @a run data get entity @s (\w+) (\d+)$/.exec(l))) { for (const n of men.keys()) reply(`${m[1]} on ${n} after scale factor of ${m[2]}.00 is ${{ Health: 17.5, foodLevel: 14, XpLevel: 31 }[m[1]] * m[2]}`); return undefined; }
  if (l === 'execute as @a run data get entity @s Inventory') { for (const [n, p] of men) reply(`${n} has the following entity data: ${p.inv}`); return undefined; }
  if (l === 'execute if entity @e') return reply('Test passed, count: 312');
  if ((m = /^yerde (\d+)$/.exec(l))) { lying = Number(m[1]); return undefined; }
  if (l === 'execute if entity @e[type=item,tag=!nearlan_olum]') return reply(lying ? `Test passed, count: ${lying}` : 'Test failed');
  if (l === 'kill @e[type=item,tag=!nearlan_olum]') { const n = lying; lying = 0; return reply(`Killed ${n} entities`); }
  if (l === 'execute if entity @e[type=item]') return reply('Test failed');
  if ((m = /^forceload (add|remove) (-?\d+) (-?\d+) (-?\d+) (-?\d+)$/.exec(l))) {
    const [a, b, c, d] = m.slice(2).map((x) => Math.floor(Number(x) / 16)), n = (c - a + 1) * (d - b + 1);
    if (m[1] === 'add') for (let x = a; x <= c; x++) for (let z = b; z <= d; z++) { // oluşturulan parçanın bölge dosyasındaki yeri dolar
      const f = path.join(world, 'region', `r.${x >> 5}.${z >> 5}.mca`), r = fs.existsSync(f) ? fs.readFileSync(f) : Buffer.alloc(8192);
      r.writeUInt32BE(0x00000201, (((z & 31) * 32) + (x & 31)) * 4);
      fs.writeFileSync(f, r);
    }
    return reply(`${m[1] === 'add' ? 'Marked' : 'Unmarked'} ${n} chunks in minecraft:overworld from [${a}, ${b}] to [${c}, ${d}] to be force loaded`);
  }
  if (/^execute if loaded /.test(l)) return reply('Test passed');
  if (l === 'time query day') return reply('The time is 12');
  if (l === 'time query daytime') return reply('The time is 6000');
  if ((m = /^hiz (\d+)$/.exec(l))) { ms = Number(m[1]); return undefined; }
  if (l === 'tick query') { reply('The game is running normally'); reply('Target tick rate: 20.0 per second.'); reply(`Average time per tick: ${ms.toFixed(1)}ms (Target: 50.0ms)`); return reply('Percentiles: P50: 1.0ms P95: 2.0ms P99: 3.0ms, sample: 100'); }
  if ((m = /^give (\w+) (.*) (\d+)$/.exec(l))) return reply(`Gave ${m[3]} [${m[2]}] to ${m[1]}`);
  if ((m = /^item replace entity (\w+) (\S+) with minecraft:air$/.exec(l))) { men.get(m[1]).inv = '[]'; return reply(`Replaced a slot on ${m[1]} with [Air]`); }
  if ((m = /^tp (\w+) (\w+)$/.exec(l))) return reply(`Teleported ${m[1]} to ${m[2]}`);
  if (l === 'list') return reply(`There are ${men.size} of a max of 10 players online: ${[...men.keys()].join(', ')}`);
  if (l === 'difficulty') return reply(`The difficulty is ${big(level)}`);
  if ((m = /^difficulty (\w+)$/.exec(l))) { level = m[1]; return reply(`The difficulty has been set to ${big(level)}`); }
  if ((m = /^gamerule (\w+)(?: (\w+))?$/.exec(l))) {
    if (!(m[1] in rules)) { reply('Incorrect argument for command'); return reply(`${l}<--[HERE]`); }
    if (m[2]) { rules[m[1]] = JSON.parse(m[2]); return reply(`Game rule ${m[1]} is now set to ${m[2]}`); }
    return reply(`Game rule ${m[1]} is currently set to ${rules[m[1]]}`);
  }
  if ((m = /^gamemode (\w+) (\S+)$/.exec(l))) { for (const [n, p] of men) if (m[2] === '@a' || m[2] === n) { p.mode = modes.indexOf(m[1]); reply(`Set ${n}'s game mode to ${big(m[1])} Mode`); } return undefined; }
  if ((m = /^defaultgamemode (\w+)$/.exec(l))) return reply(`The default game mode is now ${big(m[1])} Mode`);
  if ((m = /^(op|deop) (\w+)$/.exec(l))) { fs.writeFileSync('ops.json', JSON.stringify(m[1] === 'op' ? [{ name: m[2], level: 4 }] : [])); return reply(m[1] === 'op' ? `Made ${m[2]} a server operator` : `Made ${m[2]} no longer a server operator`); }
  if ((m = /^scoreboard objectives (add|remove|modify) (\w+)/.exec(l))) return reply({ add: `Created new objective [${m[2]}]`, remove: `Removed objective [${m[2]}]`, modify: `Changed the render type of objective [${m[2]}]` }[m[1]]);
  if ((m = /^scoreboard objectives setdisplay list (\w+)$/.exec(l))) return reply(`Set display slot list to show objective [${m[1]}]`);
  if ((m = /^scoreboard players set (\w+) (\w+) (\d+)$/.exec(l))) return reply(`Set [${m[2]}] for ${m[1]} to ${m[3]}`);
  if ((m = /^say (.*)$/.exec(l))) return reply(`[Server] ${m[1]}`);
  if ((m = /^execute as @a run data get entity @s (\w+)$/.exec(l))) for (const [n, p] of men) {
    if (m[1] === 'equipment') { reply('Found no elements matching equipment'); continue; }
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
    if (l === 'don') frozen = true;
    if (l === 'cozul') frozen = false;
    if (frozen && l !== 'stop') continue;
    if (l === 'stop') { say('Stopping the server'); save(); fs.closeSync(lock); process.exit(0); }
    if (l === 'oyna') { count++; if (saving) save(); say(`oynandi ${count}`); }
    if (l === 'cok') process.exit(9);
    if (l === 'bellek') { console.error('java.lang.OutOfMemoryError: Java heap space'); save(); process.exit(1); }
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
