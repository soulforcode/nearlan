// Elle indirilen bir mod dosyasının (.jar) içindeki kimlik bilgisi: hangi yükleyici, hangi Minecraft sürümü, neye ihtiyacı var.
// Dosya yalnızca okunur, çalıştırılmaz. İçindeki yazılar güvenilmez sayılır; kısaltılır ve temizlenir.
import fs from 'node:fs/promises';
import { readZipEntries, readZipFile } from './download.js';

const CORE = /^(minecraft|java|fabricloader|fabric-loader|quilt_loader|forge|neoforge|fml|mixinextras)$/;
const clean = (s, n) => String(s ?? '').replace(/[\p{C}<>]/gu, ' ').trim().slice(0, n);
/** Fabric API parça parça da istenebilir; hepsi tek moddur. */
export const whole = (id) => (/^fabric(-api|-api-base|-[\w-]+-v\d+)?$/.test(id) ? 'fabric-api' : id);
const bare = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const isId = (s) => typeof s === 'string' && /^[a-z][\w.-]{0,63}$/i.test(s);

// ---- sürüm aralıkları ----
const nums = (v) => (/^\d+(\.\d+)*$/.test(v) ? v.split('.').map(Number) : null);
function cmp(a, b) { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); if (d) return d; } return 0; }
/** Fabric yazımı: ">=1.21 <1.21.2", "~1.21.1", "1.21.x". Dönüş: uyar, uymaz ya da null (anlaşılamadı). */
function fabricTerm(term, at) {
  if (term === '*') return true;
  const [, op, raw] = /^(>=|<=|>|<|=|~|\^)?(.*)$/.exec(term), text = raw.replace(/-.*$/, ''), wild = /^(\d+(?:\.\d+)*)\.[xX*]$/.exec(text), v = nums(wild ? wild[1] : text);
  if (!v) return null;
  const upTo = (n) => cmp(at, v) >= 0 && cmp(at, [...v.slice(0, n - 1), (v[n - 1] ?? 0) + 1]) < 0;
  if (wild) return upTo(v.length);
  if (op === '~') return upTo(Math.min(2, v.length));
  if (op === '^') return upTo(1);
  const d = cmp(at, v);
  return { '>=': d >= 0, '<=': d <= 0, '>': d > 0, '<': d < 0 }[op] ?? d === 0;
}
/** Forge yazımı: "[1.21,1.22)", "[1.21.1]", "1.21". Virgülle birden çok aralık olabilir. */
function mavenRange(range, at) {
  const parts = [...range.matchAll(/([[(])([^\])]*)([\])])/g)];
  if (!parts.length) { const v = nums(range.trim()); return v ? cmp(at, v) >= 0 : null; }
  let unknown = false;
  for (const [, open, body, close] of parts) {
    const ends = body.split(',').map((x) => x.trim().replace(/-.*$/, '')), [lo, hi] = ends.map((x) => (x ? nums(x) : undefined));
    if (lo === null || hi === null) { unknown = true; continue; }
    if (ends.length === 1) { if (lo && cmp(at, lo) === 0) return true; continue; }
    if ((!lo || (open === '[' ? cmp(at, lo) >= 0 : cmp(at, lo) > 0)) && (!hi || (close === ']' ? cmp(at, hi) <= 0 : cmp(at, hi) < 0))) return true;
  }
  return unknown ? null : false;
}
/** ranges: [{type, text: [seçenekler]}]. Anlaşılamayan aralık engel sayılmaz (null). */
export function allows(range, mc) {
  const at = nums(String(mc));
  if (!range || !at) return null;
  if (range.kind === 'maven') return mavenRange(range.any[0], at);
  let unknown = false;
  for (const one of range.any) {
    const got = one.split(/\s+/).filter(Boolean).map((x) => fabricTerm(x, at));
    if (got.every((x) => x === true)) return true;
    if (!got.includes(false)) unknown = true;
  }
  return unknown ? null : false;
}
/** Bu dosya seçili yükleyiciyle çalışır mı? NeoForge 1.20.1, Forge modlarını da çalıştırır. */
export const runsOn = (types, type, mc) => types.includes(type) || (type === 'neoforge' && mc === '1.20.1' && types.includes('forge'));
/** loader: yükleyicisi başka, mc: Minecraft sürümü başka, null: engel yok */
export function misfit(m, mc, type) {
  if (!runsOn(m.types, type, mc)) return 'loader';
  return allows(m.ranges?.[m.types.includes(type) ? type : 'forge'], mc) === false ? 'mc' : null;
}

// ---- dosyanın içi ----
/** Modun "bununla çalışmam" dedikleri. */
function brokenBy(o) {
  return o && typeof o === 'object' && !Array.isArray(o) ? Object.entries(o).filter(([id]) => isId(id) && !CORE.test(id)).slice(0, 100).map(([id, v]) => { const any = [v].flat().filter((x) => typeof x === 'string' && x.length < 200).slice(0, 20); return { id: id.toLowerCase(), range: any.length && !any.includes('*') ? { kind: 'fabric', any } : null }; }) : [];
}
function fromFabric(text, key) {
  // Bazı modlar metnin içine satır sonu koyuyor; JSON bunu kabul etmez.
  const j = JSON.parse(text.replace(/[\x00-\x1f]+/g, ' ')), dep = j.depends && typeof j.depends === 'object' && !Array.isArray(j.depends) ? j.depends : {};
  if (key === 'quilt') { const q = j.quilt_loader ?? {}; return { id: q.id, name: q.metadata?.name, number: q.version, needs: [], breaks: [], range: null }; }
  const any = [dep.minecraft].flat().filter((x) => typeof x === 'string' && x.length < 200).slice(0, 20);
  return { id: j.id, name: j.name, number: j.version, needs: Object.keys(dep), breaks: brokenBy(j.breaks), range: any.length ? { kind: 'fabric', any } : null };
}
function fromToml(text) {
  const blocks = text.replace(/\r/g, '').replace(/("""|''')[\s\S]*?\1/g, '""').split(/^(?=\s*\[\[)/m);
  const get = (b, k) => new RegExp(`^\\s*${k}\\s*=\\s*(?:"([^"\\n]*)"|'([^'\\n]*)'|(\\w+))`, 'mi').exec(b)?.slice(1).find((x) => x !== undefined);
  const own = blocks.find((b) => /^\s*\[\[\s*mods\s*\]\]/.test(b)) ?? '', id = get(own, 'modId');
  const deps = blocks.filter((b) => /^\s*\[\[\s*dependencies\b/.test(b)).map((b) => ({ id: get(b, 'modId'), bad: get(b, 'type')?.toLowerCase() === 'incompatible', must: (get(b, 'type') ?? (get(b, 'mandatory') === 'false' ? 'optional' : 'required')).toLowerCase() === 'required', client: /^client$/i.test(get(b, 'side') ?? ''), onServer: /^server$/i.test(get(b, 'side') ?? ''), range: get(b, 'versionRange') }));
  const mc = deps.find((d) => d.id === 'minecraft')?.range;
  // Kotlin ile yazılan modlar kitaplığını çoğu zaman yalnız burada söyler.
  if (get(blocks[0], 'modLoader')?.toLowerCase() === 'kotlinforforge') deps.push({ id: 'kotlinforforge', must: true });
  return { id, name: get(own, 'displayName'), number: get(own, 'version'), needs: deps.filter((d) => d.must && !d.onServer).map((d) => d.id), server: deps.filter((d) => d.must && !d.client).map((d) => d.id), breaks: deps.filter((d) => d.bad && isId(d.id) && !CORE.test(d.id)).slice(0, 100).map((d) => ({ id: d.id.toLowerCase(), range: d.range && d.range !== '*' && d.range.length < 200 ? { kind: 'maven', any: [d.range] } : null })), range: mc && mc.length < 200 ? { kind: 'maven', any: [mc] } : null, uses: new Set(deps.map((d) => d.id)) };
}
const SOURCES = [['fabric', 'fabric.mod.json'], ['neoforge', 'META-INF/neoforge.mods.toml'], ['forge', 'META-INF/mods.toml'], ['quilt', 'quilt.mod.json']];

/** Mod değilse null. types: çalıştığı yükleyiciler, needs: gereken diğer modların kimlikleri, server: bunlardan sunucuda da gerekenler */
export async function readModFile(file) {
  const fh = await fs.open(file, 'r');
  try { return await readModInfo(fh); } finally { await fh.close(); }
}
/** fh: açık dosya */
export async function readModInfo(fh) {
  const entries = await readZipEntries(fh), out = { id: null, title: '', number: '', types: [], ranges: {}, needs: {}, server: {}, breaks: {} };
  const text = async (n) => { const en = entries.find((x) => x.name === n); return en ? (await readZipFile(fh, en)).toString('utf8').replace(/^\uFEFF/, '') : null; };
  // Birçok mod, gereken küçük kitaplıkları kendi içinde getirir.
  const inside = entries.filter((e) => /^META-INF\/(jars|jarjar)\/.+\.jar$/i.test(e.name)).map((e) => bare(e.name.split('/').pop()));
  for (const [key, name] of SOURCES) {
    const raw = await text(name).catch(() => null);
    if (!raw) continue;
    let got;
    try { got = name.endsWith('.toml') ? fromToml(raw) : fromFabric(raw, key); } catch { continue; }
    if (!isId(got.id)) continue;
    // NeoForge 1.20.4'e kadar Forge'un dosya adını kullanıyordu.
    const type = key === 'forge' && got.uses.has('neoforge') && !got.uses.has('forge') ? 'neoforge' : key;
    if (out.types.includes(type)) continue;
    out.types.push(type);
    out.ranges[type] = got.range;
    out.breaks[type] = got.breaks;
    const list = (ids, max = 100) => [...new Set(ids.filter(isId).map((x) => whole(x.toLowerCase())))].filter((x) => !CORE.test(x) && x !== got.id.toLowerCase() && !inside.some((f) => f.includes(bare(x)))).slice(0, max);
    out.needs[type] = list(got.needs);
    out.server[type] = list(got.server ?? got.needs); // büyük paketler onlarca kitaplık ister
    out.id ??= got.id.toLowerCase();
    out.title ||= clean(got.name, 80);
    if (!out.number && !/\$\{/.test(got.number ?? '')) out.number = clean(got.number, 40);
  }
  if (!out.types.length) return null;
  out.number ||= clean(/^Implementation-Version:\s*(.+)$/m.exec((await text('META-INF/MANIFEST.MF').catch(() => null)) ?? '')?.[1], 40);
  out.title ||= out.id;
  return out;
}

/**
 * Forge modu kendi ağ kanalını açıyor ve "karşıda yoksa da olur" demiyor mu? Öyle bir mod sunucuda yoksa Forge oyuncuyu
 * "mismatched mod list" diye içeri almaz; mod yalnız görüntüyle ilgili olsa bile.
 */
export async function opensChannel(file) {
  const fh = await fs.open(file, 'r');
  try {
    for (const en of await readZipEntries(fh)) {
      if (!en.name.endsWith('.class')) continue;
      const b = await readZipFile(fh, en).catch(() => null);
      if (b && (b.includes('newSimpleChannel') || b.includes('NetworkRegistry$ChannelBuilder')) && !['acceptMissingOr', 'ACCEPTVANILLA', 'ABSENT'].some((w) => b.includes(w))) return true;
    }
    return false;
  } finally { await fh.close(); }
}

/** Tarayıcının dosyaya yazdığı "nereden indi" bilgisi (Windows). Yoksa null. */
export async function cameFrom(file) {
  const s = await fs.readFile(`${file}:Zone.Identifier`, 'utf8').catch(() => '');
  const hosts = [...s.slice(0, 8192).matchAll(/^(?:HostUrl|ReferrerUrl)=(.+)$/gm)].map((m) => { try { return new URL(m[1].trim()).hostname.toLowerCase(); } catch { return null; } }).filter(Boolean);
  return hosts.find(isCurse) ?? hosts[0] ?? null;
}
export const isCurse = (host) => /(^|\.)(curseforge\.com|forgecdn\.net)$/.test(host ?? '');
