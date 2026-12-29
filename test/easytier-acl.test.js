// Açılan portların listesi: geçici hata yinelenir, sıra bozulmaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EasyTierCli } from '../src/core/easytier.js';

test('port listesi geçici hatada yinelenir, son istenen liste en sonda kalır', async () => {
  const cli = new EasyTierCli({ binDir: 'x', rpcPort: 1 }), done = [];
  let fails = 2;
  cli.run = async (args) => { if (fails-- > 0) throw new Error('EASYTIER_CLI: ACL update failed'); done.push(args[2]); };
  await Promise.all([cli.setAcl({ tcp: [40001], udp: [] }, '10.1.1.1', 1), cli.setAcl({ tcp: [40002], udp: [] }, '10.1.1.1', 1)]);
  assert.equal(done.length, 2);
  assert.match(done[0], /40001/);
  assert.match(done[1], /40002/);
});

test('hep olmuyorsa hata bildirilir, sonraki istek yine çalışır', async () => {
  const cli = new EasyTierCli({ binDir: 'x', rpcPort: 1 });
  let on = false, n = 0;
  cli.run = async () => { n++; if (!on) throw new Error('EASYTIER_CLI: ACL update failed'); return 'tamam'; };
  await assert.rejects(cli.setAcl({ tcp: [], udp: [] }, '10.1.1.1', 1), /ACL/);
  assert.equal(n, 4);
  on = true;
  assert.equal(await cli.setAcl({ tcp: [], udp: [] }, '10.1.1.1', 1), 'tamam');
});
