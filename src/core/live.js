// Oyun sırasında canlı bağlantı durumu: herkesin birbirine gecikmesi ve kaybı, ayrıca kendi interneti.
// Saf hesap; hem oda sahibinde (temizleme) hem arayüzde (yorum) kullanılır.
const num = (x, hi) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(Math.max(0, Math.min(hi, x)) * 10) / 10 : null);
/** [ms, kayıp %] ya da null */
export function cleanSample(v) {
  const ms = num(v?.[0], 60000), loss = num(v?.[1], 100);
  return ms === null && loss === null ? null : [ms, loss ?? 0];
}

/** EasyTier'in üye listesinden bizim ölçümlerimiz. members: [{ id, ip }] */
export function fromPeers(peers, members) {
  const out = {};
  for (const p of Array.isArray(peers) ? peers : []) {
    const m = members.find((x) => x.ip === String(p.ipv4 ?? '').split('/')[0]);
    if (!m) continue;
    const ms = parseFloat(p.lat_ms), loss = parseFloat(p.loss_rate);
    const s = cleanSample([Number.isFinite(ms) ? ms : null, Number.isFinite(loss) ? loss : null]);
    if (s) out[m.id] = s;
  }
  return out;
}

export function grade(s) {
  if (!s) return null;
  const [ms, loss] = s;
  if (ms === null || ms > 180 || loss >= 5) return 'kotu';
  return ms > 90 || loss >= 1.5 ? 'orta' : 'iyi';
}

const worse = (a, b) => (!a ? b : !b ? a : [Math.max(a[0] ?? Infinity, b[0] ?? Infinity), Math.max(a[1], b[1])].map((x) => (x === Infinity ? null : x)));
/** İki kişi arasındaki hat: iki tarafın ölçümünden kötü olanı. */
export const linkOf = (table, a, b) => worse(table[a]?.links?.[b] ?? null, table[b]?.links?.[a] ?? null);

/**
 * Takılmanın nedenini tahmin eder.
 * { kind: 'iyi' } | { kind: 'internet', id } (o kişinin interneti) | { kind: 'kisi', id } (herkesle hattı kötü) | { kind: 'hat', a, b } | null (veri yok)
 */
export function diagnose(table, ids) {
  const own = ids.map((id) => ({ id, g: grade(table[id]?.net) }));
  const pairs = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => ({ a, b, g: grade(linkOf(table, a, b)), s: linkOf(table, a, b) }))).filter((p) => p.g);
  if (!pairs.length) return null;
  const bad = pairs.filter((p) => p.g === 'kotu');
  if (!bad.length) return { kind: 'iyi' };
  const culprit = own.filter((o) => o.g === 'kotu' && bad.some((p) => p.a === o.id || p.b === o.id));
  if (culprit.length === 1) return { kind: 'internet', id: culprit[0].id };
  const everywhere = ids.length > 2 ? ids.filter((id) => { const mine = pairs.filter((p) => p.a === id || p.b === id); return mine.length > 1 && mine.every((p) => p.g === 'kotu'); }) : [];
  if (everywhere.length === 1) return { kind: 'kisi', id: everywhere[0] };
  const worst = bad.sort((x, y) => (y.s[1] - x.s[1]) || ((y.s[0] ?? 1e9) - (x.s[0] ?? 1e9)))[0];
  return { kind: 'hat', a: worst.a, b: worst.b };
}
