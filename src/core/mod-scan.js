// Mod taraması: indirilen .jar dosyasının içindeki kodu çalıştırmadan okur ve zararlı yazılım izi arar.
// Hiçbir dosya bilgisayardan çıkmaz. İz bulunmaması güvenli olduğunu kanıtlamaz; o yüzden sonuç "Undetected" diye gösterilir.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { sumOf, writeAtomic } from './disk.js';
import { readZipEntries, readZipFile } from './download.js';

/** Kurallar değişince artırılır; eski sonuçlar geçersiz olur. */
export const RULES = 1;
/** Bundan çok indirilen modlar taranmaz, "Safe" sayılır. */
export const KNOWN = 500000;
const MAX_CLASS = 8 * 1024 * 1024, MAX_INNER = 64 * 1024 * 1024, MAX_TOTAL = 600 * 1024 * 1024;

// ---- sınıf dosyası ----
/** Sınıfın sabitleri: yazılar, çağırdığı işler ve adlar. Kod çalıştırılmaz. Sınıf değilse null. */
export function readClass(b) {
  if (b.length < 10 || b.readUInt32BE(0) !== 0xcafebabe) return null;
  const count = b.readUInt16BE(8), at = new Array(count), tag = new Uint8Array(count);
  let p = 10;
  for (let i = 1; i < count; i++) {
    const k = tag[i] = b[p];
    at[i] = p + 1;
    if (k === 1) p += 3 + b.readUInt16BE(p + 1);
    else if (k === 5 || k === 6) { p += 9; i++; } else if ([3, 4, 9, 10, 11, 12, 17, 18].includes(k)) p += 5;
    else if (k === 15) p += 4;
    else if ([7, 8, 16, 19, 20].includes(k)) p += 3;
    else return null;
    if (p > b.length) return null;
  }
  const text = (i) => (tag[i] === 1 ? b.toString('utf8', at[i] + 2, at[i] + 2 + b.readUInt16BE(at[i])) : ''), ref = (i, o = 0) => b.readUInt16BE(at[i] + o);
  const texts = [], calls = new Set(), names = [];
  for (let i = 1; i < count; i++) {
    if (tag[i] === 8) texts.push(text(ref(i)));
    else if (tag[i] === 10 || tag[i] === 11) { const c = ref(i), n = ref(i, 2); if (tag[c] === 7 && tag[n] === 12) calls.add(`${text(ref(c))}.${text(ref(n))}${text(ref(n, 2))}`); } else if (tag[i] === 1 && b.readUInt16BE(at[i]) < 200) names.push(text(i));
  }
  const cls = (o) => { if (p + 6 > b.length) return null; const i = b.readUInt16BE(p + o); return tag[i] === 7 ? text(ref(i)) : null; };
  return { texts, calls, names, code: b.subarray(p), self: cls(2), up: cls(4), abstract: p + 2 <= b.length && (b.readUInt16BE(p) & 0x0600) !== 0 };
}
/** Harf harf dizilerek gizlenmiş yazılar: new String(new byte[]{104, 116, …}) */
export function hiddenTexts(code) {
  const out = [];
  const push = (p) => { const x = code[p]; return x >= 2 && x <= 8 ? [x - 3, 1] : x === 0x10 ? [code.readInt8(p + 1), 2] : x === 0x11 ? [code.readInt16BE(p + 1), 3] : null; };
  let run = [], end = -1;
  const flush = () => { if (run.length >= 6) out.push(Buffer.from(run).toString('latin1')); run = []; };
  for (let p = 0; p < code.length - 6; p++) {
    if (code[p] !== 0x59) continue; // dup
    const i = push(p + 1), v = i && push(p + 1 + i[1]), q = v && p + 1 + i[1] + v[1];
    if (!v || (code[q] !== 0x54 && code[q] !== 0x55)) continue; // bastore, castore
    if (p !== end || i[0] === 0) flush();
    run.push(v[0] & 255);
    end = q + 1;
    p = q;
  }
  flush();
  return out;
}
/** Base64 ile gizlenmiş okunabilir yazı ya da null. */
function unbase(s) {
  if (s.length < 16 || s.length > 4000 || s.length % 4 === 1 || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(s)) return null;
  const b = Buffer.from(s, 'base64');
  return b.length > 8 && b.every((x) => (x >= 32 && x < 127) || x === 10 || x === 13) ? b.toString('latin1') : null;
}

// ---- izler ----
/** Daha önce yakalanmış Minecraft zararlılarının (fractureiser, Stargazers) bilinen izleri. */
const SEEN = /85\.217\.144\.130|107\.189\.3\.101|95\.214\.27\.172|147\.45\.79\.104|185\.95\.159\.125|skyrage\.de|files-8ie\.pages\.dev|dev[./]neko[./]neko(client|injector)|libWebGL64\.jar|^neko\.run$|MicrosoftEdgeUpdateTaskMachineVM|xn--c1akjda5a|me[./]baikal[./]club/i;
const INJECTED = /^_[0-9a-f]{32}$/;
const ADDRESS = /^(https?:\/\/|\d{1,3}(\.\d{1,3}){3}$)|https?:\/\/[\w.-]+\.\w{2,}/i;
const HOOK = /(discord(app)?\.com\/api\/(v\d+\/)?webhooks\/\d{15,}\/|api\.telegram\.org\/bot\d{6,}:)/i;
/** Parolaların, oturumların ve cüzdanların durduğu yerler. */
const VAULT = [/\bLogin Data\b|cookies\.sqlite|logins\.json|key4\.db/i, /(discord|discordcanary|discordptb|Lightcord)[\\/]+Local Storage|Local Storage[\\/]+leveldb/i, /wallet\.dat|Exodus[\\/]+exodus\.wallet|Electrum[\\/]+wallets|atomic[\\/]+Local Storage/i, /launcher_accounts(_microsoft_store)?\.json|launcher_msa_credentials|microsoft_accounts\.json/i, /Telegram Desktop[\\/]+tdata/i];
const GUARD = /Add-MpPreference|Set-MpPreference|DisableAntiSpyware|DisableRealtimeMonitoring/i;
const START = /CurrentVersion\\+Run\b|Start Menu\\+Programs\\+Startup|\bschtasks\b.*\/create|\.config\/systemd\/user/i;
const SHELL = /\bpowershell(\.exe)?\b|\bmshta\b|\bbitsadmin\b|\bcertutil\b.*-urlcache|\bwscript\b|\bcscript\b/i;
const RUNS = /^java\/lang\/(Runtime\.exec|ProcessBuilder\.(<init>|start))\(/, NET = /^java\/net\/(URL\.(openStream|openConnection)|HttpURLConnection\.|Socket\.<init>|http\/HttpClient\.)|^okhttp3\/|^org\/apache\/http\//;
const TOKEN = /^(getAccessToken|func_148254_d|m_92547_|method_1674|func_111286_b)$/;
const PROGRAM = /\.(scr|vbs|vbe|hta|lnk|ps1|pif)$/i;

/** Bir .jar'ın izleri. fh: açık dosya ya da bellekteki kopyası; içindeki .jar'lara da bakılır. */
async function lookIn(fh, found, depth) {
  for (const en of await readZipEntries(fh)) {
    if (en.name.endsWith('/')) continue;
    if (PROGRAM.test(en.name)) found.add('dosya');
    const jar = /\.jar$/i.test(en.name), cls = /\.class\/?$/i.test(en.name);
    if (!cls && !(jar && depth < 3)) continue;
    found.total += en.size;
    if (found.total > MAX_TOTAL) throw new Error('COK_BUYUK');
    let b;
    try { b = await readZipFile(fh, en, jar ? MAX_INNER : MAX_CLASS); } catch { found.unread++; continue; }
    if (jar) await lookIn(memory(b), found, depth + 1).catch((e) => { if (e.message === 'COK_BUYUK') throw e; found.unread++; });
    else { const c = readClass(b); if (c) { found.classes++; judgeClass(c, found); } }
  }
}
const memory = (b) => ({ stat: async () => ({ size: b.length }), read: async (to, off, len, pos) => ({ bytesRead: b.copy(to, off, pos, pos + len) }) });

export function judgeClass({ texts, calls, names, code }, found) {
  const all = [...calls], any = (re) => all.some((c) => re.test(c)), hidden = [];
  if (all.some((c) => c.startsWith('java/lang/String.<init>([B') || c.startsWith('java/lang/String.<init>([C'))) hidden.push(...hiddenTexts(code));
  for (const s of texts) { const x = unbase(s); if (x) hidden.push(x); }
  const every = [...texts, ...hidden], says = (re) => every.some((s) => re.test(s));
  if (says(SEEN) || names.some((n) => SEEN.test(n))) found.add('bilinen');
  const secret = hidden.some((s) => ADDRESS.test(s) || SHELL.test(s)), loads = any(/^java\/net\/URLClassLoader\.(<init>|newInstance)/) || (names.includes('java/net/URLClassLoader') && any(/^java\/lang\/reflect\/Constructor\.newInstance/)) || any(/^java\/lang\/(ClassLoader|invoke\/MethodHandles\$Lookup)\.define(Class|HiddenClass)/);
  if (secret) found.add('gizli');
  if (loads && names.some((n) => INJECTED.test(n)) && any(/^java\/lang\/String\.<init>\(\[B/)) found.add('bilinen');
  if (loads && secret) found.add('gizliIndirme');
  else if (loads && (any(/^java\/net\/URL\.openStream/) || texts.some((s) => /^https?:\/\/.+\.jar\b/i.test(s)))) found.add('uzaktan');
  if (says(HOOK)) found.add('webhook');
  if (says(GUARD)) found.add('koruma');
  VAULT.forEach((re, i) => { if (says(re)) found.vault.add(i); });
  if (any(NET)) found.net = true;
  if (names.some((n) => TOKEN.test(n))) found.token = true;
  if (any(RUNS) && says(SHELL)) found.add('komut');
  if (says(START)) found.add('baslangic');
}
/** Bulunan izlerden sonuç: zararli, supheli ya da temiz. why: gösterilecek nedenler. */
export function verdict(found) {
  const why = new Set(found.codes);
  if (found.vault.size) why.add('calma');
  const webhook = why.has('webhook'), bad = why.has('bilinen') || why.has('koruma') || why.has('gizliIndirme') || (found.vault.size > 1 && (found.net || webhook)) || (found.vault.size > 0 && webhook) || (webhook && found.token);
  if (webhook && found.token) why.add('jeton');
  return { k: bad ? 'zararli' : why.size ? 'supheli' : 'temiz', why: [...why] };
}
export function blank() { const codes = new Set(); return { codes, add: (c) => codes.add(c), vault: new Set(), net: false, token: false, classes: 0, unread: 0, total: 0 }; }
/** Dosyayı okur ve sonucunu verir. Okunamazsa k: 'yok'. */
export async function scanJar(file) {
  const found = blank();
  let fh = null;
  try { fh = await fs.open(file, 'r'); await lookIn(fh, found, 0); } catch { const v = verdict(found); return v.k === 'temiz' ? { k: 'yok', why: [] } : v; } finally { await fh?.close(); }
  const v = verdict(found);
  return v.k === 'temiz' && found.unread > 3 ? { k: 'yok', why: [] } : v;
}

// ---- sonuçları tutan ----
const LEVELS = ['temiz', 'supheli', 'zararli', 'yok'];
export class ModGuard extends EventEmitter {
  constructor({ dataDir, scan = null }) {
    super();
    Object.assign(this, { file: path.join(dataDir, 'tarama.json'), files: new Map(), trusted: new Set(), counts: new Map(), waiting: new Map(), no: 0, line: Promise.resolve() });
    this.scan = scan ?? ((f) => this.inWorker(f));
  }
  async load() {
    const j = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null);
    if (!j || typeof j !== 'object') return;
    if (j.v === RULES) for (const [s, r] of Object.entries(j.files ?? {})) if (LEVELS.includes(r?.k) && Array.isArray(r.why)) this.files.set(s, { k: r.k, why: r.why.filter((x) => typeof x === 'string') });
    for (const s of Array.isArray(j.trusted) ? j.trusted : []) if (typeof s === 'string') this.trusted.add(s);
    for (const [p, n] of Object.entries(j.counts ?? {})) if (n >= KNOWN) this.counts.set(p, n);
  }
  save() {
    clearTimeout(this.saver);
    this.saver = setTimeout(() => {
      const last = (m, n) => Object.fromEntries([...m].slice(-n));
      fs.mkdir(path.dirname(this.file), { recursive: true }).then(() => writeAtomic(this.file, JSON.stringify({ v: RULES, files: last(this.files, 3000), trusted: [...this.trusted].slice(-1000), counts: last(new Map([...this.counts].filter(([, n]) => n >= KNOWN)), 5000) }))).catch(() => {});
    }, 500);
    this.saver.unref?.();
  }
  /** Modrinth'in söylediği indirme sayısı. */
  learn(project, n) { if (typeof project === 'string' && Number.isFinite(n) && this.counts.get(project) !== n) { this.counts.set(project, n); if (n >= KNOWN) this.save(); } }
  known(project) { return (this.counts.get(project) ?? 0) >= KNOWN; }
  /** Ekrandaki etiket: safe, temiz (Undetected), supheli, zararli, yok (okunamadı) ya da henüz bakılmadıysa null. */
  badge({ project = null, sha512 = null } = {}) {
    const r = this.files.get(sha512);
    if (r?.k !== 'zararli' && project && this.known(project)) return { k: 'safe', why: [] };
    return r ? { ...r, trusted: this.trusted.has(sha512) } : null;
  }
  /** Aynı dosya ikinci kez okunmaz. */
  check(file, sha512) {
    if (this.files.has(sha512)) return Promise.resolve(this.files.get(sha512));
    if (!this.waiting.has(sha512)) {
      this.waiting.set(sha512, this.scan(file).then((r) => { this.files.set(sha512, r); this.save(); return r; }).catch(() => ({ k: 'yok', why: [] })).finally(() => this.waiting.delete(sha512)));
    }
    return this.waiting.get(sha512);
  }
  trust(list) { for (const s of list) this.trusted.add(s); this.save(); this.emit('change'); }
  /** Okunamayan dosya da onay ister gibi davranmaz; yalnız iz bulunan ve güvenilmemiş dosya kuşkuludur. */
  doubtful(r, sha512) { return r.k === 'zararli' || (r.k === 'supheli' && !this.trusted.has(sha512)); }
  /** Klasörde duran dosyalara sırayla bakar. list: [{ file, sha512?, project? }] */
  async sweep(list) {
    let n = 0;
    for (const x of list) {
      if (x.project && this.known(x.project)) continue;
      const s = x.sha512 ?? await sumOf(x.file, 'sha512').catch(() => null);
      if (!s || this.files.has(s)) continue;
      await this.check(x.file, s);
      if (++n % 5 === 0) this.emit('change');
    }
    if (n) this.emit('change');
    return n;
  }
  /** Tarama ayrı iş parçacığında yapılır; ekran donmaz. İş bitince parçacık kapanır. */
  inWorker(file) {
    clearTimeout(this.rest);
    if (!this.worker) {
      const w = this.worker = new Worker(new URL('./mod-scan-worker.js', import.meta.url)), jobs = this.jobs = new Map();
      const gone = () => { for (const j of jobs.values()) j.rej(new Error('DURDU')); jobs.clear(); if (this.worker === w) this.worker = null; };
      w.on('message', ({ no, value }) => { jobs.get(no)?.res(value); jobs.delete(no); if (!jobs.size) { clearTimeout(this.rest); this.rest = setTimeout(() => this.stop(), 5000); this.rest.unref?.(); } });
      w.on('error', gone);
      w.on('exit', gone);
    }
    return new Promise((res, rej) => { const no = ++this.no; this.jobs.set(no, { res, rej }); this.worker.postMessage({ no, file }); });
  }
  stop() { clearTimeout(this.rest); const w = this.worker; this.worker = null; return w?.terminate(); }
}
