// CurseForge'dan elle indirilen modlar, haritalar, mod paketleri, shader ve doku paketleri. CurseForge uygulamalara izinsiz indirme yaptırmaz; indirmeyi kişi kendi tarayıcısında yapar.
// Nearlan yalnızca kişi isteyince ve en çok yarım saat, İndirilenler klasörüne YENİ gelen .jar ve .zip dosyalarına bakar.
// Eski dosyalara bakmaz, hiçbir şeyi kendiliğinden kurmaz ve indirilen dosyayı silmez.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { sumOf } from './disk.js';
import { indexMods } from './crash.js';
import { cameFrom, isCurse, misfit, readModFile, runsOn } from './mod-file.js';
import { readBundle } from './found-zip.js';
import { safeFile, safeJar } from './mods.js';

/** Modrinth bu dosyayı seçili sürüm için tanıyor mu? Sürüm sonradan değiştiyse bilgi eskir. */
const sure = (f, mc, type) => Boolean(f.project) && f.at === `${type} ${mc}`;
const WAIT = 30 * 60 * 1000, EVERY = 1000, GIVE_UP = 20, MAX = 300 * 1024 * 1024, MAX_ZIP = 3 * 1024 ** 3, MAX_FOUND = 20;
const ours = (n) => safeJar(n) || safeFile(n, 'zip');

export class HandMods extends EventEmitter {
  /** put: { harita, shader, doku } -> dosyayı yerine koyan işler. has(özet): bu paket zaten kurulu mu? */
  constructor({ mods, downloads, wait = WAIT, every = EVERY, origin = cameFrom, put = {}, has = () => false }) {
    super();
    Object.assign(this, { place: put, has, want: 'mod', mods, downloads, wait, every, origin, seen: new Map(), found: [], until: 0, timer: null, seq: 0, jars: new Map() });
  }
  /** Neden eklenemez? null: eklenebilir, 'twin': zaten var, 'loader' ve 'mc': uymuyor. */
  why(f) { if (f.what !== 'mod') return this.has(f.sha512) ? 'twin' : null; const { mc, type } = this.mods.state; return f.twin ? 'twin' : sure(f, mc, type) ? null : misfit(f, mc, type); }
  view() {
    const { mc, type } = this.mods.state;
    return { waiting: this.until > 0, want: this.want, found: this.found.map((f) => (f.what !== 'mod' ? { what: f.what, key: f.key, file: f.file, title: f.title, number: f.number ?? '', from: f.from, curse: isCurse(f.from), why: this.why(f), mc: f.mc ?? null, type: f.type ?? null, count: f.what === 'harita' ? f.worlds.length : f.count ?? 0, size: f.size } : { what: 'mod', safe: f.safe ?? null, key: f.key, file: f.file, title: f.title, number: f.number, types: f.types, from: f.from, curse: isCurse(f.from), why: this.why(f), needs: sure(f, mc, type) ? [] : f.needs })) };
  }
  async list() {
    const dir = this.downloads(), names = await fs.readdir(dir).catch(() => []), out = new Map(), all = new Set(names.map((n) => n.toLowerCase()));
    for (const n of names) {
      if (!ours(n) || all.has(`${n.toLowerCase()}.part`)) continue; // Firefox inerken yanında .part tutar
      const s = await fs.lstat(path.join(dir, n)).catch(() => null);
      if (s?.isFile()) out.set(n, { mark: `${s.size}|${s.mtimeMs}`, size: s.size });
    }
    return out;
  }
  async start(want = 'mod') {
    this.want = want;
    const seq = ++this.seq;
    clearTimeout(this.timer);
    // Zaten bekliyorsa bu arada inmiş bir dosya eski sayılmasın.
    if (!this.until) { const now = await this.list(); if (seq !== this.seq) return; this.seen = new Map([...now].map(([n, x]) => [n, { mark: x.mark, done: true }])); }
    this.until = Date.now() + this.wait;
    this.emit('change');
    this.next(seq);
  }
  next(seq) { this.timer = setTimeout(() => this.poll(seq).catch(() => {}).finally(() => { if (seq === this.seq && this.until) this.next(seq); }), this.every); this.timer.unref?.(); }
  stop() { this.seq++; clearTimeout(this.timer); this.until = 0; this.emit('change'); }
  async poll(seq = this.seq) {
    if (Date.now() > this.until) return this.stop();
    for (const [n, x] of await this.list()) {
      if (seq !== this.seq) return;
      const old = this.seen.get(n);
      if (old?.mark !== x.mark) { this.seen.set(n, { mark: x.mark, tries: 0, done: false }); continue; } // hâlâ iniyor olabilir
      if (old.done || !x.size) continue;
      let it = null;
      try { it = await this.look(path.join(this.downloads(), n)); } catch { if (++old.tries < GIVE_UP) continue; }
      old.done = true;
      if (!it || seq !== this.seq) continue; // Minecraft dosyası değil
      this.put(it);
      this.emit('found', it);
    }
  }
  put(it) { this.found = [it, ...this.found.filter((f) => f.sha512 !== it.sha512)].slice(0, MAX_FOUND); this.emit('change'); }
  /** Dosyayı okur; kopyalamaz, kurmaz. */
  async look(full) {
    if (/\.zip$/i.test(full)) return this.lookZip(full);
    const s = await fs.stat(full), file = path.basename(full).replace(/\s*\(\d+\)(?=\.jar$)/i, '');
    if (!s.isFile() || s.size > MAX || !safeJar(file)) return null;
    const meta = await readModFile(full);
    if (!meta) return null;
    const { mc, type } = this.mods.state, sha512 = await sumOf(full, 'sha512'), known = await this.mods.known([sha512]).catch(() => new Map());
    const here = await indexMods(this.mods.modsDir, this.jars), ids = new Set(here.flatMap((j) => [...j.ids]));
    const same = here.find((j) => j.ids.has(meta.id)), mine = this.mods.state.hand.find((h) => h.id === meta.id);
    const needs = (meta.needs[runsOn(meta.types, type, mc) && !meta.types.includes(type) ? 'forge' : type] ?? []).filter((x) => !ids.has(x));
    // CurseForge indirme sayısını söylemez; bu yüzden oradan gelen her dosya taranır.
    const r = await this.mods.guard?.check(full, sha512), safe = r ? { ...r, trusted: this.mods.guard.trusted.has(sha512) } : null;
    return {
      what: 'mod', ...meta, safe, needs, key: sha512.slice(0, 16), full, file, sha512, from: await this.origin(full),
      project: known.get(sha512)?.project_id ?? null, at: `${type} ${mc}`,
      // Aynı mod iki kez yüklenirse oyun açılmaz. Elle eklenmiş eski sürümün yerine geçebilir.
      twin: Boolean(same) && (!mine || mine.sha512 === sha512),
    };
  }
  async lookZip(full) {
    const s = await fs.stat(full), file = path.basename(full).replace(/\s*\(\d+\)(?=\.zip$)/i, '');
    if (!s.isFile() || s.size > MAX_ZIP || !safeFile(file, 'zip')) return null;
    const b = await readBundle(full);
    if (!b) return null;
    const sha512 = await sumOf(full, 'sha512');
    return { ...b, key: sha512.slice(0, 16), full, file, sha512, size: s.size, from: await this.origin(full) };
  }
  /** Kişinin kendi seçtiği dosya. */
  async pick(full) {
    const it = await this.look(full).catch(() => null);
    if (!it) throw new Error('ELLE_MOD_DEGIL');
    this.put(it);
  }
  async add(key, force = false) {
    const it = this.found.find((f) => f.key === key);
    if (!it) throw new Error('ELLE_YOK');
    if (it.what !== 'mod') {
      if (!this.place[it.what]) throw new Error('ELLE_YOK');
      const made = await this.place[it.what](it);
      this.skip(key);
      return { title: it.title, what: it.what, made: made ?? null };
    }
    const { mc, type } = this.mods.state, why = sure(it, mc, type) ? null : misfit(it, mc, type);
    if (it.twin) throw new Error('ELLE_VAR');
    if (why === 'loader' || (why && !force)) throw new Error('ELLE_UYMAZ');
    await this.mods.addFile(it, force);
    this.skip(key);
    return { title: it.title, what: 'mod' };
  }
  skip(key) { this.found = this.found.filter((f) => f.key !== key); this.emit('change'); }
}
