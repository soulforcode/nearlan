// Minecraft'ın level.dat dosyasından yalnızca gereken alanları okur ve dünyayı en son açan oyuncunun kaydını çıkarır.
// Bu kayıt durursa dünyayı devralan kişi öncekinin envanteri ve konumuyla başlar. Oyuncuların kendi kayıtları ayrı dosyalarda kalır.
import { gunzipSync, gzipSync } from 'node:zlib';

const SIZE = [0, 1, 2, 4, 8, 4, 8];
const MAX = 64 * 1024 * 1024;

/** Data içindeki alanları verir: Map(ad -> { type, start, body, end }). start, türü ve adı da kapsar. */
function dataFields(b) {
  let p = 0;
  const str = () => { const n = b.readUInt16BE(p), s = b.toString('utf8', p + 2, p + 2 + n); p += 2 + n; return s; };
  const skip = (type, depth) => {
    if (depth > 100) throw new Error('DUNYA_BOZUK');
    if (type === 10) { for (let t; (t = b.readUInt8(p++));) { str(); skip(t, depth + 1); } } else if (type === 9) {
      const t = b.readUInt8(p++), n = b.readInt32BE(p);
      p += 4;
      if (SIZE[t] !== undefined) p += Math.max(0, n) * SIZE[t]; else for (let i = 0; i < n; i++) skip(t, depth + 1);
    } else if (type === 8) str();
    else if (type === 7) p += 4 + b.readInt32BE(p);
    else if (type === 11) p += 4 + 4 * b.readInt32BE(p);
    else if (type === 12) p += 4 + 8 * b.readInt32BE(p);
    else if (type >= 1 && type <= 6) p += SIZE[type];
    else throw new Error('DUNYA_BOZUK');
    if (p > b.length) throw new Error('DUNYA_BOZUK');
  };
  const fields = () => {
    const out = new Map();
    for (;;) {
      const start = p, type = b.readUInt8(p++);
      if (!type) return out;
      const name = str(), body = p;
      skip(type, 0);
      out.set(name, { type, start, body, end: p });
    }
  };
  if (b.readUInt8(p++) !== 10) throw new Error('DUNYA_BOZUK');
  str();
  const data = fields().get('Data');
  if (data?.type !== 10) throw new Error('DUNYA_BOZUK');
  p = data.body;
  const out = fields();
  out.open = (f) => { p = f.body; return fields(); };
  return out;
}
const raw = (file) => { try { return gunzipSync(file, { maxOutputLength: MAX }); } catch { throw new Error('DUNYA_BOZUK'); } };
const guard = (fn) => { try { return fn(); } catch (e) { throw e.message === 'DUNYA_BOZUK' ? e : new Error('DUNYA_BOZUK', { cause: e }); } };
const text = (b, f) => (f?.type === 8 ? b.toString('utf8', f.body + 2, f.end) : null);

/** { name, mc } : dünyanın adı ve son kaydeden Minecraft sürümü. */
export const readLevel = (file) => guard(() => {
  const b = raw(file), d = dataFields(b), v = d.get('Version');
  return { name: text(b, d.get('LevelName')), mc: v?.type === 10 ? text(b, d.open(v).get('Name')) : null };
});

/** Dünyanın oyunda görünen adını değiştirir. */
export const withName = (file, name) => guard(() => {
  const b = raw(file), f = dataFields(b).get('LevelName');
  if (f?.type !== 8) return file;
  const s = Buffer.from(name, 'utf8'), n = Buffer.alloc(2);
  n.writeUInt16BE(s.length);
  return gzipSync(Buffer.concat([b.subarray(0, f.body), n, s, b.subarray(f.end)]));
});

/** Eski sürümlerde "Player", 26.1'den beri "singleplayer_uuid". */
export const withoutPlayer = (file) => guard(() => {
  const b = raw(file), d = dataFields(b);
  const cut = ['Player', 'singleplayer_uuid'].map((k) => d.get(k)).filter(Boolean).sort((x, y) => x.start - y.start);
  if (!cut.length) return file;
  const parts = [];
  let at = 0;
  for (const c of cut) { parts.push(b.subarray(at, c.start)); at = c.end; }
  return gzipSync(Buffer.concat([...parts, b.subarray(at)]));
});

const DIFFICULTY = ['peaceful', 'easy', 'normal', 'hard'], MODES = ['survival', 'creative', 'adventure', 'spectator'];
/** Dünyanın zorluğu ve oyun türü; sunucu ayarları aynısıyla yazılır. 26.1'den beri zorluk ayrı bir bölümdedir. */
export const readRules = (file) => guard(() => {
  const b = raw(file), d = dataFields(b), s = d.get('difficulty_settings'), f = s?.type === 10 ? d.open(s) : null;
  const byte = (x) => (x?.type === 1 ? b.readInt8(x.body) : null), mode = d.get('GameType');
  const named = text(b, f?.get('difficulty'));
  return {
    difficulty: DIFFICULTY.includes(named) ? named : DIFFICULTY[byte(d.get('Difficulty'))] ?? 'normal',
    gamemode: MODES[mode?.type === 3 ? b.readInt32BE(mode.body) : 0] ?? 'survival', hardcore: byte(f?.get('hardcore') ?? d.get('hardcore')) === 1,
  };
});
