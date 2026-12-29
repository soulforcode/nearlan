// Minecraft temasının zemini: hayalî bir dünyanın haritası ve çimen düğmesinin dokusu. İkisi de burada çizilir, oyundan resim alınmaz.
const noise = ((s) => {
  const g = [...Array(4096)].map(() => { s = (s * 16807) % 2147483647; return s / 2147483647; }), at = (x, y) => g[((y & 63) << 6) | (x & 63)], soft = (t) => t * t * (3 - 2 * t);
  return (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = soft(x - a), w = soft(y - b); return (at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - w) + (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * w; };
})(91);
const hex = (c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
const SEA = hex('#2f62a8'), SAND = hex('#d8cb93'), GRASS = hex('#6ea44a'), WOOD = hex('#3f7a35'), BUSH = hex('#568f42'), ROCK = hex('#8a8d88'), SNOW = hex('#eef3f4');
/** Bir kare: 4 ekran noktası. */
export const CELL = 4;

function picture(w, h, color) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d'), img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [f, k] = color(x, y), i = 4 * (y * w + x); for (let n = 0; n < 3; n++) img.data[i + n] = f[n] * k; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  return `url(${c.toDataURL()})`;
}
function land(X, Y) {
  const x = X / 1.5, high = (y) => noise(x / 34, y / 34 + 4) * 0.6 + noise(x / 14, y / 14 + 20) * 0.28 + noise(x / 5, y / 5 + 40) * 0.12, y = Y / 1.5, h = high(y), up = high(y - 1);
  if (h < 0.4) return [SEA, 0.8 + h * 0.6];
  return [h < 0.44 ? SAND : h < 0.56 ? GRASS : h < 0.66 ? (noise(x / 2, y / 2) > 0.45 ? WOOD : BUSH) : h < 0.73 ? ROCK : SNOW, h > up + 0.004 ? 1.08 : h < up - 0.004 ? 0.84 : 0.97];
}
let done = false;
/** Resimler bir kez çizilir; minecraft.css bunları --dunya ve --cimen adıyla kullanır. */
export function paintGround() {
  if (done) return;
  done = true;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, edge = Array.from({ length: 64 }, () => 3 + Math.floor(rnd() * 3)), turf = hex('#66a544'), soil = hex('#6b4a33');
  const set = (k, v) => document.documentElement.style.setProperty(k, v);
  set('--dunya', picture(480, 270, land));
  set('--cimen', picture(64, 13, (x, y) => (y < edge[x] ? [turf, 0.92 + rnd() * 0.14] : [soil, 0.92 + rnd() * 0.24])));
}
