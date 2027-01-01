// Mini oyun testlerinin ortak kurulumu: sahte sunucu, içine giren oyuncular ve kısa süreler.
import fs from 'node:fs/promises';
import path from 'node:path';
import { McConsole } from '../src/core/mc-console.js';
import { McPanel } from '../src/core/mc-panel.js';
import { RoomMap } from '../src/core/room-map.js';
import { TimeMachine } from '../src/core/time-machine.js';
import { WorldMap } from '../src/core/world-map.js';
import { until } from './helpers.js';
import { crowd, gamer } from './mc-helpers.js';

export const QUICK = { stepMs: 60, nearMs: 40, minute: 400, headMs: 500, hideMs: 500, hintMs: 1700, lastMs: 300, endMs: 200, homeMs: 100, waitMs: 8000, loadMs: 30, random: () => 0 };
export async function server(t, over = {}) {
  const { all } = await crowd(t, ['Ada', 'Bora'], async (n, o) => {
    const p = await gamer(n, o);
    p.con = new McConsole({ mc: p.server, servers: p.servers });
    p.notes = [];
    p.map = new RoomMap({ dataDir: p.dataDir, mc: p.server, con: p.con, worlds: p.worlds, getAgent: () => p.session.agent, me: () => ({ ad: null, gizli: false }), saveMs: 300, lookMs: 100, settleMs: 20, tellMs: 50, map: new WorldMap({ dataDir: p.dataDir, rest: 0 }) });
    p.time = new TimeMachine({ dataDir: p.dataDir, worlds: p.worlds });
    p.panel = new McPanel({ dataDir: p.dataDir, mc: p.server, con: p.con, servers: p.servers, map: p.map, time: p.time, worlds: p.worlds, getAgent: () => p.session.agent, note: (l) => p.notes.push(l), speedMs: 600, bagMs: 300, memory: async () => 6e9, games: QUICK, crate: { loadMs: 20, random: () => 0 }, nightSec: 60, ...over });
    return p;
  });
  t.after(() => { for (const p of all) { p.panel.stop(); p.map.stop(); p.con.stop(); p.time.stop(); } });
  const [a, b] = all;
  await Promise.all(all.map((p) => p.session.setReady(true)));
  await until(() => a.state.ranking, 'ölçüm', 20000);
  a.session.host.selectHost(b.me().id);
  await until(() => b.session.agent.isHost, 'seçim');
  await b.start({ kind: 'kayit', folder: 'Ev' });
  await until(() => a.state.server.status === 'calisiyor' && b.panel.running, 'açıldı');
  const cmd = (l) => b.servers.sendCommand(l), file = (n) => fs.readFile(path.join(b.server.now.dir, n), 'utf8').catch(() => '');
  const enter = async (...names) => { for (const [i, n] of names.entries()) { cmd(`gir ${n} 10.0.0.${i + 2}`); cmd(`git ${n} ${100 + 20 * i}.5 64 7.5 0`); } await until(() => names.every((n) => b.con.people.has(n)), 'girdiler'); await until(() => b.con.rules.esya === false, 'kural'); };
  t.after(() => { if (process.env.BAK) console.log(b.notes, b.servers.log.slice(-25), G(b)); });
  return { a, b, cmd, file, enter, does: (o) => b.panel.press(o), look: () => b.panel.see({ tab: 'oyunlar' }) };
}
export const G = (b) => b.panel.games.G;

/** Oyunu panelden açar, kimseyi beklemeden başlatır. */
export const play = async (b, does, o) => { await does({ is: 'oyunAc', ...o }); await does({ is: 'oyunBasla' }); await until(() => G(b)?.phase === 'oyna', 'oyun başladı', 15000); };
/** Dakikası daha uzun süren oyunlar. */
export const LONG = { games: { ...QUICK, minute: 6000 } };
