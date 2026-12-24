// Odada adın yanında görünen 8x8 yüz: 64 pikselin rengi, arka arkaya "rrggbb". Resim dosyası ya da adres hiçbir zaman taşınmaz.
export const cleanFace = (x) => (typeof x === 'string' && /^[0-9a-f]{384}$/.test(x) ? x : null);

/** Kendi çizdiğimiz hazır yüzler: her harf bir renk, her satır sekiz piksel. */
const DRAWN = [
  ['aaaaaaaa aaaaaaaa abssssba bssssssb swpsspws sssnnsss ssmmmmss ssssssss', { a: '2b2f45', b: '3a4060', s: 'e3b08c', w: 'f5f5f5', p: '3f7fd0', n: 'c9906b', m: 'a8584a' }],
  ['gggggggg ghhhhhhg ghssshgg ssssssss skkssjks sssnnsss sbbbbbbs sbbmmbbs', { g: '5b3a1e', h: '6e4928', s: 'c98f68', k: 'ffffff', j: '2f2018', n: 'a9734f', b: '4a2f18', m: '7d3f36' }],
  ['rrrrrrrr rrttttrr rtssssrt rsssssss rwgssgws rsssssss rssmmsss rrssssrr', { r: 'b9482c', t: 'd1603b', s: 'f3cba8', w: 'ffffff', g: '3d9a5b', m: 'cf7a6d' }],
  ['yyyyyyyy yyyyyyyy yssssssy ssssssss swbssbws ssssssss sssmmsss ssssssss', { y: 'e8c65a', s: 'f0c39c', w: 'ffffff', b: '4b6bb5', m: 'b8685a' }],
  ['kkkkkkkk kjjjjjjk kjjjjjjk kddddddk dccddccd kddddddk kjdjjdjk kkkkkkkk', { k: '23262b', j: '33383f', d: '121417', c: '58e0c8' }],
  ['oooooooo oppoopoo oooooooo owkoowko okkookko ooorrooo opwwwwpo oooooooo', { o: 'e0893a', p: 'c06f28', w: 'fff6e8', k: '2a1a10', r: 'd9776b' }],
  ['llllllll lnllllnl llllllll lkkllkkl lkkllkkl llllllll lldddddl llllllll', { l: '7bbf5a', n: '94d472', k: '1d3314', d: '3c6b28' }],
  ['wwwwwwww wvvvvvvw wvvvvvvw wbbbbbbw wbkbbkbw wbbbbbbw wvvvvvvw wwwwwwww', { w: 'c9d2da', v: 'e9eef2', b: '4f8fc7', k: 'e9f6ff' }],
];
export const FACES = DRAWN.map(([rows, colors]) => [...rows.replaceAll(' ', '')].map((c) => colors[c]).join(''));

/** Minecraft görünüş resminden yüzü çıkarır. rgba: satır satır pikseller. */
export function faceFrom({ width, height, rgba }) {
  const n = width / 64;
  if (!Number.isInteger(n) || n < 1 || n > 16 || (height !== width && height !== width / 2) || rgba.length !== width * height * 4) throw new Error('SKIN_BOZUK');
  const at = (x, y) => { const i = (Math.floor((y + 0.5) * n) * width + Math.floor((x + 0.5) * n)) * 4; return rgba.subarray(i, i + 4); };
  const each = (x0) => Array.from({ length: 64 }, (_, i) => at(x0 + (i % 8), 8 + Math.floor(i / 8)));
  const hat = each(40);
  // Eski biçimli resimlerde saydamlık yoktur; oyun da o zaman şapka katmanını çizmez.
  const bare = height < width && hat.every((p) => p[3] > 127);
  return each(8).map((p, i) => [...(!bare && hat[i][3] > 127 ? hat[i] : p)].slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')).join('');
}
