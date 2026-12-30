// CurseForge'dan elle eklenen modları odadakilere gönderme. Dosya sohbete kart olarak duyurulur ve doğrudan gönderenden gelir.
// Alan kişi basmadan hiçbir şey inmez. İnen her dosyanın özeti karttakiyle, içi de seçili sürümle karşılaştırılır; uymayan eklenmez.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { sumOf } from './disk.js';
import { indexMods } from './crash.js';
import { MAX_CARDS, makeCards } from './mod-list.js';

/** Bunlardan biri olunca kalan modlar da olmaz; sıradakiler denenmez. */
const STOP = new Set(['KISI_YOK', 'YOK', 'MC_YOK', 'MC_ACIK', 'MOD_BAGLANTI', 'FABRIC_YOK', 'YUKLEYICI_YOK', 'YUKLEYICI_KURULAMADI', 'JAVA_YOK', 'INDIRME_BAGLANTI']);

export class ModShare extends EventEmitter {
  /** files: FileShare (gönderilenler oradan verilir), fetch(peer, istek, seçenekler): PeerNode.fetch */
  constructor({ dataDir, mods, hand, files, fetch }) {
    super();
    Object.assign(this, { mods, hand, files, fetch, work: path.join(dataDir, 'gelen-modlar') });
    this.jobs = new Map(); // kartın kimliği (ilk modun kimliği) -> { running, rows, needs, abort }
  }
  /** Açık olan ve eklendiğinden beri değişmemiş modlar; sohbete gidecek kartlar olarak döner. */
  async offer() {
    const { mods } = this, list = [];
    await mods.scan();
    for (const h of mods.state.hand.filter((x) => mods.handOn.has(x.file))) {
      const full = path.join(mods.modsDir, h.file);
      if ((await sumOf(full, 'sha512').catch(() => null)) !== h.sha512) continue;
      const { id, size } = await this.files.offer(full);
      list.push({ id, title: h.title, file: h.file, size, sha512: h.sha512 });
    }
    if (!list.length) throw new Error('CF_YOK');
    const cards = makeCards({ mc: mods.state.mc, type: mods.state.type, list });
    if (cards.length > MAX_CARDS) throw new Error('MOD_COK');
    return cards;
  }
  /** Karttaki modları sırayla indirir ve ekler. Biri olmazsa sıradakine geçilir, sonunda ilk hata bildirilir. */
  async take(peer, card) {
    const key = card.list[0].id, { mods } = this;
    if (this.jobs.get(key)?.running) return;
    const abort = new AbortController(), job = { running: true, rows: {}, needs: [], abort }, added = [], dir = path.join(this.work, key);
    const row = (id, state, pct = 0, sha512 = null) => { job.rows[id] = { state, pct, sha512 }; this.emit('change'); };
    let first = null;
    this.jobs.set(key, job);
    this.emit('change');
    try {
      await mods.scan();
      if (!mods.info.found) throw new Error('MC_YOK');
      await this.matchVersion(card);
      await fs.mkdir(dir, { recursive: true });
      for (const m of card.list) {
        if (abort.signal.aborted) break;
        const here = this.have(m.sha512);
        if (here) { row(m.id, here, 0, m.sha512); continue; }
        try {
          row(m.id, 'iniyor');
          const it = await this.receive(peer, m, dir, abort.signal, (p) => { const v = Math.floor(p * 100); if (v !== job.rows[m.id].pct) row(m.id, 'iniyor', v); });
          if (abort.signal.aborted) break;
          const why = this.hand.why(it);
          if (why) { row(m.id, why === 'twin' ? 'var' : 'uymaz'); continue; }
          row(m.id, 'ekleniyor', 100);
          await mods.addFile(it);
          added.push(it);
          row(m.id, 'eklendi', 0, m.sha512);
        } catch (e) {
          if (abort.signal.aborted) break;
          first ??= e;
          row(m.id, 'hata');
          if (STOP.has(e.message)) break;
        } finally { await fs.rm(path.join(dir, m.id), { recursive: true, force: true }).catch(() => {}); }
      }
      // Gerekenlere en sonda bakılır: biri karttaki başka bir mod olabilir.
      const ids = new Set((await indexMods(mods.modsDir, this.hand.jars)).flatMap((j) => [...j.ids]));
      job.needs = [...new Set(added.flatMap((it) => it.needs))].filter((x) => !ids.has(x)).slice(0, 12);
      if (first) throw first;
    } finally {
      for (const [id, r] of Object.entries(job.rows)) if (r.state === 'iniyor') delete job.rows[id];
      job.running = false;
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
      this.emit('change');
    }
  }
  /** Dosya mods klasörüne değil, önce ayrı bir klasöre iner. */
  async receive(peer, m, dir, signal, onProgress) {
    const at = path.join(dir, m.id), to = path.join(at, m.file);
    await fs.mkdir(at, { recursive: true });
    const r = await this.fetch(peer, { t: 'dosya', id: m.id }, { dest: to, maxSize: m.size, signal, onProgress });
    if (r.size !== m.size) throw new Error('BOYUT_UYUSMADI');
    if ((await sumOf(to, 'sha512')) !== m.sha512) throw new Error('HASH_UYUSMADI');
    const it = await this.hand.look(to).catch(() => null);
    if (it?.what !== 'mod') throw new Error('ELLE_MOD_DEGIL');
    return it;
  }
  /** Bu dosya zaten bizde mi? Sürüme uymadığı için kapalıysa "uymaz". */
  have(sha512) {
    const { hand, installed } = this.mods.state, h = hand.find((x) => x.sha512 === sha512);
    if (h) return this.mods.handOn.has(h.file) || h.paused ? 'var' : 'uymaz';
    return installed.some((x) => x.sha512 === sha512) ? 'var' : null;
  }
  /** Hiç modu olmayan kişinin sürümü karttakine getirilir; modu olanın seçimine dokunulmaz. */
  async matchVersion({ mc, type }) {
    const s = this.mods.state;
    if ((s.mc === mc && s.type === type) || s.mods.length || s.hand.length || s.pack) return;
    await this.mods.setVersion(mc, { type });
  }
  cancel(key) { this.jobs.get(key)?.abort.abort(); }
  /** Odadan çıkınca yarım kalan iner gibi görünmesin. */
  clear() {
    for (const j of this.jobs.values()) j.abort.abort();
    this.jobs.clear();
  }
  /** Sonradan kaldırılan mod kartta yeniden indirilebilir görünür. */
  view() {
    return Object.fromEntries([...this.jobs].map(([k, j]) => [k, { running: j.running, needs: j.needs,
      rows: Object.fromEntries(Object.entries(j.rows).filter(([, r]) => !r.sha512 || this.have(r.sha512)).map(([id, { state, pct }]) => [id, { state, pct }])) }]));
  }
}
