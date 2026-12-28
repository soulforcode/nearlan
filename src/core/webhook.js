// Discord'a haber: sunucu açılınca kişinin kendi kanalına bir ileti gider, oyundakilerin sayısı değiştikçe aynı ileti güncellenir.
// Adres kanala yazma yetkisi verdiği için gizlidir: şifreli saklanır, ekrana, günlüğe ve rapora yazılmaz. Oda kodu ve oyuncu adları hiç gitmez.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import { writeAtomic } from './disk.js';

const HOOK = /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/(\d{15,22})\/([\w-]{50,100})\/?$/;
export function cleanHook(s) { const m = HOOK.exec(String(s ?? '').trim()); return m ? `https://discord.com/api/webhooks/${m[1]}/${m[2]}` : null; }
/** Discord'un biçim işaretleri dünyanın adında çalışmasın. */
const plain = (s) => String(s ?? '').replace(/[\\*_~`|>#[\]()@:<]/g, '\\$&').slice(0, 80);

export class Webhook extends EventEmitter {
  /** seal/open: adresi bu Windows hesabına bağlı şifreler. text(durum): iletinin yazısı, kişinin dilinde. */
  constructor({ file, text, seal = (s) => s, open = (s) => s, fetcher = fetch, note = () => {}, everyMs = 15000 }) {
    super();
    Object.assign(this, { file, text, seal, open, fetcher, note, everyMs, url: null, error: null, msg: null, sent: null, want: null, at: 0 });
  }
  async load() {
    const j = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null);
    try { this.url = j?.adres ? cleanHook(this.open(j.adres)) : null; } catch { this.url = null; }
  }
  view() { return { on: Boolean(this.url), error: this.error }; }
  /** Adresi dener, kanala bir satır yazar, sonra saklar. Boş adres kapatır. */
  async set(value) {
    if (!String(value ?? '').trim()) { this.url = null; await fs.rm(this.file, { force: true }); } else {
      const url = cleanHook(value);
      if (!url) throw new Error('HABER_ADRES');
      const r = await this.call('POST', `${url}?wait=true`, this.text({ is: 'deneme' })).catch(() => { throw new Error('HABER_GITMEDI'); });
      if (!r.ok) throw new Error([401, 403, 404].includes(r.status) ? 'HABER_ADRES' : 'HABER_GITMEDI');
      await writeAtomic(this.file, JSON.stringify({ adres: this.seal(url) }));
      this.url = url;
    }
    Object.assign(this, { error: null, msg: null, sent: null });
    this.emit('change');
  }
  call(method, url, content) { return this.fetcher(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: content.slice(0, 1800), allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(15000), redirect: 'error' }); }
  /** state: { world, mc, mods, n, since } sunucu açıkken; null kapalıyken. Sık çağrılabilir. */
  update(state) {
    if (state) this.want = { is: 'acik', ...state, world: plain(state.world) };
    else if (this.want?.is === 'acik') this.want = { ...this.want, is: 'kapali', ms: Date.now() - this.want.since };
    else return;
    this.later(0);
  }
  later(ms) {
    if (this.timer || !this.url) return;
    this.timer = setTimeout(() => { this.timer = null; this.send().catch(() => {}); }, Math.max(ms, this.want.is === 'kapali' ? 0 : this.at + this.everyMs - Date.now()));
    this.timer.unref?.();
  }
  async send() {
    if (this.sending || !this.want || !this.url) return;
    const { want } = this, text = this.text(want), key = want.since;
    if (this.sent === `${key}|${text}`) { if (want.is === 'kapali') this.want = null; return; }
    const id = this.msg?.key === key ? this.msg.id : null;
    if (!id && want.is === 'kapali') { this.want = null; return; } // açılışı bildirilmemiş
    this.sending = true;
    this.at = Date.now();
    let wait = 60000, done = false;
    try {
      const r = await this.call(id ? 'PATCH' : 'POST', id ? `${this.url}/messages/${id}` : `${this.url}?wait=true`, text);
      if (r.status === 429) wait = Math.min(300, Number(r.headers.get('retry-after')) || 30) * 1000;
      else if ([401, 403, 404].includes(r.status)) { if (id) { this.msg = null; if (want.is === 'kapali') this.want = null; } else { this.error = 'HABER_ADRES'; this.want = null; this.emit('change'); } } else if (r.ok) {
        const j = await r.json().catch(() => null);
        if (!id && /^\d{15,22}$/.test(j?.id ?? '')) this.msg = { key, id: j.id };
        this.sent = `${key}|${text}`;
        done = true;
        if (this.error) { this.error = null; this.emit('change'); }
      }
      if (!done) this.note(`discord haberi: ${r.status}`);
    } catch (e) { this.note(`discord haberi: ${e.name}`); } finally { this.sending = false; } // hata yazısında adres geçebilir
    if (this.want && (!done || this.want !== want)) this.later(done ? 0 : wait);
    else if (done && want.is === 'kapali') this.want = null;
  }
  stop() { clearTimeout(this.timer); }
}
