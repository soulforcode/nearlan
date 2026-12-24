// Davet linki. Kod adresin # kısmında durur: tarayıcı bu kısmı sunucuya göndermez, sayfayı barındıran da kodu görmez.
import { parseCode } from './code.js';

export const SCHEME = 'nearlan';
export const INVITE_PAGE = 'https://soulforcode.github.io/nearlan/';
export const inviteLink = (code) => `${INVITE_PAGE}#${code}`;

const CODE = '([0-9A-Za-z-]{16,24})(?![0-9A-Za-z-])';
const PAGE = new RegExp(`https://soulforcode\\.github\\.io/nearlan/?#${CODE}`, 'i');
const DEEP = new RegExp(`^${SCHEME}://katil/${CODE}/?$`, 'i');

/** Elle yazılan koddan, yapıştırılan linkten ya da linki içeren mesajdan oda kodu; yoksa null. */
export const codeFrom = (text) => { const s = String(text ?? '').slice(0, 2000).trim(); return parseCode(PAGE.exec(s)?.[1] ?? DEEP.exec(s)?.[1] ?? s); };
/** Windows'un linke tıklanınca verdiği komut satırındaki kod. Başka hiçbir şey kabul edilmez. */
export const codeInArgs = (argv) => { const m = DEEP.exec(argv.find((a) => a.toLowerCase().startsWith(`${SCHEME}:`)) ?? ''); return m && parseCode(m[1]); };
