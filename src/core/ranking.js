// Sunucuyu kimin açmasının uygun olduğunu sıralar. Son karar oda sahibinindir.

export const WEIGHTS = { latency: 30, upload: 25, internet: 15, loss: 15, jitter: 10, download: 5 };

const clamp = (x) => Math.max(0, Math.min(1, x));
/** best'te 1, worst'te 0 olan doğrusal puan. */
const lin = (x, best, worst) => clamp((worst - x) / (worst - best));
const log = (x, zero, full) => (x <= zero ? 0 : clamp(Math.log(x / zero) / Math.log(full / zero)));
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const tr = (n, d = 0) => n.toLocaleString('tr-TR', { maximumFractionDigits: d });

/**
 * members: [{ id, name, specs }]
 * pairs: { 'a>b': { ms, jitter, loss, relayed } }  (a, b'ye ölçtü)
 * upload/download: { id: Mbps | null }, internet: { id: { ms, jitter, loss } } (kişinin kendi hattı)
 * İki kişilik odada çift ölçümleri ikisinde de aynıdır; kişileri ayıran kendi hattı ve yüklemesidir.
 */
export function rank({ members, pairs, upload, download, internet = {} }) {
  const rows = members.map((m) => {
    const links = [];
    for (const o of members) {
      if (o.id === m.id) continue;
      // İki yönden gelen ölçümleri birleştir: kaybın kötüsü, gecikmenin ortalaması.
      const both = [pairs[`${m.id}>${o.id}`], pairs[`${o.id}>${m.id}`]].filter(Boolean);
      const seen = both.filter((p) => p.ms !== null);
      links.push(seen.length
        ? { name: o.name, ms: avg(seen.map((p) => p.ms)), jitter: avg(seen.map((p) => p.jitter)), loss: Math.max(...both.map((p) => p.loss)), relayed: both.some((p) => p.relayed) }
        : { name: o.name, unreachable: true });
    }
    const ok = links.filter((l) => !l.unreachable);
    const unreachable = links.filter((l) => l.unreachable).map((l) => l.name);
    const up = upload[m.id] ?? null, down = download[m.id] ?? null;
    const own = internet[m.id]?.ms != null ? internet[m.id] : null;
    const base = { id: m.id, name: m.name, internet: own, unreachable, upload: up, download: down, relayed: ok.some((l) => l.relayed) };
    if (!ok.length) return { ...base, score: 0, ms: null, worstMs: null, jitter: null, loss: null, parts: null };
    const ms = avg(ok.map((l) => l.ms)), worst = Math.max(...ok.map((l) => l.ms));
    const jitter = avg(ok.map((l) => l.jitter)), loss = avg(ok.map((l) => l.loss));
    const parts = {
      latency: lin(0.6 * ms + 0.4 * worst, 15, 200),
      jitter: lin(jitter, 2, 40),
      loss: lin(loss, 0, 5),
      internet: own ? 0.6 * lin(own.ms, 5, 80) + 0.2 * lin(own.jitter, 1, 20) + 0.2 * lin(own.loss, 0, 3) : 0.5,
      upload: up === null ? 0.3 : log(up, 1, 50),
      download: down === null ? 0.5 : log(down, 5, 100),
    };
    let score = Object.entries(WEIGHTS).reduce((s, [k, w]) => s + w * parts[k], 0);
    // Birine hiç ulaşamayan kişi iyi bir sunucu olamaz.
    score *= ok.length / links.length;
    return { ...base, score: Math.round(score), ms: Math.round(ms), worstMs: Math.round(worst), jitter: Math.round(jitter * 10) / 10, loss: Math.round(loss * 10) / 10, parts };
  });
  rows.sort((a, b) => b.score - a.score || (a.ms ?? 1e9) - (b.ms ?? 1e9) || a.name.localeCompare(b.name, 'tr'));
  return rows.map((r, i) => {
    const m = members.find((x) => x.id === r.id);
    const { parts, ...rest } = r;
    return { ...rest, place: i + 1, reason: explain(r, i, rows), specNote: specNote(m.specs) };
  });
}

const GOOD = {
  latency: (r) => `herkese yakın (ortalama ${tr(r.ms)} ms)`,
  upload: (r) => `yüklemesi güçlü (${tr(r.upload, 1)} Mbps)`,
  internet: (r) => `kendi interneti hızlı (${tr(r.internet.ms)} ms)`,
  loss: () => 'paket kaybı yok denecek kadar az',
  jitter: () => 'bağlantısı kararlı',
};
const BAD = {
  latency: (r) => `gecikmesi yüksek (ortalama ${tr(r.ms)} ms)`,
  upload: (r) => (r.upload === null ? 'yükleme hızı ölçülemedi' : `yüklemesi düşük (${tr(r.upload, 1)} Mbps)`),
  internet: (r) => (r.internet ? `kendi interneti yavaş ya da kararsız (${tr(r.internet.ms)} ms)` : 'kendi interneti ölçülemedi'),
  loss: (r) => `paket kaybı var (%${tr(r.loss, 1)})`,
  jitter: (r) => `bağlantısı dalgalı (±${tr(r.jitter)} ms)`,
};
const cap = (s) => s[0].toLocaleUpperCase('tr-TR') + s.slice(1);

export function explain(r, index, rows) {
  if (!r.parts) return 'Hiç kimseye ulaşamadı; bağlantısını kontrol etmeli.';
  if (r.unreachable.length) return `Şu kişilere ulaşamadı: ${r.unreachable.join(', ')}.`;
  // İki kişide aradaki yol ortaktır; gerekçe yalnızca kişiye ait olanlardan seçilir.
  const keys = rows.length === 2 ? ['upload', 'internet'] : Object.keys(GOOD);
  const byGood = keys.filter((k) => r.parts[k] >= 0.75 && !(k === 'upload' && r.upload === null) && !(k === 'internet' && !r.internet))
    .sort((a, b) => WEIGHTS[b] * r.parts[b] - WEIGHTS[a] * r.parts[a]);
  const byBad = keys.filter((k) => r.parts[k] < 0.6 && !(k === 'internet' && !r.internet))
    .sort((a, b) => WEIGHTS[b] * (1 - r.parts[b]) - WEIGHTS[a] * (1 - r.parts[a]));
  const relay = r.relayed ? ' Trafiği aktarıcıdan geçiyor, bu da gecikmeyi artırır.' : '';
  let s;
  if (index === 0) {
    const good = byGood.slice(0, 2).map((k) => GOOD[k](r));
    s = good.length ? `En uygun: ${good.join(', ')}.` : byBad.length ? `İkisi arasında en iyi seçenek, ama ${byBad.slice(0, 2).map((k) => BAD[k](r)).join(', ')}.`.replace('İkisi arasında', rows.length === 2 ? 'İkiniz arasında' : 'Bu grupta') : 'Bu gruptaki en iyi seçenek.';
    if (good.length && byBad.length) s += ` Eksiği: ${BAD[byBad[0]](r)}.`;
  } else if (byBad.length) {
    s = cap(byBad.slice(0, 2).map((k) => BAD[k](r)).join(', ')) + '.';
  } else {
    // Belirgin sorunu yok: bir üsttekinden en çok nerede geride?
    const up = rows[index - 1];
    const k = keys.filter((x) => up.parts).sort((a, b) =>
      WEIGHTS[b] * (up.parts[b] - r.parts[b]) - WEIGHTS[a] * (up.parts[a] - r.parts[a]))[0];
    const why = { latency: 'gecikmesi', internet: 'kendi interneti', upload: 'yükleme hızı', loss: 'paket kaybı', jitter: 'kararlılığı' }[k];
    s = up.parts && WEIGHTS[k] * (up.parts[k] - r.parts[k]) >= 1
      ? `O da uygun; ${why} bir üsttekinden biraz geride.`
      : 'O da uygun; bir üsttekiyle neredeyse aynı.';
  }
  return s + relay;
}

/** Yalnızca bilgi; puanı etkilemez. */
export function specNote(specs) {
  if (!specs) return null;
  const { ramGb, freeGb, cores } = specs;
  const label = `${tr(ramGb)} GB RAM (${tr(freeGb, 1)} GB boş), ${cores} çekirdek`;
  const level = freeGb < 2 || cores < 4 ? 'zayif' : freeGb < 4 ? 'orta' : 'iyi';
  return { label, level };
}
