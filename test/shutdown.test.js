import assert from 'node:assert/strict';
import test from 'node:test';
import { SafeShutdown } from '../src/core/shutdown.js';

function make(over = {}) {
  const log = [];
  let end;
  const s = new SafeShutdown({ busy: () => true, save: () => { log.push('kayit'); return new Promise((res, rej) => { end = (e) => (e ? rej(e) : res()); }); }, off: () => { log.push('kapat'); }, quit: () => { log.push('cik'); }, ...over });
  return { s, log, end: (e) => end(e) };
}

test('kapatma: bilgisayar ancak dünya kaydedilince kapanır', async () => {
  const { s, log, end } = make(), job = s.ask();
  assert.deepEqual(log, ['kayit']);
  assert.ok(s.view().off && s.view().pct < 100);
  end();
  await job;
  assert.deepEqual(log, ['kayit', 'kapat']);
  assert.equal(s.view(), null);
});

test('kapatma: "Kaydet ama kapatma" kaydı sürdürür, bilgisayarı kapatmaz', async () => {
  const { s, log, end } = make(), job = s.ask();
  s.keepOn();
  end();
  await job;
  assert.deepEqual(log, ['kayit']);
  assert.equal(s.view(), null);
});

test('kapatma: kayıt başarısızsa bilgisayar kapanmaz ve ekranda kalır', async () => {
  const { s, log, end } = make(), job = s.ask();
  end(new Error('DISK'));
  await job;
  assert.deepEqual(log, ['kayit']);
  assert.equal(s.view().failed, true);
  s.keepOn();
  assert.equal(s.view(), null);
});

test('kapatma: Windows kapanırken yalnız sunucu açıksa bekletilir', async () => {
  const a = make();
  assert.equal(a.s.hold(), true);
  assert.equal(a.s.hold(), true, 'ikinci soruda da bekler');
  a.end();
  await a.s.now.job;
  assert.deepEqual(a.log, ['kayit', 'cik']);
  assert.equal(a.s.hold(), false, 'kayıt bitti, Windows devam edebilir');
  const b = make({ busy: () => false });
  assert.equal(b.s.hold(), false);
  await b.s.ask();
  assert.deepEqual(b.log, ['kapat'], 'sunucu kapalıysa hemen kapanır');
});
