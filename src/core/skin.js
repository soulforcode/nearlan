// Minecraft adından yüzü bulur. Ad yalnızca kişi "Bul" dediğinde Mojang'a sorulur; hesap ya da şifre gerekmez.
import { faceFrom } from './face.js';

const PROFILE = 'https://api.mojang.com/users/profiles/minecraft/';
const SESSION = 'https://sessionserver.mojang.com/session/minecraft/profile/';
const MAX_SKIN = 1024 * 1024;

async function get(url, fetcher) {
  let r;
  try { r = await fetcher(url, { headers: { 'User-Agent': 'Nearlan' }, redirect: 'error', signal: AbortSignal.timeout(15000) }); } catch (e) { throw new Error('SKIN_BAGLANTI', { cause: e }); }
  if (r.status === 404 || r.status === 204) return null;
  if (!r.ok) throw new Error('SKIN_BAGLANTI');
  return r;
}

/** decode: PNG baytlarını { width, height, rgba } yapar. */
export function readSkin(bytes, decode) {
  if (!bytes.length || bytes.length > MAX_SKIN) throw new Error('SKIN_BOZUK');
  const image = decode(bytes);
  if (!image) throw new Error('SKIN_BOZUK');
  return faceFrom(image);
}

export async function findSkin(name, { decode, fetcher = fetch }) {
  if (typeof name !== 'string' || !/^\w{1,16}$/.test(name)) throw new Error('SKIN_AD');
  const who = await (await get(PROFILE + name, fetcher))?.json();
  if (!who || !/^[0-9a-f]{32}$/.test(who.id)) throw new Error('SKIN_YOK');
  const profile = await (await get(SESSION + who.id, fetcher))?.json();
  let url;
  try { url = new URL(JSON.parse(Buffer.from(profile.properties.find((p) => p.name === 'textures').value, 'base64')).textures.SKIN.url); } catch { throw new Error('SKIN_HAZIR'); }
  if (url.hostname !== 'textures.minecraft.net' || !/^\/texture\/[0-9a-f]{1,80}$/.test(url.pathname)) throw new Error('SKIN_BOZUK');
  const skin = await get(`https://${url.hostname}${url.pathname}`, fetcher);
  if (!skin) throw new Error('SKIN_HAZIR');
  return { name: String(who.name).slice(0, 16), face: readSkin(Buffer.from(await skin.arrayBuffer()), decode) };
}
