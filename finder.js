// =====================================================
//  finder.js - find materials, collect them, find caves, villages, biomes.
// =====================================================

const { Vec3 } = require('vec3')

// Material word -> blocks to look for + what you get when it's mined
const MATERIALS = {
  diamond: { blocks: ['diamond_ore', 'deepslate_diamond_ore'], drop: 'diamond' },
  iron: { blocks: ['iron_ore', 'deepslate_iron_ore'], drop: 'raw_iron' },
  gold: { blocks: ['gold_ore', 'deepslate_gold_ore', 'nether_gold_ore'], drop: 'raw_gold' },
  coal: { blocks: ['coal_ore', 'deepslate_coal_ore'], drop: 'coal' },
  copper: { blocks: ['copper_ore', 'deepslate_copper_ore'], drop: 'raw_copper' },
  redstone: { blocks: ['redstone_ore', 'deepslate_redstone_ore'], drop: 'redstone', per: 4 },
  lapis: { blocks: ['lapis_ore', 'deepslate_lapis_ore'], drop: 'lapis_lazuli', per: 5 },
  emerald: { blocks: ['emerald_ore', 'deepslate_emerald_ore'], drop: 'emerald' },
  quartz: { blocks: ['nether_quartz_ore'], drop: 'quartz' },
  debris: { blocks: ['ancient_debris'], drop: 'ancient_debris' },
  netherite: { blocks: ['ancient_debris'], drop: 'ancient_debris' },
  wood: { blocks: ['oak_log', 'birch_log', 'spruce_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log', 'pale_oak_log'] },
  log: { blocks: ['oak_log', 'birch_log', 'spruce_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log', 'pale_oak_log'] },
  tree: { blocks: ['oak_log', 'birch_log', 'spruce_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log', 'pale_oak_log'] },
  stone: { blocks: ['stone'], drop: 'cobblestone' },
  water: { blocks: ['water'], drop: 'water_bucket', per: 0 },
  lava: { blocks: ['lava'], drop: 'lava_bucket', per: 0 },
  obsidian: { blocks: ['obsidian'] },
  sand: { blocks: ['sand'] },
  clay: { blocks: ['clay'], drop: 'clay_ball', per: 4 },
  amethyst: { blocks: ['amethyst_cluster', 'budding_amethyst', 'amethyst_block'], drop: 'amethyst_shard', per: 4 },
  spawner: { blocks: ['spawner', 'trial_spawner'], per: 0 },
  chest: { blocks: ['chest', 'barrel'], per: 0 }
}

// Places found with /locate
const STRUCTURES = {
  village: '#minecraft:village', town: '#minecraft:village',
  temple: 'minecraft:desert_pyramid', desert_temple: 'minecraft:desert_pyramid',
  jungle_temple: 'minecraft:jungle_pyramid', mansion: 'minecraft:mansion', woodland_mansion: 'minecraft:mansion',
  stronghold: 'minecraft:stronghold', portal: '#minecraft:ruined_portal', ruined_portal: '#minecraft:ruined_portal',
  monument: 'minecraft:monument', ocean_monument: 'minecraft:monument', shipwreck: '#minecraft:shipwreck',
  outpost: 'minecraft:pillager_outpost', mineshaft: '#minecraft:mineshaft', igloo: 'minecraft:igloo',
  witch_hut: 'minecraft:swamp_hut', ancient_city: 'minecraft:ancient_city', city: 'minecraft:ancient_city',
  trial_chamber: 'minecraft:trial_chambers', trial: 'minecraft:trial_chambers', ruins: '#minecraft:ocean_ruin',
  trail_ruins: 'minecraft:trail_ruins', fortress: 'minecraft:fortress', bastion: 'minecraft:bastion_remnant'
}
const BIOMES = {
  desert: 'minecraft:desert', jungle: 'minecraft:jungle', snow: 'minecraft:snowy_plains', snowy: 'minecraft:snowy_plains',
  ice: 'minecraft:ice_spikes', ocean: 'minecraft:ocean', beach: 'minecraft:beach', mushroom: 'minecraft:mushroom_fields',
  cherry: 'minecraft:cherry_grove', swamp: 'minecraft:swamp', savanna: 'minecraft:savanna', badlands: 'minecraft:badlands',
  mesa: 'minecraft:badlands', forest: 'minecraft:forest', taiga: 'minecraft:taiga', plains: 'minecraft:plains',
  mountain: 'minecraft:jagged_peaks', mountains: 'minecraft:jagged_peaks', lush: 'minecraft:lush_caves',
  dripstone: 'minecraft:dripstone_caves', deep_dark: 'minecraft:deep_dark', flower: 'minecraft:flower_forest',
  bamboo: 'minecraft:bamboo_jungle', river: 'minecraft:river', pale: 'minecraft:pale_garden'
}

function compass (dx, dz) {
  const ns = dz < -8 ? 'north' : dz > 8 ? 'south' : ''
  const ew = dx > 8 ? 'east' : dx < -8 ? 'west' : ''
  return (ns && ew) ? ns + '-' + ew : (ns || ew || 'right here')
}

module.exports = function makeFinder ({ getBot, say, cmd, playerEntity }) {
  let lastFound = null // { pos, name }
  let pending = null // waiting for a /locate answer

  function plain (word) {
    let w = String(word || '').toLowerCase()
    if (MATERIALS[w]) return w
    for (const v of [w.replace(/s$/, ''), w.replace(/es$/, ''), w.replace(/_ores?$/, '')]) if (MATERIALS[v]) return v
    return null
  }
  // A block name or a material word -> list of block names
  function blocksFor (word) {
    const m = plain(word)
    if (m) return { name: m, blocks: MATERIALS[m].blocks, drop: MATERIALS[m].drop, per: MATERIALS[m].per }
    const reg = getBot().registry.blocksByName
    for (const n of [word, word.replace(/s$/, ''), word.replace(/es$/, '')]) {
      if (reg[n] && n !== 'air') return { name: n, blocks: [n, 'deepslate_' + n].filter(b => reg[b]) }
    }
    return null
  }
  function isMaterial (word) { return !!plain(word) }
  function placeOf (word) {
    if (STRUCTURES[word]) return { kind: 'structure', id: STRUCTURES[word], name: word.replace(/_/g, ' ') }
    if (BIOMES[word]) return { kind: 'biome', id: BIOMES[word], name: word.replace(/_/g, ' ') }
    return null
  }

  function origin (user) {
    const e = playerEntity(user) || getBot().entity
    return e.position
  }

  // Searches the blocks the bot knows about WITHOUT freezing it: it compares plain block
  // numbers (fast) and takes a tiny break every 10 ms so the bot keeps talking to the server.
  // (mineflayer's own findBlocks froze the bot up to 8 s -> the server dropped the connection.)
  // Returns block positions sorted by distance, closest first.
  async function scan (names, center, maxDist, want, opts = {}) {
    const bot = getBot()
    const states = new Set()
    for (const n of names) {
      const b = bot.registry.blocksByName[n]
      if (b) for (let id = b.minStateId; id <= b.maxStateId; id++) states.add(id)
    }
    const minY = bot.game.minY
    const total = bot.game.height >> 4
    const c = center.floored()
    const r = Math.ceil(maxDist / 16)
    const cx = Math.floor(c.x / 16), cz = Math.floor(c.z / 16)
    const list = []
    for (let x = cx - r; x <= cx + r; x++) {
      for (let z = cz - r; z <= cz + r; z++) {
        for (let sy = 0; sy < total; sy++) {
          const y0 = sy * 16 + minY
          if (opts.maxY !== undefined && y0 > opts.maxY) continue
          const mid = new Vec3(x * 16 + 8, y0 + 8, z * 16 + 8)
          const d = mid.distanceTo(c)
          if (d <= maxDist + 14) list.push({ x, z, sy, y0, d })
        }
      }
    }
    list.sort((a, b) => a.d - b.d)
    const found = []
    let pause = Date.now()
    const p = new Vec3(0, 0, 0)
    for (const sec of list) {
      // all sections from here on are farther than what we already have: stop
      if (found.length >= want && sec.d - 14 > found[want - 1].distanceTo(c)) break
      if (Date.now() - pause > 10) { await new Promise(resolve => setImmediate(resolve)); pause = Date.now() }
      if (!getBot() || getBot() !== bot) return [] // disconnected meanwhile
      const col = bot.world.getColumn(sec.x, sec.z)
      if (!col || !col.sections || !col.sections[sec.sy]) continue
      const section = col.sections[sec.sy]
      if (section.palette && !section.palette.some(id => states.has(id))) continue // quick skip
      for (let y = 0; y < 16; y++) {
        p.y = sec.y0 + y
        if (opts.maxY !== undefined && p.y > opts.maxY) break
        for (let x = 0; x < 16; x++) {
          for (let z = 0; z < 16; z++) {
            p.x = x; p.z = z
            if (!states.has(col.getBlockStateId(p))) continue
            const pos = new Vec3(sec.x * 16 + x, p.y, sec.z * 16 + z)
            if (pos.distanceTo(c) > maxDist) continue
            if (opts.accept && !opts.accept(pos)) continue
            found.push(pos)
          }
        }
      }
      found.sort((a, b) => a.distanceTo(c) - b.distanceTo(c))
    }
    return found.slice(0, want)
  }

  async function search (what, user, count = 64) {
    const info = blocksFor(what)
    if (!info) return { info: null, found: [] }
    const found = await scan(info.blocks, origin(user), 128, count)
    return { info, found }
  }

  async function find (user, what) {
    const t0 = Date.now()
    const { info, found } = await search(what, user)
    if (!info) { say(`I don't know what "${what}" is. Try: diamonds, iron, gold, wood...`); return }
    console.log(`>> search for ${what} took ${Date.now() - t0} ms`)
    if (!found.length) { say(`No ${info.name} within 128 blocks. Go somewhere else and ask again!`); return }
    const o = origin(user)
    const p = found[0]
    const dy = p.y - Math.floor(o.y)
    lastFound = { pos: p, name: info.name }
    const flat = Math.round(Math.hypot(p.x - o.x, p.z - o.z))
    const dir = flat <= 8 ? 'almost right' : `${flat} blocks ${compass(p.x - o.x, p.z - o.z)},`
    const vert = dy < -1 ? `${-dy} blocks below you` : dy > 1 ? `${dy} blocks above you` : 'at your height'
    say(`Found ${found.length >= 64 ? '64+' : found.length} ${info.name}! Nearest: ${dir} ${vert} (at ${p.x} ${p.y} ${p.z}).`)
    say('Say "take me there" to teleport, or "collect 10 ' + info.name + '" and I will mine it for you.')
  }

  async function collect (user, what, n) {
    const { info, found } = await search(what, user, Math.max(n, 1))
    if (!info) { say(`I don't know what "${what}" is.`); return }
    if (!found.length) { say(`No ${info.name} within 128 blocks of you.`); return }
    const take = found.slice(0, n)
    for (const p of take) cmd(`setblock ${p.x} ${p.y} ${p.z} air`)
    const per = info.per === undefined ? 1 : info.per
    const bot = getBot()
    if (per > 0) {
      // logs: give the exact kind of log that was mined
      const drop = info.drop || bot.blockAt(take[0])?.name || info.blocks[0]
      cmd(`give ${user} ${drop} ${take.length * per}`)
      say(`Mined ${take.length} ${info.name} and gave you ${take.length * per} ${drop.replace(/_/g, ' ')}!${take.length < n ? ' (that\'s all I could see nearby)' : ''}`)
    } else {
      say(`Found ${take.length} ${info.name}. That's not something I can carry, but say "find ${info.name}" to go there.`)
    }
  }

  function takeMe (user) {
    if (!lastFound) { say('Find something first! Example: find diamonds'); return }
    const p = lastFound.pos
    cmd(`fill ${p.x} ${p.y + 1} ${p.z} ${p.x} ${p.y + 2} ${p.z} air`)
    cmd(`tp ${user} ${p.x + 0.5} ${p.y + 1} ${p.z + 0.5}`)
    cmd(`setblock ${p.x} ${p.y + 2} ${p.z} light[level=15]`)
    say(`Teleported you to the ${lastFound.name}! It's right under your feet.`)
  }

  // A real open cave: dark air with floor and room to stand, using what the bot can see
  async function cave (user) {
    const bot = getBot()
    const o = origin(user)
    const good = await scan(['air', 'cave_air'], o, 96, 40, { maxY: Math.floor(o.y) - 6, accept: p => {
      const here = bot.blockAt(p), below = bot.blockAt(p.offset(0, -1, 0))
      const up1 = bot.blockAt(p.offset(0, 1, 0)), up2 = bot.blockAt(p.offset(0, 2, 0))
      if (!here || !below || !up1 || !up2) return false
      if (below.boundingBox !== 'block' || up1.boundingBox !== 'empty' || up2.boundingBox !== 'empty') return false
      if (here.skyLight > 0) return false // can see the sky = not a cave
      // needs open space around (not a tiny hole)
      let open = 0
      for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [3, 3], [-3, -3]]) {
        const b = bot.blockAt(p.offset(dx, 1, dz)); if (b && b.boundingBox === 'empty') open++
      }
      return open >= 4
    } })
    if (!good.length) {
      say('No open cave near you that I can see. Looking for a lush cave instead...')
      locate(user, { kind: 'biome', id: 'minecraft:lush_caves', name: 'lush cave' }, true)
      return
    }
    good.sort((a, b) => a.distanceTo(o) - b.distanceTo(o))
    const p = good[Math.min(good.length - 1, Math.floor(Math.random() * Math.min(5, good.length)))]
    cmd(`tp ${user} ${p.x + 0.5} ${p.y} ${p.z + 0.5}`)
    cmd(`tp ${bot.username} ${user}`)
    say(`Found a real cave at ${p.x} ${p.y} ${p.z}! Say "torches" to light it up.`)
  }

  function locate (user, place, travel) {
    pending = { user, place, travel, until: Date.now() + 8000 }
    cmd(`execute at ${user} run locate ${place.kind} ${place.id}`)
  }

  // Called with every message the server sends the bot (the /locate answer comes this way)
  function onServerMessage (m) {
    if (!pending) return
    if (Date.now() > pending.until) { pending = null; return }
    const hit = m.match(/is at \[(-?\d+), (~|-?\d+), (-?\d+)\] \((\d+) blocks? away\)/)
    if (hit) {
      const { user, place, travel } = pending
      pending = null
      const [x, y, z, dist] = [hit[1], hit[2], hit[3], hit[4]]
      if (!travel) {
        const o = origin(user)
        say(`Nearest ${place.name}: ${dist} blocks ${compass(x - o.x, z - o.z)} (at ${x} ${y === '~' ? '' : y + ' '}${z}). Say "take me to the ${place.name}" to go!`)
        return
      }
      if (place.kind === 'biome' && /caves|deep_dark/.test(place.id) && y !== '~') {
        // underground: dig a lit room so nobody gets stuck in rock
        cmd(`fill ${+x - 3} ${+y} ${+z - 3} ${+x + 3} ${+y + 3} ${+z + 3} air`)
        cmd(`setblock ${x} ${+y + 3} ${z} glowstone`)
        cmd(`tp ${user} ${x} ${y} ${z}`)
      } else {
        cmd(`spreadplayers ${x} ${z} 0 1 false ${user}`) // puts you safely on the ground
      }
      cmd(`tp ${getBot().username} ${user}`)
      say(`Welcome to the ${place.name}! (${dist} blocks from where you were)`)
      return
    }
    if (/could not find|no .* within|unable to find/i.test(m)) {
      say(`There's no ${pending.place.name} anywhere near. Sorry!`)
      pending = null
    }
  }

  return { find, collect, takeMe, cave, locate, onServerMessage, isMaterial, placeOf }
}

module.exports.MATERIALS = MATERIALS
module.exports.STRUCTURES = STRUCTURES
module.exports.BIOMES = BIOMES
