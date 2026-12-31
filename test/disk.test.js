// Dosya işleri, indirme ve ara yedek: kopma ve yarıda kalma durumları.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { hashFile, linkTree, sumOf, writeAtomic } from '../src/core/disk.js';
import { downloadVerified } from '../src/core/download.js';
import { Snapshots, applyPatch } from '../src/core/snapshots.js';
import { explainCrash } from '../src/core/crash.js';
import { cleanShare } from '../src/core/mod-list.js';
import { tmp } from './helpers.js';

test('disk: aynı dosyaya aynı anda yazılınca son yazılan kalır, artık dosya kalmaz', async () => {
  const dir = await tmp('disk'), f = path.join(dir, 'alt', 'ayar.json');
  await Promise.all(Array.from({ length: 30 }, (_, i) => writeAtomic(f, JSON.stringify({ i, dolgu: 'x'.repeat(i * 100) }))));
  assert.equal(JSON.parse(await fs.readFile(f, 'utf8')).i, 29);
  assert.deepEqual(await fs.readdir(path.dirname(f)), ['ayar.json']);
  await fs.mkdir(path.join(dir, 'klasor'));
  await assert.rejects(writeAtomic(path.join(dir, 'klasor'), 'x'));
  assert.deepEqual((await fs.readdir(dir)).sort(), ['alt', 'klasor']);
});

test('disk: özet önbelleği değişen dosyayı fark eder, klasör ödünç alınınca kaynak silinse de durur', async () => {
  const dir = await tmp('ozet'), f = path.join(dir, 'a', 'b.jar');
  await fs.mkdir(path.dirname(f));
  for (let i = 3; i < 23; i++) { await fs.writeFile(f, Buffer.alloc(100000, i)); assert.equal(await sumOf(f), await hashFile(f, 'sha512'), 'art arda yazılınca eski özet verilmez'); }
  await fs.writeFile(f, Buffer.alloc(100000, 1));
  const old = new Date(Date.now() - 60000);
  await fs.utimes(f, old, old);
  const one = await sumOf(f);
  assert.equal(one, await hashFile(f, 'sha512'));
  assert.equal(await sumOf(f), one);
  assert.equal(await sumOf(f, 'sha256'), await hashFile(f, 'sha256'));
  await fs.writeFile(f, Buffer.alloc(100000, 2));
  assert.equal(await sumOf(f), await hashFile(f, 'sha512'));
  await linkTree(path.join(dir, 'a'), path.join(dir, 'c'));
  await fs.rm(path.join(dir, 'a'), { recursive: true });
  assert.equal((await fs.readFile(path.join(dir, 'c', 'b.jar'))).length, 100000);
});

test('indirme: kopunca ve takılınca yeniden denenir, bozuk dosya denenmez', async (t) => {
  const body = Buffer.alloc(200000, 7), sha256 = createHash('sha256').update(body).digest('hex'), dir = await tmp('indir'), hits = {};
  const s = http.createServer((q, r) => {
    const n = hits[q.url] = (hits[q.url] ?? 0) + 1;
    if (q.url === '/kopan' && n < 3) { r.writeHead(200, { 'content-length': body.length }); r.write(body.subarray(0, 1000)); setTimeout(() => r.destroy(), 30); return; }
    if (q.url === '/takilan' && n < 2) { r.writeHead(200, { 'content-length': body.length }); r.write(body.subarray(0, 1000)); return; }
    if (q.url === '/mesgul' && n < 2) { r.writeHead(503); r.end(); return; }
    if (q.url === '/yok') { r.writeHead(404); r.end(); return; }
    r.end(q.url === '/bozuk' ? Buffer.alloc(body.length) : body);
  }).listen(0, '127.0.0.1');
  t.after(() => { s.closeAllConnections(); s.close(); });
  await new Promise((r) => s.once('listening', r));
  const get = (n, o = {}) => downloadVerified({ url: `http://127.0.0.1:${s.address().port}/${n}`, sha256, boyut: body.length, dest: path.join(dir, n), allowHttp: true, stall: 400, ...o });
  await Promise.all(['kopan', 'takilan', 'mesgul'].map((n) => get(n)));
  assert.deepEqual([hits['/kopan'], hits['/takilan'], hits['/mesgul']], [3, 2, 2]);
  await assert.rejects(get('bozuk'), /HASH_UYUSMADI/);
  await assert.rejects(get('yok'), /INDIRME_YANIT_404/);
  assert.deepEqual([hits['/bozuk'], hits['/yok']], [1, 1]);
  await assert.rejects(get('iptal', { signal: AbortSignal.abort() }), /IPTAL/);
  assert.deepEqual((await fs.readdir(dir)).sort(), ['kopan', 'mesgul', 'takilan'], 'yarım dosya kalmaz');
});

test('yedek: yarıda kalan yedekten sonra bütün dünya yeniden alınır, bozuk yedek çıkmaz', async () => {
  const dir = await tmp('yarim'), w = path.join(dir, 'world'), copy = path.join(await tmp('tasiyan'), 'kopya');
  await fs.mkdir(w);
  await fs.writeFile(path.join(w, 'level.dat'), Buffer.alloc(9000, 1));
  await fs.writeFile(path.join(w, 'z.dat'), Buffer.alloc(9000, 1));
  const s = new Snapshots(dir);
  await s.init(0);
  await fs.writeFile(path.join(w, 'level.dat'), Buffer.alloc(9001, 2));
  await fs.writeFile(path.join(w, 'z.dat'), Buffer.alloc(9001, 2));
  const { write } = s;
  s.write = async () => { await fs.copyFile(path.join(w, 'level.dat'), path.join(s.copy, 'world', 'level.dat')); throw new Error('ENOSPC'); };
  await assert.rejects(s.take(), /ENOSPC/);
  s.write = write;
  assert.deepEqual([s.no, (await fs.readdir(s.home))], [0, ['kopya']]);
  await s.take();
  assert.deepEqual([s.view().no, s.view().ilk, s.view().yamalar], [1, 1, []]);
  assert.equal(await applyPatch(copy, (await s.full()).file, { from: null }), 1);
  await fs.writeFile(path.join(w, 'z.dat'), Buffer.alloc(9002, 3));
  const p = await s.take();
  assert.equal(await applyPatch(copy, s.file(p.no), { from: 1 }), 2);
  for (const n of ['level.dat', 'z.dat']) assert.ok((await fs.readFile(path.join(copy, 'world', n))).equals(await fs.readFile(path.join(w, n))), n);
});

test('çökme: eksik modun kimliği üç yükleyicide de okunur; uzun mod listesi kesilmez', () => {
  const jars = [{ file: 'a.jar', ids: new Set(['starcatcher']), name: 'Starcatcher', packages: new Set(), mixins: new Set() }];
  for (const text of [
    "Mod ID: 'libtooltips', Requested by: 'starcatcher', Expected range: '[1,)', Actual version: '[MISSING]'",
    "\t - Mod 'Starcatcher' (starcatcher) 1.0 requires any version of libtooltips, which is missing!",
    'Mod §estarcatcher§r requires §6libtooltips§r §o1.0 or above§r\n§7Currently, §6libtooltips§r§7 is§o not installed',
  ]) { const r = explainCrash(text, jars); assert.deepEqual([r.kind, r.missing, r.suspects[0]?.file], ['eksik', ['libtooltips'], 'a.jar'], text); }
  const p = { mc: '1.20.1', loader: 'forge-47.4.0', mods: [{ project: 'AAAAAAAA', version: 'BBBBBBBB' }] };
  assert.equal(cleanShare({ ...p, other: Array.from({ length: 120 }, (_, i) => `${i}${'a'.repeat(150)}.jar`) }).other.filter((x) => x.endsWith('.jar')).length, 120);
});
