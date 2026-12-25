// Modern mod sayfasının kategorileri. Modrinth'te bu kadar ayrıntılısı yok: tag varsa onun etiketi kullanılır,
// words varsa bu sözler aranır ve yalnızca başlığında ya da açıklamasında gerçekten o konu geçenler (re) alınır.
const w = (list) => new RegExp(`\\b(${list})\\b`, 'i');
// "Nether boyutuna cevher ekler" gibi sözler yetmez; mod yeni bir boyut getirmeli.
const DIMENSION = /\b((new|own|custom|strange|unique|alternative|unknown|mysterious|dangerous|magical|entire|whole|additional|infinite|different|exploration|explore|adds?|an?other|\d+)\s+([\w'-]+\s+){0,3}(dimensions?|realms?)|(dimensions?|realms?)\s+(of|mod|full|with|filled|where|inspired)|dimension:)|\b(aether|twilight forest|undergarden|bumblezone|blue skies|eternal starlight|better(end|nether)|otherside|deeper and darker)\b/i;

export const TOPICS = {
  boyut: { tag: 'worldgen', words: ['dimension', 'realm', 'aether', 'twilight'], re: DIMENSION },
  biyom: { tag: 'worldgen', words: ['biome', 'trees'], re: w('biomes?|trees?|forests?|nature|terrain') },
  yapi: { tag: 'worldgen', words: ['structures', 'buildings'], re: w('structures?|buildings?|ruins|towers?|castles?') },
  koy: { words: ['village', 'villagers'], re: w('villag(e|es|er|ers)') },
  zindan: { words: ['dungeon'], re: w('dungeons?') },
  magara: { words: ['cave', 'ocean'], re: w('caves?|oceans?|underwater') },
  hayvan: { words: ['animals', 'pets'], re: w('animals?|pets?|cats?|dogs?|birds?|fish|horses?') },
  canavar: { tag: 'mobs', words: ['monster', 'mobs'], re: w('monsters?|creatures?|mobs?|zombies?') },
  boss: { words: ['boss', 'bosses'], re: w('boss(es)?') },
  silah: { words: ['weapons', 'armor'], re: w('weapons?|swords?|armou?rs?|guns?|bows?') },
  korku: { words: ['horror', 'scary'], re: w('horror|scary|terrifying|creepy|nightmares?') },
  buyu: { tag: 'magic', words: ['magic', 'spells', 'wizard', 'enchantments'], re: w('magic(al)?|magick|spells?|wizards?|witch(es|craft|ery)?|sorcery|enchant(ments?|ed|ing)?|mana|rituals?|arcane|runes?|potions?') },
  teknoloji: { tag: 'technology', words: ['technology', 'machines', 'automation', 'energy', 'computers'], re: w('tech(nology|nical)?|machine(s|ry)?|automat(ion|es?|ed|ic)|energy|factor(y|ies)|engineering|computers?|robots?|pipes?|electric(ity|al)?|redstone|industrial|logistics|reactors?') },
  yemek: { tag: 'food', words: ['food', 'farming', 'cooking', 'crops'], re: w("foods?|farm(s|ing|ers?|er's|land)?|cook(ing|ed)?|crops?|meals?|kitchen|eat(ing)?|drinks?|brew(ing|s)?|bak(e|ery|ing)|fruits?|hunger|recipes for") },
  tasit: { tag: 'transportation', words: ['vehicles', 'boat', 'train', 'teleport', 'elevator'], re: w('vehicles?|cars?|trains?|boats?|ships?|air(craft|ships?|planes?)|planes?|minecarts?|railways?|rails?|elevators?|teleport(ation|ing|ers?|s)?|waystones?|travel(l?ing|ers?)?|gliders?|helicopters?|horses?|transport(ation)?') },
  gorev: { words: ['quests', 'skills', 'rpg'], re: w('quests?|skills?|rpg|level(l?ing)?|class(es)?') },
  mobilya: { words: ['furniture'], re: w('furniture|chairs?|tables?|sofas?|kitchen') },
  blok: { tag: 'decoration', words: ['blocks'], re: w('blocks?') },
  depo: { tag: 'storage', words: ['storage', 'backpack', 'chest', 'inventory'], re: w('stor(age|e|ing)|backpacks?|chests?|inventor(y|ies)|barrels?|drawers?|shulkers?|bags?|crates?|bundles?') },
  harita: { words: ['minimap', 'map', 'waypoint'], re: /\b(mini-?maps?|world ?maps?|waypoints?|maps?)\b/i },
  bilgi: { words: ['recipe viewer', 'tooltip', 'hud'], re: w('recipes?|tooltips?|hud|information') },
  hiz: { tag: 'optimization' },
  ses: { words: ['ambient sounds', 'particles', 'animations'], re: w('sounds?|ambien(t|ce)|particles?|animations?|visuals?') },
  birlikte: { tag: 'social', words: ['voice chat', 'chat', 'multiplayer', 'friends', 'emotes'], re: w('chat|voice|multiplayer|friends?|emotes?|part(y|ies)|teams?|together|co-?op|social|other players|server') },
};
/** Ekrandaki gruplar; her kategori bir kez geçer. */
export const GROUPS = {
  dunya: ['boyut', 'biyom', 'yapi', 'koy', 'zindan', 'magara'],
  canli: ['hayvan', 'canavar', 'boss', 'silah', 'korku'],
  oynanis: ['buyu', 'teknoloji', 'yemek', 'tasit', 'gorev'],
  insa: ['mobilya', 'blok', 'depo'],
  yardimci: ['harita', 'bilgi', 'hiz', 'ses', 'birlikte'],
};
/** Sıralama -> Modrinth'teki adı. */
export const SORTS = { indirme: 'downloads', begeni: 'follows', guncel: 'updated', yeni: 'newest', ilgi: 'relevance' };
/** Açılışta her gün üçü öne çıkar. */
export const SHOWCASE = ['biyom', 'boss', 'mobilya', 'zindan', 'silah', 'boyut', 'hayvan', 'yapi', 'yemek', 'korku', 'tasit', 'buyu'];
const own = (o, k) => (typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : null);
export const topicOf = (key) => own(TOPICS, key);
export const sortOf = (key) => own(SORTS, key) ?? 'downloads';
