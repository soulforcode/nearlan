// Discord profilinde "Nearlan oynuyor" yazısı. Aynı bilgisayardaki Discord uygulamasıyla yerel kanaldan konuşur; hesap ya da parola kullanmaz.
// Oda kodu, adres ve arkadaş adları hiçbir zaman gönderilmez.
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { INVITE_PAGE } from './invite.js';

/** Discord geliştirici sayfasında açılan uygulamanın herkese açık numarası. Boşken özellik görünmez. */
export const DISCORD_APP_ID = '1585439817221677219';
/** Davet sayfasıyla aynı yerde duran simge; Discord bunu kendi sunucusu üzerinden gösterir. */
export const ICON = `${INVITE_PAGE}icon.png`;
export const isAppId = (s) => typeof s === 'string' && /^\d{17,20}$/.test(s);

const HELLO = 0, FRAME = 1, CLOSE = 2, PING = 3, PONG = 4;
const MAX = 64 * 1024;
export function encode(op, data) {
  const b = Buffer.from(JSON.stringify(data)), h = Buffer.alloc(8);
  h.writeUInt32LE(op, 0);
  h.writeUInt32LE(b.length, 4);
  return Buffer.concat([h, b]);
}

export class Discord {
  constructor({ appId = DISCORD_APP_ID, pipes = Array.from({ length: 10 }, (_, i) => `\\\\?\\pipe\\discord-ipc-${i}`), retryMs = 15000 } = {}) {
    Object.assign(this, { appId, pipes, retryMs, on: false, activity: null, sent: null, sock: null, ready: false });
  }
  get available() { return isAppId(this.appId); }

  /** activity: { start } (ana ekran), { details, state, size, max, start } (odada) ya da null (hiçbir şey gösterme) */
  set(on, activity) {
    this.on = Boolean(on && this.available);
    this.activity = activity;
    if (!this.on) return this.stop();
    if (this.ready) this.push();
    else if (activity && !this.sock && !this.timer) this.open();
  }
  push() {
    const a = this.activity, key = JSON.stringify(a), text = (s) => (s?.length >= 2 ? s.slice(0, 128) : undefined); // Discord sınırı 2–128
    if (key === this.sent) return;
    this.sent = key;
    this.write(FRAME, { cmd: 'SET_ACTIVITY', nonce: randomUUID(), args: { pid: process.pid, activity: a && { details: text(a.details), state: text(a.state), timestamps: { start: a.start }, assets: { large_image: ICON, large_text: 'Nearlan' }, ...(a.size ? { party: { id: 'nearlan', size: [a.size, a.max] } } : {}), instance: false } } });
  }
  write(op, data) { try { this.sock?.write(encode(op, data)); } catch { /* Discord kapanmış */ } }

  async open() {
    this.opening ??= (async () => {
      for (const p of this.pipes) {
        if (!this.on) return;
        const s = await new Promise((res) => { const c = net.connect(p); c.once('connect', () => res(c)); c.once('error', () => res(null)); });
        if (!s) continue;
        if (!this.on) { s.destroy(); return; }
        return this.attach(s);
      }
      this.later();
    })().finally(() => { this.opening = null; });
    return this.opening;
  }
  attach(s) {
    this.sock = s;
    let buf = Buffer.alloc(0);
    s.on('error', () => {});
    s.on('close', () => { if (this.sock !== s) return; Object.assign(this, { sock: null, ready: false, sent: null }); this.later(); });
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 8) {
        const op = buf.readUInt32LE(0), n = buf.readUInt32LE(4);
        if (n > MAX) return s.destroy();
        if (buf.length < 8 + n) return;
        let m = null;
        try { m = JSON.parse(buf.toString('utf8', 8, 8 + n)); } catch { /* bozuk çerçeve atlanır */ }
        buf = buf.subarray(8 + n);
        if (op === PING) this.write(PONG, m ?? {});
        else if (op === CLOSE) return s.destroy();
        else if (op === FRAME && m?.evt === 'READY') { this.ready = true; this.push(); }
      }
    });
    this.write(HELLO, { v: 1, client_id: this.appId });
  }
  /** Discord sonradan açılırsa da görünsün; odada değilken boşuna denenmez. */
  later() {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.on || !this.activity) return;
    this.timer = setTimeout(() => { this.timer = null; if (this.on && this.activity && !this.sock) this.open(); }, this.retryMs);
  }
  stop() {
    clearTimeout(this.timer);
    Object.assign(this, { timer: null, on: false, ready: false, sent: null });
    const s = this.sock;
    this.sock = null;
    s?.destroy(); // bağlantı kapanınca Discord yazıyı kendisi kaldırır
  }
}
