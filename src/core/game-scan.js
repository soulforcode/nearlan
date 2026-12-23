// Açık oyun sunucularını bulur: hangi program hangi portu bütün ağlara açmış? Yalnızca okur, hiçbir şeyi değiştirmez.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { FORBIDDEN_PORTS } from './recipes.js';
import { MAX_PORTS } from './own-server.js';

const sys = process.env.SystemRoot ?? 'C:\\Windows';
const run = (exe, args) => new Promise((res, rej) => execFile(exe, args, { windowsHide: true, timeout: 15000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' }, (e, out) => (e ? rej(e) : res(out))));

// Oyun olmayan, port açtığı bilinen programlar. Uzaktan yönetim araçları hiçbir zaman odaya açılmaz.
const NOT_GAMES = /^(nearlan|electron|easytier.*|steam|steamwebhelper|steamservice|discord.*|chrome|msedge.*|firefox|opera.*|brave|vivaldi|spotify|whatsapp.*|telegram|slack|teams|ms-teams|zoom|skype|claude|code|cursor|devenv|idea64|pycharm64|docker.*|com\.docker.*|vmware.*|virtualbox.*|vboxheadless|qbittorrent|utorrent|bittorrent|transmission.*|deluge|epicgameslauncher|epicwebhelper|battle\.net|agent|upc|ubisoftconnect|eadesktop|eabackgroundservice|origin|galaxyclient.*|riotclient.*|nvidia.*|nvcontainer|radeonsoftware|obs64|obs32|anydesk|teamviewer.*|rustdesk|parsec.*|sunshine|moonlight|.*vnc.*|mstsc|sshd|ssh|ngrok|tailscale.*|zerotier.*|hamachi.*|radmin.*|onedrive|dropbox|googledrivefs|syncthing|plex.*|kodi|vlc|mysqld|postgres|mongod|redis-server|httpd|nginx|adb)$/i;
// Oyunların sunucu aramak için dinlediği ya da Windows'un ortak kullandığı UDP portları: sunucu sayılmaz.
const NOT_SERVER_UDP = new Set([4445, 3702, 27036]);
export const stableUdp = (p) => p < 49152 && !NOT_SERVER_UDP.has(p);

/** netstat -ano çıktısı: her ağa ya da verilen adrese açık portlar. Yalnız 127.0.0.1'de dinleyenler alınmaz. */
export function parseNetstat(text, hosts = []) {
  const open = new Set(['0.0.0.0', '[::]', ...hosts]);
  const out = new Map();
  for (const line of text.split(/\r?\n/)) {
    const c = line.trim().split(/\s+/);
    if (c[0] !== 'TCP' && c[0] !== 'UDP') continue;
    const m = /^(.+):(\d+)$/.exec(c[1] ?? '');
    const pid = Number(c.at(-1));
    // Durum sözcüğü dile göre değişir; dinleyen TCP satırında karşı adresin portu 0'dır.
    if (!m || !open.has(m[1]) || !(pid > 4) || (c[0] === 'TCP' && !/:0$/.test(c[2] ?? ''))) continue;
    const port = Number(m[2]);
    if (port < 1024 || port > 65535 || FORBIDDEN_PORTS.has(port)) continue;
    out.set(`${c[0]}${port}/${pid}`, { proto: c[0].toLowerCase(), port, pid });
  }
  return [...out.values()];
}

/** Port açan programlardan oyun olabilecekleri program adına göre toplar. */
export function groupPrograms(sockets, procs, { ownExe = process.execPath } = {}) {
  const by = new Map();
  for (const s of sockets) {
    const p = procs.get(s.pid);
    if (!p?.path) continue; // yolu okunamayan: sistem servisi ya da yönetici programı
    const low = p.path.toLowerCase();
    if (low.startsWith(sys.toLowerCase() + '\\') || low === ownExe.toLowerCase()) continue;
    const program = path.win32.basename(low);
    if (!program.endsWith('.exe') || NOT_GAMES.test(program.slice(0, -4))) continue;
    if (!by.has(program)) by.set(program, { program, name: p.name, window: false, tcp: [], udp: [] });
    const g = by.get(program);
    if (p.window && !g.window) { g.window = true; g.name = p.name; }
    if (!g[s.proto].includes(s.port)) g[s.proto].push(s.port);
  }
  return [...by.values()].map((g) => ({
    ...g, tcp: g.tcp.sort((a, b) => a - b).slice(0, MAX_PORTS), udp: g.udp.sort((a, b) => a - b).slice(0, MAX_PORTS),
  }));
}
export const isServer = (g) => g.tcp.length > 0 || g.udp.some(stableUdp);

function niceName({ d, p, t, exe }) {
  if (/^javaw?$/i.test(exe)) return /^minecraft/i.test(t) ? 'Minecraft' : 'Java oyunu';
  return (d || p || exe).replace(/[\p{C}<>]/gu, '').trim().slice(0, 40) || exe;
}
/** Süreçlerin yolu, adı ve penceresi. Aynı süreç bir kez sorulur. */
export function createScanner() {
  let known = new Map();
  return async (hosts = []) => {
    const sockets = parseNetstat(await run(path.join(sys, 'System32', 'netstat.exe'), ['-ano']), hosts);
    const pids = [...new Set(sockets.map((s) => s.pid))];
    // Penceresi henüz açılmamış program birkaç kez yeniden sorulur.
    const ask = pids.filter((p) => { const k = known.get(p); return !k || (k.path && !k.window && k.tries < 8); });
    const next = new Map(pids.filter((p) => known.has(p)).map((p) => [p, known.get(p)]));
    if (ask.length) {
      const out = await run(path.join(sys, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command',
        `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ConvertTo-Json -Compress @(Get-Process -Id ${ask.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { @{ i=$_.Id; y=$_.Path; w=[int64]$_.MainWindowHandle; d=$_.Description; p=$_.Product; t=$_.MainWindowTitle; exe=$_.ProcessName } }); exit 0`]);
      const got = new Map([JSON.parse(out.trim() || '[]')].flat().map((x) => [x.i, x]));
      for (const pid of ask) {
        const x = got.get(pid);
        next.set(pid, { path: x?.y ?? null, window: Boolean(x?.w), name: x ? niceName({ ...x, t: x.t ?? '' }) : null, tries: (known.get(pid)?.tries ?? 0) + 1 });
      }
    }
    known = next;
    return groupPrograms(sockets, known);
  };
}
