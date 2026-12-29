// Hareketli arka plan: videonun ya da GIF'in en fazla 10 saniyesi, sesi alınmadan küçük bir WebM'e çevrilir.
// Çevirme bu bilgisayarda ve gerçek hızda olur; pencere gizlenirse durur, geri gelince sürer.
import { t } from './i18n.js';
import { isVideo, openVideo, seek } from './clips.js';
import { MAX_CLIP } from '../core/look.js';

const LONGEST = 10, TYPE = 'video/webm;codecs=vp9', TRIES = [[1280, 720, 2.6e6], [960, 540, 1.5e6], [640, 360, 0.9e6]];
export const MAX_SOURCE = 100 * 1024 * 1024;
const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** GIF ve hareketli WebP: kareler dosyada yazdığı süre kadar durur. */
async function openPicture(file) {
  const d = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type });
  try {
    await d.tracks.ready;
    await d.completed;
    const n = d.tracks.selectedTrack.frameCount, first = (await d.decode({ frameIndex: 0 })).image, size = [first.displayWidth, first.displayHeight];
    first.close();
    return { size, duration: 0, done: () => d.close(), play: async (_, draw, alive) => {
      const start = performance.now();
      let at = 0;
      // Çok kısa olanlar birkaç kez yinelenir; başa dönüş göze batmasın.
      do for (let i = 0; i < n && at < LONGEST * 1000; i++) {
        if (!alive()) return;
        const { image } = await d.decode({ frameIndex: i });
        draw(image, at / 1000);
        at += Math.max(20, (image.duration ?? 100000) / 1000);
        image.close();
        await new Promise((r) => { setTimeout(r, Math.max(0, start + at - performance.now())); });
      } while (at < 4000);
    } };
  } catch (e) { d.close(); throw e; }
}
async function openSource(file) {
  if (!isVideo(file)) return openPicture(file);
  const { v, done } = await openVideo(file);
  return { v, size: [v.videoWidth, v.videoHeight], duration: v.duration, done, play: async (from, draw, alive) => {
    const end = Math.min(v.duration, from + LONGEST);
    await seek(v, from);
    draw(v, 0);
    await v.play();
    await new Promise((ok) => {
      const timer = setInterval(() => {
        if (alive() && !v.ended && v.currentTime < end - 0.02) { if (!v.paused) draw(v, v.currentTime - from); return; }
        clearInterval(timer);
        v.pause();
        ok();
      }, 33);
    });
  } };
}

export function createClipMaker({ h, btn, render, openPane, closePane }) {
  /** Dönüş: { blob, px: videonun her yerinden alınan noktalar (RGBA) } ya da vazgeçildiyse null. */
  async function make(file) {
    const src = await openSource(file), box = document.getElementById('pencere'), st = { from: 0, busy: false };
    let open = true;
    const alive = () => open;
    async function encode([w, g, bits]) {
      const k = Math.min(1, Math.sqrt((w * g) / (src.size[0] * src.size[1]))), even = (n) => Math.max(2, Math.round((n * k) / 2) * 2);
      const cv = Object.assign(document.createElement('canvas'), { width: even(src.size[0]), height: even(src.size[1]) }), c = cv.getContext('2d', { alpha: false }), parts = [];
      c.imageSmoothingQuality = 'high';
      const tiny = Object.assign(document.createElement('canvas'), { width: 40, height: 24 }).getContext('2d', { willReadFrequently: true }), px = [];
      let next = 0;
      const rec = new MediaRecorder(cv.captureStream(30), { mimeType: TYPE, videoBitsPerSecond: bits }), end = new Promise((ok) => { rec.onstop = ok; });
      rec.ondataavailable = (e) => parts.push(e.data);
      const rest = () => { if (rec.state === 'inactive') return; if (document.hidden) { rec.pause(); src.v?.pause(); } else { rec.resume(); src.v?.play().catch(() => {}); } };
      document.addEventListener('visibilitychange', rest);
      try {
        await src.play(st.from, (img, at) => {
          c.drawImage(img, 0, 0, cv.width, cv.height);
          if (rec.state === 'inactive') rec.start();
          if (at >= next) { next = at + 1; tiny.drawImage(cv, 0, 0, 40, 24); px.push(...tiny.getImageData(0, 0, 40, 24).data); }
          const bar = document.querySelector('[data-k=klipsure]');
          if (bar) bar.value = Math.min(1, at / Math.min(LONGEST, src.duration || LONGEST));
        }, alive);
      } finally { document.removeEventListener('visibilitychange', rest); }
      if (rec.state === 'inactive') return null;
      rec.stop();
      await end;
      return alive() ? { blob: new Blob(parts, { type: 'video/webm' }), px } : null;
    }
    return new Promise((ok, no) => {
      const gone = () => { open = false; src.done(); };
      box.addEventListener('close', () => { if (!st.busy) ok(null); gone(); }, { once: true });
      const go = async () => {
        st.busy = true;
        render();
        try {
          let r = null;
          for (const size of TRIES) { r = await encode(size); if (!r || r.blob.size <= MAX_CLIP) break; r = null; }
          ok(r);
        } catch (e) { no(e); }
        if (open) closePane();
      };
      const long = src.duration > LONGEST + 0.3;
      if (src.v) { Object.assign(src.v, { controls: false, loop: false }); src.v.currentTime = 0; }
      openPane(() => [h('header', {}, h('h2', { id: 'pencere-baslik' }, t`Hareketli arka plan`), h('p.soluk', {}, t`En fazla 10 saniyesi kullanılır, sesi alınmaz.`)),
        src.v && h('div.klip', { 'data-sabit': '', 'data-k': 'klip' }, !src.v.isConnected && src.v), // her çizimde taşınırsa yerinden kopar
        !st.busy && long && h('label.klipbas', {}, h('span', {}, t`Başlangıç`), h('input', { type: 'range', min: 0, max: src.duration - LONGEST, step: 0.1, value: st.from, 'data-k': 'klipbas', oninput: (e) => { st.from = Number(e.target.value); src.v.currentTime = st.from; render(); } }), h('b', {}, `${time(st.from)} – ${time(st.from + LONGEST)}`)),
        st.busy && h('label.klipbas', {}, h('span', { role: 'status' }, t`Hazırlanıyor…`), h('progress', { max: 1, 'data-sabit': '', 'data-k': 'klipsure' })),
        h('div.satir', {}, h('span.doldur'), btn(t`Vazgeç`, closePane, { cls: 'yazi', 'data-k': 'pencere-kapat' }), btn(t`Kullan`, go, { cls: 'ana', disabled: st.busy, 'data-k': 'klipkullan' }))]);
      if (!src.v) go(); // GIF'te seçilecek bir yer yoktur
    });
  }
  return { make };
}
