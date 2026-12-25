// Sunucuyu açan bilgisayar zorlanıyor mu? Yalnızca toplam işlemci ve boş bellek okunur; hangi programların açık olduğuna bakılmaz.
import os from 'node:os';

const GB = 1024 ** 3;
const START = 10, STOP = 5; // yaklaşık 4 saniyede bir ölçüm: son 40 saniyenin ortalaması yüksekse uyarılır, son 20 saniyeninki düşünce uyarı kalkar
const BUSY = 0.92, CALM = 0.8, LATE_MS = 90000;
/** Minecraft sunucusunun kendi uyarısı. Oyuncu mesajları "<Ad>" ya da "[Server]" ile başladığı için buna benzeyemez. */
const LATE = /^(?:\[[^\]]*\] ?)+: ?Can't keep up!/;

/** İki okuma arasındaki işlemci kullanımını verir (0-1). */
export function createReader(sys = os) {
  let last = null;
  return () => {
    let idle = 0, total = 0;
    for (const { times } of sys.cpus()) { idle += times.idle; for (const v of Object.values(times)) total += v; }
    const cpu = last && total > last.total ? 1 - (idle - last.idle) / (total - last.total) : null;
    last = { idle, total };
    return { cpu, free: sys.freemem(), total: sys.totalmem() };
  };
}

const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
/** Bu kadar az boş bellekte Windows diske yazmaya başlar. */
const low = (total) => Math.min(GB, total * 0.06);

export class Strain {
  constructor({ read = createReader(), now = Date.now } = {}) {
    Object.assign(this, { read, now });
    this.reset();
  }
  reset() { this.seen = []; this.late = []; this.kind = null; }

  /** Sunucunun günlük satırı. Bir ikisi olağandır (biri girerken, yeni yer oluşurken); arka arkaya üçü değildir. */
  line(l) { if (LATE.test(l)) this.late = [...this.late, this.now()].slice(-3); }

  /** Bir ölçüm alır: null | 'sunucu' (geride kalıyor) | 'bellek' | 'islemci' */
  sample() {
    const r = this.read();
    if (r.cpu !== null) this.seen = [...this.seen, r].slice(-START);
    const recent = this.seen.slice(-STOP), full = this.seen.length === START;
    const over = (kind, start, stop) => (this.kind === kind ? !stop(recent) : full && start(this.seen));
    const free = (a) => mean(a.map((x) => x.free / low(x.total))), cpu = (a) => mean(a.map((x) => x.cpu));
    this.late = this.late.filter((t) => this.now() - t < LATE_MS);
    this.kind = this.late.length > 2 ? 'sunucu'
      : over('bellek', (a) => free(a) < 1, (a) => free(a) > 1.5) ? 'bellek'
        : over('islemci', (a) => cpu(a) >= BUSY, (a) => cpu(a) < CALM) ? 'islemci' : null;
    return this.kind;
  }
}
