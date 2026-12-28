import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { ChatPics, Shots, picType } from '../src/core/chat-pics.js';
import { FileShare } from '../src/core/file-share.js';
import { ItemIcons, iconJars } from '../src/core/item-icons.js';
import { Storage } from '../src/core/storage.js';
import { makeZip, tmp } from './helpers.js';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);

test('sohbet resmi: önce önizleme, tıklayınca büyüğü; resim olmayan gösterilmez', async () => {
  const dir = await tmp('resim'), a = {}, b = {}, asked = [];
  const make = async (o, n, other) => {
    o.files = new FileShare({ saveDir: () => path.join(dir, n), fetch: async () => { throw new Error('YOK'); } });
    o.pics = new ChatPics({ dataDir: path.join(dir, n), files: o.files, shrink: async () => Buffer.concat([PNG, Buffer.from(n)]), fetch: async (peer, req, { dest }) => { asked.push(req.t); const f = req.t === 'resim' ? await other.pics.serve(req.id) : await other.files.serve(req.id); await fs.copyFile(f.file, dest); f.done?.(); return { size: f.size }; } });
  };
  await make(a, 'a', b);
  await make(b, 'b', a);
  await fs.writeFile(path.join(dir, 'ev.png'), PNG);
  await fs.writeFile(path.join(dir, 'sahte.png'), Buffer.alloc(200, 65));
  await fs.writeFile(path.join(dir, 'gizli.txt'), 'x');
  const e = await a.files.offer(path.join(dir, 'ev.png'));
  assert.equal((await b.pics.get('a', e, false)).subarray(-1).toString(), 'a');
  await b.pics.get('a', e, false);
  assert.deepEqual(asked, ['resim'], 'önizleme bir kez iner');
  assert.deepEqual(await b.pics.get('a', e, true), PNG);
  await b.pics.get('a', e, true);
  assert.deepEqual(asked, ['resim', 'dosya']);
  const txt = await a.files.offer(path.join(dir, 'gizli.txt'));
  await assert.rejects(a.pics.serve(txt.id), /YOK/);
  await assert.rejects(b.pics.get('a', { ...txt, name: 'gizli.png' }, true), /RESIM_BOZUK/);
  await assert.rejects(b.pics.get('a', { ...e, size: 9e9 }, true), /YOK/);
  await assert.rejects(b.pics.get(null, { ...e, id: 'f'.repeat(32) }, false), /YOK/);
  a.pics.shrink = async () => null;
  const fake = await a.files.offer(path.join(dir, 'sahte.png'));
  await assert.rejects(b.pics.get('a', fake, false), /YOK/);
  assert.equal(picType(Buffer.from('GIF89a......')), 'image/gif');
});

test('ekran görüntüsü: yalnız yeni çekilen haber verilir, klasörün dışına çıkılmaz', async () => {
  const dir = await tmp('ss'), found = [], s = new Shots({ dir: () => dir, everyMs: 1e6 });
  s.addListener('shot', (x) => found.push(x.name));
  await fs.writeFile(path.join(dir, 'eski.png'), PNG);
  await s.look();
  assert.equal(found.length, 0);
  await new Promise((r) => setTimeout(r, 30));
  await fs.writeFile(path.join(dir, 'yeni.png'), PNG);
  await s.look();
  await s.look();
  assert.deepEqual([found, s.view().name], [['yeni.png'], 'yeni.png']);
  await s.look();
  assert.equal(found.length, 1);
  assert.deepEqual((await s.list()).map((x) => x.name), ['yeni.png', 'eski.png']);
  assert.throws(() => s.file('../a.png'), /DOSYA_YOK/);
  assert.throws(() => s.file('a.exe'), /DOSYA_YOK/);
  s.stop();
});

test('eşya resmi: model zinciri izlenir, modun ve oyunun dosyası okunur', async () => {
  const dir = await tmp('simge'), j = JSON.stringify, tex = (n) => Buffer.concat([PNG, Buffer.from(n)]);
  await fs.mkdir(path.join(dir, 'versions', '1.20.1'), { recursive: true });
  await fs.mkdir(path.join(dir, 'mods'));
  await fs.writeFile(path.join(dir, 'versions', '1.20.1', '1.20.1.jar'), makeZip([['assets/minecraft/models/item/stone.json', j({ parent: 'minecraft:block/stone' })], ['assets/minecraft/models/block/stone.json', j({ parent: 'block/cube_all', textures: { all: 'minecraft:block/stone' } })], ['assets/minecraft/textures/block/stone.png', tex('tas')]]));
  await fs.writeFile(path.join(dir, 'mods', 'm.jar'), makeZip([['assets/mod/items/yay.json', j({ model: { type: 'minecraft:condition', on_false: { type: 'minecraft:model', model: 'mod:item/yay' } } })], ['assets/mod/models/item/yay.json', j({ textures: { layer0: 'mod:item/yay_0' } })], ['assets/mod/textures/item/yay_0.png', tex('yay')], ['assets/mod/textures/item/duz.png', tex('duz')], ['assets/mod/textures/item/bozuk.png', 'x']]));
  const icons = new ItemIcons({ jars: () => iconJars({ dirs: [path.join(dir, 'mods')], versions: path.join(dir, 'versions'), mc: '1.20.1' }) }), end = async (id) => (await icons.get(id))?.subarray(48).toString() ?? null;
  assert.deepEqual([await end('minecraft:stone'), await end('mod:yay'), await end('mod:duz'), await end('mod:bozuk'), await end('mod:yok'), await end('../x')], ['tas', 'yay', 'duz', null, null, null]);
});

test('depolama: gereksiz temizlenir; açık, kaydı bitmemiş ve şimdiki dünyaya dokunulmaz', async () => {
  const dataDir = await tmp('depo'), [A, B, C] = [randomUUID(), randomUUID(), randomUUID()], rev = randomUUID(), at = (...n) => path.join(dataDir, ...n), put = async (n, ...p) => { await fs.mkdir(path.dirname(at(...p)), { recursive: true }); await fs.writeFile(at(...p), Buffer.alloc(n * 1024)); };
  for (const id of [A, B]) { await put(200, 'sunucular', 'minecraft', id, '.anlik', 'x'); await put(300, 'sunucular', 'minecraft', id, 'mods', 'a.jar'); }
  await put(500, 'dunyalar', A, `${rev}.zip`);
  await put(400, 'dunyalar', A, `${randomUUID()}.zip`);
  await put(400, 'dunyalar', B, `${randomUUID()}.zip`);
  await put(600, 'indirilen', 'modlar', 'z.jar');
  await fs.mkdir(at('saves', 'Ev'), { recursive: true });
  await fs.writeFile(at('saves', 'Ev', 'level.dat'), 'x');
  const list = [{ id: A, name: 'Ev', rev, dir: at('saves', 'Ev') }, { id: B, name: 'Açık', rev: randomUUID(), dir: at('saves', 'yok') }], thin = [];
  const worlds = { list, entry: (id) => list.find((w) => w.id === id) ?? null, forget: async (id) => { list.splice(list.findIndex((w) => w.id === id), 1); } };
  const mc = { now: null, dir: (id) => at('sunucular', 'minecraft', id), readMark: async (d) => (d.endsWith(B) ? { dirty: true } : null) };
  const s = new Storage({ dataDir, mc, worlds, time: { of: () => null, thin: async (d, n) => thin.push([d, n]) }, current: () => C });
  let r = await s.measure();
  assert.deepEqual(Object.fromEntries(r.junk.map((x) => [x.k, x.n / 1024])), { artik: 200, modlar: 300, inen: 600 }, 'kaydı bitmeyen dünyanın dosyası gereksiz sayılmaz');
  assert.deepEqual(r.worlds.map((w) => [w.name, w.old / 1024, w.here, w.held]).sort(), [['Açık', 0, false, true], ['Ev', 400, true, false]]);
  r = await s.clean('hepsi');
  assert.equal(r.junk.length, 0);
  assert.equal((await fs.readdir(at('sunucular', 'minecraft', B))).length, 2);
  await s.trim(A);
  assert.deepEqual([await fs.readdir(at('dunyalar', A)), thin], [[`${rev}.zip`], [[at('saves', 'Ev'), 2]]]);
  await assert.rejects(s.drop(B), /DUNYA_ACIK/);
  await assert.rejects(s.clean('../x'));
  await s.drop(A);
  assert.equal(list.length, 1);
  assert.equal(await fs.readFile(at('saves', 'Ev', 'level.dat'), 'utf8'), 'x', "Minecraft'taki dünya durur");
});
