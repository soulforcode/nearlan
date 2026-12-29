// Yol tarifi: iki yer arasındaki uzaklık, yön ve Nether kestirmesi. Yalnız hesap yapar; arayüz ve sunucu tarafı birlikte kullanır.
const FAR_ENOUGH = 600; // bundan yakına Nether'dan gitmek kapı kurmaya değmez
const NEAR = 6;
export const dist = (a, b) => Math.round(Math.hypot(a.x - b.x, a.z - b.z));
/** Dünya'daki yerin Nether'daki eşi ya da tersi. Nether'da bir adım, Dünya'da sekiz adımdır. End'in ve mod boyutlarının eşi yoktur. */
export function twin(p) {
  if (p?.d === 0) return { d: 1, x: Math.floor(p.x / 8), z: Math.floor(p.z / 8) };
  return p?.d === 1 ? { d: 0, x: p.x * 8, z: p.z * 8 } : null;
}
/**
 * from: kişinin yeri, to: gidilecek yer ({ d, x, z }).
 * { kind: 'yuru', walk } | { kind: 'nether', walk, a, b, through }: a'dan çık, b'de kapı kur
 * | { kind: 'cik', b, through }: Nether'dasın, b'de kapı kur | { kind: 'gir', a, through }: kapıdan geç, a'dan yürü
 */
export function planRoute(from, to) {
  if (!from || !to || ![0, 1].includes(from.d) || ![0, 1].includes(to.d)) return null;
  if (from.d === to.d) {
    const walk = dist(from, to);
    if (from.d === 1 || walk < FAR_ENOUGH) return { kind: 'yuru', walk };
    const a = twin(from), b = twin(to);
    return { kind: 'nether', walk, a, b, through: dist(a, b) };
  }
  if (from.d === 1) { const b = twin(to); return { kind: 'cik', b, through: dist(from, b) }; }
  const a = twin(from);
  return { kind: 'gir', a, through: dist(a, to) };
}

const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
/** Oyuncunun baktığı yöne göre ok. yaw: Minecraft'ın açısı (0 güney, 90 batı). */
export function arrow(from, to, yaw) {
  if (!Number.isFinite(yaw)) return '•';
  const way = (Math.atan2(from.x - to.x, to.z - from.z) * 180) / Math.PI, turn = (((way - yaw) % 360) + 360) % 360;
  return ARROWS[Math.round(turn / 45) % 8];
}
/** Oyunda gösterilecek satır: { text, there }. from: { d, x, z, yaw }. Gösterilecek bir şey yoksa null. */
export function guideLine(from, to) {
  if (!from) return null;
  const same = from.d === to.d, aim = same ? to : from.d === 1 && to.d === 0 ? twin(to) : null;
  if (!aim) return from.d === 0 && to.d === 1 ? { text: `Nether → ${to.name}`, there: false } : null;
  const n = dist(from, aim), via = same ? '' : ' (Nether)';
  return n <= NEAR ? { text: `✔ ${to.name}${via}`, there: same } : { text: `${arrow(from, aim, from.yaw)} ${to.name}${via} · ${n} m`, there: false };
}

const WORLDS = ['overworld', 'the-nether', 'the-end'];
/** Xaero's Minimap'in sohbetten okuduğu işaret yazısı. */
export function xaeroText({ name, d, x, y, z }) {
  const safe = name.replaceAll(':', '^col^').slice(0, 32), first = ([...name.replace(/[^\p{L}\p{N}]/gu, '')][0] ?? 'X').toUpperCase();
  return `xaero-waypoint:${safe}:${first}:${x}:${Number.isFinite(y) ? y : '~'}:${z}:6:false:0:Internal-${WORLDS[d]}-waypoints`;
}
