// =====================================================
//  city.js - builds a whole city, 2000 x 2000 blocks, from a number (city 1..100 or any).
//  Same number = same city. Every number gets its own name, theme, street grid,
//  districts, canals, landmark and buildings.
//
//  How it builds fast without freezing the game:
//   1. the whole city is generated here as /fill + /setblock commands, split into
//      256x256 tiles (16x16 chunks) and small parts,
//   2. the parts are written as .mcfunction files into a data pack in the world folder,
//   3. the bot runs /reload, then for each tile: forceload it, wait until it is loaded,
//      run its functions one by one (each one waits for the server's answer), unload.
// =====================================================
const fs = require('fs')
const path = require('path')
const mcData = require('minecraft-data')('26.1')

const SIZE = 2000
const TILE = 128 // 8x8 chunks: small enough that loading never freezes the server for long
const TOP = 319
const WMAX = 1200000 // blocks touched per function call (keeps every call short)
const CMAX = 1500 // commands per function call

// ---------- random numbers from the city number ----------
function makeRng (seed) {
  let a = seed >>> 0
  const r = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  r.int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1))
  r.pick = arr => arr[Math.floor(r() * arr.length)]
  r.chance = p => r() < p
  return r
}

// ---------- block check (a wrong name would break the whole function file) ----------
const checked = new Map()
function validBlock (spec) {
  if (checked.has(spec)) return checked.get(spec)
  const m = /^([a-z0-9_]+)(?:\[(.*)\])?$/.exec(spec)
  let ok = !!m && !!mcData.blocksByName[m[1]]
  if (ok && m[2]) {
    const states = mcData.blocksByName[m[1]].states || []
    for (const kv of m[2].split(',')) {
      const [k, v] = kv.split('=')
      const st = states.find(s => s.name === k)
      if (!st) { ok = false; break }
      if (st.type === 'bool' && v !== 'true' && v !== 'false') ok = false
      if (st.values && st.type !== 'bool' && !st.values.includes(v)) ok = false
    }
  }
  checked.set(spec, ok)
  return ok
}

// ---------- themes ----------
const LEAVES = { oak: 'oak', birch: 'birch', spruce: 'spruce', palm: 'jungle', cherry: 'cherry', dark: 'dark_oak', acacia: 'acacia', azalea: 'flowering_azalea', pale: 'pale_oak' }
const LOGS = { oak: 'oak_log', birch: 'birch_log', spruce: 'spruce_log', palm: 'jungle_log', cherry: 'cherry_log', dark: 'dark_oak_log', acacia: 'acacia_log', azalea: 'oak_log', pale: 'pale_oak_log' }
const THEMES = [
  { name: 'Modern Metropolis', ground: 'grass_block', road: 'gray_concrete', walk: 'smooth_stone', slab: 'smooth_stone_slab', line: 'white_concrete', pole: 'andesite_wall', lampTop: 'sea_lantern', houseWall: ['white_concrete', 'light_gray_concrete', 'smooth_quartz'], frame: ['stripped_oak_log', 'gray_concrete'], roof: [['dark_oak_stairs', 'dark_oak_planks'], ['deepslate_tile_stairs', 'deepslate_tiles']], fence: 'spruce_fence', door: 'spruce_door', floor: 'oak_planks', houseFlat: 0.6, apt: ['white_concrete', 'light_gray_concrete', 'bricks', 'smooth_sandstone', 'gray_concrete'], trim: ['smooth_quartz', 'polished_andesite', 'gray_concrete'], glass: ['light_blue_stained_glass', 'gray_stained_glass', 'cyan_stained_glass', 'black_stained_glass', 'glass'], tframe: ['smooth_quartz', 'white_concrete', 'iron_block', 'gray_concrete', 'black_concrete'], trees: ['oak', 'birch'], towerMax: 250, wall: 'hedge', land: ['stadium', 'skytower', 'palace'] },
  { name: 'Old Europe', ground: 'grass_block', road: 'cobblestone', walk: 'stone_bricks', slab: 'stone_brick_slab', line: 'andesite', pole: 'dark_oak_fence', lamp: 'lantern', houseWall: ['white_terracotta', 'white_concrete', 'stone_bricks'], frame: ['dark_oak_log', 'spruce_log'], roof: [['dark_oak_stairs', 'dark_oak_planks'], ['brick_stairs', 'bricks'], ['spruce_stairs', 'spruce_planks']], fence: 'dark_oak_fence', door: 'dark_oak_door', floor: 'spruce_planks', houseFlat: 0, apt: ['bricks', 'stone_bricks', 'white_terracotta', 'andesite'], trim: ['dark_oak_planks', 'stone_bricks', 'polished_andesite'], glass: ['glass'], tframe: ['stone_bricks', 'polished_andesite'], trees: ['oak', 'dark', 'birch'], towerMax: 45, wall: 'castle', wallBlock: 'stone_bricks', wallTop: 'stone_brick_wall', land: ['cathedral', 'palace'] },
  { name: 'Desert Oasis', ground: 'sand', road: 'smooth_red_sandstone', walk: 'cut_sandstone', slab: 'cut_sandstone_slab', line: 'white_concrete', pole: 'sandstone_wall', lamp: 'lantern', houseWall: ['smooth_sandstone', 'cut_sandstone', 'white_terracotta'], frame: ['chiseled_sandstone', 'cut_sandstone'], roof: [['sandstone_stairs', 'sandstone']], fence: 'birch_fence', door: 'birch_door', floor: 'smooth_sandstone', houseFlat: 1, apt: ['smooth_sandstone', 'cut_sandstone', 'terracotta', 'white_terracotta'], trim: ['cut_sandstone', 'chiseled_sandstone', 'gold_block'], glass: ['light_blue_stained_glass', 'glass'], tframe: ['smooth_sandstone', 'cut_sandstone', 'gold_block'], trees: ['palm', 'acacia'], towerMax: 140, wall: 'castle', wallBlock: 'cut_sandstone', wallTop: 'sandstone_wall', land: ['pyramid', 'palace'] },
  { name: 'Nordic Harbor', ground: 'grass_block', road: 'polished_deepslate', walk: 'polished_andesite', slab: 'polished_andesite_slab', line: 'white_concrete', pole: 'spruce_fence', lamp: 'lantern', houseWall: ['spruce_planks', 'dark_oak_planks', 'white_concrete', 'red_terracotta'], frame: ['stripped_spruce_log', 'spruce_log'], roof: [['deepslate_tile_stairs', 'deepslate_tiles'], ['spruce_stairs', 'spruce_planks']], fence: 'spruce_fence', door: 'spruce_door', floor: 'spruce_planks', houseFlat: 0, apt: ['spruce_planks', 'stone_bricks', 'deepslate_bricks', 'white_concrete'], trim: ['spruce_planks', 'polished_deepslate'], glass: ['glass', 'gray_stained_glass'], tframe: ['polished_deepslate', 'deepslate_bricks', 'spruce_planks'], trees: ['spruce', 'birch'], towerMax: 70, wall: 'castle', wallBlock: 'cobbled_deepslate', wallTop: 'cobbled_deepslate_wall', land: ['cathedral', 'stadium'] },
  { name: 'Eastern Garden', ground: 'grass_block', road: 'gray_concrete', walk: 'polished_andesite', slab: 'polished_andesite_slab', line: 'white_concrete', pole: 'dark_oak_fence', lamp: 'lantern', houseWall: ['white_concrete', 'birch_planks'], frame: ['stripped_dark_oak_log', 'red_concrete'], roof: [['deepslate_tile_stairs', 'deepslate_tiles'], ['dark_prismarine_stairs', 'dark_prismarine']], fence: 'bamboo_fence', door: 'bamboo_door', floor: 'bamboo_planks', houseFlat: 0, apt: ['white_concrete', 'light_gray_concrete', 'red_terracotta'], trim: ['red_concrete', 'dark_oak_planks'], glass: ['light_blue_stained_glass', 'glass', 'cyan_stained_glass'], tframe: ['white_concrete', 'red_concrete', 'gray_concrete'], trees: ['cherry', 'cherry', 'azalea'], towerMax: 200, wall: 'castle', wallBlock: 'stone_bricks', wallTop: 'red_nether_brick_wall', land: ['pagoda', 'skytower'] },
  { name: 'Futuropolis', ground: 'grass_block', road: 'black_concrete', walk: 'smooth_quartz', slab: 'smooth_quartz_slab', line: 'light_blue_concrete', pole: 'end_stone_brick_wall', lampTop: 'pearlescent_froglight', houseWall: ['white_concrete', 'smooth_quartz'], frame: ['light_gray_concrete', 'cyan_terracotta'], roof: [['quartz_stairs', 'quartz_block']], fence: 'birch_fence', door: 'iron_door', floor: 'white_concrete', houseFlat: 1, apt: ['white_concrete', 'smooth_quartz', 'light_gray_concrete'], trim: ['sea_lantern', 'light_blue_concrete', 'smooth_quartz'], glass: ['light_blue_stained_glass', 'cyan_stained_glass', 'tinted_glass', 'white_stained_glass'], tframe: ['smooth_quartz', 'white_concrete', 'sea_lantern', 'iron_block'], trees: ['azalea', 'birch'], towerMax: 270, wall: 'glass', land: ['skytower', 'stadium', 'palace'] },
  { name: 'Tropical Coast', ground: 'grass_block', road: 'gray_concrete', walk: 'smooth_sandstone', slab: 'smooth_sandstone_slab', line: 'white_concrete', pole: 'acacia_fence', lamp: 'lantern', houseWall: ['light_blue_concrete', 'yellow_concrete', 'pink_concrete', 'lime_concrete', 'white_concrete', 'orange_terracotta'], frame: ['white_concrete', 'stripped_acacia_log'], roof: [['acacia_stairs', 'acacia_planks'], ['mud_brick_stairs', 'mud_bricks']], fence: 'acacia_fence', door: 'acacia_door', floor: 'acacia_planks', houseFlat: 0.3, apt: ['white_concrete', 'light_blue_terracotta', 'yellow_terracotta', 'pink_terracotta'], trim: ['white_concrete', 'smooth_sandstone'], glass: ['light_blue_stained_glass', 'glass'], tframe: ['white_concrete', 'smooth_quartz'], trees: ['palm', 'palm', 'acacia'], towerMax: 120, wall: 'hedge', land: ['funpark', 'stadium'] },
  { name: 'Brick Industria', ground: 'grass_block', road: 'black_concrete', walk: 'stone', slab: 'stone_slab', line: 'yellow_concrete', pole: 'polished_blackstone_wall', lamp: 'lantern', houseWall: ['bricks', 'mud_bricks', 'granite'], frame: ['dark_oak_log', 'stone_bricks'], roof: [['stone_brick_stairs', 'stone_bricks'], ['deepslate_tile_stairs', 'deepslate_tiles']], fence: 'dark_oak_fence', door: 'dark_oak_door', floor: 'dark_oak_planks', houseFlat: 0.2, apt: ['bricks', 'mud_bricks', 'red_terracotta', 'brown_terracotta'], trim: ['stone_bricks', 'polished_andesite', 'iron_block'], glass: ['glass', 'gray_stained_glass'], tframe: ['bricks', 'iron_block', 'stone_bricks'], trees: ['oak', 'dark'], towerMax: 110, wall: 'castle', wallBlock: 'bricks', wallTop: 'brick_wall', land: ['stadium', 'palace'], industry: 0.25 },
  { name: 'Gothic Nightfall', ground: 'grass_block', road: 'polished_blackstone', walk: 'polished_blackstone_bricks', slab: 'polished_blackstone_brick_slab', line: 'gray_concrete', pole: 'polished_blackstone_wall', lamp: 'soul_lantern', houseWall: ['deepslate_bricks', 'polished_blackstone_bricks', 'tuff_bricks'], frame: ['dark_oak_log', 'polished_blackstone'], roof: [['deepslate_tile_stairs', 'deepslate_tiles'], ['polished_blackstone_brick_stairs', 'polished_blackstone_bricks']], fence: 'dark_oak_fence', door: 'dark_oak_door', floor: 'dark_oak_planks', houseFlat: 0, apt: ['deepslate_bricks', 'polished_blackstone_bricks', 'tuff_bricks'], trim: ['gold_block', 'polished_blackstone', 'deepslate_tiles'], glass: ['purple_stained_glass', 'red_stained_glass', 'gray_stained_glass'], tframe: ['polished_blackstone_bricks', 'deepslate_tiles', 'gold_block'], trees: ['dark', 'pale'], towerMax: 160, wall: 'castle', wallBlock: 'polished_blackstone_bricks', wallTop: 'polished_blackstone_brick_wall', land: ['cathedral', 'palace'] },
  { name: 'Mediterranean White', ground: 'grass_block', road: 'stone_bricks', walk: 'smooth_quartz', slab: 'smooth_quartz_slab', line: 'white_concrete', pole: 'diorite_wall', lamp: 'lantern', houseWall: ['white_concrete', 'calcite', 'smooth_quartz'], frame: ['light_blue_concrete', 'blue_terracotta'], roof: [['waxed_cut_copper_stairs', 'waxed_cut_copper']], fence: 'birch_fence', door: 'birch_door', floor: 'birch_planks', houseFlat: 0.5, apt: ['white_concrete', 'calcite', 'smooth_quartz'], trim: ['light_blue_concrete', 'blue_concrete', 'smooth_quartz'], glass: ['light_blue_stained_glass', 'glass'], tframe: ['smooth_quartz', 'calcite'], trees: ['acacia', 'oak', 'palm'], towerMax: 60, wall: 'hedge', land: ['palace', 'funpark'] }
]
const LANDS = ['stadium', 'skytower', 'palace', 'cathedral', 'pyramid', 'pagoda', 'funpark']
const COLORS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black']
const FLOWERS = ['poppy', 'dandelion', 'blue_orchid', 'allium', 'azure_bluet', 'red_tulip', 'orange_tulip', 'white_tulip', 'pink_tulip', 'oxeye_daisy', 'cornflower', 'lily_of_the_valley']

function cityName (num) {
  const r = makeRng(num * 977 + 5)
  const a = ['Val', 'Nor', 'Ash', 'Bel', 'Cor', 'Dra', 'El', 'Fal', 'Gal', 'Hal', 'Ir', 'Kal', 'Lor', 'Mar', 'Nev', 'Or', 'Pal', 'Qu', 'Ros', 'Sil', 'Tor', 'Um', 'Ver', 'Wyn', 'Zar', 'Al', 'Sam', 'Mir', 'Kar', 'Lun']
  const b = ['a', 'e', 'i', 'o', 'ar', 'en', 'is', 'or', 'an', 'el', 'ia', 'u']
  const c = ['ton', 'polis', 'ville', 'burg', 'haven', 'ford', 'grad', 'stad', 'dor', 'mere', 'port', 'heim', 'ora', 'ium', 'gate', 'crest']
  return r.pick(a) + r.pick(b) + r.pick(c)
}

// ---------- the command collector: splits by tile and by the 32768 /fill limit ----------
function makeOut () {
  const tiles = new Map()
  const bad = new Set()
  let count = 0
  function push (x, z, text, weight) {
    const key = Math.floor(x / TILE) + ',' + Math.floor(z / TILE)
    let t = tiles.get(key)
    if (!t) { t = { tx: Math.floor(x / TILE), tz: Math.floor(z / TILE), cmds: [], weights: [] }; tiles.set(key, t) }
    t.cmds.push(text); t.weights.push(weight); count++
  }
  function vol (x1, y1, z1, x2, y2, z2, block, mode) {
    const dx = x2 - x1 + 1, dy = y2 - y1 + 1, dz = z2 - z1 + 1
    if (dx * dy * dz <= 32768) {
      if (dx * dy * dz === 1 && !mode) return push(x1, z1, `setblock ${x1} ${y1} ${z1} ${block}`, 30)
      return push(x1, z1, `fill ${x1} ${y1} ${z1} ${x2} ${y2} ${z2} ${block}${mode ? ' ' + mode : ''}`, dx * dy * dz + 30)
    }
    if (dx >= dy && dx >= dz) { const m = x1 + Math.floor(dx / 2) - 1; vol(x1, y1, z1, m, y2, z2, block, mode); return vol(m + 1, y1, z1, x2, y2, z2, block, mode) }
    if (dz >= dy) { const m = z1 + Math.floor(dz / 2) - 1; vol(x1, y1, z1, x2, y2, m, block, mode); return vol(x1, y1, m + 1, x2, y2, z2, block, mode) }
    const m = y1 + Math.floor(dy / 2) - 1; vol(x1, y1, z1, x2, m, z2, block, mode); vol(x1, m + 1, z1, x2, y2, z2, block, mode)
  }
  function box (x1, y1, z1, x2, y2, z2, block, mode) {
    if (!validBlock(block)) { bad.add(block); return }
    ;[x1, x2] = [Math.min(x1, x2), Math.max(x1, x2)]; [y1, y2] = [Math.min(y1, y2), Math.max(y1, y2)]; [z1, z2] = [Math.min(z1, z2), Math.max(z1, z2)]
    y1 = Math.max(y1, -64); y2 = Math.min(y2, TOP)
    if (y1 > y2) return
    // split at tile borders, so every command only touches one loaded tile
    for (let tx = Math.floor(x1 / TILE); tx <= Math.floor(x2 / TILE); tx++) {
      for (let tz = Math.floor(z1 / TILE); tz <= Math.floor(z2 / TILE); tz++) {
        vol(Math.max(x1, tx * TILE), y1, Math.max(z1, tz * TILE), Math.min(x2, tx * TILE + TILE - 1), y2, Math.min(z2, tz * TILE + TILE - 1), block, mode)
      }
    }
  }
  return { box, raw: (x, z, text) => push(x, z, text, 200), tiles, bad, get count () { return count } }
}

// ---------- local frame for a lot: i = along the street, j = away from the street ----------
const DIRV = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }
const dirName = (x, z) => x === 1 ? 'east' : x === -1 ? 'west' : z === 1 ? 'south' : 'north'
function makeFrame (g, x1, z1, x2, z2, front) {
  const f = DIRV[front], u = [-f[0], -f[1]], r = [-u[1], u[0]]
  const ox = (r[0] < 0 || u[0] < 0) ? x2 : x1
  const oz = (r[1] < 0 || u[1] < 0) ? z2 : z1
  const w = r[0] ? x2 - x1 + 1 : z2 - z1 + 1
  const d = u[0] ? x2 - x1 + 1 : z2 - z1 + 1
  const at = (i, j) => [ox + r[0] * i + u[0] * j, oz + r[1] * i + u[1] * j]
  const names = { front, back: dirName(u[0], u[1]), right: dirName(r[0], r[1]), left: dirName(-r[0], -r[1]) }
  const B = s => s.replace(/\{(\w+)\}/g, (_, k) => names[k])
  return {
    w, d, at, names,
    box (i1, y1, j1, i2, y2, j2, b, mode) { const a = at(i1, j1), c = at(i2, j2); g.box(a[0], y1, a[1], c[0], y2, c[1], B(b), mode) },
    set (i, y, j, b) { const a = at(i, j); g.box(a[0], y, a[1], a[0], y, a[1], B(b)) }
  }
}

// =====================================================
//  generate(num, x0, z0, Y, gateSide) -> { name, theme, landmark, out, center, gate }
// =====================================================
function generate (num, x0, z0, Y, gateSide) {
  const rng = makeRng(num * 7919 + 13)
  const out = makeOut()
  const T = THEMES[(num - 1 + THEMES.length * 1000) % THEMES.length]
  const g = { box: out.box, Y }
  const box = out.box
  const set = (x, y, z, b) => box(x, y, z, x, y, z, b)
  const x1c = x0, z1c = z0, x2c = x0 + SIZE - 1, z2c = z0 + SIZE - 1
  const M = 8 // wall margin
  const towerCap = Math.max(20, Math.min(T.towerMax, TOP - Y - 14))
  const pickL = (arr) => rng.pick(arr)
  const leaves = k => `${LEAVES[k]}_leaves[persistent=true]`

  // ---------- small helpers ----------
  function ellipseRows (cx, cz, rx, rz, cb) {
    for (let dz = -rz; dz <= rz; dz++) { const h = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dz / (rz + 0.5)) ** 2))); cb(cx - h, cx + h, cz + dz) }
  }
  const disc = (cx, cz, r, y, b) => ellipseRows(cx, cz, r, r, (a, c, z) => box(a, y, z, c, y, z, b))
  function tree (x, z, kind, big) {
    const y = Y, L = leaves(kind), log = LOGS[kind]
    if (kind === 'palm') {
      const h = rng.int(6, 9)
      box(x - 3, y + h, z, x + 3, y + h, z, L); box(x, y + h, z - 3, x, y + h, z + 3, L)
      box(x - 1, y + h + 1, z - 1, x + 1, y + h + 1, z + 1, L)
      for (const [a, b] of [[-4, 0], [4, 0], [0, -4], [0, 4]]) set(x + a, y + h - 1, z + b, L)
      box(x, y, z, x, y + h, z, log); return
    }
    if (kind === 'spruce') {
      const h = rng.int(7, big ? 13 : 10)
      let rr = 3
      for (let yy = y + 3; yy <= y + h; yy += 2) { box(x - rr, yy, z - rr + 1, x + rr, yy, z + rr - 1, L); box(x - rr + 1, yy, z - rr, x + rr - 1, yy, z + rr, L); rr = Math.max(1, rr - (yy > y + h - 4 ? 1 : 0)); if (yy % 4 === 0) rr = Math.max(1, rr - 1) }
      set(x, y + h + 1, z, L); box(x, y, z, x, y + h, z, log); return
    }
    const h = rng.int(4, 6) + (big ? 2 : 0), r = big ? 3 : 2
    box(x - r, y + h - 2, z - r + 1, x + r, y + h - 1, z + r - 1, L); box(x - r + 1, y + h - 2, z - r, x + r - 1, y + h - 1, z + r, L)
    box(x - 1, y + h, z - 1, x + 1, y + h, z + 1, L); set(x, y + h + 1, z, L)
    if (kind === 'cherry' || kind === 'azalea') box(x - r, y + h - 3, z, x + r, y + h - 3, z, L)
    box(x, y, z, x, y + h - 1, z, log)
  }
  const anyTree = () => pickL(T.trees)
  function lamp (x, z) {
    if (T.lampTop) { box(x, Y, z, x, Y + 3, z, T.pole); set(x, Y + 4, z, T.lampTop) } else { box(x, Y, z, x, Y + 3, z, T.pole); set(x, Y + 4, z, T.lamp) }
  }
  function car (x, z, alongZ) {
    const c = `${pickL(['red', 'blue', 'white', 'black', 'yellow', 'gray', 'light_gray', 'green', 'orange', 'cyan'])}_concrete`
    if (alongZ) { box(x, Y, z, x + 1, Y, z + 3, c); box(x, Y + 1, z + 1, x + 1, Y + 1, z + 2, 'black_stained_glass') } else { box(x, Y, z, x + 3, Y, z + 1, c); box(x + 1, Y + 1, z, x + 2, Y + 1, z + 1, 'black_stained_glass') }
  }
  function fountain (cx, cz, r) {
    disc(cx, cz, r, Y, T.walk === 'smooth_quartz' ? 'quartz_bricks' : 'stone_bricks')
    disc(cx, cz, r - 1, Y, 'water'); disc(cx, cz, r - 1, Y - 1, 'water')
    box(cx, Y, cz, cx, Y + 3, cz, 'quartz_pillar'); set(cx, Y + 4, cz, 'water')
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) set(cx + a, Y + 2, cz + b, 'water')
  }

  // ---------- 1. clear and level everything ----------
  box(x1c, Y, z1c, x2c, TOP, z2c, 'air')
  box(x1c, Y - 4, z1c, x2c, Y - 2, z2c, 'stone')
  box(x1c, Y - 1, z1c, x2c, Y - 1, z2c, T.ground)

  // ---------- 2. street grid (center lines are avenues) ----------
  const AW = 19, SW = 11
  const bmin = rng.int(40, 50), bmax = bmin + rng.int(8, 22), avEvery = rng.int(3, 5)
  function makeLines (lo, hi) {
    const c = (lo + hi) >> 1
    const lines = [{ a: c - 9, w: AW, av: true }, { a: lo, w: SW }, { a: hi - SW + 1, w: SW }]
    for (const dir of [1, -1]) {
      let edge = dir > 0 ? c + 9 : c - 9 // last coordinate of the previous line on this side
      let n = 0
      const limit = dir > 0 ? hi - SW + 1 : lo + SW - 1
      for (;;) {
        n++
        const w = n % avEvery === 0 ? AW : SW
        const B = rng.int(bmin, bmax)
        const a = dir > 0 ? edge + 1 + B : edge - B - w
        const far = dir > 0 ? a + w - 1 : a
        if (dir > 0 ? far + bmin >= limit : far - bmin <= limit) break
        lines.push({ a, w, av: w === AW })
        edge = dir > 0 ? a + w - 1 : a
      }
      const rest = dir > 0 ? limit - edge - 1 : edge - limit - 1
      if (rest >= 2 * bmin + SW) { const a = dir > 0 ? edge + 1 + ((rest - SW) >> 1) : edge - ((rest - SW) >> 1) - SW; lines.push({ a, w: SW }) }
    }
    return lines.sort((p, q) => p.a - q.a)
  }
  const XL = makeLines(x1c + M, x2c - M).map(l => ({ ...l, a: l.a })) // vertical streets (run along z), at x
  const ZL = makeLines(z1c + M, z2c - M) // horizontal streets (run along x), at z
  const IN = { x1: x1c + M, z1: z1c + M, x2: x2c - M, z2: z2c - M }
  const ci = XL.findIndex(l => l.av && l.a === ((IN.x1 + IN.x2) >> 1) - 9)
  const cj = ZL.findIndex(l => l.av && l.a === ((IN.z1 + IN.z2) >> 1) - 9)
  const gaps = L => { const r = []; for (let k = 0; k < L.length - 1; k++) r.push([L[k].a + L[k].w, L[k + 1].a - 1]); return r }
  const GX = gaps(XL), GZ = gaps(ZL)

  // ---------- canals (whole rows of blocks become water, the streets cross them as bridges) ----------
  const canals = []
  const nCanal = rng.chance(0.55) ? (rng.chance(0.3) ? 2 : 1) : 0
  for (let k = 0; k < nCanal; k++) {
    const alongX = rng.chance(0.5)
    const G = alongX ? GZ : GX, cIdx = alongX ? cj : ci
    let idx, tries = 0
    do { idx = rng.int(1, G.length - 2); tries++ } while ((Math.abs(idx - cIdx) < 3 || Math.abs(idx - (cIdx - 1)) < 3 || canals.some(c => c.alongX === alongX && Math.abs(c.idx - idx) < 3)) && tries < 50)
    if (tries < 50) canals.push({ alongX, idx })
  }
  const inCanal = (gi, gj) => canals.some(c => c.alongX ? c.idx === gj : c.idx === gi)
  for (const c of canals) {
    const [p1, p2] = (c.alongX ? GZ : GX)[c.idx]
    const lo = c.alongX ? IN.x1 : IN.z1, hi = c.alongX ? IN.x2 : IN.z2
    const B = (a1, a2, y1, y2, b, q1, q2) => c.alongX ? box(a1, y1, q1, a2, y2, q2, b) : box(q1, y1, a1, q2, y2, a2, b)
    B(lo, hi, Y - 1, Y - 1, T.walk, p1, p2) // promenades
    B(lo, hi, Y - 6, Y - 2, 'water', p1 + 4, p2 - 4)
    B(lo, hi, Y - 7, Y - 7, 'stone_bricks', p1 + 4, p2 - 4)
    B(lo, hi, Y - 6, Y - 1, 'stone_bricks', p1 + 3, p1 + 3); B(lo, hi, Y - 6, Y - 1, 'stone_bricks', p2 - 3, p2 - 3)
    B(lo, hi, Y, Y, T.wallTop || 'stone_brick_wall', p1 + 3, p1 + 3); B(lo, hi, Y, Y, T.wallTop || 'stone_brick_wall', p2 - 3, p2 - 3)
    for (let a = lo + 6; a < hi; a += 16) { if (c.alongX) { lamp(a, p1 + 1); lamp(a, p2 - 1) } else { lamp(p1 + 1, a); lamp(p2 - 1, a) } }
    for (let a = lo + 30; a < hi - 10; a += rng.int(60, 140)) { const q = rng.int(p1 + 6, p2 - 8); out.raw(c.alongX ? a : q, c.alongX ? q : a, `summon ${pickL(['oak', 'birch', 'spruce', 'cherry'])}_boat ${c.alongX ? a : q} ${Y - 1} ${c.alongX ? q : a}`) }
  }

  // street drawing: a line running along z at x=a (vertical=true) or along x at z=a
  function street (l, vertical) {
    const lo = vertical ? IN.z1 : IN.x1, hi = vertical ? IN.z2 : IN.x2
    const B = (c1, c2, y1, y2, b, s1 = lo, s2 = hi) => vertical ? box(l.a + c1, y1, s1, l.a + c2, y2, s2, b) : box(s1, y1, l.a + c1, s2, y2, l.a + c2, b)
    const sw = l.w === AW ? 3 : 2
    // bridges over canals: deck with water below
    for (const c of canals) if (c.alongX === vertical) {
      const [p1, p2] = (c.alongX ? GZ : GX)[c.idx]
      B(0, l.w - 1, Y - 6, Y - 2, 'water', p1 + 4, p2 - 4)
      B(0, 0, Y, Y + 1, T.wallTop || 'stone_brick_wall', p1 + 3, p2 - 3); B(l.w - 1, l.w - 1, Y, Y + 1, T.wallTop || 'stone_brick_wall', p1 + 3, p2 - 3)
    }
    B(0, l.w - 1, Y - 1, Y - 1, T.road)
    B(0, sw - 1, Y - 1, Y - 1, T.walk); B(l.w - sw, l.w - 1, Y - 1, Y - 1, T.walk)
    B(0, sw - 1, Y, Y, T.slab); B(l.w - sw, l.w - 1, Y, Y, T.slab)
    const cross = (vertical ? ZL : XL)
    const near = s => cross.some(o => s >= o.a - 3 && s <= o.a + o.w + 2)
    if (l.w === AW) {
      B(8, 10, Y - 1, Y - 1, 'grass_block'); B(8, 10, Y, Y, 'air')
      for (let s = lo + 6; s < hi; s += 12) if (!near(s)) { const t = anyTree(); vertical ? tree(l.a + 9, s, t) : tree(s, l.a + 9, t) }
      for (let s = lo; s < hi; s += 6) if (!near(s)) { B(5, 5, Y - 1, Y - 1, T.line, s, s + 2); B(13, 13, Y - 1, Y - 1, T.line, s, s + 2) }
    } else {
      for (let s = lo; s < hi; s += 6) if (!near(s)) B(5, 5, Y - 1, Y - 1, T.line, s, s + 2)
    }
    for (let s = lo + 4; s < hi; s += 16) if (!near(s)) { if (vertical) { lamp(l.a + sw - 1, s); lamp(l.a + l.w - sw, s + 8) } else { lamp(s, l.a + sw - 1); lamp(s + 8, l.a + l.w - sw) } }
    for (let s = lo + 10; s < hi - 10; s += rng.int(25, 70)) if (!near(s) && !near(s + 4)) { const lane = l.w === AW ? pickL([sw, sw + 3, 11, 14]) : pickL([sw, sw + 5]); vertical ? car(l.a + lane, s, true) : car(s, l.a + lane, false) }
    if (l.w === AW) for (let s = lo + 12; s < hi; s += 24) if (!near(s)) { // benches on the wide sidewalks
      if (vertical) { box(l.a + 1, Y, s, l.a + 1, Y, s + 1, `${T.fence.replace('_fence', '')}_stairs[facing=west]`); set(l.a + 1, Y, s + 3, 'composter') } else { box(s, Y, l.a + 1, s + 1, Y, l.a + 1, `${T.fence.replace('_fence', '')}_stairs[facing=north]`); set(s + 3, Y, l.a + 1, 'composter') }
    }
  }
  for (const l of XL) street(l, true)
  for (const l of ZL) street(l, false)
  // intersections: plain road, corner sidewalks, zebra crossings, traffic lights on avenues
  for (const a of XL) {
    for (const b of ZL) {
      const sa = a.w === AW ? 3 : 2, sb = b.w === AW ? 3 : 2
      box(a.a, Y - 1, b.a, a.a + a.w - 1, Y - 1, b.a + b.w - 1, T.road); box(a.a, Y, b.a, a.a + a.w - 1, Y + 6, b.a + b.w - 1, 'air')
      for (const [cx, cz] of [[a.a, b.a], [a.a + a.w - sa, b.a], [a.a, b.a + b.w - sb], [a.a + a.w - sa, b.a + b.w - sb]]) { box(cx, Y - 1, cz, cx + sa - 1, Y - 1, cz + sb - 1, T.walk); box(cx, Y, cz, cx + sa - 1, Y, cz + sb - 1, T.slab) }
      for (let x = a.a + sa; x < a.a + a.w - sa; x += 2) { box(x, Y - 1, b.a - 3, x, Y - 1, b.a - 1, 'white_concrete'); box(x, Y - 1, b.a + b.w, x, Y - 1, b.a + b.w + 2, 'white_concrete') }
      for (let z = b.a + sb; z < b.a + b.w - sb; z += 2) { box(a.a - 3, Y - 1, z, a.a - 1, Y - 1, z, 'white_concrete'); box(a.a + a.w, Y - 1, z, a.a + a.w + 2, Y - 1, z, 'white_concrete') }
      if (a.w === AW && b.w === AW) {
        for (const [px, pz] of [[a.a, b.a], [a.a + a.w - 1, b.a + b.w - 1]]) { box(px, Y, pz, px, Y + 3, pz, 'polished_blackstone_wall'); set(px, Y + 4, pz, 'red_concrete'); set(px, Y + 5, pz, 'yellow_concrete'); set(px, Y + 6, pz, 'lime_concrete') }
      }
    }
  }

  // ---------- 3. districts ----------
  const CX = (IN.x1 + IN.x2) >> 1, CZ = (IN.z1 + IN.z2) >> 1
  const downR = T.towerMax >= 100 ? 0.22 + rng() * 0.12 : 0.12
  const comR = downR + 0.2 + rng() * 0.12
  const indAng = rng() * Math.PI * 2
  const merged = new Set() // "gi,gj" of blocks used by big areas
  const bigAreas = []
  const blockRect = (gi, gj) => ({ x1: GX[gi][0], x2: GX[gi][1], z1: GZ[gj][0], z2: GZ[gj][1] })
  const area = (i1, j1, i2, j2) => { for (let i = i1; i <= i2; i++) for (let j = j1; j <= j2; j++) merged.add(i + ',' + j); return { x1: GX[i1][0], x2: GX[i2][1], z1: GZ[j1][0], z2: GZ[j2][1] } }
  // landmark: the 2x2 blocks around the central crossing
  const landmark = rng.chance(0.65) ? pickL(T.land) : pickL(LANDS)
  bigAreas.push({ kind: 'landmark', r: area(ci - 1, cj - 1, ci, cj) })
  // central park: 2x2 blocks somewhere in the middle ring
  for (let tries = 0; tries < 40; tries++) {
    const i = rng.int(1, GX.length - 3), j = rng.int(1, GZ.length - 3)
    const dd = Math.hypot(i - ci, j - cj)
    if (dd < 3 || dd > 7) continue
    if ([[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].some(([a, b]) => merged.has(a + ',' + b) || inCanal(a, b))) continue
    bigAreas.push({ kind: 'bigpark', r: area(i, j, i + 1, j + 1) }); break
  }
  const lots = [] // {x1,z1,x2,z2,front,type}
  const blocks = []
  for (let gi = 0; gi < GX.length; gi++) {
    for (let gj = 0; gj < GZ.length; gj++) {
      if (merged.has(gi + ',' + gj) || inCanal(gi, gj)) continue
      const r = blockRect(gi, gj)
      const dx = ((r.x1 + r.x2) / 2 - CX) / (SIZE / 2), dz = ((r.z1 + r.z2) / 2 - CZ) / (SIZE / 2)
      const d = Math.hypot(dx, dz) + (rng() - 0.5) * 0.1
      let angDiff = Math.abs(Math.atan2(dz, dx) - indAng); if (angDiff > Math.PI) angDiff = 2 * Math.PI - angDiff
      let kind = d < downR ? 'downtown' : d < comR ? 'commercial' : 'residential'
      if (d > 0.5 && angDiff < (T.industry ? 0.9 : 0.5)) kind = 'industrial'
      const roll = rng()
      if (roll < 0.06) kind = 'park'; else if (roll < 0.12) kind = 'civic'
      blocks.push({ r, kind })
    }
  }

  // ---------- 4. buildings ----------
  function roofGable (F, i1, i2, j1, j2, yb, stairs, full) {
    // ridge along i; layers rise from front and back toward the middle
    for (let k = 0; ; k++) {
      const jf = j1 - 1 + k, jb = j2 + 1 - k, y = yb + k
      if (jf > jb) break
      if (jf === jb) { F.box(i1 - 1, y, jf, i2 + 1, y, jf, full); break }
      F.box(i1 - 1, y, jf, i2 + 1, y, jf, `${stairs}[facing={back}]`)
      F.box(i1 - 1, y, jb, i2 + 1, y, jb, `${stairs}[facing={front}]`)
      if (jf + 1 <= jb - 1) { F.box(i1, y, jf + 1, i1, y, jb - 1, full); F.box(i2, y, jf + 1, i2, y, jb - 1, full) }
    }
  }
  function house (F) {
    const { w, d } = F
    const wall = pickL(T.houseWall), frame = pickL(T.frame), [stairs, full] = pickL(T.roof)
    const flat = rng() < T.houseFlat
    F.box(0, Y - 1, 0, w - 1, Y - 1, d - 1, 'grass_block')
    F.box(0, Y, 1, 0, Y, d - 1, T.fence); F.box(w - 1, Y, 1, w - 1, Y, d - 1, T.fence); F.box(0, Y, d - 1, w - 1, Y, d - 1, T.fence)
    F.box(0, Y, 0, w - 1, Y, 0, rng.chance(0.5) ? T.fence : leaves(anyTree()))
    const hw = Math.max(7, Math.min(11, w - 4)), hd = Math.max(6, Math.min(9, d - 9))
    const i1 = (w - hw) >> 1, i2 = i1 + hw - 1, j1 = 4, j2 = j1 + hd - 1, mid = (i1 + i2) >> 1
    const floors = rng.chance(0.55) ? 2 : 1, top = Y + floors * 4 - 1
    F.box(mid, Y, 0, mid, Y, 0, `${T.fence.replace('fence', 'fence_gate')}[facing={front}]`)
    F.set(mid - 1, Y + 1, 0, 'lantern'); F.set(mid + 1, Y + 1, 0, 'lantern')
    F.box(mid, Y - 1, 0, mid, Y - 1, j1 - 1, 'dirt_path')
    F.box(i1, Y, j1, i2, top, j2, wall)
    F.box(i1 + 1, Y, j1 + 1, i2 - 1, top - 1, j2 - 1, 'air')
    F.box(i1 + 1, Y - 1, j1 + 1, i2 - 1, Y - 1, j2 - 1, T.floor)
    for (let k = 1; k < floors; k++) F.box(i1 + 1, Y + 4 * k - 1, j1 + 1, i2 - 1, Y + 4 * k - 1, j2 - 1, T.floor)
    for (const [a, b] of [[i1, j1], [i2, j1], [i1, j2], [i2, j2]]) F.box(a, Y, b, a, top, b, frame)
    for (let k = 0; k < floors; k++) {
      const y = Y + 4 * k + 1
      F.box(i1 + 1, y, j1, mid - 2, y + 1, j1, 'glass_pane'); F.box(mid + 2, y, j1, i2 - 1, y + 1, j1, 'glass_pane')
      F.box(i1 + 2, y, j2, i2 - 2, y + 1, j2, 'glass_pane')
      F.box(i1, y, j1 + 2, i1, y + 1, j2 - 2, 'glass_pane'); F.box(i2, y, j1 + 2, i2, y + 1, j2 - 2, 'glass_pane')
      if (k > 0) F.box(mid - 1, y, j1, mid + 1, y + 1, j1, 'glass_pane')
    }
    F.set(mid, Y, j1, `${T.door}[facing={back},half=lower]`); F.set(mid, Y + 1, j1, `${T.door}[facing={back},half=upper]`)
    F.set(mid, Y + 2, j1 - 1, `${T.slab}[type=top]`)
    if (flat) {
      F.box(i1, top + 1, j1, i2, top + 1, j2, T.slab); F.box(i1 + 1, top + 1, j1 + 1, i2 - 1, top + 1, j2 - 1, 'air')
      if (T.name === 'Desert Oasis' || T.name === 'Mediterranean White') { const c = T.name === 'Desert Oasis' ? 'smooth_sandstone' : 'light_blue_concrete'; F.box(mid - 1, top + 1, ((j1 + j2) >> 1) - 1, mid + 1, top + 2, ((j1 + j2) >> 1) + 1, c); F.set(mid, top + 3, (j1 + j2) >> 1, c) } else F.box(i1 + 1, top, j1 + 1, i2 - 1, top, j2 - 1, 'glass')
    } else {
      roofGable(F, i1, i2, j1, j2, top + 1, stairs, full)
      F.box(i2 - 2, top + 1, j2 - 1, i2 - 2, top + (hd >> 1) + 2, j2 - 1, 'bricks'); F.set(i2 - 2, top + (hd >> 1) + 3, j2 - 1, 'campfire[lit=true,signal_fire=false]')
    }
    // inside: bed, kitchen, table, chairs, rug, lamp, bookshelf
    const bed = pickL(COLORS) + '_bed'
    F.set(i1 + 1, Y, j2 - 2, `${bed}[facing={back},part=foot]`); F.set(i1 + 1, Y, j2 - 1, `${bed}[facing={back},part=head]`)
    F.set(i2 - 1, Y, j2 - 1, 'crafting_table'); F.set(i2 - 2, Y, j2 - 1, 'furnace[facing={front}]'); F.set(i2 - 3, Y, j2 - 1, 'chest[facing={front}]')
    F.set(i2 - 2, Y, j1 + 2, T.fence); F.set(i2 - 2, Y + 1, j1 + 2, 'oak_pressure_plate'); F.set(i2 - 1, Y, j1 + 2, `oak_stairs[facing={right}]`)
    F.box(i1 + 2, Y, j1 + 2, mid, Y, j1 + 3, pickL(COLORS) + '_carpet')
    F.set(i1 + 1, Y, j1 + 1, 'bookshelf'); F.set(i1 + 1, Y + 1, j1 + 1, 'potted_red_tulip')
    F.set(mid, Y + 2, (j1 + j2) >> 1, 'lantern[hanging=true]')
    // garden
    if (d - 2 - j2 >= 4) { if (rng.chance(0.25) && w >= 12) { F.box(2, Y - 2, j2 + 2, w - 3, Y - 1, d - 3, 'smooth_quartz'); F.box(3, Y - 1, j2 + 3, w - 4, Y - 1, d - 4, 'water') } else tree(...F.at(rng.int(2, w - 3), d - 3), anyTree()) }
    for (let k = 0; k < 4; k++) { const i = rng.int(1, w - 2), j = rng.int(1, j1 - 1); if (i !== mid) F.set(i, Y, j, pickL(FLOWERS)) }
  }
  function apartments (F, floors) {
    const { w, d } = F
    const wall = pickL(T.apt), trim = pickL(T.trim), glass = rng.chance(0.6) ? 'glass' : pickL(T.glass)
    const i1 = 1, i2 = w - 2, j1 = 2, j2 = d - 2, top = Y + floors * 4
    F.box(0, Y - 1, 0, w - 1, Y - 1, d - 1, T.walk)
    F.box(i1, Y, j1, i2, top, j2, wall); F.box(i1 + 1, Y, j1 + 1, i2 - 1, top - 1, j2 - 1, 'air')
    for (let k = 0; k < floors; k++) {
      const y = Y + 4 * k
      F.box(i1 + 1, y - 1, j1 + 1, i2 - 1, y - 1, j2 - 1, T.floor)
      if (k > 0 && rng.chance(0.7)) F.box(i1 + 2, y - 1, (j1 + j2) >> 1, i2 - 2, y - 1, (j1 + j2) >> 1, 'sea_lantern')
      F.box(i1 + 1, y + 1, j1, i2 - 1, y + 2, j1, glass); F.box(i1 + 1, y + 1, j2, i2 - 1, y + 2, j2, glass)
      F.box(i1, y + 1, j1 + 1, i1, y + 2, j2 - 1, glass); F.box(i2, y + 1, j1 + 1, i2, y + 2, j2 - 1, glass)
    }
    const step = rng.int(3, 4)
    for (let i = i1; i <= i2; i += step) { F.box(i, Y, j1, i, top, j1, trim); F.box(i, Y, j2, i, top, j2, trim) }
    for (let j = j1; j <= j2; j += step) { F.box(i1, Y, j, i1, top, j, trim); F.box(i2, Y, j, i2, top, j, trim) }
    // shop front: big windows, door, awning
    F.box(i1 + 1, Y, j1, i2 - 1, Y + 2, j1, 'glass'); const m = (i1 + i2) >> 1
    F.set(m, Y, j1, `${T.door}[facing={back},half=lower]`); F.set(m, Y + 1, j1, `${T.door}[facing={back},half=upper]`)
    F.box(i1, Y + 3, j1 - 1, i2, Y + 3, j1 - 1, pickL(COLORS) + '_wool')
    if (rng.chance(0.5)) for (let k = 1; k < floors; k++) for (let i = i1 + 2; i < i2 - 1; i += step * 2) { F.box(i, Y + 4 * k - 1, j1 - 1, i + 1, Y + 4 * k - 1, j1 - 1, T.slab); F.box(i, Y + 4 * k, j1 - 1, i + 1, Y + 4 * k, j1 - 1, 'iron_bars') }
    // roof
    F.box(i1, top + 1, j1, i2, top + 1, j2, trim); F.box(i1 + 1, top + 1, j1 + 1, i2 - 1, top + 1, j2 - 1, 'air')
    const roll = rng()
    if (roll < 0.3) { F.box(i1 + 1, top, j1 + 1, i2 - 1, top, j2 - 1, 'grass_block'); tree(...F.at(i1 + 3, j1 + 3), anyTree()); F.box(i1 + 5, top + 1, j1 + 2, i2 - 2, top + 1, j1 + 2, pickL(FLOWERS)) } else if (roll < 0.6) { for (let j = j1 + 2; j < j2 - 1; j += 2) F.box(i1 + 2, top + 1, j, i2 - 2, top + 1, j, 'daylight_detector') } else {
      F.box(i2 - 4, top + 1, j2 - 4, i2 - 2, top + 3, j2 - 2, 'spruce_fence'); F.box(i2 - 4, top + 4, j2 - 4, i2 - 2, top + 6, j2 - 2, 'spruce_planks'); F.set(i2 - 3, top + 7, j2 - 3, 'spruce_slab')
      F.set(i1 + 2, top + 1, j1 + 2, 'iron_block'); F.set(i1 + 4, top + 1, j1 + 2, 'iron_block')
    }
  }
  function tower (F) {
    const { w, d } = F
    const fw = Math.min(w - 6, rng.int(16, 34)), fd = Math.min(d - 6, rng.int(16, 34))
    const i1 = (w - fw) >> 1, i2 = i1 + fw - 1, j1 = (d - fd) >> 1, j2 = j1 + fd - 1
    const H = Math.min(towerCap, rng.int(Math.floor(towerCap * 0.35), towerCap))
    const glass = pickL(T.glass), frame = pickL(T.tframe), band = pickL(T.tframe)
    F.box(0, Y - 1, 0, w - 1, Y - 1, d - 1, T.walk)
    for (const [a, b] of [[1, 1], [w - 3, 1], [1, d - 3], [w - 3, d - 3]]) if (a + 1 < i1 || b + 1 < j1 || a > i2 || b > j2) { F.box(a, Y, b, a + 1, Y, b + 1, 'grass_block'); tree(...F.at(a, b), anyTree()) }
    const style = rng.int(0, 3)
    const section = (a1, a2, b1, b2, y1, y2) => {
      F.box(a1, y1, b1, a2, y2, b2, glass); F.box(a1 + 1, y1, b1 + 1, a2 - 1, y2 - 1, b2 - 1, 'air')
      for (let y = y1 + (y1 === Y ? 6 : 0); y <= y2; y += 4) { F.box(a1, y, b1, a2, y, b2, band); if (rng.chance(0.6)) F.box(a1 + 2, y, (b1 + b2) >> 1, a2 - 2, y, (b1 + b2) >> 1, 'sea_lantern') }
      const st = style === 1 ? 2 : 4
      for (let i = a1; i <= a2; i += st) { F.box(i, y1, b1, i, y2, b1, frame); F.box(i, y1, b2, i, y2, b2, frame) }
      for (let j = b1; j <= b2; j += st) { F.box(a1, y1, j, a1, y2, j, frame); F.box(a2, y1, j, a2, y2, j, frame) }
      for (const [a, b] of [[a1, b1], [a2, b1], [a1, b2], [a2, b2]]) F.box(a, y1, b, a, y2, b, frame)
    }
    let ti1 = i1, ti2 = i2, tj1 = j1, tj2 = j2, top = Y + H
    if (style === 2 && fw > 18 && fd > 18) { // setbacks
      const h1 = Y + Math.floor(H * 0.45), h2 = Y + Math.floor(H * 0.75)
      section(i1, i2, j1, j2, Y, h1); section(i1 + 3, i2 - 3, j1 + 3, j2 - 3, h1, h2); section(i1 + 6, i2 - 6, j1 + 6, j2 - 6, h2, top)
      ti1 += 6; ti2 -= 6; tj1 += 6; tj2 -= 6
    } else if (style === 3) { // round tower
      const r = Math.min(fw, fd) >> 1, ci2 = (i1 + i2) >> 1, cj2 = (j1 + j2) >> 1
      for (let dj = -r; dj <= r; dj++) { const h = Math.floor(r * Math.sqrt(1 - (dj / (r + 0.5)) ** 2)); F.box(ci2 - h, Y, cj2 + dj, ci2 + h, top, cj2 + dj, glass) }
      for (let dj = -r + 1; dj <= r - 1; dj++) { const h = Math.floor((r - 1) * Math.sqrt(1 - (dj / (r - 0.5)) ** 2)); F.box(ci2 - h, Y, cj2 + dj, ci2 + h, top - 1, cj2 + dj, 'air') }
      const q = Math.floor(r * 0.7)
      for (let y = Y + 6; y < top; y += 4) { F.box(ci2 - q, y, cj2 - q, ci2 + q, y, cj2 + q, band); F.box(ci2 - 1, y, cj2 - r + 1, ci2 + 1, y, cj2 + r - 1, band); F.box(ci2 - r + 1, y, cj2 - 1, ci2 + r - 1, y, cj2 + 1, band) }
      for (const [a, b] of [[0, -r], [0, r], [-r, 0], [r, 0]]) F.box(ci2 + a, Y, cj2 + b, ci2 + a, top, cj2 + b, frame)
      F.box(ci2 - q, top, cj2 - q, ci2 + q, top, cj2 + q, band)
      ti1 = ci2 - q; ti2 = ci2 + q; tj1 = cj2 - q; tj2 = cj2 + q
    } else section(i1, i2, j1, j2, Y, top)
    // lobby: tall glass front, doors, canopy
    const m = (i1 + i2) >> 1
    if (style !== 3) { F.box(i1 + 1, Y, j1, i2 - 1, Y + 5, j1, 'glass'); F.box(m - 3, Y + 5, j1 - 3, m + 3, Y + 5, j1 - 1, frame) }
    for (const o of [-1, 1]) { F.set(m + o, Y, j1, `iron_door[facing={back},half=lower,hinge=${o < 0 ? 'left' : 'right'}]`); F.set(m + o, Y + 1, j1, `iron_door[facing={back},half=upper,hinge=${o < 0 ? 'left' : 'right'}]`) }
    // crown
    const c = rng.int(0, 3), mi = (ti1 + ti2) >> 1, mj = (tj1 + tj2) >> 1
    if (c === 0 && top + 30 < TOP) { F.box(mi - 2, top + 1, mj - 2, mi + 2, top + 10, mj + 2, frame); F.box(mi - 1, top + 11, mj - 1, mi + 1, top + 20, mj + 1, glass); F.box(mi, top + 21, mj, mi, top + 29, mj, 'iron_bars'); F.set(mi, top + 30, mj, 'lightning_rod') } else if (c === 1) {
      F.box(ti1, top + 1, tj1, ti2, top + 1, tj2, 'gray_concrete'); F.box(mi - 2, top + 1, mj - 2, mi - 2, top + 1, mj + 2, 'yellow_concrete'); F.box(mi + 2, top + 1, mj - 2, mi + 2, top + 1, mj + 2, 'yellow_concrete'); F.box(mi - 1, top + 1, mj, mi + 1, top + 1, mj, 'yellow_concrete')
      for (const [a, b] of [[ti1, tj1], [ti2, tj1], [ti1, tj2], [ti2, tj2]]) F.set(a, top + 2, b, 'redstone_lamp[lit=true]')
    } else if (c === 2) { F.box(ti1, top + 1, tj1, ti2, top + 2, tj2, 'sea_lantern'); F.box(ti1 + 1, top + 1, tj1 + 1, ti2 - 1, top + 2, tj2 - 1, 'air') } else { F.box(ti1 + 1, top + 1, tj1 + 1, ti2 - 1, top + 3, tj2 - 1, frame); F.box(mi, top + 4, mj, mi, Math.min(TOP, top + 18), mj, 'lightning_rod') }
  }
  function park (r, big) {
    const { x1, z1, x2, z2 } = r, cx = (x1 + x2) >> 1, cz = (z1 + z2) >> 1
    box(x1, Y, z1, x2, Y + 14, z2, 'air'); box(x1, Y - 1, z1, x2, Y - 1, z2, 'grass_block')
    const path = big ? 'smooth_stone' : 'gravel'
    box(cx - 1, Y - 1, z1, cx + 1, Y - 1, z2, path); box(x1, Y - 1, cz - 1, x2, Y - 1, cz + 1, path)
    if (big) {
      const rx = ((x2 - x1) >> 2), rz = ((z2 - z1) >> 3)
      ellipseRows(cx + (rx >> 1), cz + rz * 2, rx, rz, (a, c, z) => { box(a, Y - 3, z, c, Y - 1, z, 'water') })
      for (let k = 0; k < 12; k++) set(rng.int(cx, cx + rx), Y, rng.int(cz + rz, cz + rz * 3), 'lily_pad')
      out.raw(cx + 4, cz + rz * 2, `summon oak_boat ${cx + 4} ${Y - 1} ${cz + rz * 2}`)
      // gazebo
      const gx = cx - (rx >> 1), gz = cz - rz * 2
      disc(gx, gz, 5, Y - 1, 'smooth_stone'); for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) box(gx + a, Y, gz + b, gx + a, Y + 3, gz + b, 'white_concrete')
      disc(gx, gz, 5, Y + 4, 'white_concrete'); disc(gx, gz, 3, Y + 5, 'white_concrete'); set(gx, Y + 6, gz, 'white_concrete'); set(gx, Y + 3, gz, 'lantern[hanging=true]')
    }
    fountain(cx, cz, big ? 6 : 4)
    const n = Math.floor((x2 - x1) * (z2 - z1) / (big ? 260 : 170))
    for (let k = 0; k < n; k++) {
      const x = rng.int(x1 + 3, x2 - 3), z = rng.int(z1 + 3, z2 - 3)
      if (Math.abs(x - cx) < 5 || Math.abs(z - cz) < 5) continue
      if (rng.chance(0.25)) box(x - 1, Y, z - 1, x + 1, Y, z + 1, pickL(FLOWERS)); else tree(x, z, anyTree(), rng.chance(0.3))
    }
    for (let s = x1 + 6; s < x2 - 4; s += 14) { lamp(s, cz - 3); box(s + 4, Y, cz + 3, s + 5, Y, cz + 3, 'oak_stairs[facing=south]') }
    for (let s = z1 + 6; s < z2 - 4; s += 14) { lamp(cx + 3, s); box(cx - 3, Y, s + 4, cx - 3, Y, s + 5, 'oak_stairs[facing=west]') }
    // playground
    if (!big && x2 - x1 > 30) { const px = x1 + 4, pz = z1 + 4; box(px, Y - 1, pz, px + 8, Y - 1, pz + 8, 'sand'); box(px + 1, Y, pz + 1, px + 1, Y + 3, pz + 1, 'red_concrete'); box(px + 1, Y + 4, pz + 1, px + 4, Y + 4, pz + 1, 'red_concrete'); box(px + 4, Y, pz + 1, px + 4, Y + 3, pz + 1, 'red_concrete'); box(px + 6, Y, pz + 5, px + 6, Y + 2, pz + 7, 'yellow_concrete'); box(px + 6, Y + 2, pz + 3, px + 6, Y + 2, pz + 4, 'smooth_quartz_slab') }
  }
  function courtyard (r) {
    if (r.x2 - r.x1 < 4 || r.z2 - r.z1 < 4) return
    box(r.x1, Y - 1, r.z1, r.x2, Y - 1, r.z2, 'grass_block')
    const cx = (r.x1 + r.x2) >> 1, cz = (r.z1 + r.z2) >> 1
    if (rng.chance(0.3) && r.x2 - r.x1 > 12 && r.z2 - r.z1 > 10) { box(cx - 5, Y - 2, cz - 3, cx + 5, Y - 1, cz + 3, 'smooth_quartz'); box(cx - 4, Y - 1, cz - 2, cx + 4, Y - 1, cz + 2, 'water') } else {
      for (let k = 0; k < Math.max(1, ((r.x2 - r.x1) * (r.z2 - r.z1)) / 120); k++) tree(rng.int(r.x1 + 2, r.x2 - 2), rng.int(r.z1 + 2, r.z2 - 2), anyTree())
    }
  }
  function warehouse (F) {
    const { w, d } = F, wall = pickL(['light_gray_concrete', 'iron_block', 'bricks', 'cyan_terracotta', 'white_concrete']), h = rng.int(8, 13)
    F.box(0, Y - 1, 0, w - 1, Y - 1, d - 1, 'gray_concrete')
    F.box(2, Y, 6, w - 3, Y + h, d - 3, wall); F.box(3, Y, 7, w - 4, Y + h - 1, d - 4, 'air')
    for (let j = 7; j < d - 3; j += 4) { F.box(2, Y + h + 1, j, w - 3, Y + h + 1, j, 'gray_concrete'); F.box(2, Y + h + 1, j + 1, w - 3, Y + h + 1, j + 1, `smooth_stone_slab`); F.box(2, Y + h, j + 2, w - 3, Y + h, j + 2, 'glass') }
    for (let i = 4; i < w - 6; i += 7) F.box(i, Y, 6, i + 3, Y + 4, 6, 'iron_block')
    for (let i = 4; i < w - 6; i += 9) { car(...F.at(i, 2), F.names.front === 'north' || F.names.front === 'south') }
    if (rng.chance(0.6)) { F.box(w - 7, Y, d - 8, w - 5, Y + h + 18, d - 6, 'bricks'); F.box(w - 6, Y + h + 19, d - 7, w - 6, Y + h + 19, d - 7, 'campfire[lit=true,signal_fire=true]') }
    if (rng.chance(0.5)) { const [tx, tz] = F.at(5, d - 7); ellipseRows(tx, tz, 3, 3, (a, c, z) => box(a, Y, z, c, Y + 10, z, 'white_concrete')); disc(tx, tz, 2, Y + 11, 'iron_block') }
  }
  function containers (F) {
    const { w, d } = F
    F.box(0, Y - 1, 0, w - 1, Y - 1, d - 1, 'gray_concrete')
    for (let i = 2; i < w - 8; i += 9) for (let j = 2; j < d - 4; j += 4) { const hh = rng.int(1, 3); for (let k = 0; k < hh; k++) F.box(i, Y + k * 3, j, i + 7, Y + k * 3 + 2, j + 2, pickL(['red', 'blue', 'orange', 'green', 'yellow', 'cyan', 'gray']) + '_concrete') }
    F.box(1, Y, 1, 1, Y + 20, 1, 'yellow_concrete'); F.box(1, Y + 20, 1, Math.min(w - 2, 14), Y + 20, 1, 'yellow_concrete')
  }
  function church (F) {
    const { w, d } = F, wall = pickL(['stone_bricks', 'white_concrete', 'sandstone', 'deepslate_bricks'])
    F.box(0, Y - 1, 0, w - 1, Y - 1, d - 1, T.walk)
    const i1 = (w >> 1) - 6, i2 = i1 + 12, j1 = 10, j2 = d - 4
    F.box(i1, Y, j1, i2, Y + 12, j2, wall); F.box(i1 + 1, Y, j1 + 1, i2 - 1, Y + 11, j2 - 1, 'air')
    for (let j = j1 + 3; j < j2 - 1; j += 4) { F.box(i1, Y + 3, j, i1, Y + 9, j, pickL(['blue', 'red', 'yellow', 'purple']) + '_stained_glass'); F.box(i2, Y + 3, j, i2, Y + 9, j, pickL(['blue', 'red', 'yellow', 'purple']) + '_stained_glass') }
    roofGableJ(F, i1, i2, j1, j2, Y + 13, 'deepslate_tile_stairs', 'deepslate_tiles')
    const m = (i1 + i2) >> 1
    F.box(m - 3, Y, j1 - 6, m + 3, Y + 28, j1, wall); F.box(m - 2, Y, j1 - 6, m + 2, Y + 4, j1 - 6, 'air'); F.box(m - 2, Y, j1 - 5, m + 2, Y + 4, j1, 'air')
    for (let k = 0; k < 4; k++) F.box(m - 3 + k, Y + 29 + k * 3, j1 - 6 + k, m + 3 - k, Y + 31 + k * 3, j1 - k, 'deepslate_tiles')
    F.set(m, Y + 41, j1 - 3, 'gold_block'); F.set(m, Y + 24, j1 - 3, 'bell[attachment=ceiling]')
    F.box(m - 1, Y + 20, j1 - 7, m + 1, Y + 22, j1 - 7, 'white_stained_glass')
    for (let j = j1 + 3; j < j2 - 4; j += 2) { F.box(i1 + 2, Y, j, m - 2, Y, j, 'oak_stairs[facing={front}]'); F.box(m + 2, Y, j, i2 - 2, Y, j, 'oak_stairs[facing={front}]') }
    F.box(m - 1, Y, j1 + 1, m + 1, Y, j2 - 2, 'red_carpet'); F.box(m - 2, Y, j2 - 2, m + 2, Y + 1, j2 - 2, 'gold_block')
    for (let j = j1 + 4; j < j2; j += 6) F.set(m, Y + 10, j, 'lantern[hanging=true]')
  }
  function roofGableJ (F, i1, i2, j1, j2, yb, stairs, full) { // ridge along j (front to back)
    for (let k = 0; ; k++) {
      const il = i1 - 1 + k, ir = i2 + 1 - k, y = yb + k
      if (il > ir) break
      if (il === ir) { F.box(il, y, j1 - 1, il, y, j2 + 1, full); break }
      F.box(il, y, j1 - 1, il, y, j2 + 1, `${stairs}[facing={right}]`); F.box(ir, y, j1 - 1, ir, y, j2 + 1, `${stairs}[facing={left}]`)
      if (il + 1 <= ir - 1) { F.box(il + 1, y, j1, ir - 1, y, j1, full); F.box(il + 1, y, j2, ir - 1, y, j2, full) }
    }
  }
  function sportsField (r) {
    const { x1, z1, x2, z2 } = r
    box(x1, Y - 1, z1, x2, Y - 1, z2, 'red_terracotta'); box(x1 + 4, Y - 1, z1 + 4, x2 - 4, Y - 1, z2 - 4, 'grass_block')
    box(x1 + 5, Y - 1, z1 + 5, x2 - 5, Y - 1, z1 + 5, 'white_concrete'); box(x1 + 5, Y - 1, z2 - 5, x2 - 5, Y - 1, z2 - 5, 'white_concrete')
    box(x1 + 5, Y - 1, z1 + 5, x1 + 5, Y - 1, z2 - 5, 'white_concrete'); box(x2 - 5, Y - 1, z1 + 5, x2 - 5, Y - 1, z2 - 5, 'white_concrete')
    const cx = (x1 + x2) >> 1, cz = (z1 + z2) >> 1
    box(cx, Y - 1, z1 + 5, cx, Y - 1, z2 - 5, 'white_concrete'); ellipseRows(cx, cz, 5, 5, (a, c, z) => { set(a, Y - 1, z, 'white_concrete'); set(c, Y - 1, z, 'white_concrete') })
    for (const x of [x1 + 5, x2 - 5]) { box(x, Y, cz - 3, x, Y + 2, cz + 3, 'white_concrete'); box(x, Y, cz - 2, x, Y + 1, cz + 2, 'air') }
    for (let k = 0; k < 3; k++) box(x1 + 6, Y + k, z1 + 1 + k, x2 - 6, Y + k, z1 + 1 + k, `${pickL(['red', 'blue', 'green', 'yellow'])}_concrete`)
    for (const [a, b] of [[x1 + 1, z1 + 1], [x2 - 1, z2 - 1]]) { box(a, Y, b, a, Y + 12, b, 'iron_bars'); set(a, Y + 13, b, 'sea_lantern') }
  }
  function market (r) {
    const { x1, z1, x2, z2 } = r
    box(x1, Y - 1, z1, x2, Y - 1, z2, T.walk)
    for (let x = x1 + 2; x < x2 - 4; x += 7) for (let z = z1 + 2; z < z2 - 4; z += 7) {
      const c = pickL(COLORS) + '_wool'
      for (const [a, b] of [[0, 0], [4, 0], [0, 4], [4, 4]]) box(x + a, Y, z + b, x + a, Y + 2, z + b, 'oak_fence')
      box(x, Y + 3, z, x + 4, Y + 3, z + 4, c); box(x + 1, Y, z + 1, x + 3, Y, z + 1, 'barrel[facing=up]'); set(x + 2, Y + 1, z + 1, pickL(['melon', 'pumpkin', 'hay_block', 'potted_cactus']))
    }
    fountain((x1 + x2) >> 1, (z1 + z2) >> 1, 3)
  }
  function parking (r) {
    const { x1, z1, x2, z2 } = r
    box(x1, Y - 1, z1, x2, Y - 1, z2, 'gray_concrete')
    for (let x = x1 + 2; x < x2 - 2; x += 4) { box(x, Y - 1, z1 + 1, x, Y - 1, z1 + 6, 'white_concrete'); box(x, Y - 1, z2 - 6, x, Y - 1, z2 - 1, 'white_concrete'); if (rng.chance(0.7)) car(x + 1, z1 + 2, true); if (rng.chance(0.7)) car(x + 1, z2 - 5, true) }
    for (let x = x1 + 3; x < x2; x += 12) lamp(x, (z1 + z2) >> 1)
  }

  // the lots inside each block
  function strips (r, depth, minW, maxW) {
    const res = []
    const W = r.x2 - r.x1 + 1, D = r.z2 - r.z1 + 1
    if (D < 2 * depth + 4) depth = Math.floor(D / 2)
    const split = (a1, a2, cb) => { let a = a1; while (a <= a2) { let s = rng.int(minW, maxW); if (a2 - (a + s - 1) < minW) s = a2 - a + 1; cb(a, a + s - 1); a += s } }
    split(r.x1, r.x2, (a, b) => res.push({ x1: a, x2: b, z1: r.z1, z2: r.z1 + depth - 1, front: 'north' }))
    split(r.x1, r.x2, (a, b) => res.push({ x1: a, x2: b, z1: r.z2 - depth + 1, z2: r.z2, front: 'south' }))
    const inner = { x1: r.x1, x2: r.x2, z1: r.z1 + depth, z2: r.z2 - depth }
    if (inner.z2 - inner.z1 >= minW && W >= 2 * depth + 4) {
      split(inner.z1, inner.z2, (a, b) => res.push({ x1: r.x1, x2: r.x1 + depth - 1, z1: a, z2: b, front: 'west' }))
      split(inner.z1, inner.z2, (a, b) => res.push({ x1: r.x2 - depth + 1, x2: r.x2, z1: a, z2: b, front: 'east' }))
      return { lots: res, court: { x1: r.x1 + depth, x2: r.x2 - depth, z1: inner.z1, z2: inner.z2 } }
    }
    return { lots: res, court: null }
  }
  const F = (l) => makeFrame(g, l.x1, l.z1, l.x2, l.z2, l.front)
  for (const b of blocks) {
    const r = b.r
    if (b.kind === 'park') { park(r, false); continue }
    if (b.kind === 'civic') { const k = rng.int(0, 3); if (k === 0) sportsField(r); else if (k === 1) market(r); else if (k === 2) church(makeFrame(g, r.x1, r.z1, r.x2, r.z2, rng.pick(['north', 'south']))); else parking(r); continue }
    if (b.kind === 'downtown') {
      const W = r.x2 - r.x1 + 1, D = r.z2 - r.z1 + 1
      const sx = W >= 48 && rng.chance(0.6), sz = D >= 48 && rng.chance(0.6)
      const xm = (r.x1 + r.x2) >> 1, zm = (r.z1 + r.z2) >> 1
      const parts = []
      for (const [a1, a2] of sx ? [[r.x1, xm], [xm + 1, r.x2]] : [[r.x1, r.x2]]) for (const [c1, c2, fr] of sz ? [[r.z1, zm, 'north'], [zm + 1, r.z2, 'south']] : [[r.z1, r.z2, rng.pick(['north', 'south'])]]) parts.push({ x1: a1, x2: a2, z1: c1, z2: c2, front: fr })
      for (const p of parts) tower(F(p))
      continue
    }
    if (b.kind === 'industrial') {
      const { lots: ls, court } = strips(r, Math.min(30, (r.z2 - r.z1 + 1) >> 1), 22, 34)
      for (const l of ls) (rng.chance(0.65) ? warehouse : containers)(F(l))
      if (court) parking(court)
      continue
    }
    if (b.kind === 'commercial') {
      const { lots: ls, court } = strips(r, rng.int(15, 19), 14, 24)
      for (const l of ls) apartments(F(l), rng.int(3, Math.max(3, Math.min(12, Math.floor((towerCap) / 6)))))
      if (court) courtyard(court)
      continue
    }
    const { lots: ls, court } = strips(r, rng.int(16, 20), 13, 17)
    for (const l of ls) { const f = F(l); if (f.w >= 11 && f.d >= 14) house(f); else courtyard(l) }
    if (court) courtyard(court)
  }

  // ---------- 5. central park and landmark ----------
  for (const a of bigAreas) {
    if (a.kind === 'bigpark') { park(a.r, true); continue }
    const r = a.r, cx = (r.x1 + r.x2) >> 1, cz = (r.z1 + r.z2) >> 1
    box(r.x1, Y, r.z1, r.x2, Y + 14, r.z2, 'air')
    box(r.x1, Y - 1, r.z1, r.x2, Y - 1, r.z2, T.walk)
    for (const rr of [Math.min(r.x2 - r.x1, r.z2 - r.z1) >> 1]) { disc(cx, cz, rr - 2, Y - 1, 'polished_andesite'); disc(cx, cz, rr - 4, Y - 1, T.walk) }
    for (const [a1, b1] of [[r.x1 + 6, r.z1 + 6], [r.x2 - 6, r.z1 + 6], [r.x1 + 6, r.z2 - 6], [r.x2 - 6, r.z2 - 6]]) { box(a1 - 1, Y - 1, b1 - 1, a1 + 1, Y - 1, b1 + 1, 'grass_block'); tree(a1, b1, anyTree(), true) }
    buildLandmark(landmark, r, cx, cz)
  }
  function buildLandmark (kind, r, cx, cz) {
    const R = Math.min(r.x2 - r.x1, r.z2 - r.z1) >> 1
    const gold = 'gold_block'
    if (kind === 'stadium') {
      const rx = R - 6, rz = Math.floor((R - 6) * 0.75), tiers = 14
      ellipseRows(cx, cz, rx, rz, (a, c, z) => box(a, Y - 1, z, c, Y - 1, z, 'red_terracotta'))
      for (let t = 0; t < tiers; t++) {
        const ix = rx - tiers + t, iz = rz - tiers + t
        const seat = t % 2 ? 'white_concrete' : pickL(['red_concrete', 'blue_concrete', 'green_concrete', 'yellow_concrete'])
        for (let dz = -rz; dz <= rz; dz++) {
          const ho = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dz / (rz + 0.5)) ** 2)))
          const hi = Math.abs(dz) <= iz ? Math.floor(ix * Math.sqrt(Math.max(0, 1 - (dz / (iz + 0.5)) ** 2))) : -1
          if (hi < 0) box(cx - ho, Y + t, cz + dz, cx + ho, Y + t, cz + dz, seat); else { box(cx - ho, Y + t, cz + dz, cx - hi - 1, Y + t, cz + dz, seat); box(cx + hi + 1, Y + t, cz + dz, cx + ho, Y + t, cz + dz, seat) }
        }
      }
      const fx = rx - tiers - 8, fz = rz - tiers - 6
      sportsField({ x1: cx - fx, x2: cx + fx, z1: cz - fz, z2: cz + fz })
      box(cx - 3, Y, cz - rz - 1, cx + 3, Y + 4, cz + rz + 1, 'air'); box(cx - rx - 1, Y, cz - 3, cx + rx + 1, Y + 4, cz + 3, 'air')
      for (const [a, b] of [[-rx + 4, -rz + 4], [rx - 4, -rz + 4], [-rx + 4, rz - 4], [rx - 4, rz - 4]]) { box(cx + a, Y, cz + b, cx + a, Y + 35, cz + b, 'iron_block'); box(cx + a - 2, Y + 36, cz + b, cx + a + 2, Y + 38, cz + b, 'sea_lantern') }
    } else if (kind === 'skytower') {
      const H = Math.min(TOP - Y - 2, 230), pod = Y + Math.floor(H * 0.72)
      box(cx - 3, Y, cz - 3, cx + 3, pod + 12, cz + 3, 'white_concrete'); box(cx - 2, Y, cz - 2, cx + 2, pod + 12, cz + 2, 'glass'); box(cx - 1, Y, cz - 1, cx + 1, pod + 12, cz + 1, 'air')
      for (let k = 0; k < 12; k++) { const o = 14 - k; const y1 = Y + k * 6; for (const [a, b] of [[-o, -o], [o, -o], [-o, o], [o, o]]) box(cx + a - 1, y1, cz + b - 1, cx + a + 1, y1 + 5, cz + b + 1, 'iron_block') }
      disc(cx, cz, 14, pod, 'white_concrete'); disc(cx, cz, 14, pod + 1, 'light_blue_stained_glass'); disc(cx, cz, 13, pod + 1, 'air')
      disc(cx, cz, 14, pod + 2, 'light_blue_stained_glass'); disc(cx, cz, 13, pod + 2, 'air'); disc(cx, cz, 14, pod + 3, 'light_blue_stained_glass'); disc(cx, cz, 13, pod + 3, 'air')
      disc(cx, cz, 15, pod + 4, 'white_concrete'); disc(cx, cz, 12, pod + 5, 'white_concrete'); disc(cx, cz, 8, pod + 6, 'sea_lantern')
      disc(cx, cz, 8, pod + 10, 'white_concrete'); disc(cx, cz, 8, pod + 11, 'light_blue_stained_glass'); disc(cx, cz, 9, pod + 12, 'white_concrete')
      box(cx, pod + 13, cz, cx, Y + H - 1, cz, 'iron_bars'); set(cx, Y + H, cz, 'redstone_lamp[lit=true]')
      for (const [a, b] of [[R - 15, 0], [-R + 15, 0]]) fountain(cx + a, cz + b, 6)
    } else if (kind === 'palace') {
      const hw = R - 10, hd = 18, y2 = Y + 22
      box(cx - hw, Y, cz - hd, cx + hw, y2, cz + hd, 'smooth_quartz'); box(cx - hw + 1, Y, cz - hd + 1, cx + hw - 1, y2 - 1, cz + hd - 1, 'air')
      for (const y of [Y + 7, Y + 14]) box(cx - hw + 1, y, cz - hd + 1, cx + hw - 1, y, cz + hd - 1, 'polished_diorite')
      for (const y of [Y + 2, Y + 9, Y + 16]) { box(cx - hw + 1, y, cz - hd, cx + hw - 1, y + 3, cz - hd, 'light_blue_stained_glass'); box(cx - hw + 1, y, cz + hd, cx + hw - 1, y + 3, cz + hd, 'light_blue_stained_glass') }
      for (let x = cx - hw; x <= cx + hw; x += 4) { box(x, Y, cz - hd - 3, x, y2, cz - hd - 3, 'quartz_pillar'); box(x, Y, cz + hd + 3, x, y2, cz + hd + 3, 'quartz_pillar') }
      box(cx - hw, y2 + 1, cz - hd - 3, cx + hw, y2 + 1, cz + hd + 3, 'smooth_quartz_slab'); box(cx - hw, y2, cz - hd - 3, cx + hw, y2, cz - hd - 1, 'smooth_quartz'); box(cx - hw, y2, cz + hd + 1, cx + hw, y2, cz + hd + 3, 'smooth_quartz')
      box(cx - hw + 1, Y, cz - hd + 1, cx + hw - 1, Y, cz + hd - 1, 'red_carpet')
      const dr = 16
      for (let k = 0; k <= dr; k++) disc(cx, cz, Math.floor(Math.sqrt(dr * dr - k * k)), y2 + 2 + k, k % 5 === 4 ? gold : 'smooth_quartz')
      box(cx, y2 + dr + 3, cz, cx, y2 + dr + 7, cz, gold)
      for (const s of [-1, 1]) { const x = cx + s * (hw - 6); for (let k = 0; k <= 6; k++) disc(x, cz, Math.floor(Math.sqrt(36 - k * k)), y2 + 2 + k, k === 6 ? gold : 'light_blue_concrete') }
      for (const s of [-1, 1]) { box(cx - hw + 4, Y - 1, cz + s * (hd + 8), cx + hw - 4, Y - 1, cz + s * (hd + 8), 'water'); for (let x = cx - hw + 4; x <= cx + hw - 4; x += 8) box(x, Y, cz + s * (hd + 6), x + 2, Y + 1, cz + s * (hd + 6), leaves('oak')) }
      for (const [a, b] of [[0, -hd - 3], [0, hd + 3]]) box(cx + a - 2, Y, cz + b, cx + a + 2, Y + 4, cz + b, 'air')
    } else if (kind === 'cathedral') {
      const f = makeFrame(g, cx - 20, cz - R + 6, cx + 20, cz + R - 6, gateSide)
      const wall = pickL(['stone_bricks', 'deepslate_bricks', 'polished_blackstone_bricks', 'smooth_sandstone']), i1 = 6, i2 = f.w - 7, j1 = 18, j2 = f.d - 6, m = (i1 + i2) >> 1
      f.box(i1, Y, j1, i2, Y + 26, j2, wall); f.box(i1 + 1, Y, j1 + 1, i2 - 1, Y + 25, j2 - 1, 'air')
      for (let j = j1 + 4; j < j2 - 2; j += 6) { for (const i of [i1, i2]) f.box(i, Y + 4, j - 1, i, Y + 20, j + 1, pickL(['blue', 'red', 'purple', 'yellow', 'cyan']) + '_stained_glass'); f.box(i1 - 3, Y, j + 2, i1 - 1, Y + 16, j + 2, wall); f.box(i2 + 1, Y, j + 2, i2 + 3, Y + 16, j + 2, wall); f.box(i1 - 3, Y + 17, j + 2, i1 - 3, Y + 17, j + 2, `${'stone_brick_stairs'}[facing={right}]`) }
      roofGableJ(f, i1, i2, j1, j2, Y + 27, 'deepslate_tile_stairs', 'deepslate_tiles')
      for (const ti of [i1 - 2, i2 - 8]) { f.box(ti, Y, j1 - 8, ti + 10, Y + 60, j1 + 2, wall); f.box(ti + 2, Y + 40, j1 - 8, ti + 8, Y + 50, j1 - 8, 'air'); for (let k = 0; k < 5; k++) f.box(ti + k, Y + 61 + k * 5, j1 - 8 + k, ti + 10 - k, Y + 65 + k * 5, j1 + 2 - k, 'deepslate_tiles'); f.box(ti + 5, Y + 86, j1 - 3, ti + 5, Y + 92, j1 - 3, gold) }
      for (let dy = -7; dy <= 7; dy++) { const h = Math.floor(Math.sqrt(49 - dy * dy)); f.box(m - h, Y + 18 + dy, j1, m + h, Y + 18 + dy, j1, dy % 2 ? 'red_stained_glass' : 'blue_stained_glass') }
      f.set(m, Y + 18, j1, 'yellow_stained_glass')
      f.box(m - 3, Y, j1, m + 3, Y + 8, j1, 'air'); f.box(m - 3, Y, j1 - 8, m + 3, Y + 8, j1 - 1, 'air')
      for (let j = j1 + 4; j < j2 - 10; j += 2) { f.box(i1 + 2, Y, j, m - 3, Y, j, 'dark_oak_stairs[facing={front}]'); f.box(m + 3, Y, j, i2 - 2, Y, j, 'dark_oak_stairs[facing={front}]') }
      f.box(m - 1, Y, j1 + 1, m + 1, Y, j2 - 1, 'red_carpet'); f.box(m - 3, Y, j2 - 6, m + 3, Y + 2, j2 - 5, gold)
      for (let j = j1 + 4; j < j2; j += 8) { f.box(m - 5, Y, j, m - 5, Y + 20, j, 'quartz_pillar'); f.box(m + 5, Y, j, m + 5, Y + 20, j, 'quartz_pillar'); f.set(m, Y + 22, j, 'lantern[hanging=true]') }
    } else if (kind === 'pyramid') {
      const B = R - 8
      for (let k = 0; k < B; k++) box(cx - B + k, Y + k, cz - B + k, cx + B - k, Y + k, cz + B - k, k % 6 === 5 ? 'cut_sandstone' : 'sandstone')
      box(cx - 2, Y + B - 3, cz - 2, cx + 2, Y + B, cz + 2, gold)
      box(cx - 3, Y, cz - B, cx + 3, Y + 6, cz - B + 20, 'air'); box(cx - 3, Y + 7, cz - B, cx + 3, Y + 7, cz - B + 2, 'chiseled_sandstone')
      for (const [a, b] of [[-B - 4, -B - 4], [B + 4, -B - 4], [-B - 4, B + 4], [B + 4, B + 4]]) { box(cx + a - 1, Y, cz + b - 1, cx + a + 1, Y + 24, cz + b + 1, 'smooth_sandstone'); set(cx + a, Y + 25, cz + b, gold) }
    } else if (kind === 'pagoda') {
      ellipseRows(cx + 25, cz + 20, 14, 10, (a, c, z) => box(a, Y - 2, z, c, Y - 1, z, 'water'))
      box(cx + 11, Y - 1, cz + 20, cx + 39, Y - 1, cz + 20, 'red_concrete'); box(cx + 11, Y, cz + 19, cx + 39, Y, cz + 19, 'red_nether_brick_wall'); box(cx + 11, Y, cz + 21, cx + 39, Y, cz + 21, 'red_nether_brick_wall')
      let y = Y, half = 11
      for (let t = 0; t < 9 && y + 10 < TOP; t++) {
        box(cx - half + 2, y, cz - half + 2, cx + half - 2, y + 5, cz + half - 2, 'white_concrete')
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(cx + a * (half - 2), y, cz + b * (half - 2), cx + a * (half - 2), y + 5, cz + b * (half - 2), 'red_concrete')
        box(cx - half + 2, y + 2, cz - half + 2, cx + half - 2, y + 3, cz - half + 2, 'glass_pane'); box(cx - half + 2, y + 2, cz + half - 2, cx + half - 2, y + 3, cz + half - 2, 'glass_pane')
        box(cx - half, y + 6, cz - half, cx + half, y + 6, cz + half, 'deepslate_tiles'); box(cx - half + 1, y + 7, cz - half + 1, cx + half - 1, y + 7, cz + half - 1, 'deepslate_tiles')
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { set(cx + a * half, y + 7, cz + b * half, 'deepslate_tile_slab'); set(cx + a * (half - 1), y + 5, cz + b * (half - 1), 'lantern[hanging=true]') }
        y += 8; half = Math.max(5, half - 1)
      }
      box(cx, y, cz, cx, y + 6, cz, gold)
      const gz = cz - R + 8
      box(cx - 7, Y, gz, cx - 6, Y + 10, gz + 1, 'red_concrete'); box(cx + 6, Y, gz, cx + 7, Y + 10, gz + 1, 'red_concrete'); box(cx - 9, Y + 11, gz, cx + 9, Y + 11, gz + 1, 'black_concrete'); box(cx - 8, Y + 8, gz, cx + 8, Y + 8, gz + 1, 'red_concrete')
      for (let k = 0; k < 14; k++) tree(cx + rng.int(-R + 6, R - 6), cz + rng.int(-R + 6, -14), 'cherry')
    } else { // funpark
      const wx = cx - 20, R2 = Math.min(28, TOP - Y - 40), hub = Y + R2 + 6
      for (let a = 0; a < 360; a += 3) { const y = Math.round(hub + R2 * Math.sin(a * Math.PI / 180)), x = Math.round(wx + R2 * Math.cos(a * Math.PI / 180)); box(x, y, cz - 1, x, y, cz + 1, 'iron_block') }
      for (let a = 0; a < 360; a += 30) { const ca = Math.cos(a * Math.PI / 180), sa = Math.sin(a * Math.PI / 180); for (let k = 2; k < R2; k += 2) set(Math.round(wx + k * ca), Math.round(hub + k * sa), cz, 'iron_bars'); const x = Math.round(wx + (R2 + 2) * ca), y = Math.round(hub + (R2 + 2) * sa); box(x - 1, y - 2, cz - 2, x + 1, y, cz + 2, pickL(COLORS) + '_concrete'); box(x - 1, y - 1, cz - 1, x + 1, y - 1, cz + 1, 'glass') }
      for (const s of [-3, 3]) for (let y = Y; y <= hub; y += 2) { const o = Math.round((hub - y) * 0.35); set(wx - o, y, cz + s, 'iron_block'); set(wx + o, y, cz + s, 'iron_block'); set(wx - o, y + 1, cz + s, 'iron_block'); set(wx + o, y + 1, cz + s, 'iron_block') }
      box(wx, hub, cz - 3, wx, hub, cz + 3, gold)
      const kx = cx + 25, kz = cz + 20
      disc(kx, kz, 9, Y, 'polished_diorite'); disc(kx, kz, 10, Y + 7, pickL(COLORS) + '_concrete'); disc(kx, kz, 6, Y + 8, 'white_concrete'); set(kx, Y + 9, kz, gold)
      for (let a = 0; a < 360; a += 45) { const x = Math.round(kx + 7 * Math.cos(a * Math.PI / 180)), z = Math.round(kz + 7 * Math.sin(a * Math.PI / 180)); box(x, Y + 1, z, x, Y + 6, z, 'gold_block') }
      const dx2 = cx + 25, dz2 = cz - 25, dh = Math.min(120, TOP - Y - 5)
      box(dx2 - 1, Y, dz2 - 1, dx2 + 1, Y + dh, dz2 + 1, 'red_concrete'); for (let y = Y + 4; y < Y + dh; y += 4) box(dx2 - 1, y, dz2 - 1, dx2 + 1, y, dz2 + 1, 'white_concrete'); box(dx2 - 3, Y + dh - 10, dz2 - 3, dx2 + 3, Y + dh - 9, dz2 + 3, 'yellow_concrete'); set(dx2, Y + dh + 1, dz2, 'sea_lantern')
      for (let k = 0; k < 8; k++) { const x = cx + rng.int(-R + 6, R - 10), z = cz + rng.int(R - 20, R - 8); for (const [a, b] of [[0, 0], [3, 0], [0, 3], [3, 3]]) box(x + a, Y, z + b, x + a, Y + 2, z + b, 'oak_fence'); box(x, Y + 3, z, x + 3, Y + 3, z + 3, pickL(COLORS) + '_wool') }
    }
  }

  // ---------- 6. city edge: wall / hedge / glass ----------
  const gates = [[CX, 'z'], [CZ, 'x']]
  function edgeWall (block, h, top) {
    const sides = [[x1c, z1c, x2c, z1c + M - 3], [x1c, z2c - M + 3, x2c, z2c], [x1c, z1c, x1c + M - 3, z2c], [x2c - M + 3, z1c, x2c, z2c]]
    for (const [a, b, c, d] of sides) { box(a, Y - 1, b, c, Y + h, d, block); if (top) box(a, Y + h + 1, b, c, Y + h + 1, d, top) }
    // gates in the middle of each side (where the central avenues meet the wall)
    box(CX - 9, Y, z1c, CX + 9, Y + h + 1, z1c + M, 'air'); box(CX - 9, Y, z2c - M, CX + 9, Y + h + 1, z2c, 'air')
    box(x1c, Y, CZ - 9, x1c + M, Y + h + 1, CZ + 9, 'air'); box(x2c - M, Y, CZ - 9, x2c, Y + h + 1, CZ + 9, 'air')
    box(CX - 9, Y - 1, z1c, CX + 9, Y - 1, z1c + M, T.road); box(CX - 9, Y - 1, z2c - M, CX + 9, Y - 1, z2c, T.road); box(x1c, Y - 1, CZ - 9, x1c + M, Y - 1, CZ + 9, T.road); box(x2c - M, Y - 1, CZ - 9, x2c, Y - 1, CZ + 9, T.road)
  }
  if (T.wall === 'castle') {
    edgeWall(T.wallBlock, 12, T.wallTop)
    for (let s = x1c; s <= x2c; s += 125) for (const z of [z1c, z2c - 8]) { if (Math.abs(s - CX) < 20) continue; box(s, Y, z, s + 8, Y + 18, z + 8, T.wallBlock); box(s, Y + 19, z, s + 8, Y + 19, z + 8, T.wallTop); box(s + 1, Y + 19, z + 1, s + 7, Y + 19, z + 7, 'air'); set(s + 4, Y + 19, z + 4, 'lantern') }
    for (let s = z1c; s <= z2c; s += 125) for (const x of [x1c, x2c - 8]) { if (Math.abs(s - CZ) < 20) continue; box(x, Y, s, x + 8, Y + 18, s + 8, T.wallBlock); box(x, Y + 19, s, x + 8, Y + 19, s + 8, T.wallTop); box(x + 1, Y + 19, s + 1, x + 7, Y + 19, s + 7, 'air'); set(x + 4, Y + 19, s + 4, 'lantern') }
    for (const [gx, gz] of [[CX, z1c], [CX, z2c], [x1c, CZ], [x2c, CZ]]) { const alongX = gz === z1c || gz === z2c; if (alongX) { box(gx - 13, Y + 14, gz - 0, gx + 13, Y + 20, gz, T.wallBlock); box(gx - 13, Y + 21, gz, gx + 13, Y + 21, gz, T.wallTop) } else { box(gx, Y + 14, gz - 13, gx, Y + 20, gz + 13, T.wallBlock); box(gx, Y + 21, gz - 13, gx, Y + 21, gz + 13, T.wallTop) } }
  } else if (T.wall === 'glass') {
    edgeWall('light_blue_stained_glass', 5, 'smooth_quartz_slab')
  } else {
    edgeWall(leaves('oak'), 3, null)
  }
  void gates

  // where the owner lands at the end: inside the gate on their side, looking at the center
  const gatePos = gateSide === 'north' ? [CX, z1c + M + 2] : gateSide === 'south' ? [CX, z2c - M - 2] : gateSide === 'west' ? [x1c + M + 2, CZ] : [x2c - M - 2, CZ]
  return { name: cityName(num), theme: T.name, landmark, out, center: [CX, CZ], gate: gatePos, canals: canals.length, blocks: blocks.length }
}

// ---------- the world folder (to write the data pack into) ----------
function findWorld (override) {
  if (override && fs.existsSync(path.join(override, 'level.dat'))) return override
  const saves = path.join(process.env.APPDATA || '', '.minecraft', 'saves')
  let best = null, bestT = 0
  for (const name of fs.existsSync(saves) ? fs.readdirSync(saves) : []) {
    const dir = path.join(saves, name), lock = path.join(dir, 'session.lock')
    if (!fs.existsSync(lock)) continue
    try { fs.readFileSync(lock) } catch (e) { return dir } // locked = the world that is open right now
    const t = fs.statSync(path.join(dir, 'level.dat')).mtimeMs
    if (t > bestT) { bestT = t; best = dir }
  }
  return best
}

function writePack (worldDir, num, out) {
  const base = path.join(worldDir, 'datapacks', 'claudecity')
  fs.rmSync(path.join(base, 'data'), { recursive: true, force: true })
  fs.mkdirSync(base, { recursive: true })
  fs.writeFileSync(path.join(base, 'pack.mcmeta'), JSON.stringify({ pack: { description: 'ClaudeBot cities', pack_format: 101, min_format: [101, 0], max_format: [101, 1] } }, null, 1))
  const fdir = path.join(base, 'data', 'claudecity', 'function', 'c' + num)
  fs.mkdirSync(fdir, { recursive: true })
  fs.writeFileSync(path.join(fdir, 'ping.mcfunction'), 'gamerule send_command_feedback true\n')
  const tiles = []
  for (const t of out.tiles.values()) {
    const parts = []
    let cur = [], w = 0
    for (let k = 0; k < t.cmds.length; k++) {
      if (cur.length && (w + t.weights[k] > WMAX || cur.length >= CMAX)) { parts.push(cur); cur = []; w = 0 }
      cur.push(t.cmds[k]); w += t.weights[k]
    }
    if (cur.length) parts.push(cur)
    const ti = tiles.length
    fs.mkdirSync(path.join(fdir, 't' + ti), { recursive: true })
    parts.forEach((p, k) => fs.writeFileSync(path.join(fdir, 't' + ti, 'p' + k + '.mcfunction'), p.join('\n') + '\n'))
    tiles.push({ ti, tx: t.tx, tz: t.tz, parts: parts.length, cmds: t.cmds.length })
  }
  return tiles
}

module.exports = function makeCity ({ say }) {
  // the city box: 20 blocks in front of the owner, centered on them sideways
  function place (p, d) {
    const px = Math.floor(p.x), pz = Math.floor(p.z)
    if (d.z === 1) return { x0: px - SIZE / 2, z0: pz + 20, gate: 'north' }
    if (d.z === -1) return { x0: px - SIZE / 2, z0: pz - 20 - SIZE + 1, gate: 'south' }
    if (d.x === 1) return { x0: px + 20, z0: pz - SIZE / 2, gate: 'west' }
    return { x0: px - 20 - SIZE + 1, z0: pz - SIZE / 2, gate: 'east' }
  }

  // resume = saved state from a stopped build ({num, x0, z0, Y, gate, px, pz, done: [tile numbers]})
  // saveState(state) is called after every finished area, so "city continue" can finish it later
  async function build ({ num, pos, d, run: run0, isAborted, user, worldDir, botName, gameMode, resume, saveState }) {
    const st = resume || { num, Y: Math.floor(pos.y), ...place(pos, d), px: Math.floor(pos.x), pz: Math.floor(pos.z), done: [] }
    num = st.num
    const { x0, z0, gate, Y } = st
    const finished = new Set(st.done)
    // a lost connection must stop the build (not skip through all the areas)
    const run = async c => { const r = await run0(c); if (/^(no bot|not connected)$/.test(r)) throw new Error('disconnected'); return r }
    const t0 = Date.now()
    const city = generate(num, x0, z0, Y, gate)
    if (city.out.bad.size) console.log('>> city: skipped unknown blocks:', [...city.out.bad].join(', '))
    say(`City #${num}: "${city.name}" - ${city.theme} style, landmark: ${city.landmark}${city.canals ? ', ' + city.canals + ' canal(s)' : ''}. ${city.out.count} commands. Writing it into your world...`)
    const tiles = writePack(worldDir, num, city.out)
    console.log(`>> city ${num} generated in ${Date.now() - t0} ms: ${city.out.count} commands, ${tiles.length} tiles, ${tiles.reduce((a, t) => a + t.parts, 0)} parts`)
    await run('reload')
    let ok = false
    for (let i = 0; i < 30 && !ok; i++) {
      await new Promise(r => setTimeout(r, 1500))
      const rep = await run(`function claudecity:c${num}/ping`)
      if (!/Unknown|unknown|Can't find|not find/.test(rep)) ok = true; else if (i === 3) await run('datapack enable "file/claudecity"')
    }
    if (!ok) throw new Error('Minecraft did not load the city data pack (see bot.log)')
    // nearest tiles first
    const ptx = Math.floor(st.px / TILE), ptz = Math.floor(st.pz / TILE)
    tiles.sort((a, b) => Math.hypot(a.tx - ptx, a.tz - ptz) - Math.hypot(b.tx - ptx, b.tz - ptz))
    let done = finished.size, lastPct = 0, errors = 0
    if (saveState) saveState(st)
    if (done) say(`Continuing ${city.name}: ${done} of ${tiles.length} areas were already done.`)
    // live progress bar at the top of the owner's screen
    const bar = 'claudecity:progress'
    const barName = p => JSON.stringify({ text: `Building ${city.name} (city #${num}): ${p}%  -  ${done}/${tiles.length} areas`, color: 'gold' })
    await run(`bossbar remove ${bar}`)
    await run(`bossbar add ${bar} ${barName(0)}`)
    await run(`bossbar set ${bar} max ${tiles.length}`)
    await run(`bossbar set ${bar} color yellow`)
    await run(`bossbar set ${bar} players ${user}`)
    // the bot flies over each area as a spectator: chunks around a player load in the background.
    // (forceload on new chunks makes the server generate them while everything waits = freezes, kicks)
    await run(`gamemode spectator ${botName}`)
    try {
      for (const t of tiles) {
        if (isAborted()) throw new Error('aborted')
        if (finished.has(t.ti)) continue
        const ax = t.tx * TILE, az = t.tz * TILE
        // 1-chunk border too: edge blocks (fences, leaves, panes) look at their neighbors
        const area = `${ax - 16} ${az - 16} ${ax + TILE + 15} ${az + TILE + 15}`
        await run(`tp ${botName} ${ax + TILE / 2} ${Y + 40} ${az + TILE / 2}`)
        let loaded = false
        for (let i = 0; i < 90 && !loaded; i++) {
          const a = await run(`fill ${ax - 16} -64 ${az - 16} ${ax + TILE + 15} -64 ${az + TILE + 15} bedrock replace bedrock`)
          if (!/not loaded/i.test(a)) loaded = true; else await new Promise(r => setTimeout(r, 1000))
        }
        if (!loaded) { // small render distance: fall back to loading 4 chunks at a time
          for (let qx = -16; qx < TILE + 16; qx += 32) for (let qz = -16; qz < TILE + 16; qz += 32) { await run(`forceload add ${ax + qx} ${az + qz} ${ax + qx + 31} ${az + qz + 31}`); await new Promise(r => setTimeout(r, 300)) }
        }
        await run(`forceload add ${area}`) // already loaded now, so this is instant: keeps them loaded while building
        try {
          for (let k = 0; k < t.parts; k++) {
            if (isAborted()) throw new Error('aborted')
            const rep = await run(`function claudecity:c${num}/t${t.ti}/p${k}`)
            if (/Unknown|unknown|Can't find/.test(rep)) { errors++; if (errors < 5) console.log('>> city part error:', rep) }
          }
        } finally { await run(`forceload remove ${area}`) }
        done++
        st.done.push(t.ti)
        if (saveState) saveState(st)
        const pct = Math.floor(done * 100 / tiles.length)
        await run(`bossbar set ${bar} value ${done}`)
        await run(`bossbar set ${bar} name ${barName(pct)}`)
        if (pct >= lastPct + 25) { lastPct = pct - pct % 25; say(`${city.name}: ${lastPct}% built (${done}/${tiles.length} areas)`) }
      }
    } finally {
      try {
        await run(`bossbar remove ${bar}`)
        await run(`gamemode ${gameMode || 'creative'} ${botName}`)
        await run(`tp ${botName} ${user}`)
      } catch (e) {} // already disconnected
    }
    await run('kill @e[type=item]')
    return { city, num, tiles: tiles.length, minutes: Math.round((Date.now() - t0) / 60000), errors, Y }
  }

  return { build, generate, findWorld, cityName, place, THEMES }
}
