// Renk temaları. Renklerin tamamı style.css'tedir; burada yalnızca pencerenin kendi çerçevesine verilenler durur.
export const THEMES = {
  grafit: ['#101415', '#a3b0ae'],
  gece: ['#0e1322', '#a5b0cc'],
  orman: ['#0f1712', '#a6b8a9'],
  murdum: ['#17111d', '#b9acc6'],
  kum: ['#f4efe6', '#5e5648'],
  kar: ['#f3f6f8', '#4f5b66'],
};
export const isTheme = (t) => typeof t === 'string' && Object.hasOwn(THEMES, t);
/** Oda simgeleri; oda sahibi yalnızca bunlardan seçebilir. */
export const ICONS = ['🏠', '🎮', '⛏️', '🗡️', '🚀', '🐉', '🌙', '🔥', '🍕', '👾', '🌲', '⚽', '🏁', '🐸', '👑', '💎'];
