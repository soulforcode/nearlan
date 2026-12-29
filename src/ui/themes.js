// Renk temaları. Renklerin tamamı style.css ve minecraft.css'tedir; burada yalnızca pencerenin kendi çerçevesine verilenler durur.
export const THEMES = {
  grafit: ['#101415', '#a3b0ae'],
  gece: ['#0e1322', '#a5b0cc'],
  orman: ['#0f1712', '#a6b8a9'],
  murdum: ['#17111d', '#b9acc6'],
  kum: ['#f4efe6', '#5e5648'],
  kar: ['#f3f6f8', '#4f5b66'],
};
/** Minecraft temasının renkleri: zemin ve soluk yazı. */
export const MC_THEMES = {
  harita: ['#29413f', '#c9dbd1'],
  gece: ['#26385c', '#c6d1e8'],
  murdum: ['#4a3350', '#dfcfe3'],
  toprak: ['#4d3c2b', '#e6dac8'],
  kum: ['#ece4cc', '#525c48'],
  kar: ['#e6eef2', '#46586a'],
};
export const isMcTheme = (t) => typeof t === 'string' && Object.hasOwn(MC_THEMES, t);
/** Pencerenin arkası, sağ üstteki Windows düğmelerinin yeri ve sayfanın renk adı. Minecraft temasında düğmelerin arkasında harita görünür. look: kişinin kendi yaptığı arayüz */
export const frame = ({ skin, theme, mcTheme }, look) => (skin === 'ozel' && look
  ? { name: 'ozel', back: look.z, bar: { color: '#00000000', symbolColor: look.t, height: 40 } } : skin === 'minecraft'
  ? { name: `mc-${mcTheme}`, back: MC_THEMES[mcTheme][0], bar: { color: '#00000000', symbolColor: MC_THEMES[mcTheme][1], height: 40 } }
  : { name: theme, back: THEMES[theme][0], bar: { color: THEMES[theme][0], symbolColor: THEMES[theme][1], height: 56 } });
export const isTheme = (t) => typeof t === 'string' && Object.hasOwn(THEMES, t);
/** Uygulamanın görünüşleri: true olan seçilebilir, diğerleri hazırlanıyor. Renkler (THEMES) görünüşün içinde ayrıca seçilir. */
export const SKINS = { minecraft: true, nearlan: true, ozel: true };
export const isSkin = (s) => typeof s === 'string' && Object.hasOwn(SKINS, s) && SKINS[s];
/** Oda simgeleri; oda sahibi yalnızca bunlardan seçebilir. */
export const ICONS = ['🏠', '🎮', '⛏️', '🗡️', '🚀', '🐉', '🌙', '🔥', '🍕', '👾', '🌲', '⚽', '🏁', '🐸', '👑', '💎'];
