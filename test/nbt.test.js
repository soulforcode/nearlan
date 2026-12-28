import assert from 'node:assert/strict';
import test from 'node:test';
import { bagsFromText, clearLine, giveLine, packItem, readBags, readItem, slotName, unpackItem } from '../src/core/mc-items.js';
import { get, parseSnbt, readNbt, toSnbt, writeNbt } from '../src/core/nbt.js';

test('nbt: dosya okunup yazılınca aynı kalır', () => {
  const root = parseSnbt('{a:1b,b:-2s,c:3,d:4000000000000L,e:1.5f,f:2.25d,g:[B;1b,-1b],h:"çay \\"iç\\" 🍵",i:[{x:1},{x:2}],j:{},k:[I;1,-2],l:[L;9L],m:[]}');
  const back = readNbt(writeNbt({ name: 'kök', root }));
  assert.equal(back.name, 'kök');
  assert.equal(toSnbt(back.root), toSnbt(root));
  assert.equal(get(back.root, 'h').v, 'çay "iç" 🍵');
  assert.throws(() => readNbt(Buffer.from([10, 0, 0, 9, 0, 1, 97, 3, 127, 255, 255, 255])), /NBT_BOZUK/);
});

test('nbt: konsolun yazdığı metin okunur, kısaltılan yer geri yazılamaz', () => {
  const x = parseSnbt(`[{Slot: 0b, id: "minecraft:diamond_sword", Count: 1b, tag: {Damage: 5, display: {Name: '{"text":"Kılıç"}'}, Enchantments: [{lvl: 5s, id: "minecraft:sharpness"}]}}]`);
  const it = readItem(x.v[0]);
  assert.deepEqual([it.slot, it.id, it.n, it.name, it.dmg, it.ench], [0, 'minecraft:diamond_sword', 1, 'Kılıç', 5, [['minecraft:sharpness', 5]]]);
  assert.equal(giveLine('Tera', it), `give Tera minecraft:diamond_sword{Damage:5,display:{Name:"{\\"text\\":\\"Kılıç\\"}"},Enchantments:[{lvl:5s,id:"minecraft:sharpness"}]} 1`);
  const cut = readItem(parseSnbt('{Slot:1b,id:"a:b",Count:1b,tag:{x:[<...>]}}'));
  assert.throws(() => giveLine('Tera', cut), /NBT_YAZILAMAZ/);
  assert.equal(packItem(cut).raw, null);
  for (const s of ['{', '[1,', '{a}', '"x', '{a:1}}']) assert.throws(() => parseSnbt(s));
});

test('eşyalar: yeni sürümlerin bileşenleri ve ayrı duran zırh', () => {
  const b = bagsFromText({ inv: '[{Slot: 9b, id: "minecraft:bow", count: 1, components: {"minecraft:enchantments": {"minecraft:power": 3}, "minecraft:custom_name": "Uzun Yay", "!minecraft:lore": {}}}]', worn: '{head: {id: "minecraft:iron_helmet", count: 1}, offhand: {id: "minecraft:shield", count: 1}}', ender: '[]' });
  assert.deepEqual(b.ustunde.map((x) => [x.slot, x.id, x.name]), [[9, 'minecraft:bow', 'Uzun Yay'], [103, 'minecraft:iron_helmet', null], [-106, 'minecraft:shield', null]]);
  assert.equal(giveLine('A', b.ustunde[0]), 'give A minecraft:bow[minecraft:enchantments={"minecraft:power":3},minecraft:custom_name="Uzun Yay",!minecraft:lore] 1');
  assert.deepEqual(unpackItem(packItem(b.ustunde[0])).ench, [['minecraft:power', 3]]);
  assert.deepEqual(readBags(parseSnbt('{}')), { ustunde: [], ender: [] });
  // Komuta girecek kimlik oyunun kurallarına uymuyorsa eşya sayılmaz.
  assert.equal(readItem(parseSnbt('{Slot:0b,id:"a b; op x",Count:1b}')), null);
});

test('eşyalar: yerlerin komuttaki adı', () => {
  assert.deepEqual([slotName('ustunde', 0), slotName('ustunde', 9), slotName('ustunde', 103), slotName('ustunde', -106), slotName('ender', 26), slotName('ender', 27), slotName('ustunde', 50)], ['hotbar.0', 'inventory.0', 'armor.head', 'weapon.offhand', 'enderchest.26', null, null]);
  assert.equal(clearLine('A', 'hotbar.0', '1.16.5'), 'replaceitem entity A hotbar.0 minecraft:air');
  assert.equal(clearLine('A', 'hotbar.0', '26.1'), 'item replace entity A hotbar.0 with minecraft:air');
});
