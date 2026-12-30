// CorgiLib'in belleği dolduran listesi: sunucudaki kopya düzelir, dünyadaki tekrarlar silinir, başka hiçbir şey değişmez.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { cleanRegion, cleanWorld, dropRepeats, renameField, splitLists } from '../src/core/corgi-fix.js';
import { readZipEntries, readZipFile } from '../src/core/download.js';
import { eachChunk, WorldScan } from '../src/core/world-scan.js';
import { makeZip, tmp } from './helpers.js';

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; }, i32 = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
const str = (s) => Buffer.concat([u16(Buffer.byteLength(s)), Buffer.from(s)]), tag = (t, name, ...body) => Buffer.concat([Buffer.from([t]), str(name), ...body]), END = Buffer.from([0]);
const cls = (...words) => Buffer.concat([Buffer.from('cafebabe00000041', 'hex'), u16(words.length + 3), ...words.map((w) => Buffer.concat([Buffer.from([1]), str(w)])), Buffer.from([5]), Buffer.alloc(8), Buffer.from('kuyruk')]);
const pos = ([x, y, z]) => Buffer.concat([tag(3, 'X', i32(x)), tag(3, 'Y', i32(y)), tag(3, 'Z', i32(z)), END]), arr = (p) => Buffer.concat([i32(3), ...p.map(i32)]);
const list = (l, type = 10) => tag(9, 'scheduled_random_ticks_v2', Buffer.from([type]), i32(l.length), Buffer.concat(l.map(type === 10 ? pos : arr)));
const chunk = (l, type) => Buffer.concat([Buffer.from([10, 0, 0]), tag(3, 'DataVersion', i32(3465)), tag(10, 'corgilib', list(l, type), END), tag(8, 'son', str('ev')), END]);
const twice = (l, n) => { let o = l; for (let i = 0; i < n; i++) o = [...o, ...o]; return o; }, FEW = [[1, 64, 2], [3, 70, -4], [1, 64, 3]];

test('corgilib: alan adı yalnız çakışıyorsa ve yalnız CorgiLib\'de değişir, jar açılır kalır', async () => {
  const dir = await tmp('corgi'), a = path.join(dir, 'corgilib.jar'), b = path.join(dir, 'agac.jar'), A = 'corgitaco/corgilib/mixin/chunk/MixinChunkAccess.class', T = 'dev/corgitaco/ohthetreesyoullgrow/mixin/chunk/MixinChunkAccess.class';
  const put = (f, name, c, extra = []) => fs.writeFile(f, makeZip([['ilk.txt', 'ilk'], [name, c], ['son.txt', 'son'.repeat(100)], ...extra])), before = cls('x', 'scheduledRandomTick', 'scheduledRandomTicks');
  assert.deepEqual(renameField(before), cls('x', 'corgiLib$scheduledRandomTick', 'scheduledRandomTicks'));
  assert.equal(renameField(cls('scheduledRandomTicks')), null);
  await put(b, T, before);
  await put(a, A, before);
  assert.equal(await splitLists(a, b), true);
  const fh = await fs.open(a), all = await readZipEntries(fh), text = async (n) => readZipFile(fh, all.find((x) => x.name === n));
  assert.deepEqual([all.length, String(await text('ilk.txt')), String(await text('son.txt'))], [3, 'ilk', 'son'.repeat(100)]);
  assert.ok((await text(A)).equals(renameField(before)));
  await fh.close();
  assert.equal(await splitLists(a, b), false); // ikinci kez dokunulmaz
  const same = async () => { const x = await fs.readFile(a); assert.equal(await splitLists(a, b), false); assert.ok(x.equals(await fs.readFile(a))); };
  await put(a, A, before);
  await put(b, T, cls('baskaAd')); // yazarı düzeltmiş
  await same();
  await put(b, T, before);
  await put(a, A, before, [['META-INF/X.SF', 'imza']]);
  await same();
});

test('corgilib: tekrarlar silinir, geri kalan her bayt aynı kalır', () => {
  for (const type of [10, 11]) {
    const r = dropRepeats(chunk(twice(FEW, 10), type));
    assert.equal(r.cut, 3 * 1024 - 3);
    assert.ok(r.raw.equals(chunk(FEW, type)));
  }
  const fine = chunk(Array.from({ length: 200 }, (_, i) => [i, 1, 1]));
  assert.equal(dropRepeats(fine).raw, fine);
  const odd = chunk(twice(FEW, 6));
  odd[odd.indexOf('scheduled_random_ticks_v2') + 25 + 5 + 3] = 81; // tanınmayan kayıt
  assert.equal(dropRepeats(odd).cut, 0);
  assert.equal(dropRepeats(chunk(twice(FEW, 6)).subarray(0, 900)).cut, 0); // yarım kalmış veri
});

test('corgilib: dünyanın bölge dosyaları temizlenir, büyük ayrı parça da', async () => {
  const world = await tmp('corgidunya'), dir = path.join(world, 'region'), big = chunk(twice(FEW, 17)), ok = chunk(FEW), z = zlib.deflateSync(big), other = zlib.deflateSync(ok);
  await fs.mkdir(dir, { recursive: true });
  await fs.mkdir(path.join(world, 'entities'));
  const room = Math.ceil((z.length + 5) / 4096), buf = Buffer.alloc((3 + room + 1) * 4096);
  const set = (i, at, n, type, data) => { buf.writeUIntBE(at, i * 4, 3); buf[i * 4 + 3] = n; buf.writeUInt32BE(data.length + 1, at * 4096); buf[at * 4096 + 4] = type; data.copy(buf, at * 4096 + 5); };
  set(0, 2, room, 2, z);
  set(33, 2 + room, 1, 2, other);
  set(5, 3 + room, 1, 130, Buffer.alloc(0));
  await fs.writeFile(path.join(dir, 'c.-27.32.mcc'), z);
  await fs.writeFile(path.join(dir, 'r.-1.1.mca'), buf);
  const keep = Buffer.from(buf.subarray((2 + room) * 4096, (3 + room) * 4096)), t0 = Date.now(), n = await cleanWorld(world, new WorldScan({ rest: 0 }));
  assert.equal(n, 2 * (3 * 131072 - 3));
  assert.ok(Date.now() - t0 < 15000);
  const now = await fs.readFile(path.join(dir, 'r.-1.1.mca')), mcc = await fs.readFile(path.join(dir, 'c.-27.32.mcc')), seen = [];
  eachChunk(now, () => mcc, (raw, i) => { seen.push([i, raw.equals(ok)]); });
  assert.deepEqual(seen, [[0, true], [5, true], [33, true]]);
  assert.equal(now.length, buf.length);
  assert.ok(now.subarray((2 + room) * 4096, (3 + room) * 4096).equals(keep));
  assert.equal(await cleanWorld(world, new WorldScan({ rest: 0 })), 0);
  assert.equal(cleanRegion(Buffer.alloc(100)), 0);
});
