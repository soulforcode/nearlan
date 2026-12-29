// Düğme sesleri. Ses dosyası yoktur; sesler burada üretilir ve görünüşe göre değişir.
const NOTES = {
  // [tür, başlangıç Hz, bitiş Hz, süre sn, güç, gecikme sn]
  nearlan: {
    tik: [['sine', 640, 430, 0.045, 0.2, 0]],
    ana: [['sine', 520, 500, 0.06, 0.2, 0], ['sine', 780, 760, 0.09, 0.16, 0.05]],
    ac: [['sine', 520, 840, 0.07, 0.18, 0]],
    kapa: [['sine', 760, 460, 0.07, 0.18, 0]],
    haber: [['sine', 660, 660, 0.16, 0.2, 0], ['sine', 990, 990, 0.26, 0.16, 0.12]],
  },
  // Taşa ya da tahtaya vurur gibi kısa ve tok.
  minecraft: {
    tik: [['hisirti', 2100, 0, 0.014, 0.5, 0], ['triangle', 330, 150, 0.04, 0.3, 0.002], ['hisirti', 1300, 0, 0.012, 0.22, 0.036]],
    ana: [['hisirti', 1700, 0, 0.018, 0.55, 0], ['triangle', 260, 110, 0.06, 0.36, 0.002], ['hisirti', 1100, 0, 0.014, 0.28, 0.045]],
    ac: [['hisirti', 2300, 0, 0.012, 0.45, 0], ['triangle', 420, 230, 0.04, 0.28, 0.002]],
    kapa: [['hisirti', 1500, 0, 0.012, 0.45, 0], ['triangle', 250, 120, 0.05, 0.3, 0.002]],
    haber: [['triangle', 740, 740, 0.14, 0.22, 0], ['triangle', 1110, 1110, 0.24, 0.18, 0.09]],
  },
};
const NOISE_MS = 60;

export function createSounds({ getV }) {
  let ctx = null, noise = null, idle = 0;
  const on = () => getV()?.settings.sounds !== false;
  function play(kind) {
    if (!on()) return;
    try {
      ctx ??= new AudioContext({ latencyHint: 'interactive' });
      if (ctx.state === 'suspended') ctx.resume();
      clearTimeout(idle);
      idle = setTimeout(() => ctx.suspend(), 5000); // açık kalan ses bilgisayarın uykuya geçmesini engellerdi
      if (!noise) { noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * NOISE_MS / 1000), ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      const skew = 0.97 + Math.random() * 0.06, now = ctx.currentTime + 0.004; // hep aynı ses kulağı yormasın
      for (const [type, from, to, len, power, wait] of (NOTES[getV().settings.skin] ?? NOTES.nearlan)[kind]) {
        const at = now + wait, gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(power * 0.5, at + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.003 + len);
        gain.connect(ctx.destination);
        let src;
        if (type === 'hisirti') {
          src = ctx.createBufferSource();
          src.buffer = noise;
          const band = ctx.createBiquadFilter();
          Object.assign(band, { type: 'bandpass' });
          band.frequency.value = from * skew;
          band.Q.value = 1.1;
          src.connect(band).connect(gain);
        } else {
          src = ctx.createOscillator();
          src.type = type;
          src.frequency.setValueAtTime(from * skew, at);
          src.frequency.exponentialRampToValueAtTime(to * skew, at + len);
          src.connect(gain);
        }
        src.start(at);
        src.stop(at + len + 0.02);
      }
    } catch { /* ses aygıtı yoksa sessiz sürer */ }
  }
  /** Bütün düğmeler tek yerden dinlenir; yalnız kişinin kendi basışı ses çıkarır. */
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    const box = e.target.closest('input[type=checkbox], input[type=radio]');
    if (box) return play(box.checked ? 'ac' : 'kapa');
    const b = e.target.closest('button, summary');
    if (b && !b.disabled) play(b.classList.contains('ana') ? 'ana' : 'tik');
  }, true);
  document.addEventListener('change', (e) => { if (e.isTrusted && e.target.matches('select')) play('tik'); }, true);
  return { play };
}
