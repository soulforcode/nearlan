// Haritadaki blok renkleri. Tanınmayan (ör. moddan gelen) bloklar adından tahmin edilir: "maple_leaves" yaprak, "blue_wool" mavi yün gibi.

/** Bloğun haritadaki işi. BOS olanın altına bakılır. */
export const BOS = 0, DOLU = 1, SU = 2, OT = 3, YAPRAK = 4;

const DYES = { light_blue: 0x4fb3d9, light_gray: 0xa0a09a, white: 0xe9ecec, orange: 0xe07b28, magenta: 0xb851b0, yellow: 0xe8c22f, lime: 0x79b52c, pink: 0xe39ab4, gray: 0x54585b, cyan: 0x2b8d93, purple: 0x7a3fa5, blue: 0x45638f, brown: 0x72492b, green: 0x5a7a2a, red: 0xa1463a, black: 0x222226 };
/** Sırlı/sırsız çömlek mat görünür; renkler buna göre kayar. */
const CLAY = { white: 0xd2b2a1, orange: 0xa15425, magenta: 0x95586c, light_blue: 0x716c89, yellow: 0xba8523, lime: 0x677534, pink: 0xa14e4e, gray: 0x3a2a24, light_gray: 0x876a61, cyan: 0x565b5b, purple: 0x764656, blue: 0x4a3b5b, brown: 0x4d3323, green: 0x4c532a, red: 0x8f3d2e, black: 0x251610 };
const WOODS = [['dark_oak', 0x4a3219], ['pale_oak', 0xdcd2ca], ['oak', 0xa98350], ['spruce', 0x7a5a36], ['birch', 0xc6b67c], ['jungle', 0xa67a57], ['acacia', 0xaa5c34], ['mangrove', 0x773932], ['cherry', 0xe2b4ae], ['bamboo', 0xc4ae52], ['crimson', 0x6b344b], ['warped', 0x2f7472]];

const EXACT = {
  grass_block: [OT, 0x7dab4a], water: [SU, 0], flowing_water: [SU, 0], bubble_column: [SU, 0], seagrass: [SU, 0], tall_seagrass: [SU, 0], kelp: [SU, 0], kelp_plant: [SU, 0], sea_pickle: [SU, 0],
  dirt: 0x86613f, coarse_dirt: 0x7a5839, rooted_dirt: 0x86684a, farmland: 0x6b4a2c, dirt_path: 0xa98d59, grass_path: 0xa98d59, podzol: 0x6f4c26, mycelium: 0x7a6a72, mud: 0x3d3a3d, packed_mud: 0x8e6b4f, clay: 0xa0a6b3, gravel: 0x8f8984,
  sand: 0xe4d49c, red_sand: 0xbf6a2b, soul_sand: 0x51402f, soul_soil: 0x4c3b2e, snow: 0xf1f6f8, snow_block: 0xf1f6f8, powder_snow: 0xf1f6f8, ice: 0xa9cdf0, packed_ice: 0x93b9ea, blue_ice: 0x78a9ee, frosted_ice: 0xa9cdf0,
  stone: 0x868988, bedrock: 0x4c4c4c, granite: 0x99705b, diorite: 0xbdbdbd, andesite: 0x878888, calcite: 0xdfe0dc, tuff: 0x6c6d66, dripstone_block: 0x866b5c, obsidian: 0x1d1629, crying_obsidian: 0x2e0f52, magma_block: 0xa3501f, lava: 0xf08a28, flowing_lava: 0xf08a28, fire: 0xf08a28,
  cactus: 0x4e8a3d, pumpkin: 0xc97b1e, carved_pumpkin: 0xc97b1e, jack_o_lantern: 0xe09a32, melon: 0x6f8f27, hay_block: 0xc9a227, wheat: 0xd9b944, carrots: 0x6fa03c, potatoes: 0x6fa03c, beetroots: 0x6f8c3a, sugar_cane: 0x8fbb67, bamboo: 0x6f9a2e, lily_pad: 0x2f7a2c, moss_block: 0x5f7a32, moss_carpet: 0x5f7a32, pale_moss_block: 0x8b9188, pale_moss_carpet: 0x8b9188, sweet_berry_bush: 0x3f6d3b, cocoa: 0x8f5a2a, nether_wart: 0x7a1a20, big_dripleaf: 0x6f9a37,
  azalea: 0x667d30, flowering_azalea: 0x8a7a50, mushroom_stem: 0xcbc4b9, brown_mushroom_block: 0x95704f, red_mushroom_block: 0xc02f2c, bookshelf: 0x9b7448, crafting_table: 0x84552f, barrel: 0x84603a, chest: 0xa1742c, trapped_chest: 0xa1742c, ender_chest: 0x2c3f42, furnace: 0x6f6f6f, smoker: 0x5a4b3c, blast_furnace: 0x565557, campfire: 0xb06b2b, composter: 0x7a5230, beehive: 0xb4925a, bee_nest: 0xc79a4a, lectern: 0xa98350, loom: 0xa88b63, enchanting_table: 0x7a2024, anvil: 0x4a4a4a, beacon: 0x79ddd6, target: 0xe2aba0, sulfur: 0xd8cf52, potent_sulfur: 0xd8cf52, cinnabar: 0xa8433a, hopper: 0x4b4b4e, dispenser: 0x6f6f6f, dropper: 0x6f6f6f, clover: 0x5f9a3c, tnt: 0xc23b2a, sponge: 0xc4c04b, wet_sponge: 0xabaf46, slime_block: 0x6fc05b, honey_block: 0xf0a52f, cobweb: 0xd8dcdd,
  sea_lantern: 0xb6cfc6, glowstone: 0xd0a052, shroomlight: 0xf0924a, redstone_lamp: 0x8a5530, bone_block: 0xd8d2b0, coal_block: 0x17181a, iron_block: 0xdcdcdc, gold_block: 0xf5cf3e, diamond_block: 0x66e6df, emerald_block: 0x2dcb57, lapis_block: 0x23479b, redstone_block: 0xb01b08, netherite_block: 0x443f43, amethyst_block: 0x8a65bd, budding_amethyst: 0x8a65bd, raw_iron_block: 0xaa8a6c, raw_gold_block: 0xdca230, raw_copper_block: 0x9c6a50, resin_block: 0xd95a18,
  netherrack: 0x6f3131, nether_quartz_ore: 0x7a4540, nether_gold_ore: 0x7f4234, ancient_debris: 0x5f423a, crimson_nylium: 0x96212a, warped_nylium: 0x2b7d74, nether_wart_block: 0x7a0b0d, warped_wart_block: 0x177879, basalt: 0x515257, smooth_basalt: 0x48484e, polished_basalt: 0x5a5b60, blackstone: 0x2b252b, gilded_blackstone: 0x3a2b26, nether_portal: 0xa04be0, end_portal: 0x101820, end_portal_frame: 0x5c7a5f, end_gateway: 0x101820,
  end_stone: 0xdcdfa1, end_stone_bricks: 0xd9dfa0, purpur_block: 0xa97ca9, purpur_pillar: 0xab80ab, chorus_plant: 0x5f3d5f, chorus_flower: 0x977597, dragon_egg: 0x0d0a10, sculk: 0x0d1f26, sculk_catalyst: 0x15313a, reinforced_deepslate: 0x5a5f5a, deepslate: 0x505053, spawner: 0x243542, trial_spawner: 0x3a4a5a, vault: 0x3a4a5a,
  birch_leaves: [DOLU, 0x669a48], spruce_leaves: [DOLU, 0x2f5c40], cherry_leaves: [DOLU, 0xe79cbd], azalea_leaves: [DOLU, 0x5a7a2e], flowering_azalea_leaves: [DOLU, 0x7f7a4c], pale_oak_leaves: [DOLU, 0x747d73],
};
/** Haritada görünmeyen küçük şeyler: altındaki zemin çizilir. */
const TINY = /(^|_)(air|barrier|light|void|torch|rail|button|lever|pressure_plate|sign|banner|head|skull|wire|tripwire|tripwire_hook|string|ladder|pane|bars|chain|candle|sapling|propagule|flower|tulip|orchid|bluet|daisy|poppy|dandelion|allium|cornflower|lily_of_the_valley|wither_rose|rose_bush|peony|lilac|sunflower|torchflower|pitcher_plant|fern|bush|vine|vines|vines_plant|roots|sprouts|fungus|lichen|vein|repeater|comparator|lantern|pot|frame|rod|egg|cluster|bud|petals|litter|eyeblossom|dripstone|stem|scaffolding|cake|dripleaf|item)$|^(grass|short_grass|tall_grass|short_dry_grass|tall_dry_grass|large_fern|dead_bush|deadbush|redstone|glass|tinted_glass|iron_door|brown_mushroom|red_mushroom|potted_.*|hanging_roots|spore_blossom|glow_lichen|leaf_litter|moving_piston|cactus_flower|firefly_bush)$/;
const SHAPES = [
  [/leaves|leaf_|foliage|canopy/, YAPRAK, 0x44802f], [/coral/, SU, 0], [/deepslate/, DOLU, 0x505053], [/blackstone/, DOLU, 0x2f2930], [/red_sandstone/, DOLU, 0xb8642a], [/sandstone/, DOLU, 0xd6bd7c], [/red_nether_brick/, DOLU, 0x460a0d], [/nether_brick/, DOLU, 0x2d171b], [/prismarine/, DOLU, 0x63a397], [/quartz/, DOLU, 0xe9e4dc], [/purpur/, DOLU, 0xa97ca9],
  [/end_stone/, DOLU, 0xd9dfa0], [/mud_brick/, DOLU, 0x8b6a50], [/tuff/, DOLU, 0x6c6d66], [/(cobble|mossy_)/, DOLU, 0x7c7d79], [/oxidized.*copper/, DOLU, 0x53a487], [/weathered.*copper/, DOLU, 0x6b9a6f], [/exposed.*copper/, DOLU, 0xa27e69], [/copper/, DOLU, 0xc06c50], [/basalt/, DOLU, 0x515257], [/granite/, DOLU, 0x99705b], [/diorite/, DOLU, 0xbdbdbd], [/andesite/, DOLU, 0x878888], [/resin/, DOLU, 0xc8571c],
  [/brick/, DOLU, 0x96614f], [/snow/, DOLU, 0xf1f6f8], [/ice$|ice_/, DOLU, 0xa9cdf0], [/red_sand/, DOLU, 0xbf6a2b], [/sand/, DOLU, 0xe4d49c], [/gravel/, DOLU, 0x8f8984], [/grass/, OT, 0x7dab4a], [/moss/, DOLU, 0x5f7a32], [/dirt|soil|mud|peat/, DOLU, 0x7a5839], [/planks|log|wood|bark|stripped|fence|door|stairs$|slab$|trapdoor|shelf|crate|hyphae|timber/, DOLU, 0x9b7448],
  [/lava|magma/, DOLU, 0xf08a28], [/water/, SU, 0], [/obsidian/, DOLU, 0x1d1629], [/stone|ore$|rock|slate|marble|limestone|concrete|cement|asphalt|machine|casing/, DOLU, 0x868988], [/crop|wheat|hay|thatch|straw/, DOLU, 0xc9a93c], [/plant|flower|berry|mushroom|reed|cattail/, BOS, 0], [/glass/, BOS, 0], [/iron|steel|metal/, DOLU, 0xb9bcbd], [/gold|brass/, DOLU, 0xe0b840],
];
const DYE_NAMES = Object.keys(DYES);
const cache = new Map();

/** Blok adından [iş, renk]. */
export function look(name) {
  let r = cache.get(name);
  if (r) return r;
  r = find(String(name).replace(/^[^:]*:/, '').toLowerCase());
  if (cache.size < 20000) cache.set(name, r);
  return r;
}
function find(n) {
  const e = EXACT[n];
  if (e !== undefined) return Array.isArray(e) ? e : [DOLU, e];
  if (/(mushroom|crimson|warped)_stem$/.test(n)) return [DOLU, /crimson/.test(n) ? 0x6b344b : 0x2f7472];
  if (TINY.test(n)) return [BOS, 0];
  const dye = DYE_NAMES.find((d) => n === d || n.startsWith(`${d}_`));
  if (dye && /wool|carpet|concrete|bed$|shulker|glass|dyed|plaster|paint|lamp|tile/.test(n)) return [DOLU, DYES[dye]];
  if (/terracotta|hardened_clay/.test(n)) return [DOLU, dye ? CLAY[dye] : 0x985e43];
  for (const [w, c] of WOODS) if (n.includes(w) && !/leaves|leaf|sapling/.test(n)) return [DOLU, c];
  for (const [re, kind, c] of SHAPES) if (re.test(n)) return [kind, c];
  return [DOLU, dye ? DYES[dye] : 0x8f8a80];
}

const TINTS = [[/savanna|desert/, 0xa9b356], [/badlands/, 0x9c8a4c], [/mangrove/, 0x6f7d3c], [/swamp|bayou|marsh/, 0x667339], [/jungle|rainforest|tropic/, 0x5fb332], [/dark_forest/, 0x5f8f42], [/taiga|pine|grove|snowy|frozen|ice/, 0x6b9c5c], [/windswept|mountain|hills/, 0x74a35c], [/cherry|blossom/, 0x97c25b], [/meadow/, 0x72ae55], [/mushroom/, 0x55a83f], [/pale/, 0x8a9384]];
const WATERS = [[/lukewarm/, 0x3f8fcf], [/warm/, 0x3fa7cf], [/cold|snowy|taiga/, 0x3a64c4], [/frozen/, 0x3a58c0], [/mangrove/, 0x3a7a6a], [/swamp/, 0x5c7a5e], [/cherry/, 0x5db0e6]];
const tints = new Map();
/** Yöreye göre [çimen, yaprak, su] rengi. */
export function tint(biome) {
  let r = tints.get(biome);
  if (r) return r;
  const n = String(biome ?? '').replace(/^[^:]*:/, ''), g = TINTS.find(([re]) => re.test(n))?.[1] ?? 0x7dab4a;
  r = [g, rgb((g >> 16) * 0.544, (g >> 8 & 255) * 0.749, (g & 255) * 0.635), WATERS.find(([re]) => re.test(n))?.[1] ?? 0x3f74cf];
  if (tints.size < 5000) tints.set(biome, r);
  return r;
}
export const rgb = (r, g, b) => (Math.min(255, r) & 255) << 16 | (Math.min(255, g) & 255) << 8 | (Math.min(255, b) & 255);

/** 1.12 ve öncesinde bloklar sayıyla yazılır. Sıra numarası = blok numarası; "-" görünmez, "w:" ile başlayanlar aynı renkte. */
const OLD = 'air stone grass_block dirt cobblestone oak_planks air bedrock water water lava lava sand gravel gold_ore iron_ore coal_ore oak_log oak_leaves sponge glass lapis_ore lapis_block furnace sandstone barrel red_bed rail rail sticky_piston cobweb air air piston piston white_wool white_wool air air air air gold_block iron_block stone_slab stone_slab bricks tnt bookshelf mossy_cobblestone obsidian air fire spawner oak_stairs chest air diamond_ore diamond_block crafting_table wheat farmland furnace furnace air oak_door air rail cobblestone_stairs air air air oak_door air redstone_ore redstone_ore air air air snow ice snow_block cactus clay sugar_cane barrel oak_fence pumpkin netherrack soul_sand glowstone nether_portal jack_o_lantern cake air air white_stained_glass oak_trapdoor stone stone_bricks brown_mushroom_block red_mushroom_block iron_bars glass_pane melon air air vine oak_fence_gate bricks stone_brick_stairs mycelium lily_pad nether_bricks nether_brick_fence nether_brick_stairs nether_wart enchanting_table air cauldron end_portal end_portal_frame end_stone dragon_egg redstone_lamp redstone_lamp oak_slab oak_slab cocoa sandstone_stairs emerald_ore ender_chest air air emerald_block spruce_stairs birch_stairs jungle_stairs air beacon cobblestone_wall air carrots potatoes air air anvil trapped_chest air air air air daylight_detector redstone_block nether_quartz_ore hopper quartz_block quartz_stairs rail dropper white_terracotta glass_pane oak_leaves oak_log acacia_stairs dark_oak_stairs slime_block air iron_trapdoor prismarine sea_lantern hay_block white_carpet terracotta coal_block packed_ice air air air air red_sandstone red_sandstone_stairs red_sandstone red_sandstone spruce_fence_gate birch_fence_gate jungle_fence_gate dark_oak_fence_gate acacia_fence_gate spruce_fence birch_fence jungle_fence dark_oak_fence acacia_fence oak_door oak_door oak_door oak_door oak_door air chorus_plant chorus_flower purpur_block purpur_pillar purpur_stairs purpur_block purpur_block end_stone_bricks beetroots dirt_path end_gateway stone stone frosted_ice magma_block nether_wart_block red_nether_bricks bone_block air observer'.split(' ');
const OLD_DYE = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
/** Sayılı bloğun görünüşü; renkli bloklarda alt değer rengi verir. */
export function oldLook(id, data) {
  if (id >= 219 && id <= 250) return look(`minecraft:${OLD_DYE[(id - 219) % 16]}_${id < 235 ? 'shulker_box' : 'terracotta'}`);
  if (id === 251 || id === 252) return look(`minecraft:${OLD_DYE[data & 15]}_concrete`);
  const n = OLD[id];
  if (!n) return id ? [DOLU, 0x8f8a80] : [BOS, 0];
  if ((id === 35 || id === 95 || id === 159 || id === 171) && data) return look(`minecraft:${n.replace('white', OLD_DYE[data & 15])}`);
  if (id === 12 && data) return look('red_sand');
  if (id === 3 && data === 2) return look('podzol');
  if (id === 18 && (data & 3)) return look(['', 'spruce_leaves', 'birch_leaves', 'jungle_leaves'][data & 3]);
  return look(n);
}
