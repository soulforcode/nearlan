// GIF, hareketli WebP ve kısa videodan kare alır. Dosya bu bilgisayarda açılır; hiçbir yere olduğu gibi gönderilmez.
const VIDEO = /^video\/(mp4|webm|quicktime|x-matroska)$/, PICTURE = /^image\/(gif|webp|png|avif)$/;
export const isVideo = (file) => VIDEO.test(file.type);

/** Sessiz ve ekranda görünmeyen bir video; iş bitince done() ile bırakılır. */
export function openVideo(file, wait = 12000) {
  const v = Object.assign(document.createElement('video'), { muted: true, preload: 'auto', playsInline: true }), url = URL.createObjectURL(file);
  const done = () => { v.pause(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); };
  return new Promise((ok, no) => {
    const timer = setTimeout(() => { done(); no(new Error('VIDEO_BOZUK')); }, wait);
    v.onloadeddata = async () => {
      clearTimeout(timer);
      // Bazı kayıtların başlığında süre yazmaz; sona gidilince öğrenilir.
      if (!Number.isFinite(v.duration)) await seek(v, 1e7).catch(() => {});
      if (v.videoWidth && Number.isFinite(v.duration) && v.duration > 0) ok({ v, done }); else { done(); no(new Error('VIDEO_BOZUK')); }
    };
    v.onerror = () => { clearTimeout(timer); done(); no(new Error('VIDEO_BOZUK')); };
    v.src = url;
  });
}
export const seek = (v, at) => new Promise((ok, no) => {
  const timer = setTimeout(() => no(new Error('VIDEO_BOZUK')), 6000);
  v.onseeked = () => { clearTimeout(timer); ok(); };
  v.currentTime = at;
});

/** GIF, WebP ya da PNG birden çok kare taşıyor mu? */
export async function isAnimated(file) {
  if (!PICTURE.test(file.type) || typeof ImageDecoder === 'undefined') return false;
  const d = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type });
  try { await d.tracks.ready; await d.completed; return (d.tracks.selectedTrack?.frameCount ?? 1) > 1; } catch { return false; } finally { d.close(); }
}
/** Kısa kenarı en çok side olacak biçimde küçültülmüş kareler. Tek kareli resimde null döner. */
export async function takeFrames(file, { count, maxMs, side }) {
  const small = (src, w, h) => { const k = Math.min(1, side / Math.min(w, h)); return createImageBitmap(src, { resizeWidth: Math.max(1, Math.round(w * k)), resizeHeight: Math.max(1, Math.round(h * k)), resizeQuality: 'medium' }); };
  const out = [];
  try {
    if (isVideo(file)) {
      const { v, done } = await openVideo(file);
      try {
        const ms = Math.min(maxMs, v.duration * 1000);
        for (let i = 0; i < count; i++) { await seek(v, Math.min(v.duration - 0.01, (ms * i) / count / 1000)); out.push(await small(v, v.videoWidth, v.videoHeight)); }
        return { frames: out, ms: Math.max(200, Math.round(ms)) };
      } finally { done(); }
    }
    if (!PICTURE.test(file.type) || typeof ImageDecoder === 'undefined') return null;
    const d = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type });
    try {
      await d.tracks.ready;
      await d.completed;
      const n = d.tracks.selectedTrack?.frameCount ?? 1;
      if (n < 2) return null;
      // Karelerin ne kadar durduğu dosyada yazar; aynı hızda oynaması için zamana göre seçilir.
      let at = 0, next = 0;
      const shown = [];
      for (let i = 0; i < n && at < maxMs; i++) {
        const { image } = await d.decode({ frameIndex: i }), len = Math.max(20, (image.duration ?? 100000) / 1000);
        shown.push({ from: at, bmp: await small(image, image.displayWidth, image.displayHeight) });
        image.close();
        at += len;
      }
      const ms = Math.max(200, Math.min(maxMs, Math.round(at)));
      for (let i = 0; i < count; i++) { const now = (ms * i) / count; while (next + 1 < shown.length && shown[next + 1].from <= now) next++; out.push(shown[next].bmp); }
      for (const s of shown) if (!out.includes(s.bmp)) s.bmp.close();
      return { frames: out, ms };
    } finally { d.close(); }
  } catch (e) { for (const b of new Set(out)) b.close(); throw e; }
}
