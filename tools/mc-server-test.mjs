// Tek tık sunucuyu ve devri GERÇEK Minecraft sunucusuyla dener: Mojang'dan sunucu ve gerekiyorsa Java iner.
// Kullanım: node tools/mc-server-test.mjs --eula [--tur=vanilla|fabric] [--surum=26.2]
// --eula: Minecraft kullanım koşullarını (https://aka.ms/MinecraftEULA) kabul ediyorum. Bunu yalnız denemeyi yapan kişi verebilir.
// Her şey .deneme/mc-sunucu klasörüne iner (Java iki denemede ortaktır), iş bitince o klasör silinebilir; ağ, odadaki kişiler ve oyuncular sahtedir.
import fs from 'node:fs/promises';
import path from 'node:path';
import { getJava } from '../src/core/java.js';
import { answers } from '../src/core/agent.js';
import { readLevel } from '../src/core/level-dat.js';
import { crowd, gamer } from '../test/mc-helpers.js';
import { ROOT, until } from '../test/helpers.js';

const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
if (!process.argv.includes('--eula')) { console.log('Gerçek sunucu, Minecraft kullanım koşullarını (EULA) kabul etmeden çalışmaz: --eula'); process.exit(2); }
const type = arg('tur', 'vanilla'), want = arg('surum', null), t0 = Date.now(), cache = path.join(ROOT, '.deneme', 'mc-sunucu'), ends = [], javas = new Map();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
let failed = 0;
const check = (n, ok, extra = '') => { log(ok ? 'GECTI ' : 'KALDI ', n, extra); if (!ok) failed++; };
const said = (p, re, from = 0) => p.servers.log.slice(from).find((l) => re.test(l));
const ask = async (p, line, re, name) => { const n = p.servers.log.length; p.server.command(line); await until(() => said(p, re, Math.max(0, n - 5)), name, 20000); return said(p, re, Math.max(0, n - 5)); };

let people = [];
try {
  process.env.TEMP = process.env.TMP = path.join(cache, type);
  await fs.mkdir(process.env.TEMP, { recursive: true });
  const real = { guard: path.join(ROOT, 'src', 'core', 'server-guard.cjs'), java: (o) => { if (!javas.has(o.need)) javas.set(o.need, getJava({ ...o, roots: [...o.roots, path.join(process.env.LOCALAPPDATA, 'Packages', 'Microsoft.4297127D64EC6_8wekyb3d8bbwe', 'LocalCache', 'Local', 'runtime')], own: path.join(cache, 'java') })); return javas.get(o.need); }, specs: () => ({ total: 8, free: 6 }) };
  const { all } = await crowd({ after: (f) => ends.push(f) }, ['Ada', 'Bora'], (n, o) => gamer(n, { ...o, net: {}, real }));
  people = all;
  const [a, b] = all;
  if (type === 'fabric') {
    // Fabric API'nin gerçek dosyası; odanın mod listesi gibi verilir.
    const mc = want ?? (await a.server.versions()).find((v) => v.type === 'release').id;
    const j = await (await fetch(`https://api.modrinth.com/v2/project/fabric-api/version?game_versions=["${mc}"]&loaders=["fabric"]`, { headers: { 'user-agent': 'nearlan-test' } })).json();
    const loader = (await (await fetch(`https://meta.fabricmc.net/v2/versions/loader/${mc}`)).json())[0].loader.version;
    const share = { mc, loader, mods: j[0] ? [{ project: j[0].project_id, version: j[0].id }] : [], other: [] };
    for (const p of all) p.mods.share = () => share;
    log('fabric', mc, loader, `${share.mods.length} mod`);
  }
  b.optIn = true;
  await Promise.all(all.map((p) => p.session.setReady(true)));
  await until(() => a.state.ranking, 'ölçüm', 20000);
  a.session.host.selectHost(a.me().id);
  await until(() => a.session.agent.isHost && a.state.members.some((m) => m.standby), 'gönüllü');
  await a.start({ kind: 'yeni', name: 'Deneme', mode: 'survival', difficulty: 'easy', mc: want ?? undefined, online: false });
  check('gerçek sunucu açıldı', a.state.server.status === 'calisiyor', `Minecraft ${a.server.now.m.mc}`);
  const asked = Date.now(), replies = [];
  while (!replies.at(-1)?.[1] && Date.now() - asked < 8000) { replies.push([Date.now() - asked, await answers({ host: a.nets.at(-1).bindIp, port: a.server.now.port })]); if (!replies.at(-1)[1]) await new Promise((r) => setTimeout(r, 200)); }
  check('sunucu Minecraft gibi yanıt veriyor', replies.at(-1)[1], JSON.stringify(replies));
  await until(() => a.state.members.some((m) => m.snapNo !== null), 'ilk yedek karşıda', 60000);
  await ask(a, 'forceload add 0 0', /forceload|force load|Marked chunk|force loaded/i, 'bölge yüklendi');
  await ask(a, 'setblock 0 200 0 chest{Items:[{Slot:0b,id:"minecraft:diamond",count:5}]}', /Changed the block/i, 'sandık kondu');
  const no = a.state.mcs.anlik.no;
  await until(() => a.state.mcs.anlik.no > no + 1 && a.state.members.some((m) => m.snapNo === a.state.mcs.anlik.no), 'oyun sürerken yedek', 60000);
  check('sunucu çalışırken yedek alındı ve karşıya geçti', true, `${a.state.mcs.anlik.no}. yedek`);
  const t = Date.now();
  check('sunucu devredildi', (await a.handover.pass()) === 'Bora');
  await until(() => b.servers.status === 'calisiyor', 'karşıda açıldı', 120000);
  check('sunucu karşıda açıldı', !a.server.active, `${((Date.now() - t) / 1000).toFixed(0)} sn`);
  const chest = await ask(b, 'data get block 0 200 0 Items', /diamond|No elements|not a block entity|not loaded/i, 'sandığa bakıldı');
  check('sandıktaki eşyalar duruyor', /diamond/.test(chest) && /5/.test(chest), chest.slice(0, 160));
  await b.session.agent.stopServer();
  await until(() => a.state.server.status === 'kapali' && a.state.world, 'kapandı', 60000);
  const dir = b.worlds.entry(a.state.world.id).dir;
  const lvl = readLevel(await fs.readFile(path.join(dir, 'level.dat')));
  check('dünya kayıtlara kendi adıyla yerleşti', lvl.mc === a.state.world.mc && lvl.name === 'Deneme', JSON.stringify(lvl));
  // Var olan dünya: tek oyunculu kayıttan yeniden sunucuya, sonra geri.
  b.optIn = false;
  a.session.host.selectHost(b.me().id);
  await until(() => b.session.agent.isHost, 'Bora seçildi');
  await b.start({ kind: 'oda', online: false });
  const again = await ask(b, 'data get block 0 200 0 Items', /diamond|No elements|not a block entity|not loaded/i, 'sandığa yine bakıldı');
  await b.session.agent.stopServer();
  await until(() => a.state.server.status === 'kapali' && a.state.world.no > 1, 'yine kapandı', 60000);
  check('kayıttaki dünya yeniden açıldı; ad ve eşyalar aynı', /diamond/.test(again) && readLevel(await fs.readFile(path.join(b.worlds.entry(a.state.world.id).dir, 'level.dat'))).name === 'Deneme');
  // oshi: Minecraft'ın donanım bilgisini okurken yazdığı zararsız uyarı.
  const bad = all.flatMap((p) => p.servers.log.filter((l) => /Failed to load|corrupt|Exception/i.test(l) && !l.includes('oshi.')));
  check('sunucudan hata yok', !bad.length, bad.join(' / ').slice(0, 300));
} catch (e) {
  failed++;
  log('HATA', e.message);
  for (const p of people) log('günlük:\n' + p.servers.log.slice(-25).join('\n'), (p.notes ?? []).join('\n'));
} finally {
  for (const p of people) await p.session.agent?.stopServer?.().catch(() => {});
  for (const f of ends) await f();
  log(failed ? `${failed} sorun` : 'hepsi geçti');
  process.exit(failed ? 1 : 0);
}
