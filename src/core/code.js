// Oda kodu: 75 bit rastgele + 5 bit yazım denetimi. Koddan ağ adı, parola ve kimlik türetilir.
import { randomBytes, scrypt, createHash, createHmac, timingSafeEqual } from 'node:crypto';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: I, L, O, U yok
const BODY = 15;

function checksum(body) {
  return ALPHABET[createHash('sha256').update('nearlan-kod:' + body).digest()[0] & 31];
}

export function generateCode() {
  const bytes = randomBytes(BODY);
  let body = '';
  for (const b of bytes) body += ALPHABET[b & 31];
  return formatCode(body + checksum(body));
}

export function formatCode(raw) {
  return raw.match(/.{1,4}/g).join('-');
}

/** Kullanıcının yazdığını düzeltir; geçersizse null döner. */
export function parseCode(input) {
  const raw = String(input ?? '')
    .toUpperCase()
    .replace(/[\s\-–—_.]/g, '')
    .replace(/[Oo]/g, '0')
    .replace(/[IİLı]/g, '1');
  if (raw.length !== BODY + 1) return null;
  for (const ch of raw) if (!ALPHABET.includes(ch)) return null;
  if (checksum(raw.slice(0, BODY)) !== raw[BODY]) return null;
  return formatCode(raw);
}

/** Koddan türetilen gizli değerler. scrypt, kod tahmin denemelerini yavaşlatır. */
export async function deriveRoom(code) {
  const norm = parseCode(code);
  if (!norm) throw new Error('KOD_GECERSIZ');
  const key = await new Promise((res, rej) =>
    scrypt(norm, 'nearlan/oda/1', 128, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) =>
      e ? rej(e) : res(k)),
  );
  return {
    code: norm,
    networkName: 'ae-' + key.subarray(0, 16).toString('hex'),
    networkSecret: key.subarray(16, 48).toString('base64url'),
    irohSecret: Uint8Array.from(key.subarray(48, 80)),
    authKey: Buffer.from(key.subarray(80, 112)),
    // 10.64–10.191 arası bir /16: ev ağlarında en sık kullanılan 10.0/10.1'den uzak durur.
    subnetByte: 64 + (key[112] & 127),
  };
}

export function memberIp(subnetByte, index) {
  return `10.${subnetByte}.0.${index}`;
}

/** İstemcinin kodu bildiğini, kendi TLS kimliğine bağlı olarak kanıtlar (yeniden oynatılamaz). */
export function joinProof(authKey, clientId, hostId) {
  return createHmac('sha256', authKey).update(`katil|${clientId}|${hostId}`).digest('hex');
}

export function verifyProof(authKey, clientId, hostId, proof) {
  if (typeof proof !== 'string' || !/^[0-9a-f]{64}$/.test(proof)) return false;
  return timingSafeEqual(Buffer.from(proof, 'hex'), Buffer.from(joinProof(authKey, clientId, hostId), 'hex'));
}
