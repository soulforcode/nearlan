// Yönetici izniyle çalışan küçük yardımcı süreç. Yalnızca şunları yapar:
//  - EasyTier'i sanal ağ kartıyla başlatır/durdurur,
//  - yalnız bu kart için güvenlik duvarı kurallarını ekler ve siler.
// Ana uygulama kapanır ya da çökerse boru kopar; yardımcı her şeyi temizleyip çıkar.
import net from 'node:net';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { ADAPTER_NAME, EasyTierCli, buildAcl, buildConfig, spawnCore, writeConfig } from '../core/easytier.js';
import { engineReady } from '../core/engine.js';

export const RULE_GROUP = 'Nearlan (gecici)';
const ps = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const icacls = path.join(process.env.SystemRoot, 'System32', 'icacls.exe');

function run(exe, args, env = {}) {
  return new Promise((res, rej) => execFile(exe, args, { windowsHide: true, timeout: 60000, env: { ...process.env, ...env } },
    (e, out, err) => (e ? rej(new Error((err || e.message).trim().slice(0, 500))) : res(out))));
}
// Betikler sabittir; değişkenler yalnızca ortam değişkeniyle, denetlenmiş hâlde geçer.
// Sondaki exit 0 gerekli: eşleşen kural bulamayan sorgu, hata olmadığı hâlde çıkış kodunu 1 yapar.
// Gerçek hatalar 'Stop' sayesinde o satıra gelmeden betiği keser.
const script = (text, env) => run(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `$ErrorActionPreference='Stop'; ${text}; exit 0`], env);

const isPort = (p) => Number.isInteger(p) && p >= 1024 && p <= 65535;
function cleanPorts(p) {
  const f = (l) => { if (!Array.isArray(l) || l.length > 32 || !l.every(isPort)) throw new Error('GECERSIZ_PORT'); return [...new Set(l)].sort((a, b) => a - b); };
  return { tcp: f(p?.tcp), udp: f(p?.udp) };
}
/** Açık portların dışındaki bütün aralıklar. */
export function closedRanges(open) {
  const out = [];
  let from = 1;
  for (const p of [...open].sort((a, b) => a - b)) { if (p > from) out.push(p - 1 === from ? `${from}` : `${from}-${p - 1}`); from = p + 1; }
  if (from <= 65535) out.push(`${from}-65535`);
  return out;
}

const REMOVE = `
Get-NetFirewallRule -Group $env:AE_GRUP -ErrorAction SilentlyContinue | Remove-NetFirewallRule;
Get-NetFirewallRule -Group 'EasyTier' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like "EasyTier $env:AE_KART - *" -or $_.DisplayName -like "EasyTier $env:AE_KOK\\*" } | Remove-NetFirewallRule;`;

// EasyTier kart için her şeye izin veren kurallar ekler. Windows'ta "engelle" kuralı izinden güçlüdür:
// açık portlar dışındaki her şeyi bu kartta engelliyoruz.
const BLOCK = `
$old = @(Get-NetFirewallRule -Group $env:AE_GRUP -ErrorAction SilentlyContinue | Where-Object { $_.Action -eq 'Block' });
New-NetFirewallRule -DisplayName 'Nearlan engelle TCP' -Group $env:AE_GRUP -Direction Inbound -Action Block -Protocol TCP -InterfaceAlias $env:AE_KART -LocalPort ($env:AE_TCP -split ',') | Out-Null;
New-NetFirewallRule -DisplayName 'Nearlan engelle UDP' -Group $env:AE_GRUP -Direction Inbound -Action Block -Protocol UDP -InterfaceAlias $env:AE_KART -LocalPort ($env:AE_UDP -split ',') | Out-Null;
$old | Remove-NetFirewallRule;`;

export async function runHelper({ pipe, token }) {
  const root = path.join(process.env.ProgramData, 'Nearlan');
  const binDir = path.join(root, 'bin'), workDir = path.join(root, 'is');
  const env = { AE_GRUP: RULE_GROUP, AE_KART: ADAPTER_NAME, AE_KOK: root };
  let myIp = null, child = null, configFile = null, cli = null, cleaning = null, busy = Promise.resolve();

  const sock = net.connect(pipe);
  const say = (m) => { if (!sock.destroyed) sock.write(JSON.stringify(m) + '\n'); };

  async function stopNet() {
    const c = child;
    child = null;
    cli = null;
    if (c && c.exitCode === null) {
      const gone = new Promise((r) => c.once('exit', r));
      c.kill();
      await Promise.race([gone, new Promise((r) => setTimeout(r, 5000))]);
    }
    await script(REMOVE, env);
    if (configFile) await fs.rm(configFile, { force: true });
    configFile = null;
  }
  function cleanup() {
    cleaning ??= (async () => {
      await busy.catch(() => {});
      for (let i = 0; i < 3; i++) { try { await stopNet(); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
      await fs.rm(root, { recursive: true, force: true }).catch(() => {});
      process.exit(0);
    })();
    return cleaning;
  }

  /** Dosyaları yalnızca yöneticinin yazabildiği bir klasöre kopyalar ve orada doğrular. */
  async function protectBinaries(source) {
    await fs.rm(root, { recursive: true, force: true });
    await fs.mkdir(binDir, { recursive: true });
    await fs.mkdir(workDir, { recursive: true });
    // SYSTEM ve Yöneticiler tam; Kullanıcılar yalnız okuma. (Dil bağımsız kimlikler)
    await run(icacls, [root, '/inheritance:r', '/grant:r', '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F', '*S-1-5-32-545:(OI)(CI)RX']);
    await run(icacls, [workDir, '/inheritance:r', '/grant:r', '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F']);
    for (const f of ['easytier-core.exe', 'easytier-cli.exe', 'wintun.dll', 'Packet.dll']) await fs.copyFile(path.join(source, f), path.join(binDir, f));
    if (!(await engineReady(binDir))) throw new Error('AG_DOSYASI_YOK');
  }
  const block = ({ tcp, udp }) => script(BLOCK, { ...env, AE_TCP: closedRanges(tcp).join(','), AE_UDP: closedRanges(udp).join(',') });

  const commands = {
    async baslat({ room, ip, listenPort, peerPort, ports, rpcPort, source }) {
      if (child) throw new Error('ZATEN_ACIK');
      if (!/^ae-[0-9a-f]{32}$/.test(room?.networkName) || !/^[\w-]{43}$/.test(room?.networkSecret)) throw new Error('GECERSIZ_ODA');
      for (const p of [listenPort, peerPort]) if (p !== undefined && p !== null && !isPort(p)) throw new Error('GECERSIZ_PORT');
      if (!isPort(rpcPort) || typeof source !== 'string') throw new Error('GECERSIZ_PORT');
      const open = cleanPorts(ports);
      myIp = ip;
      await script(REMOVE, env); // önceki bir çökmeden kalan varsa
      await protectBinaries(source);
      configFile = await writeConfig(workDir, buildConfig({ room, ip, listenPort, peerPort, tun: true, acl: buildAcl(open, ip) }));
      let last = '';
      child = spawnCore({ binDir, configFile, rpcPort, onLine: (l) => { last = l; say({ t: 'gunluk', satir: l.slice(0, 500) }); } });
      const mine = child;
      mine.once('exit', (code) => { if (child === mine) { child = null; say({ t: 'dustu', kod: code }); } });
      cli = new EasyTierCli({ binDir, rpcPort });
      try {
        await cli.waitReady(25000);
        // Kart görünene kadar bekle, sonra yalnız ona ait engelleri ekle.
        await script(`for ($i=0; $i -lt 40; $i++) { if (Get-NetIPAddress -InterfaceAlias $env:AE_KART -IPAddress $env:AE_IP -ErrorAction SilentlyContinue) { break }; Start-Sleep -Milliseconds 300 };
Get-NetIPAddress -InterfaceAlias $env:AE_KART -IPAddress $env:AE_IP | Out-Null;
Set-NetIPInterface -InterfaceAlias $env:AE_KART -AddressFamily IPv4 -InterfaceMetric 5;`, { ...env, AE_IP: ip });
        await block(open);
      } catch (e) { await stopNet(); throw new Error(`KART_KURULAMADI ${e.message} ${last}`.slice(0, 400)); }
    },
    async portlar({ ports }) {
      if (!cli) throw new Error('KAPALI');
      const open = cleanPorts(ports);
      await block(open);
      await cli.setAcl(open, myIp);
    },
    /** Windows'un "izin ver" penceresi çıkmasın diye, yalnız bu kartta sunucu programına izin verir. */
    async program({ file }) {
      if (typeof file !== 'string' || !path.isAbsolute(file) || !/\.exe$/i.test(file) || /["\r\n]/.test(file)) throw new Error('GECERSIZ_PROGRAM');
      await script("New-NetFirewallRule -DisplayName 'Nearlan sunucu' -Group $env:AE_GRUP -Direction Inbound -Action Allow -Program $env:AE_PROG -InterfaceAlias $env:AE_KART | Out-Null", { ...env, AE_PROG: file });
    },
    dur: stopNet,
  };

  let rest = '';
  sock.setEncoding('utf8');
  sock.on('connect', () => say({ t: 'merhaba', token }));
  sock.on('data', (d) => {
    rest += d;
    const lines = rest.split('\n');
    rest = lines.pop();
    for (const l of lines) {
      let m;
      try { m = JSON.parse(l); } catch { continue; }
      if (!Object.hasOwn(commands, m.is)) continue;
      busy = busy.catch(() => {}).then(async () => {
        try { await commands[m.is](m.veri ?? {}); say({ no: m.no, tamam: true }); } catch (e) { say({ no: m.no, hata: e.message }); }
      });
    }
  });
  sock.on('error', cleanup);
  sock.on('close', cleanup);
}
