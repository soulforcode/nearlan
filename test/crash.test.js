// Çökme doktoru: örnek raporlar ve geçici bir Minecraft klasörüyle.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ModManager } from '../src/core/mods.js';
import { CrashDoctor, explainCrash, findCrash, indexMods, screenMods } from '../src/core/crash.js';
import { betterMemory, drivers, helpFor, openSwitches } from '../src/core/crash-help.js';
import { makeZip, tmp } from './helpers.js';

const sha = (b) => createHash('sha512').update(b).digest('hex');
const fabricMod = (id, name, pack, extra = {}, mixins) => makeZip([
  ['fabric.mod.json', JSON.stringify({ id, name, mixins: mixins ? [mixins] : [], ...extra })], [`${pack}/Ana.class`, 'x'], [`${pack}/ic/Yan.class`, 'x'], ...(mixins ? [[mixins, '{}']] : []),
]);
const forgeMod = (id, name, pack) => makeZip([['META-INF/mods.toml', `modLoader="javafml"\n[[mods]]\nmodId="${id}" # ad\ndisplayName="${name}"\n[[dependencies.${id}]]\nmodId="minecraft"\n`], [`${pack}/Ana.class`, 'x']]);

async function folder() {
  const dir = await tmp('cokme'), mods = path.join(dir, 'mods');
  await fs.mkdir(path.join(dir, 'crash-reports'), { recursive: true });
  await fs.mkdir(path.join(dir, 'logs'), { recursive: true });
  await fs.mkdir(path.join(dir, 'versions'), { recursive: true });
  await fs.mkdir(mods, { recursive: true });
  await fs.writeFile(path.join(mods, 'harita-2.jar'), fabricMod('harita', 'Güzel Harita', 'com/ornek/harita', {}, 'harita.mixins.json'));
  await fs.writeFile(path.join(mods, 'isik.jar'), fabricMod('isik', 'Işık', 'dev/isik'));
  await fs.writeFile(path.join(mods, 'eski-forge.jar'), forgeMod('eskiforge', 'Eski Forge', 'org/eski'));
  await fs.writeFile(path.join(mods, 'bozuk.jar'), 'zip değil');
  return { dir, mods };
}
const report = (trace) => `---- Minecraft Crash Report ----\n// Hi.\n\nTime: 2026-12-24 12:00:00\nDescription: Rendering overlay\n\n${trace}\n\n-- System Details --\nDetails:\n\tFabric Mods: \n\t\tisik: Işık 1.0\n`;

test('çökme: hata satırından mod bulunur, oyunun kendi satırları ve sistem listesi suçlanmaz', async () => {
  const { mods } = await folder(), jars = await indexMods(mods);
  assert.deepEqual([...jars.find((j) => j.file === 'eski-forge.jar').ids], ['eskiforge']); // bağımlılığın kimliği alınmaz
  const r = explainCrash(report('java.lang.NullPointerException: Cannot invoke "x" because "y" is null\n\tat net.minecraft.class_310.method_1523(class_310.java:1219) ~[intermediary.jar:?]\n\tat knot//com.ornek.harita.ic.Yan$1.ciz(Yan.java:12) ~[harita-2.jar:?]\n\tat net.minecraft.client.main.Main.main(Main.java:1)'), jars);
  assert.equal(r.kind, 'mod');
  assert.deepEqual(r.suspects.map((s) => s.name), ['Güzel Harita']);
  assert.equal(r.what, 'Rendering overlay');
  assert.match(r.error, /NullPointerException/);
  assert.equal(explainCrash(report('java.lang.IllegalStateException: x\n\tat net.minecraft.class_1.a(class_1.java:1)'), jars).kind, 'bilinmiyor');
});

test('çökme: oyunun koduna eklenen parça, en içteki neden, Forge raporu', async () => {
  const { mods } = await folder(), jars = await indexMods(mods);
  const names = (t) => explainCrash(t, jars).suspects.map((s) => s.name);
  assert.deepEqual(names(report('java.lang.RuntimeException: a\n\tat net.minecraft.class_757.handler$zfk000$isik$ciz(class_757.java:5012)\n\tat net.minecraft.class_757.method_1(class_757.java:1)')), ['Işık']);
  assert.deepEqual(names(report('org.spongepowered.asm.mixin.transformer.throwables.MixinTransformerError: An unexpected critical error was encountered\nCaused by: org.spongepowered.asm.mixin.throwables.MixinApplyError: Mixin [harita.mixins.json:EkranMixin from mod harita] from phase [DEFAULT] in config [harita.mixins.json] FAILED during APPLY')), ['Güzel Harita']);
  assert.deepEqual(names(report('java.lang.RuntimeException: dış\n\tat dev.isik.Ana.a(Ana.java:1)\nCaused by: java.lang.NullPointerException: iç\n\tat com.ornek.harita.Ana.b(Ana.java:2)')).sort(), ['Güzel Harita', 'Işık'].sort());
  const forge = explainCrash(report('java.lang.Exception: Mod Loading has failed\n\n-- MOD eskiforge --\nDetails:\n\tMod File: /C:/oyun/mods/eski-forge.jar\n\tFailure message: Eski Forge (eskiforge) has failed to load correctly'), jars);
  assert.deepEqual([forge.suspects[0].name, forge.suspects[0].sure], ['Eski Forge', true]);
});

test('çökme: sunucuda yalnız ekran kodu isteyen mod suçlanır, zararsız uyarılar sayılmaz', async () => {
  const { mods } = await folder();
  await fs.writeFile(path.join(mods, 'ikinci.jar'), forgeMod('ikinci', 'İkinci', 'org/ikinci'));
  const jars = await indexMods(mods), say = (id, why) => `\t${id} (${id}) has failed to load correctly\n§7${why}\n`, no = 'java.lang.RuntimeException: Attempted to load class net/minecraft/client/gui/screens/Screen for invalid dist DEDICATED_SERVER';
  assert.deepEqual(screenMods(`net.minecraftforge.fml.LoadingFailedException: Loading errors encountered: [\n${say('eskiforge', no)}${say('ikinci', no)}${say('isik', 'java.lang.NullPointerException: x')}]`, jars), ['eski-forge.jar', 'ikinci.jar']);
  assert.deepEqual(screenMods(report('java.lang.NoClassDefFoundError: net/minecraft/client/Minecraft\n\tat org.ikinci.Ana.a(Ana.java:1)'), jars), ['ikinci.jar']);
  const warn = `[12:00:00] [main/WARN]: Error loading class: net/minecraft/client/gui/Font (${no})\n`;
  assert.deepEqual(screenMods(warn + report('java.lang.NullPointerException: x\n\tat org.eski.Ana.a(Ana.java:1)'), jars), []);
});

test('çökme: eksik mod, sürüm uyuşmazlığı, bellek, Java ve ekran kartı ayrı anlatılır', async () => {
  const { mods } = await folder(), jars = await indexMods(mods);
  const x = (t) => { const r = explainCrash(t, jars); return [r.kind, r.needs, r.suspects.map((s) => s.name)]; };
  assert.deepEqual(x("Incompatible mods found!\nMore details:\n\t - Mod 'Güzel Harita' (harita) 2.0 requires any version of fabric-api, which is missing!"), ['eksik', 'fabric-api', ['Güzel Harita']]);
  assert.deepEqual(x("\t - Mod 'Işık' (isik) 1.0 requires version 26.3 of 'Minecraft' (minecraft), but only the wrong version is present: 26.4.1!"), ['surum', 'Minecraft', ['Işık']]);
  assert.deepEqual(x("Missing or unsupported mandatory dependencies:\n\tMod ID: 'geckolib', Requested by: 'eskiforge', Expected range: '[4,)', Actual version: '[MISSING]'"), ['eksik', 'geckolib', ['Eski Forge']]);
  assert.deepEqual(x(report('java.lang.OutOfMemoryError: Java heap space\n\tat com.ornek.harita.Ana.a(Ana.java:1)')), ['bellek', null, []]);
  assert.equal(x('java.lang.UnsupportedClassVersionError: x has been compiled by a more recent version of the Java Runtime')[0], 'java');
  assert.equal(x('# A fatal error has been detected\n# Problematic frame:\n# C  [atio6axx.dll+0x1a2b3c]\n')[0], 'ekran');
});

const native = (dll, stack = '') => `#\n# A fatal error has been detected by the Java Runtime Environment:\n#\n#  EXCEPTION_ACCESS_VIOLATION (0xc0000005) at pc=0x00007ffd, pid=1, tid=2\n#\n# Problematic frame:\n# C  [${dll}+0x1a2b3c]\n#\n\n---------------  S U M M A R Y ------------\n\nCommand Line: -Xmx8G -Dx=y net.Main\n\nJava frames:\n${stack}\n`;
test('çökme: ekran kartı, bellek, bozuk ayar, araya giren program ve disk ayrı ayrı tanınır', () => {
  const x = (t) => { const { kind, why, gpu, flywheel, guest, gb, cfg } = explainCrash(t, []); return JSON.parse(JSON.stringify({ kind, why, gpu, flywheel, guest, gb, cfg })); };
  assert.deepEqual(x(native('atio6axx.dll', 'j  dev.engine_room.flywheel.backend.engine.indirect.IndirectDrawManager.render()V+10')), { kind: 'ekran', why: 'surucu', gpu: 'AMD', flywheel: true });
  assert.deepEqual(x(native('nvoglv64.dll')), { kind: 'ekran', why: 'surucu', gpu: 'NVIDIA', flywheel: false });
  assert.deepEqual(x(native('ig9icd64.dll')), { kind: 'ekran', why: 'surucu', gpu: 'Intel', flywheel: false });
  assert.deepEqual(x(native('NahimicOSD.dll')), { kind: 'program', guest: 'Nahimic' });
  assert.equal(x(native('ntdll.dll')).kind, 'bilinmiyor');
  assert.deepEqual(x(report('java.lang.IllegalStateException: GLFW error 65542: WGL: The driver does not appear to support OpenGL')), { kind: 'ekran', why: 'acilmadi' });
  assert.deepEqual(x('# There is insufficient memory for the Java Runtime Environment to continue.\n# Native memory allocation (mmap) failed\nCommand Line: -Xmx10G net.Main'), { kind: 'bellek', why: 'pc', gb: 10 });
  assert.deepEqual(x(`${report('java.lang.OutOfMemoryError: Java heap space')}\tJVM Flags: 3 total; -Xss1M -Xmx2048M -XX:+UseG1GC\n`), { kind: 'bellek', why: 'heap', gb: 2 });
  assert.deepEqual(x(report('java.io.IOException: There is not enough space on the disk')), { kind: 'disk' });
  const bad = (type, f = 'create-client.toml') => x(report(`net.minecraftforge.fml.config.ConfigFileTypeHandler$ConfigLoadingException: Failed loading config file ${f} of type ${type} for modid create\nCaused by: com.electronwill.nightconfig.core.io.ParsingException: Not enough data available`));
  assert.deepEqual(bad('CLIENT'), { kind: 'ayar', cfg: { file: 'create-client.toml', rel: 'config/create-client.toml' } });
  assert.equal(bad('SERVER').cfg.rel, null);
  assert.equal(bad('CLIENT', '../../saves/x.toml').cfg.rel, null); // klasörün dışına çıkılmaz
});
test('çökme: takılan canlının ve makinenin yeri söylenir', () => {
  const at = (s) => explainCrash(`---- Minecraft Crash Report ----\nDescription: Ticking entity\n\njava.lang.NullPointerException: x\n\n${s}\n\n-- Affected level --\nDetails:\n\tAll players: 1\n`, []).place;
  assert.deepEqual(at("-- Entity being ticked --\nDetails:\n\tEntity Type: alexsmobs:crow (com.x.Crow)\n\tEntity's Exact location: -12,50, 64,00, 100,20"), { what: 'alexsmobs:crow', x: -12, y: 64, z: 100 });
  assert.deepEqual(at('-- Block entity being ticked --\nDetails:\n\tName: create:belt // com.x.Belt\n\tBlock location: World: (12,64,-5), Section: (at 1,2,3 in 4,5,6)'), { what: 'create:belt', x: 12, y: 64, z: -5 });
  assert.equal(at('-- Head --'), null);
});
test('çökme: bellek önerisi bilgisayarı boğmaz, sürücü bilgisi okunur', async () => {
  assert.equal(betterMemory({ why: 'heap', have: 2, total: 16, mods: 200 }), 8);
  assert.equal(betterMemory({ why: 'heap', have: 4, total: 32, mods: 10 }), 6);
  assert.equal(betterMemory({ why: 'heap', have: 8, total: 16, mods: 400 }), null);
  assert.equal(betterMemory({ why: 'pc', have: 10, total: 16, mods: 400 }), 8);
  assert.equal(betterMemory({ why: 'pc', have: 4, total: 16, mods: 400 }), null);
  assert.deepEqual(await drivers(async (k) => (k.endsWith('0000') ? '\r\n    DriverDesc    REG_SZ    AMD Radeon RX 1\r\n    ProviderName    REG_SZ    Advanced Micro Devices, Inc.\r\n    DriverDate    REG_SZ    3-7-2025\r\n' : '')), [{ name: 'AMD Radeon RX 1', maker: 'AMD', at: Date.UTC(2025, 2, 7) }]);
});
test('çökme: Create çizimi, shader ve bozuk ayar tek tıkla düzelir, kapatılanlar geri açılır', async () => {
  const { dir } = await folder(), base = await tmp('cokmeyardim'), cfg = (n) => path.join(dir, 'config', n), S = { mods: [], hand: [], installed: [] };
  await fs.mkdir(path.join(dir, 'config'));
  const fly = '#Select the backend to use. Set to "DEFAULT" to let Flywheel decide.\nbackend = "DEFAULT"\nlimitUpdates = true\n', iris = '#x\nshaderPack=Güzel.zip\nenableShaders=true\n';
  await fs.writeFile(cfg('flywheel-client.toml'), fly);
  await fs.writeFile(cfg('oculus.properties'), iris);
  const mods = { dir, modsDir: path.join(dir, 'mods'), state: S, info: { foreign: [] }, scan: async () => {}, log: { list: [], view: () => [] } }, d = new CrashDoctor({ dataDir: base, mods, every: 1e6, quiet: 0, help: { ask: async () => '', total: 16 } });
  await d.load();
  let n = 0;
  const crash = async (name, text) => { const f = path.join(dir, name); await fs.writeFile(f, text); const at = new Date(Date.now() - 9000 + 1000 * n++); await fs.utimes(f, at, at); return d.check(); };
  // Raporun başındaki neden, dosya çok büyük olsa da okunur.
  const a = await crash('hs_err_pid1.log', native('atio6axx.dll') + 'x'.repeat(3 * 1024 * 1024));
  assert.deepEqual([a.kind, a.help.switches.map((x) => x.id)], ['ekran', ['flywheel', 'shader']]);
  const none = await helpFor({ kind: 'ekran', why: 'acilmadi' }, { dir, ask: async () => '' }), full = await helpFor({ kind: 'ekran', why: 'vram' }, { dir, ask: async () => '' });
  assert.deepEqual([none.switches, full.switches.map((x) => x.id)], [undefined, ['shader']]);
  await d.tweak('flywheel');
  assert.equal(await fs.readFile(cfg('flywheel-client.toml'), 'utf8'), fly.replace('= "DEFAULT"', '= "flywheel:off"'));
  await d.tweak('shader');
  assert.equal(await fs.readFile(cfg('oculus.properties'), 'utf8'), iris.replace('true', 'false'));
  assert.deepEqual(await openSwitches(dir), []);
  await assert.rejects(d.tweak('shader'), /COKME_ESKI/);
  const e = new CrashDoctor({ dataDir: base, mods, every: 1e6 });
  await e.load();
  assert.deepEqual(e.view().off.map((o) => o.tweak), ['shader', 'flywheel']);
  await e.turnOn('ozellik:flywheel');
  assert.equal(await fs.readFile(cfg('flywheel-client.toml'), 'utf8'), fly);
  // Kişi arada kendisi değiştirdiyse onun seçimi kalır.
  await fs.writeFile(cfg('oculus.properties'), iris.replace('Güzel', 'Başka'));
  await e.turnOn('ozellik:shader');
  assert.match(await fs.readFile(cfg('oculus.properties'), 'utf8'), /Başka[^]*enableShaders=true/);
  // Eski Create ve Fabric biçimleri
  await fs.writeFile(cfg('flywheel-client.toml'), '#Allowed Values: OFF, BATCHING, INSTANCING\nbackend = "INSTANCING"\n');
  await fs.writeFile(cfg('flywheel.json'), '{ "backend": "flywheel:indirect" }');
  assert.deepEqual((await openSwitches(dir)).filter((x) => x.id === 'flywheel').map((x) => x.off), ['OFF', 'flywheel:off']);
  // Bozuk ayar dosyası silinmez, kenara alınır.
  await fs.writeFile(cfg('bozuk-client.toml'), '\0\0');
  await crash('crash-reports/crash-9.txt', report('x.ConfigLoadingException: Failed loading config file bozuk-client.toml of type CLIENT for modid m'));
  await d.aside();
  assert.ok((await fs.readdir(path.join(dir, 'config'))).includes('bozuk-client.toml.bozuk'));
  await assert.rejects(d.aside(), /COKME_ESKI/);
  // Neden belli değilse son eklenenler söylenir, onlar da kapatılabilir.
  S.hand = [{ file: 'harita-2.jar', title: 'Güzel Harita' }];
  mods.log.view = () => [{ at: Date.now() - 60000, list: [['ekle', 'Güzel Harita', null, '2'], ['cikar', 'Işık', '1', null]] }];
  mods.disableFile = async (f) => { mods.gone = f; };
  const u = await crash('crash-reports/crash-10.txt', report('java.lang.IllegalStateException: x'));
  assert.deepEqual([u.kind, u.recent.map((x) => x.file)], ['bilinmiyor', ['harita-2.jar']]);
  await d.turnOff('harita-2.jar');
  assert.equal(mods.gone, 'harita-2.jar');
  d.stop(); e.stop();
});

test('çökme: yalnızca yeni rapor bulunur, sıradan günlük çökme sayılmaz', async () => {
  const { dir } = await folder(), old = new Date(Date.now() - 60000);
  await fs.writeFile(path.join(dir, 'logs', 'latest.log'), '[main/INFO]: Setting user: x');
  await fs.utimes(path.join(dir, 'logs', 'latest.log'), old, old);
  assert.equal(await findCrash(dir, 0), null);
  await fs.writeFile(path.join(dir, 'logs', 'latest.log'), '[main/ERROR]: Incompatible mods found!');
  assert.equal(await findCrash(dir, 0), null); // hâlâ yazılıyor olabilir
  await fs.utimes(path.join(dir, 'logs', 'latest.log'), old, old);
  assert.match((await findCrash(dir, 0)).file, /latest\.log$/);
  const f = path.join(dir, 'crash-reports', 'crash-2026-12-24_12.00.00-client.txt');
  await fs.writeFile(f, report('x'));
  await fs.utimes(f, new Date(Date.now() - 5000), new Date(Date.now() - 5000));
  assert.equal((await findCrash(dir, 0)).file, f);
  assert.equal(await findCrash(dir, Date.now() - 1000), null);
});

test('çökme: mod tek tıkla kapanır, geri açılır; dosyalar kaybolmaz', async () => {
  const { dir, mods } = await folder(), base = await tmp('cokmeveri');
  const jar = fabricMod('minimap', 'Mini', 'com/mini'), lib = fabricMod('minilib', 'Lib', 'com/lib'), bodies = { mini: jar, lib };
  const v = (p, needs = []) => ({ id: `v${p}`.padEnd(8, '0'), project_id: p.padEnd(8, '0'), name: p, version_number: '1', version_type: 'release', loaders: ['fabric'], game_versions: ['26.4.1'], dependencies: needs.map((n) => ({ dependency_type: 'required', project_id: n.padEnd(8, '0') })), files: [{ primary: true, filename: `${p}.jar`, url: `https://cdn.modrinth.com/${p}`, size: bodies[p].length, hashes: { sha512: sha(bodies[p]) } }] });
  const list = [v('mini', ['lib']), v('lib')];
  const fetcher = async (url) => {
    const u = new URL(url), p = u.pathname;
    if (p === '/v2/tag/game_version') return [{ version: '26.4.1', version_type: 'release', date: '2026-01-01' }];
    if (p.endsWith('/version')) return list.filter((x) => x.project_id === p.split('/')[3]);
    if (p === '/v2/projects') return JSON.parse(u.searchParams.get('ids')).map((id) => ({ id, title: id.replace(/0+$/, '').toUpperCase() }));
    if (p === '/v2/versions') return list.filter((x) => JSON.parse(u.searchParams.get('ids')).includes(x.id));
    if (p.endsWith('/profile/json')) return { id: 'fabric-loader-0.20.1-26.4.1', inheritsFrom: '26.4.1', mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient', libraries: [] };
    return [{ loader: { version: '0.20.1', stable: true } }];
  };
  const m = new ModManager({ dataDir: base, defaultDir: dir, fetcher, download: async ({ url, dest }) => fs.writeFile(dest, bodies[url.split('/').at(-1)]) });
  await m.load();
  await m.open();
  await m.add('mini0000');
  const d = new CrashDoctor({ dataDir: base, mods: m, every: 1e6, quiet: 0 });
  await d.load();
  const crash = async (n, trace) => { const f = path.join(dir, 'crash-reports', `crash-${n}.txt`); await fs.writeFile(f, report(trace)); const at = new Date(Date.now() - 4000 + n * 1000); await fs.utimes(f, at, at); return d.check(); };
  const jars = async () => (await fs.readdir(mods)).sort();

  // Kitaplık çöktüyse onu kullanan mod da kapanır ve bu önceden söylenir.
  const a = await crash(1, 'java.lang.Error: x\n\tat com.lib.Ana.a(Ana.java:1)');
  assert.deepEqual([a.suspects[0].title, a.suspects[0].users], ['LIB', ['MINI']]);
  assert.equal(await d.check(), null); // aynı rapor ikinci kez söylenmez
  await d.turnOff('lib.jar');
  assert.deepEqual(await jars(), ['bozuk.jar', 'eski-forge.jar', 'harita-2.jar', 'isik.jar']);
  assert.deepEqual(d.view().off.map((o) => o.title), ['MINI']);
  await d.turnOn('mini0000');
  assert.deepEqual((await jars()).filter((f) => /^(mini|lib)/.test(f)), ['lib.jar', 'mini.jar']);
  assert.deepEqual(d.view().off, []);

  // Elle konmuş mod silinmez, adı değişir.
  const b = await crash(2, 'java.lang.Error: y\n\tat com.ornek.harita.Ana.a(Ana.java:1)');
  assert.deepEqual([b.suspects[0].title, b.suspects[0].project], ['Güzel Harita', null]);
  await assert.rejects(d.turnOff('isik.jar'), /COKME_ESKI/); // yalnızca raporda çıkan kapatılır
  await d.turnOff('harita-2.jar');
  assert.ok((await jars()).includes('harita-2.jar.kapali') && !(await jars()).includes('harita-2.jar'));
  assert.ok(!m.info.foreign.includes('harita-2.jar'));
  // Uygulama yeniden açılınca da geri açılabilir.
  const e = new CrashDoctor({ dataDir: base, mods: m, every: 1e6 });
  await e.load();
  assert.equal(await e.check(), null);
  await e.turnOn('harita-2.jar');
  assert.ok((await jars()).includes('harita-2.jar'));
  d.stop(); e.stop();
});
