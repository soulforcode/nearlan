// Hareketli profil fotoğrafları: denetim, kişiden kişiye iniş, temizlik.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { Moving } from '../src/core/moving.js';
import { FRAMES, MAX_SHEET, SHEET, cleanFrame, cleanMove, isSheet } from '../src/core/photo.js';
import { tmp } from './helpers.js';

const sheet = (fill = 1, size = SHEET, length = 900) => { const b = Buffer.alloc(length, fill); Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, size >> 8, size & 255, size >> 8, size & 255, 3]).copy(b); return b; };
const sha = (b) => createHash('sha256').update(b).digest('hex');

test('yalnız bilinen çerçeveler ve doğru ölçüde kareler geçer', () => {
  for (const f of FRAMES) assert.equal(cleanFrame(f), f);
  for (const bad of ['yok', 'altin ', 'x;}', null, 5, ['altin']]) assert.equal(cleanFrame(bad), null);
  assert.ok(isSheet(sheet()));
  for (const bad of [sheet(1, 4000), sheet(1, 128), sheet(1, SHEET, MAX_SHEET + 1), Buffer.alloc(900), 'x', null]) assert.ok(!isSheet(bad));
  const key = 'a'.repeat(64);
  assert.deepEqual(cleanMove({ key, ms: 900, x: 1 }), { key, ms: 900 });
  for (const bad of [null, { key }, { key, ms: 0 }, { key, ms: 9000 }, { key, ms: '900' }, { key: '../' + key, ms: 900 }]) assert.equal(cleanMove(bad), null);
});

test('odadakinin fotoğrafı kendisinden iner; bozuk olan alınmaz, odadan çıkınca silinir', async () => {
  const mine = sheet(1), theirs = sheet(2), asked = [];
  let now = 1000, answer = theirs, changed = 0;
  const m = new Moving({ dataDir: await tmp('hareketli'), mine: () => sha(mine), now: () => now, changed: () => changed++, fetch: async (peer, req, { dest, maxSize }) => { asked.push([peer, req.ozet, maxSize]); if (!answer) throw new Error('kopuk'); await fs.writeFile(dest, answer); } });
  await m.load();
  assert.equal(await m.add(mine), sha(mine));
  await assert.rejects(m.add(Buffer.from('<svg>'.repeat(100))), /RESIM_BOZUK/);
  assert.equal((await m.serve(sha(mine))).size, mine.length);
  await assert.rejects(m.serve(sha(theirs)), /YOK/);
  const list = [{ key: sha(theirs), peer: 'p' }, { key: 'x', peer: 'p' }, { key: 'b'.repeat(64), peer: null }];
  answer = sheet(3);
  await m.want(list);
  assert.deepEqual([m.has(sha(theirs)), asked, changed], [false, [['p', sha(theirs), MAX_SHEET]], 0]);
  answer = theirs;
  await m.want(list);
  assert.equal(asked.length, 1, 'hemen yeniden denenmez');
  now += 20000;
  await m.want(list);
  await m.want(list);
  assert.deepEqual([m.has(sha(theirs)), asked.length, changed], [true, 2, 1]);
  assert.ok((await m.get(sha(theirs))).equals(theirs));
  await assert.rejects(m.serve(sha(theirs)), /YOK/, 'başkasınınki dağıtılmaz');
  await m.clear();
  assert.deepEqual(await fs.readdir(m.dir), [sha(mine) + '.jpg']);
  await fs.writeFile(m.file(sha(mine)), 'bozuk');
  assert.equal(await m.get(sha(mine)), null);
  // Gelmeyen üç denemeden sonra bırakılır
  answer = null;
  for (let i = 0; i < 6; i++) { now += 20000; await m.want(list); }
  assert.equal(asked.length, 5);
});
