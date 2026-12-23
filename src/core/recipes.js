// Oyun tarifleri: yalnızca veri. Tarif dosyası güvenilmez sayılır ve burada sıkıca denetlenir.
// Biçimin anlatımı: tarifler/TARIF-YAZMA.md
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const KEY = /^[a-z][a-z0-9_]{0,29}$/i;
const SHA = /^[0-9a-f]{64}$/;
const MAX_FILE = 256 * 1024;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
// Sunucuya ait olamayacak, bilgisayarın kendi servislerinin kullandığı portlar.
export const FORBIDDEN_PORTS = new Set([1433, 1900, 2179, 3306, 3389, 5040, 5353, 5355, 5357, 5358, 5432, 5900, 5985, 5986, 6379, 7680, 27017]);
// Kabuk ve betik çalıştırıcıları: tarif yalnızca kendi indirdiği .exe'yi başlatabilir.
const BAD_PROGRAM = /(^|\/)(cmd|powershell|pwsh|wscript|cscript|mshta|rundll32|regsvr32|msiexec|bash|wsl|schtasks|reg|net|sc)\.exe$/i;

export class RecipeError extends Error {
  constructor(message, field) { super(field ? `${field}: ${message}` : message); this.name = 'RecipeError'; }
}
const bad = (field, msg) => { throw new RecipeError(msg, field); };

function str(v, field, { max = 200, optional = false, pattern } = {}) {
  if (v === undefined && optional) return undefined;
  if (typeof v !== 'string' || !v.length || v.length > max || /[\0\r]/.test(v)) bad(field, 'geçersiz metin');
  if (pattern && !pattern.test(v)) bad(field, 'izin verilmeyen biçim');
  return v;
}
function int(v, field, lo, hi, dflt) {
  if (v === undefined && dflt !== undefined) return dflt;
  if (!Number.isInteger(v) || v < lo || v > hi) bad(field, `${lo}–${hi} arasında tam sayı olmalı`);
  return v;
}
function arr(v, field, max, dflt = []) {
  if (v === undefined) return dflt;
  if (!Array.isArray(v) || v.length > max) bad(field, `en çok ${max} öğeli liste olmalı`);
  return v;
}
function only(o, field, keys) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) bad(field, 'nesne olmalı');
  for (const k of Object.keys(o)) if (!keys.includes(k)) bad(field, `bilinmeyen alan "${k}"`);
}

/** Klasör dışına çıkamayan göreli yol. */
export function safeRel(v, field = 'yol') {
  const s = str(v, field, { max: 180 }).replace(/\\/g, '/');
  if (s.startsWith('/') || /[:*?"<>|\x00-\x1f]/.test(s)) bad(field, 'göreli ve düz bir yol olmalı');
  const parts = s.split('/');
  for (const p of parts) if (!p || p === '.' || p === '..' || /[. ]$/.test(p) || RESERVED.test(p)) bad(field, 'izin verilmeyen yol');
  return s;
}
/** Göreli yolu kökün altında çözer; bağlantılarla dışarı kaçmayı da engeller. */
export async function resolveInside(root, rel) {
  const full = path.resolve(root, safeRel(rel));
  const base = path.resolve(root);
  if (!full.toLowerCase().startsWith(base.toLowerCase() + path.sep)) throw new RecipeError('klasör dışına çıkıyor', 'yol');
  let cur = base;
  for (const part of path.relative(base, full).split(path.sep)) {
    cur = path.join(cur, part);
    const st = await fs.lstat(cur).catch(() => null);
    if (st?.isSymbolicLink()) throw new RecipeError('bağlantı (link) kullanılamaz', 'yol');
  }
  return full;
}

export function validateRecipe(raw, { allowHttp = false } = {}) {
  only(raw, 'tarif', ['bicim', 'id', 'ad', 'aciklama', 'surumler', 'calistir', 'durdur', 'hazir', 'portlar', 'kayitlar', 'yedekOncesi', 'ayarlar', 'dosyalar', 'modlar', 'baglanti', 'onay', 'gereksinim']);
  if (raw.bicim !== 1) bad('bicim', 'bu uygulama yalnızca 1 biçimini tanır');
  const r = { bicim: 1, id: str(raw.id, 'id', { pattern: ID }), ad: str(raw.ad, 'ad', { max: 60 }), aciklama: str(raw.aciklama, 'aciklama', { max: 400, optional: true }) ?? '' };

  r.portlar = arr(raw.portlar, 'portlar', 8).map((p, i) => {
    const f = `portlar[${i}]`;
    only(p, f, ['ad', 'port', 'protokol', 'kesif']);
    const port = int(p.port, `${f}.port`, 1024, 65535);
    if (FORBIDDEN_PORTS.has(port)) bad(`${f}.port`, 'bu port bilgisayar servislerine ayrılmış');
    if (!['tcp', 'udp', 'ikisi'].includes(p.protokol)) bad(`${f}.protokol`, 'tcp, udp ya da ikisi olmalı');
    return { ad: str(p.ad, `${f}.ad`, { pattern: KEY }), port, protokol: p.protokol, kesif: p.kesif === true };
  });
  if (!r.portlar.length) bad('portlar', 'en az bir port gerekli');
  const portNames = new Set(r.portlar.map((p) => p.ad));
  if (portNames.size !== r.portlar.length) bad('portlar', 'port adları farklı olmalı');

  r.ayarlar = arr(raw.ayarlar, 'ayarlar', 30).map((a, i) => {
    const f = `ayarlar[${i}]`;
    only(a, f, ['id', 'ad', 'tur', 'varsayilan', 'secenekler', 'enaz', 'encok']);
    const o = { id: str(a.id, `${f}.id`, { pattern: KEY }), ad: str(a.ad, `${f}.ad`, { max: 60 }), tur: a.tur };
    if (a.tur === 'secim') {
      o.secenekler = arr(a.secenekler, `${f}.secenekler`, 50).map((s, j) => {
        only(s, `${f}.secenekler[${j}]`, ['deger', 'ad']);
        return { deger: str(s.deger, `${f}.secenekler[${j}].deger`, { max: 60, pattern: /^[\w.+-]+$/ }), ad: str(s.ad, `${f}.secenekler[${j}].ad`, { max: 60 }) };
      });
      if (!o.secenekler.length) bad(f, 'en az bir seçenek gerekli');
    } else if (a.tur === 'sayi') {
      o.enaz = int(a.enaz, `${f}.enaz`, -1e9, 1e9);
      o.encok = int(a.encok, `${f}.encok`, o.enaz, 1e9);
    } else if (a.tur !== 'metin' && a.tur !== 'ackapa') bad(`${f}.tur`, 'secim, sayi, metin ya da ackapa olmalı');
    o.varsayilan = checkOption(o, a.varsayilan, `${f}.varsayilan`);
    return o;
  });

  const fields = new Set([...r.portlar.map((p) => `port.${p.ad}`), ...r.ayarlar.map((a) => `ayar.${a.id}`), 'dinle', 'adres', 'surum']);
  const tpl = (v, field, opts) => {
    const s = str(v, field, opts);
    for (const m of s.matchAll(/\{([^{}\s]*)\}/g)) if (!fields.has(m[1])) bad(field, `bilinmeyen değişken {${m[1]}}`);
    return s;
  };

  r.surumler = arr(raw.surumler, 'surumler', 100).map((v, i) => {
    const f = `surumler[${i}]`;
    only(v, f, ['id', 'ad', 'indir']);
    return {
      id: str(v.id, `${f}.id`, { max: 40, pattern: /^[\w.+-]+$/ }), ad: str(v.ad, `${f}.ad`, { max: 60 }),
      indir: arr(v.indir, `${f}.indir`, 20).map((d, j) => {
        const g = `${f}.indir[${j}]`;
        only(d, g, ['url', 'sha256', 'boyut', 'tur', 'hedef']);
        let u;
        try { u = new URL(str(d.url, `${g}.url`, { max: 1000 })); } catch { bad(`${g}.url`, 'geçersiz adres'); }
        if (u.protocol !== 'https:' && !(allowHttp && u.protocol === 'http:')) bad(`${g}.url`, 'https olmalı');
        if (u.username || u.password) bad(`${g}.url`, 'kullanıcı adı ya da parola içeremez');
        if (d.tur !== 'dosya' && d.tur !== 'zip') bad(`${g}.tur`, 'dosya ya da zip olmalı');
        return {
          url: u.href, sha256: str(d.sha256, `${g}.sha256`, { pattern: SHA }), boyut: int(d.boyut, `${g}.boyut`, 1, 8 * 1024 ** 3), tur: d.tur,
          hedef: d.tur === 'zip' && d.hedef === undefined ? '' : safeRel(d.hedef, `${g}.hedef`),
        };
      }),
    };
  });
  if (!r.surumler.length) bad('surumler', 'en az bir sürüm gerekli');

  only(raw.calistir, 'calistir', ['program', 'argumanlar']);
  const program = safeRel(raw.calistir.program, 'calistir.program');
  // "dahili:" yalnızca uygulamanın kendi içindeki test sunucusunu gösterebilir.
  const builtin = /^dahili-test$/.test(program);
  if (!builtin) {
    if (!/\.exe$/i.test(program) || BAD_PROGRAM.test('/' + program)) bad('calistir.program', 'indirilen bir .exe olmalı');
    for (const v of r.surumler) if (!v.indir.length) bad('surumler', 'her sürüm en az bir indirme içermeli');
  }
  r.calistir = { program, dahili: builtin, argumanlar: arr(raw.calistir.argumanlar, 'calistir.argumanlar', 60).map((a, i) => tpl(a, `calistir.argumanlar[${i}]`, { max: 500 })) };

  only(raw.durdur ?? {}, 'durdur', ['komut', 'bekle']);
  const cmd = (v, f) => { const s = str(v, f, { max: 200, optional: true }); if (s && /\n/.test(s)) bad(f, 'tek satır olmalı'); return s ?? null; };
  r.durdur = { komut: cmd(raw.durdur?.komut, 'durdur.komut'), bekle: int(raw.durdur?.bekle, 'durdur.bekle', 1, 120, 15) };
  only(raw.hazir ?? {}, 'hazir', ['metin', 'bekle']);
  r.hazir = { metin: str(raw.hazir?.metin, 'hazir.metin', { max: 200, optional: true }) ?? null, bekle: int(raw.hazir?.bekle, 'hazir.bekle', 1, 900, 120) };
  r.kayitlar = arr(raw.kayitlar, 'kayitlar', 20).map((k, i) => safeRel(k, `kayitlar[${i}]`));
  if (raw.yedekOncesi !== undefined) {
    only(raw.yedekOncesi, 'yedekOncesi', ['komut', 'bekle']);
    r.yedekOncesi = { komut: cmd(raw.yedekOncesi.komut, 'yedekOncesi.komut'), bekle: int(raw.yedekOncesi.bekle, 'yedekOncesi.bekle', 0, 60, 3) };
  }
  r.dosyalar = arr(raw.dosyalar, 'dosyalar', 20).map((d, i) => {
    only(d, `dosyalar[${i}]`, ['yol', 'icerik', 'hersefer']);
    const yol = safeRel(d.yol, `dosyalar[${i}].yol`);
    if (/\.(exe|dll|bat|cmd|ps1|vbs|js|jse|wsf|hta|lnk|scr|com|msi|reg|jar)$/i.test(yol)) bad(`dosyalar[${i}].yol`, 'yalnızca ayar dosyası yazılabilir');
    return { yol, icerik: tpl(d.icerik, `dosyalar[${i}].icerik`, { max: 20000 }), hersefer: d.hersefer === true };
  });
  if (raw.modlar !== undefined) {
    only(raw.modlar, 'modlar', ['klasor', 'uzantilar']);
    r.modlar = { klasor: safeRel(raw.modlar.klasor, 'modlar.klasor'), uzantilar: arr(raw.modlar.uzantilar, 'modlar.uzantilar', 10).map((u, i) => str(u, `modlar.uzantilar[${i}]`, { max: 10, pattern: /^\.[a-z0-9]+$/ })) };
  }
  r.baglanti = tpl(raw.baglanti, 'baglanti', { max: 200 });
  if (raw.onay !== undefined) {
    only(raw.onay, 'onay', ['metin', 'url']);
    const u = str(raw.onay.url, 'onay.url', { max: 500, pattern: /^https:\/\// });
    r.onay = { metin: str(raw.onay.metin, 'onay.metin', { max: 300 }), url: new URL(u).href };
  }
  only(raw.gereksinim ?? {}, 'gereksinim', ['ramGb']);
  r.gereksinim = { ramGb: int(raw.gereksinim?.ramGb, 'gereksinim.ramGb', 0, 256, 0) };
  return r;
}

export function checkOption(def, value, field = def.id) {
  switch (def.tur) {
    case 'secim': if (!def.secenekler.some((s) => s.deger === value)) bad(field, 'listede olmayan seçenek'); return value;
    case 'sayi': return int(value, field, def.enaz, def.encok);
    case 'ackapa': if (typeof value !== 'boolean') bad(field, 'açık ya da kapalı olmalı'); return value;
    // Metin ayarları tek satırdır; ayar dosyasına yeni satır ekleyemez.
    default: if (value === '') return value; return str(value, field, { max: 100, pattern: /^[^\n\r"\\{}]*$/ });
  }
}

/** Kullanıcının seçtiği ayarları tarifteki kurallara göre süzer. */
export function resolveOptions(recipe, given = {}) {
  const out = {};
  for (const a of recipe.ayarlar) out[a.id] = given[a.id] === undefined ? a.varsayilan : checkOption(a, given[a.id]);
  return out;
}

export function fillTemplate(text, { recipe, options, bindIp, address, version }) {
  return text.replace(/\{([^{}\s]*)\}/g, (_, k) => {
    if (k === 'dinle') return bindIp;
    if (k === 'adres') return address ?? bindIp;
    if (k === 'surum') return version;
    if (k.startsWith('port.')) return String(recipe.portlar.find((p) => p.ad === k.slice(5)).port);
    return String(options[k.slice(5)]);
  });
}

/** Sunucuyu açanda açılacak portlar ve herkeste açılacak keşif portları. */
export function recipePorts(recipe) {
  const pick = (kind, list) => [...new Set(list.filter((p) => p.protokol === kind || p.protokol === 'ikisi').map((p) => p.port))];
  return {
    server: { tcp: pick('tcp', recipe.portlar), udp: pick('udp', recipe.portlar) },
    discovery: { tcp: [], udp: pick('udp', recipe.portlar.filter((p) => p.kesif)) },
  };
}

export function parseRecipe(buf, opts) {
  if (buf.length > MAX_FILE) bad('tarif', 'dosya çok büyük');
  let raw;
  try { raw = JSON.parse(buf.toString('utf8').replace(/^\uFEFF/, '')); } catch { bad('tarif', 'geçerli bir JSON değil'); }
  return { recipe: validateRecipe(raw, opts), sha: createHash('sha256').update(buf).digest('hex') };
}

/**
 * Uygulamayla gelen tarifler onaylı sayılır. Kullanıcının eklediği tarif,
 * o dosyanın özeti kullanıcı tarafından onaylanana kadar çalıştırılmaz.
 */
export async function loadRecipes({ builtinDir, userDir, approved = new Set(), allowHttp = false }) {
  const list = [], errors = [];
  for (const [dir, builtin] of [[builtinDir, true], [userDir, false]]) {
    const names = (await fs.readdir(dir).catch(() => [])).filter((n) => n.endsWith('.json')).sort().slice(0, 200);
    for (const n of names) {
      try {
        const { recipe, sha } = parseRecipe(await fs.readFile(path.join(dir, n)), { allowHttp });
        if (list.some((x) => x.recipe.id === recipe.id)) throw new RecipeError(`"${recipe.id}" kimliği zaten var`);
        list.push({ recipe, sha, builtin, approved: builtin || approved.has(sha) });
      } catch (e) { errors.push({ file: n, message: e.message }); }
    }
  }
  return { list, errors };
}

/** Arayüze gidecek özet. */
export function describeRecipe({ recipe, sha, builtin, approved }) {
  const hosts = [...new Set(recipe.surumler.flatMap((v) => v.indir.map((d) => new URL(d.url).hostname)))];
  return {
    id: recipe.id, sha, builtin, approved, name: recipe.ad, description: recipe.aciklama,
    versions: recipe.surumler.map((v) => ({ id: v.id, name: v.ad, size: v.indir.reduce((s, d) => s + d.boyut, 0) })),
    options: recipe.ayarlar, ports: recipe.portlar, hosts, program: recipe.calistir.program,
    mods: Boolean(recipe.modlar), consent: recipe.onay ?? null, ramGb: recipe.gereksinim.ramGb,
  };
}
