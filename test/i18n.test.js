// Dil desteği: ekranda çıkabilecek her yazının her dilde karşılığı var mı?
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DICTS, LANGS, lang, pickLang, setLang, t, tr, trNumbers, trReason } from '../src/ui/i18n.js';
import { rank, specNote } from '../src/core/ranking.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

/** Koddaki yazıları bulur: [{ text, tagged }]. Şablonlardaki ${…} kısımları {0}, {1} olur. */
function literals(s) {
  const out = [];
  let i = 0, prev = '';
  const lit = () => {
    const q = s[i], item = { text: '', tagged: /[^\w.]t$/.test(s.slice(Math.max(0, i - 2), i)) };
    let n = 0;
    out.push(item);
    for (i++; s[i] !== q;) {
      if (s[i] === '\\') { item.text += s[i + 1]; i += 2; } else if (q === '`' && s[i] === '$' && s[i + 1] === '{') {
        i += 2;
        for (let depth = 1; depth;) { if (s[i] === '{') depth++; if (s[i] === '}') depth--; if (/['"`]/.test(s[i])) lit(); else i++; }
        item.text += `{${n++}}`;
      } else item.text += s[i++];
    }
    i++;
  };
  while (i < s.length) {
    if (s.startsWith('//', i)) { i = s.indexOf('\n', i); if (i < 0) break; continue; }
    if (s.startsWith('/*', i)) { i = s.indexOf('*/', i) + 2; continue; }
    if (s[i] === '/' && /[(,=:[!&|?{};]/.test(prev)) {
      for (let cls = false, first = true; first || s[i] !== '/' || cls; i++) { first = false; if (s[i + 1] === '\\') i += 1; else if (s[i + 1] === '[') cls = true; else if (s[i + 1] === ']') cls = false; if (s[i + 1] === '/' && !cls) { i++; break; } }
      i++; prev = 'x'; continue;
    }
    if (/['"`]/.test(s[i])) { lit(); prev = 'x'; continue; }
    if (!/\s/.test(s[i])) prev = s[i];
    i++;
  }
  return out;
}

// Ekrana değil günlüğe yazılanlar ya da içinden başka bilgi çıkarılanlar.
const NOT_SHOWN = new Set(['oyun arama: {0}', 'çıkış {0}: {1}', 'dünyalar: {0}', 'arkadaşlar: {0}', 'güncelleme: {0}', 'dünya: {0}', 'çökme: {0}', 'kurtarılan dünya: {0}', 'kurtarma: {0}', 'sunucu: {0}', 'sunucu dünyası yerine konamadı: {0}', 'dünya kurtarılamadı: {0}', 'çökme: {0} {1}', 'görünüm: {0}', 'zaman: {0}', 'istatistik: {0}', 'devir: {0}', 'devir hazırlığı: {0}', 'oda devralınamadı: {0}', 'oda devralındı', 'oda taşındı', 'oda: {0}', 'beklenmeyen hata: {0}', 'launcher açılacaktı: {0}', 'uygulama.onceki.log']);
// Türkçe harf içermediği için kuralla bulunamayanlar.
const PLAIN = ['Java oyunu', 'Oyunun kendi sunucusu', 'Tarifte sorun var: {0}', 'Oyun sunucusu', 'Mod paketi indiriliyor', 'Mod paketi okunuyor', 'Mod paketi kuruluyor', 'CurseForge paketi okunuyor', 'Yedekler siliniyor', 'Minecraft sunucusu indiriliyor'];
const CORE = ['src/main/main.js', ...['agent', 'room-host', 'server-manager', 'session', 'mods', 'my-packs', 'mod-loaders', 'own-server', 'game-scan', 'worlds', 'world-sync', 'friends', 'file-share', 'looks', 'modpack', 'curse-pack', 'curse-app', 'found-zip', 'maps', 'hand-mods', 'time-machine', 'diagnose', 'stats', 'discord', 'invite', 'java', 'mc-server', 'skin'].map((f) => `src/core/${f}.js`)];
export function neededKeys() {
  const keys = new Set();
  for (const f of ['src/ui/app.js', 'src/ui/mods.js', 'src/ui/mods-modern.js', 'src/ui/mod-tools.js', 'src/ui/viewer.js', 'src/ui/hand-mods.js', 'src/ui/maps.js', 'src/ui/mod-guard.js', 'src/ui/together.js', 'src/ui/settings.js', 'src/ui/crash.js', 'src/ui/play.js', 'src/ui/mc-server.js', 'src/ui/map.js', 'src/ui/server-panel.js', 'src/ui/distance.js', 'src/ui/server-look.js', 'src/ui/faces.js', 'src/ui/pictures.js', 'src/ui/storage.js', 'src/ui/first-run.js', 'src/ui/skins.js', 'src/ui/design.js', 'src/ui/maker.js', 'src/ui/minecraft.js', 'src/ui/i18n.js', 'src/ui/games.js', 'src/ui/recap.js', 'src/core/game-words.js', 'src/main/main.js']) for (const x of literals(read(f))) if (x.tagged) keys.add(x.text);
  for (const f of CORE) for (const { text } of literals(read(f))) if ((/[çğıöşüÇĞİÖŞÜ]/.test(text) || /^\p{Lu}.* .*\.$/u.test(text) || /^\{0\} .*\p{L}{4}/u.test(text) || PLAIN.includes(text)) && !NOT_SHOWN.has(text) && !text.startsWith('^')) keys.add(text);
  const r = JSON.parse(read('recipes/test-server.json'));
  for (const x of [r.ad, r.aciklama, r.surumler[0].ad, r.ayarlar[0].ad]) keys.add(x);
  return keys;
}
/** Kodda doğrudan yazmayan, sıralama gerekçesinin parçaları. */
const PIECES = /^(\p{Ll}|En uygun|Eksiği|İkiniz arasında|Bu grup|O da uygun|Trafiği|Hiç kimseye|Şu kişilere|\{0\} GB RAM)/u;

if (process.env.ANAHTAR_YAZ) { fs.writeFileSync(process.env.ANAHTAR_YAZ, JSON.stringify([...neededKeys()])); process.exit(0); }
test('her yazının her dilde karşılığı var', () => {
  const need = neededKeys();
  assert.ok(need.size > 300, `anahtar sayısı ${need.size}`);
  const reference = Object.keys(DICTS.en);
  for (const [code] of LANGS.slice(1)) {
    const d = DICTS[code];
    assert.deepEqual([...need].filter((k) => !Object.hasOwn(d, k)), [], `${code}: eksik çeviri`);
    assert.deepEqual(Object.keys(d).sort(), [...reference].sort(), `${code}: anahtarlar İngilizceyle aynı olmalı`);
    for (const [k, v] of Object.entries(d)) {
      const marks = (s) => [...new Set(s.match(/\{\d\}/g) ?? [])].sort().join();
      assert.equal(marks(v), marks(k), `${code}: "${k}" yer tutucuları`);
      assert.equal(v.split('**').length, k.split('**').length, `${code}: "${k}" kalın kısmı`);
      assert.ok(v.trim() === v && v.length > 0, `${code}: "${k}" boşlukları`);
      assert.ok(!/[ğışĞİŞ]/.test(v), `${code}: "${k}" Türkçe kalmış: ${v}`);
      if (['ru', 'ja', 'ko', 'zh'].includes(code) && /\p{L}{4}/u.test(k.replace(/\{\d\}/g, ''))) assert.ok(!/^[\x00-\x7f]+$/.test(v) || /^(Mod|\W|\{\d\})+$/.test(v), `${code}: "${k}" çevrilmemiş: ${v}`);
    }
  }
  assert.deepEqual(reference.filter((k) => !need.has(k) && !PIECES.test(k)), [], 'artık kullanılmayan çeviriler');
});

test('arayüzde sarılmamış Türkçe yazı kalmadı', () => {
  for (const f of ['src/ui/app.js', 'src/ui/mods.js', 'src/ui/mods-modern.js', 'src/ui/mod-tools.js', 'src/ui/viewer.js', 'src/ui/hand-mods.js', 'src/ui/maps.js', 'src/ui/mod-guard.js', 'src/ui/together.js', 'src/ui/settings.js', 'src/ui/crash.js', 'src/ui/play.js', 'src/ui/mc-server.js', 'src/ui/map.js', 'src/ui/server-panel.js', 'src/ui/distance.js', 'src/ui/server-look.js', 'src/ui/faces.js', 'src/ui/pictures.js', 'src/ui/storage.js', 'src/ui/first-run.js', 'src/ui/skins.js', 'src/ui/design.js', 'src/ui/maker.js', 'src/ui/minecraft.js', 'src/ui/ground.js', 'src/ui/sounds.js', 'src/ui/games.js', 'src/ui/recap.js', 'src/core/game-words.js']) assert.deepEqual(literals(read(f)).filter((x) => !x.tagged && /[çğıöşüÇĞİÖŞÜ]/.test(x.text)).map((x) => x.text), [], f);
});

test('odadan gelen hazır yazılar herkesin kendi dilinde görünür', () => {
  setLang('en');
  assert.equal(lang(), 'en');
  assert.match(tr('Ada odaya girdi.'), /^Ada .*joined/);
  assert.match(tr('Bu bilgisayarda 25565 portunda açık bir sunucu bulunamadı. Önce oyunda sunucuyu aç, sonra yazdığı portu buraya gir.'), /25565/);
  assert.equal(tr('Some Mod: bilinmeyen'), 'Some Mod: bilinmeyen', 'tanınmayan yazı bozulmaz');
  assert.equal(tr(null), null);
  assert.match(t`${'Kaan'} bekleniyor`, /Kaan/);
  assert.equal(trNumbers(specNote({ ramGb: 16, freeGb: 7.5, cores: 8 }).label), '16 GB RAM (7.5 GB free), 8 cores');
  setLang('tr');
  assert.equal(tr('Ada odaya girdi.'), 'Ada odaya girdi.');
  assert.equal(t`${'Kaan'} bekleniyor`, 'Kaan bekleniyor');
});

test('sıralama gerekçelerinin hepsi her dilde çevrilir', () => {
  const pick = (...a) => a[Math.floor(Math.random() * a.length)];
  const seen = new Set();
  for (let n = 0; n < 4000; n++) {
    const members = ['Ada', 'Kaan', 'Ece'].slice(0, pick(2, 3)).map((name, i) => ({ id: String(i), name }));
    const line = () => ({ ms: pick(3, 12, 45, 120, 260), jitter: pick(0, 1.5, 12, 60), loss: pick(0, 0.4, 3, 12), relayed: Math.random() < 0.1 });
    const pairs = {};
    for (const a of members) for (const b of members) if (a !== b && Math.random() < 0.9) pairs[`${a.id}>${b.id}`] = line();
    const per = (f) => Object.fromEntries(members.map((m) => [m.id, f()]));
    for (const r of rank({ members, pairs, upload: per(() => pick(null, 0.7, 4.2, 38.5, 950)), download: per(() => pick(null, 40)), internet: per(() => pick(null, line())) })) seen.add(r.reason);
  }
  assert.ok(seen.size > 200);
  for (const [code] of LANGS.slice(1)) {
    setLang(code);
    for (const s of seen) {
      const v = trReason(s);
      assert.ok(v !== s && !/[ğışĞİŞ]|undefined|\{\d\}/.test(v), `${code}: ${s} -> ${v}`);
    }
  }
  setLang('tr');
});

test('dil Windows dilinden seçilir', () => {
  assert.equal(pickLang(['tr-TR', 'en-US']), 'tr');
  assert.equal(pickLang(['pt-PT']), 'pt');
  assert.equal(pickLang(['zh-Hans-CN']), 'zh');
  assert.equal(pickLang(['nl-NL', 'de-AT']), 'de');
  assert.equal(pickLang(['nl-NL']), 'en');
  assert.equal(pickLang([]), 'en');
});
