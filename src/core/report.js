// "Sorun bildir" raporu. Herkese açık bir sayfaya yapıştırılabileceği için kişiye ait her şey önce silinir.
import { isIPv6 } from 'node:net';
import { pathToFileURL } from 'node:url';
import { parseCode } from './code.js';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NAME = '[A-Za-z0-9_]{2,16}';
/** Minecraft sunucusunun çıktısında geçen oyuncu adları. */
const PLAYER = [`UUID of player (${NAME}) is`, `(${NAME}) (?:joined|left) the game`, `(${NAME})\\[/[^\\]]*\\] logged in`, `(${NAME}) lost connection`, `(${NAME}) issued server command`];
export const playersIn = (text) => [...new Set(PLAYER.flatMap((p) => [...text.matchAll(new RegExp(p, 'g'))].map((m) => m[1])))];
/** Oyun içi sohbet rapora hiç girmez. */
const CHAT = /<[^<>\n]{1,40}> |\[Not Secure\]|issued server command|\b(?:whispers|says) /;

/** who: { app, home, user, host, me: [ad], friends: [ad], worlds: [ad] } */
export function scrub(text, { app, home, user, host, me = [], friends = [], worlds = [] } = {}) {
  let s = String(text ?? '');
  const swap = (dir, to) => {
    if (!dir) return;
    for (const d of new Set([dir, dir.replaceAll('\\', '\\\\'), dir.replaceAll('\\', '/'), pathToFileURL(dir).pathname.slice(1)])) s = s.replace(new RegExp(esc(d), 'gi'), () => to);
  };
  swap(app, '<app>');
  swap(home, '~');
  // Ev klasöründe yalnız Nearlan'ın ve oyunun kendi yolları kalır; başka diskteki klasörlerin adı da silinir.
  s = s.replace(/~[\\/]+(?!AppData|Nearlan-)[^\n'"()]*/gi, '~\\…').replace(/\b([A-Z]):[\\/]+(?!Windows\b|Program)[^\n'"()]*/g, '$1:\\…');
  s = s.replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>');
  s = s.replace(/(?<![0-9A-Za-z])[0-9A-Za-z]{4}(?:-?[0-9A-Za-z]{4}){3}(?![0-9A-Za-z])/g, (m) => (parseCode(m) ? '<room code>' : m));
  s = s.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{32,}|[\w-]{40,}/gi, '<id>');
  s = s.replace(/(?<![\w:])[0-9a-f]{0,4}:[0-9a-f:.]*[0-9a-f]/gi, (m) => (m !== '::1' && isIPv6(m) ? '<ip>' : m));
  s = s.replace(/(?<![\d.])(?!127\.|0\.0\.0\.0)\d{1,3}(?:\.\d{1,3}){3}(?![\d.]*\d)/g, '<ip>');
  const names = new Map();
  /** "İnci", "inci" ve "İNCİ" aynı addır; düz küçük harfe çevirme Türkçe İ ve ı'da tutmaz. */
  const forms = (n) => [n, n.toLowerCase(), n.toLocaleLowerCase('tr'), n.toLocaleUpperCase('tr'), n.toUpperCase()];
  const add = (list, label) => [...new Set(list.filter((n) => typeof n === 'string' && n.trim().length > 1 && !/^(nearlan|minecraft)$/i.test(n.trim())).map((n) => n.trim()))].forEach((n, i) => { for (const f of forms(n)) if (!names.has(f)) names.set(f, label(i + 1)); });
  add([...me, user], () => '<me>');
  add([host], () => '<this pc>');
  add(friends, (i) => `<friend ${i}>`);
  add(worlds, (i) => `<world ${i}>`);
  if (!names.size) return s;
  // Hepsi tek geçişte: bir adın yerine yazılan etiket başka bir ada benzese de bozulmaz.
  const all = [...names.keys()].sort((a, b) => b.length - a.length).map(esc).join('|');
  return s.replace(new RegExp(`(?<![\\p{L}\\p{N}_])(?:${all})(?![\\p{L}\\p{N}_])`, 'giu'), (m) => forms(m).map((f) => names.get(f)).find(Boolean) ?? '<name>');
}

/** Günlüğün sonu: sohbet satırları atılır, art arda gelen aynı satırlar birleşir. */
export function tidyLog(text, max) {
  const out = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trimEnd().slice(0, 400);
    if (!line || CHAT.test(line)) continue;
    const body = line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, ''), last = out.at(-1);
    if (last?.body === body) last.n++; else out.push({ line, body, n: 1 });
  }
  return out.slice(-max).map((x) => (x.n > 1 ? `${x.line} (x${x.n})` : x.line)).join('\n').replaceAll('```', "'''");
}

const MARK = { iyi: 'OK', uyari: 'warning', kotu: 'PROBLEM', atla: 'not checked' };
const NET = { hazir: 'connected', kuruluyor: 'connecting', hata: 'failed', kapali: 'off' };
const SERVER = { kapali: 'closed', hazirlaniyor: 'preparing', basliyor: 'starting', calisiyor: 'open', duruyor: 'stopping', koptu: 'host lost', hata: 'failed' };

/**
 * f: { version, store, windows, ramGb, lang, kind, mode, engine, room: null | { people, owner, host, net, netError, server, serverError }, mods: { type, mc, count }, crash: null | { kind, files }, check: { text, steps }, log, before }
 * Geliştirici okuyacağı için rapor her dilde İngilizcedir; en: hazır Türkçe yazıyı İngilizceye çevirir.
 */
export function buildReport(f, { who, en = (x) => x }) {
  const players = playersIn(`${f.log}\n${f.before}`), clean = (x) => scrub(x, { ...who, friends: [...(who.friends ?? []), ...players] });
  const R = f.room;
  const log = (title, text, max) => { const t = clean(tidyLog(text, max)); return t ? `### ${title}\n\`\`\`\n${t}\n\`\`\`` : null; };
  return [
    ['### Nearlan',
      `- Version: ${f.version} (${f.store ? 'Microsoft Store' : 'GitHub'})`,
      `- System: ${f.windows}, ${f.ramGb} GB RAM`,
      `- Language: ${f.lang}, game type: ${f.kind === 'diger' ? 'other' : 'Minecraft'}, connection type: ${f.mode === 'tam' ? 'full' : 'simple'}, network files: ${f.engine}`,
      `- Room: ${R ? `${R.people} people, ${R.owner ? 'owner' : 'guest'}${R.host ? ', hosting' : ''}, network ${NET[R.net] ?? R.net}, server ${SERVER[R.server] ?? R.server}` : 'not in a room'}`,
      R?.netError && `- Network error: ${clean(en(R.netError))}`,
      R?.serverError && `- Server error: ${clean(en(R.serverError))}`,
      f.mods?.count > 0 && `- Mods: ${f.mods.count} (${f.mods.type}, Minecraft ${f.mods.mc})`,
      f.crash && `- Last Minecraft crash: ${f.crash.kind}${f.crash.files.length ? ` (${clean(f.crash.files.join(', '))})` : ''}`].filter(Boolean).join('\n'),
    f.check && ['### Connection check', ...f.check.steps.map((x) => `- ${en(x.name)}: ${MARK[x.state] ?? x.state}`), '', clean(en(f.check.text))].join('\n'),
    log('Log', f.log, 80),
    log('Log of the previous run', f.before, 40),
  ].filter(Boolean).join('\n\n').slice(0, 40000);
}

/** Kişinin kendi yazdıkları olduğu gibi kalır; yalnızca oda kodu, adres ve yollar silinir. */
export const withStory = (story, report, who) => `### What happened\n${scrub(String(story ?? '').trim().slice(0, 4000), { app: who.app, home: who.home }) || '(not described)'}\n\n${report}`;
