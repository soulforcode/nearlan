// "Kendi sunucum": oyuncu sunucuyu oyunun içinden kendisi açar, uygulama yalnızca o portu odaya açar.
// Portu her zaman sunucuyu açan kişi kendi ekranında yazar; oda sahibi başkasının portunu seçemez.
import net from 'node:net';
import { FORBIDDEN_PORTS } from './recipes.js';

export const OWN_ID = 'kendi-sunucum';
export const OWN_SHA = 'kendi-sunucum/1';

export function cleanOwn(v) {
  const port = v?.port, protokol = v?.protokol;
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || !['tcp', 'udp', 'ikisi'].includes(protokol)) throw new Error('GECERSIZ_PORT');
  if (FORBIDDEN_PORTS.has(port)) throw new Error('YASAK_PORT');
  return { port, protokol };
}

/** Oyun tarifleriyle aynı biçimde, programı olmayan bir kayıt. */
export function ownRecipe(options) {
  const { port, protokol } = cleanOwn(options);
  return { id: OWN_ID, ad: 'Kendi sunucum', portlar: [{ ad: 'oyun', port, protokol, kesif: false }], ayarlar: [], baglanti: '{adres}:{port.oyun}' };
}

export const describeOwn = () => ({
  id: OWN_ID, sha: OWN_SHA, own: true, builtin: true, approved: true, name: 'Kendi sunucum',
  description: 'Sunucuyu oyunun içinden aç, portunu yaz. Minecraft\'ın "LAN\'a Aç" özelliği gibi.',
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
