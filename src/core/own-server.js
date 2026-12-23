// Oyunun kendi LAN sunucusu: oyuncu sunucuyu oyunun içinden açar, uygulama yalnızca o oyunun portlarını odaya açar.
// Hangi portun açılacağını her zaman sunucuyu açan kişinin kendi bilgisayarı belirler; oda sahibi başkasının portunu seçemez.
import net from 'node:net';
import { FORBIDDEN_PORTS } from './recipes.js';

export const OWN_ID = 'kendi-sunucum';
export const OWN_SHA = 'kendi-sunucum/2';
export const OWN_GAME = { id: OWN_ID, sha: OWN_SHA, name: 'Oyunun kendi sunucusu', version: '1', options: {} };
export const MAX_PORTS = 12;

function ports(list) {
  if (!Array.isArray(list) || list.length > MAX_PORTS) throw new Error('GECERSIZ_PORT');
  for (const p of list) {
    if (!Number.isInteger(p) || p < 1024 || p > 65535) throw new Error('GECERSIZ_PORT');
    if (FORBIDDEN_PORTS.has(p)) throw new Error('YASAK_PORT');
  }
  return [...new Set(list)];
}
/** { port, protokol } (elle yazılan) ya da { ad, program, tcp, udp } (kendiliğinden bulunan). İlk TCP portu bağlanılacak adrestir. */
export function cleanOwn(v) {
  if (v?.port !== undefined) {
    if (!['tcp', 'udp', 'ikisi'].includes(v.protokol)) throw new Error('GECERSIZ_PORT');
    return { ad: null, program: null, tcp: v.protokol === 'udp' ? [] : ports([v.port]), udp: v.protokol === 'tcp' ? [] : ports([v.port]) };
  }
  const own = { ad: null, program: null, tcp: ports(v?.tcp), udp: ports(v?.udp) };
  if (!own.tcp.length && !own.udp.length) throw new Error('GECERSIZ_PORT');
  if (typeof v.ad === 'string') own.ad = v.ad.replace(/[\p{C}<>]/gu, '').trim().slice(0, 40) || null;
  if (typeof v.program === 'string' && /^[^\\/:*?"<>|\p{C}]{1,80}\.exe$/iu.test(v.program)) own.program = v.program.toLowerCase();
  return own;
}

/** Oyun tarifleriyle aynı biçimde, programı olmayan bir kayıt. */
export function ownRecipe(options) {
  const { tcp, udp } = cleanOwn(options);
  const all = [...tcp.map((port) => ({ port, protokol: udp.includes(port) ? 'ikisi' : 'tcp' })), ...udp.filter((p) => !tcp.includes(p)).map((port) => ({ port, protokol: 'udp' }))];
  return { id: OWN_ID, ad: OWN_GAME.name, portlar: all.map((p, i) => ({ ad: i ? `p${i}` : 'oyun', ...p, kesif: false })), ayarlar: [], baglanti: '{adres}:{port.oyun}' };
}

export const describeOwn = () => ({
  id: OWN_ID, sha: OWN_SHA, own: true, builtin: true, approved: true, name: OWN_GAME.name,
  description: 'Varsayılan. Sunucuyu oyunun içinden açarsınız, Nearlan bulup odaya açar.',
  versions: [{ id: '1', name: '1' }], options: [], hosts: [], mods: false, consent: null, ramGb: 0,
});

/** Bu bilgisayarda o portta dinleyen bir sunucu var mı? */
export async function isListening(hosts, port) {
  for (const host of hosts) {
    const ok = await new Promise((res) => {
      const s = net.connect({ host, port });
      const end = (v) => { clearTimeout(t); s.destroy(); res(v); };
      const t = setTimeout(() => end(false), 1500);
      s.on('connect', () => end(true));
      s.on('error', () => end(false));
    });
    if (ok) return true;
  }
  return false;
}
