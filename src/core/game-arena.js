// Mini oyunların geçici alanı: gökyüzünde bomboş bir kutu bulunur, alan oraya kurulur ve oyun bitince silinir.
// Dünyadaki hiçbir bloğa dokunulmaz: kutunun boş olduğu, yalnız havanın yerine geçen bir doldurmayla sayılarak anlaşılır.
import { atLeast } from './world-info.js';

const AIR = 'minecraft:air', WALL = 'minecraft:barrier';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const fill = (a, b, block) => `fill ${a.join(' ')} ${b.join(' ')} ${block}`;
/** Yuvarlağın satırları: [z farkı, yarı genişlik] */
export const rows = (r) => Array.from({ length: 2 * r + 1 }, (_, i) => [i - r, Math.floor(Math.sqrt((r + 0.5) ** 2 - (i - r) ** 2))]);
/** Yuvarlak katman; aynı genişlikteki komşu satırlar tek komutta. */
export function disc([x, , z], r, y1, y2, block) {
  const out = [], l = rows(r);
  for (let i = 0, j; i < l.length; i = j + 1) {
    for (j = i; l[j + 1]?.[1] === l[i][1];) j++;
    out.push(fill([x - l[i][1], y1, z + l[i][0]], [x + l[i][1], y2, z + l[j][0]], block));
  }
  return out;
}
/** Dıştaki yuvarlaktan içteki çıkınca kalan halka: platform kenardan küçülürken yalnız burası silinir. */
export function ring([x, , z], big, small, y, block) {
  const inner = new Map(rows(small));
  return rows(big).flatMap(([d, w]) => {
    const n = inner.get(d) ?? -1;
    return n < 0 ? [fill([x - w, y, z + d], [x + w, y, z + d], block)] : w > n ? [fill([x - w, y, z + d], [x - n - 1, y, z + d], block), fill([x + n + 1, y, z + d], [x + w, y, z + d], block)] : [];
  });
}
const m = (s) => `minecraft:${s}`, lamps = (c, r, y) => [[r, 0], [-r, 0], [0, r], [0, -r], [0, 0]].map(([a, b]) => `setblock ${c[0] + a} ${y} ${c[2] + b} ${m('sea_lantern')}`);
/** Duvarlar görünmezdir: kutu önce engel bloğuyla dolar, içi oyulur. c: zeminin ortası. */
const room = (c, r, high, floor) => [...disc(c, r, c[1], c[1], m(floor)), ...disc(c, r, c[1] + 1, c[1] + high - 1, AIR)];
const posts = (c, d, tall, block) => [[d, d], [-d, d], [d, -d], [-d, -d]].map(([a, b]) => fill([c[0] + a, c[1] + 1, c[2] + b], [c[0] + a, c[1] + tall, c[2] + b], m(block)));
export const PLANS = {
  sumo: { r: 6, high: 7, build: (c, b) => [fill(b.slice(0, 3), b.slice(3), AIR), ...disc(c, 6, c[1], c[1], m('red_concrete')), ...disc(c, 5, c[1], c[1], m('white_concrete')), ...disc(c, 1, c[1], c[1], m('sea_lantern'))] },
  bomba: { r: 13, high: 6, build: (c) => [...room(c, 13, 6, 'polished_andesite'), ...posts(c, 5, 2, 'stone_bricks'), ...lamps(c, 8, c[1])] },
  tepe: { r: 12, high: 9, build: (c) => [...room(c, 12, 9, 'stone_bricks'), ...lamps(c, 9, c[1]), ...disc(c, 6, c[1] + 1, c[1] + 1, m('smooth_stone')), ...disc(c, 4, c[1] + 2, c[1] + 2, m('smooth_stone')), ...disc(c, 2, c[1] + 3, c[1] + 3, m('gold_block'))] },
  // Zombiler güneşte yanmasın diye üstü kapalı.
  dalga: { r: 16, high: 7, build: (c) => [...room(c, 16, 7, 'cracked_stone_bricks'), ...disc(c, 17, c[1] + 7, c[1] + 7, m('stone_bricks')), ...posts(c, 6, 3, 'stone_bricks'), ...lamps(c, 10, c[1]), ...lamps(c, 10, c[1] + 7)] },
};

export class GameArena {
  /** games: McGames; kurulan alan geri alma dosyasında durur (games.held.arena). */
  constructor(games) { this.games = games; }
  get panel() { return this.games.panel; }
  /** Bölge açık tutulur. Dönüş: bu iş için mi açıldı; açılamadıysa null. */
  async hold([x1, z1, x2, z2]) { const l = await this.panel.ask(`forceload add ${x1} ${z1} ${x2} ${z2}`, (s) => (/^(Marked |No chunks were marked)/.test(s) ? { ours: s.startsWith('Marked') } : undefined)); return l?.[0].ours ?? null; }
  /** Dönüş: değişen blok sayısı; -1: bölge daha yüklenmedi, -2: dünyanın yüksekliği yetmiyor. */
  async count(cmd) {
    await this.games.flush();
    const l = await this.panel.ask(cmd, (s) => { const n = /^Successfully filled (\d+)/.exec(s); return n ? { n: Number(n[1]) } : /^No blocks were filled/.test(s) ? { n: 0 } : /^That position is not loaded/.test(s) ? { n: -1 } : /^That position is (?:out of|outside)/.test(s) ? { n: -2 } : undefined; }, { ms: 10000 });
    return l?.[0].n ?? -1;
  }
  async loaded(cmd, tries = 40) { for (let i = 0; i < tries && this.panel.running; i++) { const n = await this.count(cmd); if (n !== -1) return n; await sleep(this.games.loadMs); } return -1; }
  /** Alanı kurar. alive(): oyun durdurulmadı mı? Dönüş: zeminin ortası ya da null. */
  async raise(kind, [px, , pz], alive) {
    const { games } = this, { r, high, build } = PLANS[kind], w = r + 2, vol = (2 * w + 1) ** 2 * (high + 1);
    for (const [dx, dz] of [[0, 0], [80, 0], [0, 80], [-80, 0]]) {
      const x = Math.floor(px) + dx, z = Math.floor(pz) + dz, land = [x - w, z - w, x + w, z + w], ours = await this.hold(land);
      if (ours === null || !alive()) return null;
      for (const y of atLeast(this.panel.version, '1.18') ? [285, 240, 200] : [235, 200, 170]) {
        const box = [land[0], y, land[1], land[2], y + high, land[3]], a = box.slice(0, 3), b = box.slice(3);
        games.held.arena = { box, ours, full: false };
        await games.keep(); // önce yazılır: yarıda kalırsa sonraki açılışta silinebilsin
        if (!alive()) return null;
        const n = await this.loaded(`${fill(a, b, WALL)} keep`);
        if (!alive()) return null;
        if (n === vol) {
          games.held.arena.full = true;
          await games.keep();
          if (!alive()) return null;
          games.send(...build([x, y, z], box));
          return [x, y, z];
        }
        if (n > 0) games.send(`${fill(a, b, AIR)} replace ${WALL}`);
        if (n === -1) break;
      }
      games.held.arena = null;
      if (ours) games.send(`forceload remove ${land.join(' ')}`);
      await games.keep();
    }
    return null;
  }
  /** Kutunun içi boşaltılır. full değilse içinde dünyanın kendi blokları olabilir, yalnız engeller silinir. */
  wipe({ box, full }) { return `${fill(box.slice(0, 3), box.slice(3), AIR)}${full ? '' : ` replace ${WALL}`}`; }
  /** Alanı siler. Silindiği görülmeden dosyadan çıkmaz. */
  async lower() {
    const { games } = this, a = games.held?.arena;
    if (!a) return true;
    const land = [a.box[0], a.box[2], a.box[3], a.box[5]];
    await this.hold(land);
    if (await this.loaded(this.wipe(a)) < 0) return false;
    if (a.ours) games.send(`forceload remove ${land.join(' ')}`);
    if (games.held) games.held.arena = null;
    return true;
  }
}
/** Dosyadan gelen kutu komuta gireceği için denetlenir. */
export function cleanArena(a) {
  const b = a?.box;
  return Array.isArray(b) && b.length === 6 && b.every((v) => Number.isInteger(v) && Math.abs(v) < 3e7) && b[3] - b[0] < 60 && b[5] - b[2] < 60 && b[4] - b[1] < 20 && b[1] >= 150 && [0, 1, 2].every((i) => b[i] <= b[i + 3]) ? { box: b, ours: a.ours === true, full: a.full === true } : null;
}
