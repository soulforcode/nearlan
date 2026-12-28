import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { McLag, Samples } from '../src/core/mc-lag.js';
import { tmp } from './helpers.js';

const jar = (file, ids, packages) => ({ file, ids: new Set(ids), packages: new Set(packages), name: file });
const event = (thread, frames) => ['jdk.ExecutionSample {', '  startTime = 12:00', `  sampledThread = "${thread}" (javaThreadId = 40)`, '  state = "STATE_RUNNABLE"', '  stackTrace = [', ...frames.map((f) => `    ${f}`), '  ]', '}'];
const jars = [jar('kurt.jar', ['kurt'], ['com.kurt.mobs']), jar('isik.jar', ['dynlights'], ['org/isik'])];
const TICK = 'net.minecraft.world.level.entity.EntityTickList.m_156910_(Consumer) line: 54';

test('lag: örnekler işlere ve modlara doğru dağılır', () => {
  const s = new Samples(jars), feed = (n, ...a) => { for (let i = 0; i < n; i++) event(...a).forEach((l) => s.line(l)); };
  feed(5, 'Server thread', ['java.util.HashMap.get(Object) line: 1', 'com.kurt.mobs.entity.Wolf.tick() line: 9', TICK]);
  feed(2, 'Server thread', ['net.minecraft.world.entity.Mob.handler$zza000$dynlights$tick(CallbackInfo) line: 1', TICK]);
  feed(2, 'Server thread', ['net.minecraft.server.ServerFunctionManager.execute() line: 2', TICK]);
  feed(1, 'Server thread', ['net.minecraft.class_3898.method_1(int) line: 3']);
  feed(50, 'Worker-Main-1', ['com.kurt.mobs.X.y() line: 1']);
  const r = s.result();
  assert.equal(r.samples, 10);
  assert.deepEqual(r.kinds, [['canli', 70], ['komut', 20], ['harita', 10]]);
  assert.deepEqual(r.mods, [{ file: 'kurt.jar', pct: 50 }, { file: 'isik.jar', pct: 20 }]);
});

test('lag: ölçüm raporu, modu sunucuda kapatma ve yeniden açma', async () => {
  const dataDir = await tmp('lag'), servers = Object.assign(new EventEmitter(), { pid: 5 });
  const mc = { now: { dir: dataDir }, skip: new Set(), placed: new Map([['kurt.jar', { title: 'Kurtlar', project: 'abcd1234' }]]) };
  const make = () => new McLag({ dataDir, mc, servers, tools: async () => 'x', index: async () => jars, take: async ({ onLine }) => { for (let i = 0; i < 30; i++) event('Server thread', ['com.kurt.mobs.X.y() line: 1', TICK]).forEach(onLine); } });
  const lag = make();
  lag.start({ speeds: [{ tps: 10, ms: 100 }] });
  assert.ok(lag.view().busy !== null);
  await lag.job;
  assert.deepEqual([lag.view().report.mods[0].title, lag.view().report.tps, lag.view().busy], ['Kurtlar', 10, null]);
  await lag.off('kurt.jar');
  assert.ok(mc.skip.has('abcd1234'));
  mc.skip.clear();
  const again = make();
  await again.load();
  assert.ok(mc.skip.has('abcd1234'), 'Nearlan yeniden açılınca da kapalı');
  await again.off('abcd1234');
  assert.equal(mc.skip.size, 0);
  assert.equal(await fs.readFile(path.join(dataDir, 'sunucular', 'kapali-modlar.json'), 'utf8'), '[]');
  await assert.rejects(again.off('baska.jar'), /ISTEK_GECERSIZ/);
  const none = new McLag({ dataDir, mc, servers, tools: async () => null });
  none.start();
  await none.job;
  assert.equal(none.view().error, 'ARAC_YOK');
});
