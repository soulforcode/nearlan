// Türkçe (ve Azerice) Windows'ta Java "I" harfini "ı" yapar; adlarını böyle küçülten modlar oyunu ve sunucuyu çökertir.
// Java İngilizce çalıştırılınca sorun kalmaz. Oyunun kendi dili bundan etkilenmez.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const ENGLISH = ['-Duser.language=en', '-Duser.country=US'];
/** Launcher'ın, kişi bir şey yazmadıysa eski sürümlerde kullandığı seçenekler. */
const CLASSIC = '-Xmx2G -XX:+UnlockExperimentalVMOptions -XX:+UseG1GC -XX:G1NewSizePercent=20 -XX:G1ReservePercent=20 -XX:MaxGCPauseMillis=50 -XX:G1HeapRegionSize=32M'.split(' ');

export const dotlessI = (locales) => locales.some((l) => /^(tr|az)\b/i.test(String(l)));

const num = (v) => String(v).split('.').map(Number);
const cmp = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); return 0; };
const allowed = (rules, release) => !rules || rules.some((r) => {
  const o = r.os ?? {}, v = o.versionRange ?? {};
  return r.action === 'allow' && (!o.name || o.name === 'windows') && !o.arch && (!v.min || cmp(release, v.min) >= 0) && (!v.max || cmp(release, v.max) < 0);
});

/** Launcher'ın bu sürümde kendiliğinden kullandığı seçenekler. Kutu doldurulunca launcher bunları eklemediği için biz yazarız. */
export async function launcherDefaults(dir, id, release = os.release()) {
  const read = (v) => fs.readFile(path.join(dir, 'versions', v, `${v}.json`), 'utf8').then(JSON.parse).catch(() => null);
  let v = await read(id), mc = id;
  if (typeof v?.inheritsFrom === 'string' && !/[\\/]|\.\./.test(v.inheritsFrom)) { mc = v.inheritsFrom; v = await read(mc); }
  const list = v?.arguments?.['default-user-jvm'];
  if (Array.isArray(list)) return list.flatMap((x) => (typeof x === 'string' ? [x] : allowed(x?.rules, release) ? [x?.value].flat() : [])).filter((a) => typeof a === 'string' && /^-[\w:+=.%-]+$/.test(a));
  // Oyun henüz inmediyse yeni sürümlerin seçenekleri bilinmez; Java'nın kendi seçimi kalır.
  return /^1\./.test(mc) ? CLASSIC : [];
}

/** Kişinin yazdıkları korunur, yalnız eksik olan eklenir. mine: Nearlan'ın en son yazdığı; değişmediyse yeni sürüme göre yenilenir. */
export async function withEnglish(dir, id, now, mine) {
  const old = typeof now === 'string' ? now.trim() : '';
  if (old && old !== mine) return /-Duser\.language=/.test(old) ? old : [old, ...ENGLISH].join(' ');
  return [...await launcherDefaults(dir, id), ...ENGLISH].join(' ');
}
