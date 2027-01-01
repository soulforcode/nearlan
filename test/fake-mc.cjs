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
const men = new Map(), rules = { keep_inventory: false, mob_griefing: true, advance_time: true, spawn_mobs: true, players_sleeping_percentage: 100, spawn_phantoms: true, fire_spread_radius_around_player: 128, pvp: true, immediate_respawn: false };
let lying = 0;
/** Mini oyunlar ve erzak sandığı: dünya sınırı, üstteki çubuk, etkiler, sandık. */
const border = { size: 59999968, x: 0, z: 0 }, bars = new Map(), blocks = new Map();
const stands = new Map(), mobs = [];
/** Dolu bloklar tek tek tutulur; kutu doldurma ve silme sayıyla yanıtlanır. */
const solid = new Map(), chests = new Map();
const cells = (p) => { const l = []; for (let x = p[0]; x <= p[3]; x++) for (let y = p[1]; y <= p[4]; y++) for (let z = p[2]; z <= p[5]; z++) l.push(`${x} ${y} ${z}`); return l; };
const stacks = (s) => { const l = []; let d = 0, a = 0; for (let i = 1; i < s.length - 1; i++) { if (s[i] === '{' && d++ === 0) a = i; if (s[i] === '}' && --d === 0) l.push(s.slice(a, i + 1)); } return l; }, slotNo = (n) => { const m = /^(\w+)\.(\w+)$/.exec(n); return m[1] === 'hotbar' ? Number(m[2]) : m[1] === 'inventory' ? 9 + Number(m[2]) : m[1] === 'container' ? Number(m[2]) : { feet: 100, legs: 101, chest: 102, head: 103, offhand: -106 }[m[2]]; };
const at = (list, n) => stacks(list).find((x) => new RegExp(`Slot: ?${n}b`).test(x)), put = (list, n, x) => `[${[...stacks(list).filter((y) => !new RegExp(`Slot: ?${n}b`).test(y)), ...(x ? [x.replace(/Slot: ?-?\d+b/, `Slot: ${n}b`)] : [])].join(', ')}]`;
function game(l) {
  let m;
  const note = () => fs.appendFileSync('oyun.txt', `${l}\n`), far = (a, b) => Math.hypot(...a.pos.map((v, i) => v - b.pos[i]));
  if (l === 'worldborder get') return reply(`The world border is currently ${border.size} block(s) wide`);
  if ((m = /^worldborder set (\d+)$/.exec(l))) { note(); border.size = Number(m[1]); return reply(`Set the world border to ${m[1]} block(s) wide`); }
  if ((m = /^worldborder center (\S+) (\S+)$/.exec(l))) { note(); Object.assign(border, { x: Number(m[1]), z: Number(m[2]) }); return reply(`Set the center of the world border to ${m[1]}, ${m[2]}`); }
  if ((m = /^worldborder damage amount (\S+)$/.exec(l))) { note(); return reply(`Set the world border damage to ${m[1]} per block each second`); }
  if ((m = /^bossbar add (\S+) (.*)$/.exec(l))) { note(); bars.set(m[1], JSON.parse(m[2]).text); return reply(`Created custom bossbar [${bars.get(m[1])}]`); }
  if ((m = /^bossbar remove (\S+)$/.exec(l))) { note(); return reply(bars.delete(m[1]) ? 'Removed custom bossbar [x]' : `No bossbar exists with the ID '${m[1]}'`); }
  if ((m = /^bossbar set (\S+) name (.*)$/.exec(l))) { bars.set(m[1], JSON.parse(m[2]).text); fs.appendFileSync('baslik.txt', `cubuk ${bars.get(m[1])}\n`); return reply(`Custom bossbar [${bars.get(m[1])}] has been renamed`); }
  if (/^bossbar set /.test(l)) return reply('Custom bossbar [x] has changed value to 1');
  if ((m = /^effect (give|clear) (\w+) (\S+)/.exec(l))) { note(); return reply(m[1] === 'give' ? `Applied effect ${m[3]} to ${m[2]}` : "Target doesn't have the requested effect"); }
  if ((m = /^title (\w+) (title|subtitle) (.*)$/.exec(l))) { fs.appendFileSync('baslik.txt', `${m[1]} ${m[2]} ${JSON.parse(m[3]).text}\n`); return reply(`Showing new ${m[2]} for ${m[1]}`); }
  if ((m = /^title (\w+) times/.exec(l))) return reply(`Changed title display times for ${m[1]}`);
  if ((m = /^execute as (\w+) at @s run playsound (\S+)/.exec(l))) return reply(`Played sound ${m[2]} to ${m[1]}`);
  if ((m = /^execute in (\S+) run tp (\w+) (\S+) (\S+) (\S+)/.exec(l))) { note(); const p = men.get(m[2]); if (!p) return reply('No entity was found'); Object.assign(p, { pos: m.slice(3, 6).map(Number), d: dims.indexOf(m[1]) }); return reply(`Teleported ${m[2]} to ${m[3]}, ${m[4]}, ${m[5]}`); }
  if ((m = /^execute at (\w+) if entity @a\[name=(\w+),distance=\.\.(\S+)\]$/.exec(l))) { const [a, b] = [men.get(m[1]), men.get(m[2])]; return reply(a && b && a.d === b.d && far(a, b) <= Number(m[3]) ? 'Test passed, count: 1' : 'Test failed'); }
  if ((m = /^summon minecraft:armor_stand (\S+) (\S+) (\S+) \{Tags:\["(\w+)"/.exec(l))) { note(); stands.set(m[4], m.slice(1, 4).map(Number)); return reply('Summoned new Armor Stand'); }
  if ((m = /^summon (\S+) (\S+) (\S+) (\S+) \{Tags:\["nearlan_dalga"/.exec(l))) { note(); if (/bozuk/.test(m[1])) return reply('Unable to summon entity'); mobs.push(m[1]); return reply('Summoned new Zombie'); }
  if (l === 'execute if entity @a[tag=nearlan_yok]') return reply('Test failed');
  if (l === 'execute if entity @e[tag=nearlan_dalga]') return reply(mobs.length ? `Test passed, count: ${mobs.length}` : 'Test failed');
  if (/^kill @e\[tag=nearlan_dalga\]$/.test(l)) { note(); const n = mobs.splice(0).length; return reply(n ? `Killed ${n} entities` : 'No entity was found'); }
  if ((m = /^oldur (\d+)$/.exec(l))) { mobs.splice(0, Number(m[1])); return undefined; }
  if ((m = /^fill (\S+) (\S+) (\S+) (\S+) (\S+) (\S+) minecraft:(\w+)(?: (keep|replace minecraft:(\w+)))?$/.exec(l))) {
    if (!/ sessiz$/.test(l)) note();
    if (fs.existsSync('yuklenmedi.txt')) return reply('That position is not loaded');
    let n = 0;
    for (const c of cells(m.slice(1, 7).map(Number))) { const was = solid.get(c) ?? (blocks.has(c) ? 'chest' : 'air'); if ((m[8] === 'keep' && was !== 'air') || (m[9] && was !== m[9]) || was === m[7]) continue; n++; if (m[7] === 'air') { solid.delete(c); blocks.delete(c); chests.delete(c); } else solid.set(c, m[7]); }
    fs.writeFileSync('bloklar.txt', String(solid.size));
    return reply(n ? `Successfully filled ${n} block(s)` : 'No blocks were filled');
  }
  if ((m = /^dag (\S+ \S+ \S+)$/.exec(l))) { solid.set(m[1], 'stone'); return undefined; }
  if ((m = /^loot insert (\S+ \S+ \S+) loot (\S+)$/.exec(l))) { note(); if (!chests.has(m[1])) return reply('The target block is not a container'); if (m[2].endsWith('bos')) return reply('Dropped 0 items from loot table x'); const had = stacks(chests.get(m[1])).length; for (let i = 0; i < 3 && had + i < 24; i++) chests.set(m[1], put(chests.get(m[1]), had + i, `{Slot: 0b, id: "${m[2].split(':')[0]}:esya${i}", count: 2}`)); return reply(`Dropped 6 items from loot table ${m[2]}`); }
  if ((m = /^data get block (\S+ \S+ \S+) Items$/.exec(l))) return reply(chests.has(m[1]) ? `${m[1].replaceAll(' ', ', ')} has the following block data: ${chests.get(m[1])}` : 'The target block is not a block entity');
  if ((m = /^item replace block (\S+ \S+ \S+) (\S+) with (\S+)(?: (\d+))?$/.exec(l))) { note(); chests.set(m[1], put(chests.get(m[1]), slotNo(m[2]), `{Slot: 0b, id: "${m[3]}", count: ${m[4] ?? 1}}`)); return reply('Replaced a slot at x with [y]'); }
  if ((m = /^item replace block (\S+ \S+ \S+) (\S+) from entity (\w+) (\S+)$/.exec(l))) { chests.set(m[1], put(chests.get(m[1]), slotNo(m[2]), at(men.get(m[3]).inv, slotNo(m[4])))); return reply('Replaced a slot at x with [y]'); }
  if ((m = /^item replace entity (\w+) (\S+) from block (\S+ \S+ \S+) (\S+)$/.exec(l))) { if (!chests.has(m[3]) || !men.has(m[1])) return reply('Source position is not a container'); men.get(m[1]).inv = put(men.get(m[1]).inv, slotNo(m[2]), at(chests.get(m[3]), slotNo(m[4]))); return reply('Replaced a slot on x with [y]'); }
  if ((m = /^clear (\w+)$/.exec(l))) { note(); men.get(m[1]).inv = '[]'; return reply('Removed 3 item(s) from player x'); }
  if ((m = /^setblock (\S+ \S+ \S+) minecraft:(\w+)( keep)?$/.exec(l)) && m[2] !== 'chest') { note(); if (m[2] === 'air') { blocks.delete(m[1]); chests.delete(m[1]); } else { blocks.set(m[1], `minecraft:${m[2]}`); if (m[2] === 'barrel') chests.set(m[1], '[]'); if (m[2] === 'sea_lantern') solid.set(m[1], m[2]); } return reply(`Changed the block at ${m[1]}`); }
  if ((m = /^execute if data entity (\w+) SelectedItem$/.exec(l))) return reply(at(men.get(m[1])?.inv ?? '[]', 0) ? 'Test passed, count: 1' : 'Test failed');
  if (/^(tag|spreadplayers .*nearlan_oyun|execute at \w+ run particle|execute as @e\[type=minecraft:item)/.test(l)) { note(); return undefined; }
  if ((m = /^execute at (\w+) run playsound/.exec(l))) return reply('Played sound x to y');
  if ((m = /^spreadplayers (\S+) (\S+) 0 6 false @e/.exec(l))) { const tag = /tag=(\w+)/.exec(l)[1]; if (fs.existsSync('deniz.txt')) return reply('Could not spread 1 entity/entities around 0, 0 (too many entities for space - try using spread of at most 0.0)'); stands.set(tag, [Number(m[1]) + 2.5, 71, Number(m[2]) - 1.5]); return reply(`Spread 1 player(s) around ${m[1]}, ${m[2]} with an average distance of 0.00 blocks apart`); }
  if ((m = /^data get entity @e\[type=minecraft:armor_stand,tag=(\w+),limit=1\] Pos$/.exec(l))) { const stand = stands.get(m[1]); return reply(stand ? `Armor Stand has the following entity data: [${stand.map((v) => `${Number.isInteger(v) ? v.toFixed(1) : v}d`).join(', ')}]` : 'No entity was found'); }
  if ((m = /^setblock (\S+ \S+ \S+) (minecraft:chest)$/.exec(l))) { note(); blocks.set(m[1], m[2]); chests.set(m[1], '[]'); return reply(`Changed the block at ${m[1].replaceAll(' ', ', ')}`); }
  if ((m = /^execute if block (\S+ \S+ \S+) (\S+)$/.exec(l))) return reply(blocks.get(m[1]) === m[2] ? 'Test passed' : 'Test failed');
  if ((m = /^kill @e\[type=minecraft:armor_stand,tag=(\w+)/.exec(l))) { stands.delete(m[1]); return reply('Killed Armor Stand'); }
  if ((m = /^tellraw @a (.*)$/.exec(l))) { fs.appendFileSync('baslik.txt', `herkes > ${JSON.parse(m[1]).text}\n`); return undefined; }
  if ((m = /^de (\w+) (.*)$/.exec(l))) return say(`<${m[1]}> ${m[2]}`);
  return undefined;
}
let level = conf.difficulty ?? 'normal', ms = 20, frozen = false;
const big = (s) => s[0].toUpperCase() + s.slice(1), dims = ['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end'], modes = ['survival', 'creative', 'adventure', 'spectator'];
function ask(l) {
  let m;
  if ((m = /^gir (\w+) (\S+)$/.exec(l))) { men.set(m[1], { pos: [0.5, 64, 0.5], d: 0, mode: 0, death: null, inv: '[]', ender: '[]' }); say(`${m[1]}[/${m[2]}:50000] logged in with entity id 7 at (0.5, 64.0, 0.5)`); return say(`${m[1]} joined the game`); }
  if ((m = /^git (\w+) (\S+) (\S+) (\S+) (\d)$/.exec(l))) { Object.assign(men.get(m[1]), { pos: m.slice(2, 5).map(Number), d: Number(m[5]) }); return reply('oldu'); }
  if ((m = /^ol (\w+)$/.exec(l))) { const p = men.get(m[1]); p.death = { d: p.d, pos: p.pos.map(Math.floor) }; p.inv = '[]'; return say(`${m[1]} fell from a high place`); }
  if ((m = /^dus (\w+)$/.exec(l))) { men.delete(m[1]); say(`${m[1]} lost connection: Disconnected`); return say(`${m[1]} left the game`); }
  if ((m = /^bak (\w+) (\S+)$/.exec(l))) { men.get(m[1]).yaw = Number(m[2]); return undefined; }
  if ((m = /^execute as (\w+) run data get entity @s (Pos|Rotation|Dimension|playerGameType|Health)$/.exec(l))) { const p = men.get(m[1]); return p && reply(`${m[1]} has the following entity data: ${{ Pos: `[${p.pos.map((x) => `${Number.isInteger(x) ? x.toFixed(1) : x}d`).join(', ')}]`, Rotation: `[${(p.yaw ?? 0).toFixed(1)}f, 3.5f]`, Dimension: `"${dims[p.d]}"`, playerGameType: p.mode, Health: p.out ? '0.0f' : '20.0f' }[m[2]]}`); }
  if ((m = /^(yat|kalk) (\w+)$/.exec(l))) { men.get(m[2]).out = m[1] === 'yat'; return undefined; } // ölüm ekranında durur, yeniden canlanır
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
    fs.appendFileSync('acik.txt', `${l}\n`);
    if (fs.existsSync('zaten.txt') && m[1] === 'add') return reply('No chunks were marked for force loading');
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
    reply(`${n} has the following entity data: ${{ Pos: () => `[${p.pos.map((x) => `${Number.isInteger(x) ? x.toFixed(1) : x}d`).join(', ')}]`, Dimension: () => `"${dims[p.d]}"`, playerGameType: () => String(p.mode), Rotation: () => `[${(p.yaw ?? 0).toFixed(1)}f, 3.5f]`, LastDeathLocation: () => `{pos: [I; ${p.death.pos.join(', ')}], dimension: "${dims[p.death.d]}"}` }[m[1]]()}`);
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
    game(l);
  }
});
process.stdin.on('end', () => { save(); process.exit(0); });
