// Mod sayfasındaki açıklama: yazarın markdown'ı düz yazı parçalarına çevrilir. HTML, resim ve bağlantı taşınmaz.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
// Aramaların boyu sınırlıdır: kapanmayan binlerce ayraçla yazılmış bir açıklama uygulamayı kilitleyemez.
const inline = (s) => s
  .replace(/!\[[^\]]{0,500}\]\([^)]{0,2000}\)/g, ' ').replace(/\[([^\]]{0,500})\]\([^)]{0,2000}\)/g, '$1').replace(/\[([^\]]{0,500})\]\[[^\]]{0,200}\]/g, '$1')
  .replace(/<[^>]{0,2000}>/g, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/\S{200,}/g, ' ')
  .replace(/(\*{1,3}|_{2,3}|~~|`+)/g, '').replace(/(^|\s)_(\S[^_]*)_(?=\s|[.,;:!?)]|$)/g, '$1$2')
  .replace(/&(\w+|#39);/g, (m, k) => ENTITIES[k] ?? ' ').replace(/\\([\\`*_{}[\]()#+.!-])/g, '$1')
  .replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim();

/** Dönüş: { parts: [{ k: 'h' | 'p' | 'li', text }], cut } */
export function plainText(markdown, { chars = 3500, most = 50 } = {}) {
  const src = String(markdown ?? '').slice(0, 60000).replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/^ {0,3}(```|~~~)[\s\S]*?(^ {0,3}\1.*$|$(?![\s\S]))/gm, '')
    .replace(/<(script|style|iframe)\b[\s\S]*?(<\/\1>|$)/gi, '').replace(/<br\s*\/?>|<\/(p|div|h\d|li|tr|center|details|summary)>/gi, '\n').replace(/<li\b[^>]{0,500}>/gi, '\n- ').replace(/<h[1-6]\b[^>]{0,500}>/gi, '\n# ');
  const all = [];
  let open = null;
  for (const raw of src.split('\n')) {
    const line = raw.trim(), head = /^#{1,6}\s+(.*)/.exec(line), item = /^([-*+]|\d{1,3}[.)])\s+(.*)/.exec(line);
    if (!line || /^([-*_=]\s*){3,}$/.test(line) || line.startsWith('|') || /^\[[^\]]+\]:\s/.test(line)) { open = null; continue; }
    const text = inline(head?.[1] ?? item?.[2] ?? line.replace(/^>+\s?/, ''));
    if (!/[\p{L}\p{N}]/u.test(text)) continue;
    if (head || item) { open = { k: head ? 'h' : 'li', text }; all.push(open); if (head) open = null; } else if (open) open.text += ` ${text}`; else { open = { k: 'p', text }; all.push(open); }
  }
  const parts = [];
  let left = chars;
  for (const [i, p] of all.entries()) {
    if (p.k === 'h' && (!all[i + 1] || all[i + 1].k === 'h')) continue; // altı boş kalan başlık
    if (left <= 0 || parts.length >= most) return { parts: trim(parts), cut: true };
    const text = p.text.length > left ? `${p.text.slice(0, left).replace(/\s\S*$/, '')}…` : p.text;
    left -= p.text.length;
    parts.push({ k: p.k, text });
  }
  return { parts, cut: left < 0 };
}
const trim = (parts) => { while (parts.at(-1)?.k === 'h') parts.pop(); return parts; };

/** Dosya adından aranacak ad: "Jade-1.21.1-Forge-15.10.jar" -> "Jade" */
export const searchName = (file) => String(file).replace(/\.jar$/i, '').split(/[-_+ .]v?\d|[-_+ ](?=(?:mc|neoforge|forge|fabric)\b)/i)[0].replace(/[-_+]+/g, ' ').trim().slice(0, 60);
