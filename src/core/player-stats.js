// Oyuncu istatistikleri: Minecraft'ın dünyada kendi tuttuğu sayılardan okunur. Haftalık sıralama için her gün bir kez toplamlar not edilir.
import fs from 'node:fs/promises';
import path from 'node:path';

const FILE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/, DAY = 86400000, KEEP = 9;
const sum = (o) => Object.values(o ?? {}).reduce((n, v) => n + (v > 0 ? v : 0), 0), n = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
/** Tek dosya: [oynanan saniye, ölüm, kırılan blok, öldürülen canlı, yürünen blok] */
export function readStats(j) {
  const s = j?.stats;
  if (s) { const c = s['minecraft:custom'] ?? {}, walk = ['walk', 'sprint', 'crouch', 'swim', 'fly', 'aviate', 'boat', 'horse', 'minecart'].reduce((t, k) => t + n(c[`minecraft:${k}_one_cm`]), 0); return [n(c['minecraft:play_time'] ?? c['minecraft:play_one_minute']) / 20, n(c['minecraft:deaths']), sum(s['minecraft:mined']), n(c['minecraft:mob_kills']), walk / 100].map(Math.floor); }
  // 1.12 ve öncesi
  const mined = Object.entries(j ?? {}).filter(([k]) => k.startsWith('stat.mineBlock.')).reduce((t, [, v]) => t + n(v), 0);
  return [n(j?.['stat.playOneMinute']) / 20, n(j?.['stat.deaths']), mined, n(j?.['stat.mobKills']), n(j?.['stat.walkOneCm']) / 100].map(Math.floor);
}
export async function allStats(world) {
  const out = {};
  for (const d of ['players/stats', 'stats']) for (const f of (await fs.readdir(path.join(world, ...d.split('/'))).catch(() => [])).slice(0, 300)) {
    const id = FILE.exec(f)?.[1];
    if (id && !out[id]) try { out[id] = readStats(JSON.parse(await fs.readFile(path.join(world, ...d.split('/'), f), 'utf8'))); } catch { /* yazılmakta olan dosya */ }
  }
  return out;
}
/** Kim hangi canlıdan kaç tane öldürdü: { uuid: { 'mod:canli': n } } */
export async function allKills(world) {
  const out = {};
  for (const d of ['players/stats', 'stats']) for (const f of (await fs.readdir(path.join(world, ...d.split('/'))).catch(() => [])).slice(0, 300)) {
    const id = FILE.exec(f)?.[1];
    if (id && !out[id]) try { out[id] = JSON.parse(await fs.readFile(path.join(world, ...d.split('/'), f), 'utf8')).stats?.['minecraft:killed'] ?? {}; } catch { /* yazılmakta olan dosya */ }
  }
  return out;
}
export const cleanDays = (l) => (Array.isArray(l) ? l : []).filter((x) => Number.isFinite(x?.at) && x.who && typeof x.who === 'object').slice(-KEEP);
/** Son nottan bu yana bir gün geçtiyse yenisi eklenir. */
export const withDay = (days, who, now) => (now - (days.at(-1)?.at ?? 0) < DAY - 3600000 ? days : [...days, { at: now, who }].slice(-KEEP));
/** Bir haftada artan kısım. Kayıt bir haftadan yeniyse o günden beri. */
export function sinceWeek(days, who, now) {
  const base = [...days].reverse().find((x) => now - x.at >= 7 * DAY) ?? days[0];
  if (!base) return { since: now, who: {} };
  return { since: base.at, who: Object.fromEntries(Object.entries(who).map(([id, v]) => [id, v.map((x, i) => Math.max(0, x - (base.who[id]?.[i] ?? 0)))])) };
}
