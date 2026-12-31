// Sunucunun uzaklık ayarı (chunk sayısı). Ekran da bu dosyayı okur; burada bilgisayara dokunan bir şey yoktur.

/** Hazır ayarlar. sim: canlıların ve makinelerin çalıştığı uzaklık, view: görülen uzaklık (16 blokluk parça). old: hesaplama uzaklığı ayrı olmayan sürümler (1.17 ve öncesi). */
export const FLOWS = { akici: { sim: 5, view: 8, old: 6 }, dengeli: { sim: 8, view: 10, old: 8 }, uzak: { sim: 10, view: 16, old: 12 } };
/** Kişinin kendi yazdığı sayıların sınırı. Minecraft 3'ten azını saymaz. */
export const LIMITS = { sim: [3, 16], view: [3, 32] };
export const clamp = (k, n) => Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], n));
/** Görülen uzaklık çalışandan az olamaz. */
export function cleanOwn(o) {
  if (!Number.isInteger(o?.sim) || !Number.isInteger(o?.view)) return null;
  const sim = clamp('sim', o.sim);
  return { sim, view: Math.max(sim, clamp('view', o.view)) };
}
/** 1.17 ve öncesinde görüş uzaklığı aynı zamanda hesaplama uzaklığıdır. */
export const oneDistance = (mc) => { const m = /^1\.(\d+)/.exec(mc ?? ''); return Boolean(m) && Number(m[1]) < 18; };
/** Sunucunun gerçekte kullanacağı sayılar. */
export function chunksOf(flow, mc, own = null) {
  const f = flow === 'ozel' ? { ...own, old: own.sim } : FLOWS[flow];
  return oneDistance(mc) ? { sim: f.old, view: f.old } : { sim: f.sim, view: f.view };
}
/** Sunucuyu zorlayacak kadar çok mu? */
export const heavy = ({ sim, view }, mods = 0) => (mods > 20 ? sim > 8 || view > 12 : sim > 10 || view > 16);
