// =====================================================
//  builds.js - big builds made with /fill and /setblock.
//  Every build is placed IN FRONT of the player, facing them.
//  One /fill can change at most 32768 blocks, so sizes are capped.
// =====================================================

// size words: "small castle", "huge castle"
const SCALE = { tiny: 0.5, small: 0.6, little: 0.6, mini: 0.5, big: 1.5, large: 1.5, huge: 2, giant: 2, massive: 2.2, enormous: 2.2, mega: 2.5 }

function sizeArg (args, def, min, max) {
  let n = def
  for (const a of args) {
    const v = Number(a)
    if (Number.isFinite(v) && v > 0) { n = v; break }
    if (SCALE[a]) n = def * SCALE[a]
  }
  return Math.max(min, Math.min(max, Math.round(n)))
}

module.exports = function makeBuilds ({ say, cmd }) {
  const F = (x1, y1, z1, x2, y2, z2, b, mode) => cmd(`fill ${x1} ${y1} ${z1} ${x2} ${y2} ${z2} ${b}${mode ? ' ' + mode : ''}`)
  const S = (x, y, z, b) => cmd(`setblock ${x} ${y} ${z} ${b}`)
  // 4 walls of a rectangle (no inside), from height y1 to y2
  function ring (x1, z1, x2, z2, y1, y2, b) {
    F(x1, y1, z1, x2, y2, z1, b); F(x1, y1, z2, x2, y2, z2, b)
    F(x1, y1, z1, x1, y2, z2, b); F(x2, y1, z1, x2, y2, z2, b)
  }
  // Air in chunks so we never go over the fill limit
  function clear (x1, y1, z1, x2, y2, z2) {
    const area = (Math.abs(x2 - x1) + 1) * (Math.abs(z2 - z1) + 1)
    const step = Math.max(1, Math.floor(30000 / area))
    for (let y = y1; y <= y2; y += step) F(x1, y, z1, x2, Math.min(y2, y + step - 1), z2, 'air')
  }

  // Where to build: d = direction the player looks (x or z, never diagonal)
  // center = that far in front of the player. back = the side that faces the player.
  function spot (p, d, half, gap = 3) {
    const dist = gap + half + 1
    return { x: p.x + d.x * dist, y: p.y, z: p.z + d.z * dist }
  }
  // An opening in the wall that faces the player, w wide, h tall
  function doorway (c, half, d, y, w, h, block = 'air') {
    const k = Math.floor(w / 2)
    if (d.x !== 0) { const x = c.x - d.x * half; F(x, y, c.z - k, x, y + h - 1, c.z + k, block) } else { const z = c.z - d.z * half; F(c.x - k, y, z, c.x + k, y + h - 1, z, block) }
  }

  const builds = {}

  builds.castle = (p, d, args) => {
    const s = sizeArg(args, 31, 17, 45) | 1 // odd number
    const h = (s - 1) / 2
    const c = spot(p, d, h + 3, 2)
    const x1 = c.x - h, x2 = c.x + h, z1 = c.z - h, z2 = c.z + h, y = c.y
    say(`Building a ${s}x${s} castle with a moat, towers and a keep! Give me about a minute...`)
    clear(x1 - 3, y, z1 - 3, x2 + 3, y + 16, z2 + 3)
    F(x1 - 3, y - 3, z1 - 3, x2 + 3, y - 1, z2 + 3, 'water') // moat
    F(x1 - 1, y - 3, z1 - 1, x2 + 1, y - 1, z2 + 1, 'stone_bricks') // island
    F(x1, y - 1, z1, x2, y - 1, z2, 'grass_block') // courtyard
    ring(x1, z1, x2, z2, y, y + 7, 'stone_bricks') // walls
    ring(x1 + 1, z1 + 1, x2 - 1, z2 - 1, y + 7, y + 7, 'stone_brick_slab') // walkway
    ring(x1, z1, x2, z2, y + 8, y + 8, 'stone_brick_wall') // battlements
    for (const [cx, cz] of [[x1, z1], [x1, z2], [x2, z1], [x2, z2]]) { // corner towers
      F(cx - 2, y - 1, cz - 2, cx + 2, y + 11, cz + 2, 'stone_bricks', 'hollow')
      ring(cx - 2, cz - 2, cx + 2, cz + 2, y + 12, y + 12, 'stone_brick_wall')
      S(cx, y + 12, cz, 'lantern')
    }
    // keep in the middle
    F(c.x - 4, y - 1, c.z - 4, c.x + 4, y + 10, c.z + 4, 'deepslate_bricks', 'hollow')
    ring(c.x - 4, c.z - 4, c.x + 4, c.z + 4, y + 11, y + 11, 'deepslate_brick_wall')
    F(c.x - 3, y - 1, c.z - 3, c.x + 3, y - 1, c.z + 3, 'red_carpet', 'replace deepslate_bricks')
    F(c.x - 3, y + 5, c.z - 3, c.x + 3, y + 5, c.z + 3, 'spruce_planks') // keep 2nd floor
    S(c.x, y + 4, c.z, 'lantern[hanging=true]')
    S(c.x, y + 9, c.z, 'lantern[hanging=true]')
    S(c.x + 3, y + 6, c.z + 3, 'chest')
    S(c.x - 3, y, c.z - 3, 'crafting_table')
    F(c.x + 3, y, c.z - 3, c.x + 3, y + 5, c.z - 3, 'ladder[facing=west]')
    doorway(c, 4, d, y, 3, 3)
    // gate + drawbridge on the side facing you
    doorway(c, h, d, y, 3, 4)
    if (d.x !== 0) F(c.x - d.x * (h + 1), y - 1, c.z - 1, c.x - d.x * (h + 3), y - 1, c.z + 1, 'spruce_planks')
    else F(c.x - 1, y - 1, c.z - d.z * (h + 1), c.x + 1, y - 1, c.z - d.z * (h + 3), 'spruce_planks')
    // path from gate to keep
    if (d.x !== 0) F(c.x - d.x * (h - 1), y - 1, c.z - 1, c.x - d.x * 5, y - 1, c.z + 1, 'gravel')
    else F(c.x - 1, y - 1, c.z - d.z * (h - 1), c.x + 1, y - 1, c.z - d.z * 5, 'gravel')
    say('Castle finished! Walk over the drawbridge.')
  }

  builds.mansion = (p, d, args) => {
    const w = sizeArg(args, 21, 13, 41) | 1
    const h = (w - 1) / 2
    const dh = Math.min(h, 8) // depth half
    const c = spot(p, d, Math.max(h, dh) + 2)
    // make it wide across your view, deep away from you
    const hx = d.x !== 0 ? dh : h
    const hz = d.x !== 0 ? h : dh
    const x1 = c.x - hx, x2 = c.x + hx, z1 = c.z - hz, z2 = c.z + hz, y = c.y
    say(`Building a 2-floor mansion (${x2 - x1 + 1}x${z2 - z1 + 1})!`)
    clear(x1 - 2, y, z1 - 2, x2 + 2, y + 20, z2 + 2)
    F(x1 - 2, y - 1, z1 - 2, x2 + 2, y - 1, z2 + 2, 'grass_block')
    F(x1, y - 1, z1, x2, y + 9, z2, 'quartz_bricks', 'hollow')
    F(x1, y - 1, z1, x2, y - 1, z2, 'polished_andesite')
    F(x1 + 1, y + 4, z1 + 1, x2 - 1, y + 4, z2 - 1, 'dark_oak_planks') // 2nd floor
    for (const [cx, cz] of [[x1, z1], [x1, z2], [x2, z1], [x2, z2]]) F(cx, y - 1, cz, cx, y + 9, cz, 'dark_oak_log')
    // window bands on both floors
    for (const wy of [y + 1, y + 6]) {
      F(x1, wy, z1 + 2, x1, wy + 1, z2 - 2, 'glass_pane'); F(x2, wy, z1 + 2, x2, wy + 1, z2 - 2, 'glass_pane')
      F(x1 + 2, wy, z1, x2 - 2, wy + 1, z1, 'glass_pane'); F(x1 + 2, wy, z2, x2 - 2, wy + 1, z2, 'glass_pane')
    }
    // roof: stepped
    const layers = Math.min(hx, hz) + 2
    for (let i = 0; i < layers; i++) F(x1 - 1 + i, y + 10 + i, z1 - 1 + i, x2 + 1 - i, y + 10 + i, z2 + 1 - i, 'dark_oak_planks')
    // inside
    F(x1 + 1, y, z1 + 1, x1 + 1, y + 4, z1 + 1, 'ladder[facing=east]')
    F(x2 - 1, y, z1 + 2, x2 - 1, y + 2, z2 - 2, 'bookshelf')
    S(x2 - 1, y, z2 - 1, 'crafting_table'); S(x2 - 2, y, z2 - 1, 'furnace'); S(x1 + 2, y, z2 - 1, 'chest'); S(x1 + 3, y, z2 - 1, 'chest')
    F(c.x - 1, y + 4, c.z - 1, c.x + 1, y + 4, c.z + 1, 'sea_lantern', 'replace dark_oak_planks')
    F(c.x - 1, y + 9, c.z - 1, c.x + 1, y + 9, c.z + 1, 'sea_lantern')
    S(x2 - 2, y + 5, z2 - 2, 'red_bed[part=foot,facing=north]'); S(x2 - 2, y + 5, z2 - 3, 'red_bed[part=head,facing=north]')
    S(x2 - 4, y + 5, z2 - 2, 'blue_bed[part=foot,facing=north]'); S(x2 - 4, y + 5, z2 - 3, 'blue_bed[part=head,facing=north]')
    F(x1 + 2, y + 5, c.z - 1, x1 + 2, y + 5, c.z + 1, 'jukebox')
    doorway(c, d.x !== 0 ? hx : hz, d, y, 3, 3)
    say('Mansion done! Ladder to the 2nd floor is in the corner.')
  }

  builds.bridge = (p, d, args) => {
    const L = sizeArg(args, 40, 8, 120)
    const side = { x: d.z !== 0 ? 1 : 0, z: d.x !== 0 ? 1 : 0 }
    const a = { x: p.x + d.x, z: p.z + d.z }
    const b = { x: p.x + d.x * L, z: p.z + d.z * L }
    const y = p.y
    say(`Building a ${L}-block bridge in the direction you're looking!`)
    F(a.x - side.x * 2, y, a.z - side.z * 2, b.x + side.x * 2, y + 4, b.z + side.z * 2, 'air')
    F(a.x - side.x * 2, y - 1, a.z - side.z * 2, b.x + side.x * 2, y - 1, b.z + side.z * 2, 'spruce_planks')
    F(a.x - side.x * 2, y, a.z - side.z * 2, b.x - side.x * 2, y, b.z - side.z * 2, 'spruce_fence')
    F(a.x + side.x * 2, y, a.z + side.z * 2, b.x + side.x * 2, y, b.z + side.z * 2, 'spruce_fence')
    for (let i = 4; i <= L; i += 10) {
      const x = p.x + d.x * i, z = p.z + d.z * i
      S(x - side.x * 2, y + 1, z - side.z * 2, 'lantern'); S(x + side.x * 2, y + 1, z + side.z * 2, 'lantern')
      F(x, y - 40, z, x, y - 2, z, 'stone_bricks', 'replace air') // support pillar down to the ground...
      F(x, y - 40, z, x, y - 2, z, 'stone_bricks', 'replace water') // ...and through water
    }
    say('Bridge done!')
  }

  builds.wall = (p, d, args) => {
    const L = sizeArg(args, 50, 8, 150)
    const side = { x: d.z !== 0 ? 1 : 0, z: d.x !== 0 ? 1 : 0 }
    const a = { x: p.x + d.x * 2, z: p.z + d.z * 2 }
    const b = { x: p.x + d.x * (L + 1), z: p.z + d.z * (L + 1) }
    const y = p.y
    say(`Building a ${L}-block great wall in front of you!`)
    F(a.x - side.x, y - 1, a.z - side.z, b.x + side.x, y + 7, b.z + side.z, 'stone_bricks')
    F(a.x - side.x, y - 20, a.z - side.z, b.x + side.x, y - 2, b.z + side.z, 'cobblestone', 'keep')
    F(a.x - side.x, y + 8, a.z - side.z, b.x - side.x, y + 8, b.z - side.z, 'stone_brick_wall')
    F(a.x + side.x, y + 8, a.z + side.z, b.x + side.x, y + 8, b.z + side.z, 'stone_brick_wall')
    for (let i = 2; i <= L + 1; i += 12) S(p.x + d.x * i, y + 8, p.z + d.z * i, 'lantern')
    say('Great wall done! Walk on top of it.')
  }

  builds.farm = (p, d, args) => {
    const s = sizeArg(args, 15, 7, 41) | 1
    const h = (s - 1) / 2
    const c = spot(p, d, h + 1)
    const x1 = c.x - h, x2 = c.x + h, z1 = c.z - h, z2 = c.z + h, y = c.y
    say(`Planting a ${s}x${s} farm, fully grown!`)
    clear(x1 - 1, y, z1 - 1, x2 + 1, y + 6, z2 + 1)
    F(x1, y - 1, z1, x2, y - 1, z2, 'farmland[moisture=7]')
    const third = Math.floor(s / 3)
    F(x1, y, z1, x2, y, z1 + third - 1, 'wheat[age=7]')
    F(x1, y, z1 + third, x2, y, z1 + 2 * third - 1, 'carrots[age=7]')
    F(x1, y, z1 + 2 * third, x2, y, z2, 'potatoes[age=7]')
    for (let x = x1 + 4; x <= x2; x += 9) { F(x, y - 1, z1, x, y - 1, z2, 'water'); F(x, y, z1, x, y, z2, 'air') }
    ring(x1 - 1, z1 - 1, x2 + 1, z2 + 1, y, y, 'oak_fence')
    F(x1 - 1, y - 1, z1 - 1, x2 + 1, y - 1, z1 - 1, 'oak_planks'); F(x1 - 1, y - 1, z2 + 1, x2 + 1, y - 1, z2 + 1, 'oak_planks')
    F(x1 - 1, y - 1, z1 - 1, x1 - 1, y - 1, z2 + 1, 'oak_planks'); F(x2 + 1, y - 1, z1 - 1, x2 + 1, y - 1, z2 + 1, 'oak_planks')
    for (const [cx, cz] of [[x1 - 1, z1 - 1], [x1 - 1, z2 + 1], [x2 + 1, z1 - 1], [x2 + 1, z2 + 1]]) S(cx, y + 1, cz, 'lantern')
    doorway(c, h + 1, d, y, 1, 1)
    S(x1 - 1, y, z1 - 1, 'composter')
    say('Farm ready! Wheat, carrots and potatoes are all ripe.')
  }

  builds.arena = (p, d, args) => {
    const s = sizeArg(args, 25, 11, 41) | 1
    const h = (s - 1) / 2
    const c = spot(p, d, h + 6)
    const y = c.y
    const box = (r, yy, b) => F(c.x - r, yy, c.z - r, c.x + r, yy, c.z + r, b)
    say(`Building a ${s}x${s} battle arena with seats!`)
    clear(c.x - h - 6, y, c.z - h - 6, c.x + h + 6, y + 10, c.z + h + 6)
    box(h + 6, y - 1, 'stone_bricks')
    box(h, y - 1, 'sand')
    for (let i = 1; i <= 4; i++) { box(h + i, y + i - 1, 'smooth_stone'); box(h, y + i - 1, 'air') }
    ring(c.x - h - 5, c.z - h - 5, c.x + h + 5, c.z + h + 5, y, y + 6, 'stone_bricks')
    for (let i = 1; i <= 4; i++) ring(c.x - h - i, c.z - h - i, c.x + h + i, c.z + h + i, y + i - 1, y + i - 1, 'red_concrete')
    ring(c.x - h - 5, c.z - h - 5, c.x + h + 5, c.z + h + 5, y + 7, y + 7, 'lantern')
    // entrance tunnel through the seats and the outer wall, on your side
    if (d.x !== 0) F(c.x - d.x * (h + 1), y, c.z - 1, c.x - d.x * (h + 5), y + 3, c.z + 1, 'air')
    else F(c.x - 1, y, c.z - d.z * (h + 1), c.x + 1, y + 3, c.z - d.z * (h + 5), 'air')
    say('Arena ready! Say "spawn 5 zombies" and "hunt" for a show.')
  }

  builds.lighthouse = (p, d, args) => {
    const H = sizeArg(args, 30, 12, 80)
    const c = spot(p, d, 3)
    const y = c.y
    say(`Building a ${H}-block lighthouse!`)
    clear(c.x - 3, y, c.z - 3, c.x + 3, y + H + 8, c.z + 3)
    F(c.x - 3, y - 1, c.z - 3, c.x + 3, y - 1, c.z + 3, 'stone_bricks')
    F(c.x - 2, y, c.z - 2, c.x + 2, y + H, c.z + 2, 'white_concrete', 'hollow')
    for (let yy = y + 3; yy < y + H; yy += 6) F(c.x - 2, yy, c.z - 2, c.x + 2, yy + 2, c.z + 2, 'red_concrete', 'replace white_concrete')
    for (const [cx, cz] of [[-2, -2], [-2, 2], [2, -2], [2, 2]]) F(c.x + cx, y, c.z + cz, c.x + cx, y + H, c.z + cz, 'air')
    F(c.x - 1, y, c.z - 1, c.x - 1, y + H, c.z - 1, 'ladder[facing=east]')
    F(c.x - 3, y + H, c.z - 3, c.x + 3, y + H, c.z + 3, 'stone_bricks') // balcony
    ring(c.x - 3, c.z - 3, c.x + 3, c.z + 3, y + H + 1, y + H + 1, 'iron_bars')
    F(c.x - 1, y + H, c.z - 1, c.x - 1, y + H, c.z - 1, 'ladder[facing=east]')
    F(c.x - 2, y + H + 1, c.z - 2, c.x + 2, y + H + 4, c.z + 2, 'glass', 'hollow')
    F(c.x - 1, y + H + 1, c.z - 1, c.x + 1, y + H + 3, c.z + 1, 'air')
    S(c.x, y + H + 2, c.z, 'sea_lantern'); S(c.x, y + H + 1, c.z, 'glowstone'); S(c.x, y + H + 3, c.z, 'glowstone')
    F(c.x - 2, y + H + 5, c.z - 2, c.x + 2, y + H + 5, c.z + 2, 'red_concrete')
    F(c.x - 1, y + H + 6, c.z - 1, c.x + 1, y + H + 6, c.z + 1, 'red_concrete')
    S(c.x, y + H + 7, c.z, 'lightning_rod')
    doorway(c, 2, d, y, 1, 2)
    say('Lighthouse done! Climb the ladder inside.')
  }

  builds.tree = (p, d, args) => {
    const H = sizeArg(args, 22, 10, 50)
    const c = spot(p, d, 6)
    const y = c.y
    say(`Growing a giant ${H}-block tree!`)
    F(c.x, y, c.z, c.x + 1, y + H, c.z + 1, 'oak_log')
    const leaves = 'oak_leaves[persistent=true]'
    const layers = [[H - 6, 6], [H - 3, 5], [H, 4], [H + 2, 2]]
    for (const [ly, r] of layers) F(c.x - r, y + ly - 2, c.z - r, c.x + 1 + r, y + ly, c.z + 1 + r, leaves, 'keep')
    F(c.x - 4, y + H - 8, c.z, c.x - 1, y + H - 8, c.z, 'oak_log[axis=x]')
    F(c.x + 2, y + H - 10, c.z + 1, c.x + 5, y + H - 10, c.z + 1, 'oak_log[axis=x]')
    F(c.x - 2, y - 1, c.z - 2, c.x + 3, y - 1, c.z + 3, 'podzol')
    say('Tree grown!')
  }

  builds.skyscraper = (p, d, args) => {
    const floors = sizeArg(args, 12, 4, 40)
    const H = floors * 4
    const c = spot(p, d, 6)
    const x1 = c.x - 6, x2 = c.x + 6, z1 = c.z - 6, z2 = c.z + 6, y = c.y
    say(`Building a ${floors}-floor skyscraper!`)
    clear(x1, y, z1, x2, y + H + 2, z2)
    F(x1, y - 1, z1, x2, y + H, z2, 'light_blue_stained_glass', 'hollow')
    for (let f = 0; f <= floors; f++) F(x1, y - 1 + f * 4, z1, x2, y - 1 + f * 4, z2, f === floors ? 'smooth_stone' : 'polished_andesite')
    for (const [cx, cz] of [[x1, z1], [x1, z2], [x2, z1], [x2, z2]]) F(cx, y - 1, cz, cx, y + H + 1, cz, 'gray_concrete')
    F(x1 + 1, y, z1 + 1, x1 + 1, y + H - 1, z1 + 1, 'ladder[facing=east]')
    for (let f = 0; f < floors; f++) S(c.x, y + f * 4 + 2, c.z, 'lantern[hanging=true]')
    S(c.x, y + H + 1, c.z, 'beacon')
    doorway(c, 6, d, y, 3, 3)
    say('Skyscraper done! Ladder in the corner goes all the way up.')
  }

  builds.flatten = (p, d, args) => {
    const r = sizeArg(args, 15, 5, 30)
    say(`Flattening a ${r * 2 + 1}x${r * 2 + 1} area around you...`)
    clear(p.x - r, p.y, p.z - r, p.x + r, p.y + 30, p.z + r)
    F(p.x - r, p.y - 1, p.z - r, p.x + r, p.y - 1, p.z + r, 'grass_block')
    say('Area flattened!')
  }

  return builds
}

module.exports.sizeArg = sizeArg
