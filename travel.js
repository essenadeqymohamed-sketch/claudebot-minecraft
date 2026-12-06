// =====================================================
//  travel.js - teleports you to real places of YOUR world.
//
//  The places come from places.json, made by scan-places.js from your seed
//  (thousands of villages, ancient cities, fortresses, end cities, biomes...).
//
//    "let's travel anywhere"          -> a random place in any of the 3 worlds
//    "let's travel to a warden city"  -> one of the ancient cities it knows (random)
//    "take me to the nearest village" -> the closest one
//    "take me to a nether fortress"   -> goes to the Nether
//    "what places do you know"        -> how many of each
//  It lands you safely: on the ground for surface places, inside the space for
//  underground ones (ancient city, trial chambers...), and gives helpful effects
//  (fire resistance in the Nether, water breathing for ocean places...).
// =====================================================
const fs = require('fs')
const path = require('path')
const FILE = path.join(__dirname, 'places.json')

// Words people use -> place names in places.json
const ALIASES = [
  [/\b(warden|ancient|sculk|deep dark) (city|cities)\b|\bancient cit|\bwarden\b/, ['ancient city']],
  [/\bend (city|cities)\b|\bshulker|\belytra\b/, ['end city']],
  [/\b(nether )?fortress\b|\bblaze\b|\bwither skeleton/, ['nether fortress']],
  [/\bbastion|\bpiglin (castle|base|fort)/, ['bastion']],
  [/\bplains village/, ['plains village']], [/\bdesert village/, ['desert village']], [/\bsavanna village/, ['savanna village']],
  [/\b(snowy|snow|ice) village/, ['snowy village']], [/\btaiga village/, ['taiga village']],
  [/\bvillage|\btown\b|\bvillagers?\b/, ['plains village', 'desert village', 'savanna village', 'snowy village', 'taiga village']],
  [/\b(pillager|outpost)/, ['pillager outpost']],
  [/\bjungle (temple|pyramid)/, ['jungle temple']], [/\bdesert (temple|pyramid)|\bpyramid/, ['desert temple']],
  [/\btemple/, ['desert temple', 'jungle temple']],
  [/\b(witch|swamp) hut|\bwitch\b/, ['witch hut']], [/\bigloo/, ['igloo']],
  [/\bshipwreck|\bship\b|\bwreck/, ['shipwreck']],
  [/\bocean ruin|\bunderwater ruin/, ['warm ocean ruins', 'cold ocean ruins']],
  [/\bmonument|\bguardian/, ['ocean monument']],
  [/\bmansion|\bwoodland/, ['woodland mansion']], [/\bstronghold|\bend portal\b/, ['stronghold']], // before "portal"
  [/\bnether (ruined )?portal\b/, ['nether ruined portal']], [/\bruined portal|\bportal\b/, ['ruined portal']],
  [/\btrail ruin|\barchaeology/, ['trail ruins']], [/\btrial|\bbreeze\b|\bvault/, ['trial chambers']],
  [/\bmineshaft|\bmine shaft|\babandoned mine/, ['mineshaft']], [/\btreasure/, ['buried treasure']],
  [/\bcherry|\bpink (trees|forest)/, ['cherry grove']], [/\bmushroom|\bmooshroom/, ['mushroom island']],
  [/\bice spike/, ['ice spikes']], [/\bbadlands|\bmesa\b/, ['badlands']], [/\bjungle\b/, ['jungle']],
  [/\bdeep dark\b/, ['deep dark']], [/\blush/, ['lush cave']], [/\bpale garden|\bcreaking/, ['pale garden']],
  [/\bmountain|\bpeaks?\b/, ['mountain peaks']], [/\bdesert\b/, ['desert']],
  [/\bcrimson/, ['crimson forest']], [/\bwarped/, ['warped forest']], [/\bsoul sand/, ['soul sand valley']],
  [/\bbasalt/, ['basalt deltas']], [/\bfossil/, ['nether fossil']],
  [/\bthe end\b|\bend dimension/, ['end city']],
  [/\bnether\b/, ['nether fortress', 'bastion', 'nether ruined portal', 'crimson forest', 'warped forest', 'soul sand valley', 'basalt deltas', 'nether fossil']]
]
const DIM_NAME = { overworld: 'Overworld', the_nether: 'Nether', the_end: 'End' }

// How to land safely. under = "spreadplayers ... under <y>" finds a safe floor below that height.
const LANDING = {
  'ancient city': { under: -38 }, 'trial chambers': { under: -12 }, stronghold: { under: 40 }, mineshaft: { under: 45 },
  'lush cave': { under: 50 }, 'deep dark': { under: -38 },
  shipwreck: { water: true }, 'warm ocean ruins': { water: true }, 'cold ocean ruins': { water: true }, 'ocean monument': { water: true },
  'buried treasure': { note: 'The chest is buried under sand/gravel right here: dig straight down a few blocks!' }
}

module.exports = function makeTravel ({ getBot, say, cmd, playerEntity, NAME }) {
  let places = []
  let loadedAt = 0
  function load () {
    try {
      const st = fs.statSync(FILE)
      if (st.mtimeMs !== loadedAt) { places = JSON.parse(fs.readFileSync(FILE, 'utf8')); loadedAt = st.mtimeMs }
    } catch (e) {} // file being written by the scan right now: keep the places we already have
    return places
  }

  function wanted (t) {
    for (const [re, names] of ALIASES) if (re.test(t)) return names
    return null
  }

  function counts () {
    const c = {}
    for (const p of load()) c[p.name] = (c[p.name] || 0) + 1
    return c
  }

  function go (user, p) {
    const dim = `minecraft:${p.dim}`
    const land = LANDING[p.name] || {}
    // safe landing: no damage at all for 15 s (Resistance V), plus helpers for the place
    cmd(`effect give ${user} minecraft:resistance 15 4 true`)
    if (p.dim === 'the_nether') cmd(`effect give ${user} minecraft:fire_resistance 300 0 true`)
    if (land.water) { cmd(`effect give ${user} minecraft:water_breathing 600 0 true`); cmd(`effect give ${user} minecraft:night_vision 600 0 true`); cmd(`effect give ${user} minecraft:dolphins_grace 600 0 true`) }
    if (p.dim === 'the_end') cmd(`effect give ${user} minecraft:slow_falling 30 0 true`)
    trip = { p, user, at: Date.now() }
    if (land.water) {
      cmd(`execute in ${dim} run tp ${user} ${p.x + 0.5} 63 ${p.z + 0.5}`) // ocean surface, the place is below you
    } else if (land.under !== undefined || p.dim === 'the_nether') {
      const under = land.under !== undefined ? land.under : 110 // the nether has a roof: land under it
      cmd(`execute in ${dim} run spreadplayers ${p.x} ${p.z} 0 16 under ${under} false ${user}`) // any safe spot within 16 blocks
    } else {
      cmd(`execute in ${dim} run spreadplayers ${p.x} ${p.z} 0 16 false ${user}`)
    }
    setTimeout(() => cmd(`tp ${NAME} ${user}`), 2500) // the bot comes along...
    setTimeout(() => checkLanding(user), 6000) // ...and checks you landed well
    const o = playerEntity(user)
    const bot = getBot()
    const sameDim = bot && bot.game && bot.game.dimension && bot.game.dimension.replace('minecraft:', '') === p.dim
    const dist = o && sameDim ? Math.round(Math.hypot(p.x - o.position.x, p.z - o.position.z)) : null
    say(`Off to ${/^[aeiou]/.test(p.name) ? 'an' : 'a'} ${p.name} in the ${DIM_NAME[p.dim]} at ${p.x} ${p.z}${dist !== null ? ` (${dist} blocks away)` : ''}!${land.water ? ' It\'s underwater: you got water breathing!' : ''}`)
    if (land.note) say(land.note)
  }
  let trip = null

  // After landing: if you are inside blocks or have no floor, move you to the nearest open spot
  // (2 free blocks for your body, solid floor). Uses what the bot sees after it arrives.
  function checkLanding (user, tries = 0) {
    const bot = getBot()
    const o = playerEntity(user)
    if (!bot || !o) { if (tries < 2) setTimeout(() => checkLanding(user, tries + 1), 3000); return }
    const at = o.position.floored()
    const ok = q => {
      const f = bot.blockAt(q), h = bot.blockAt(q.offset(0, 1, 0)), b = bot.blockAt(q.offset(0, -1, 0))
      if (!f || !h || !b) return null // not loaded yet
      return f.boundingBox === 'empty' && h.boundingBox === 'empty' && !/lava|water/.test(f.name) && b.boundingBox === 'block' && !/lava|magma|fire|cactus/.test(b.name)
    }
    const here = ok(at)
    if (here === null) { if (tries < 2) setTimeout(() => checkLanding(user, tries + 1), 3000); return }
    if (here || (LANDING[trip && trip.p.name] || {}).water) return // fine (or swimming on purpose)
    for (let r = 1; r <= 12; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          for (let dz = -r; dz <= r; dz++) {
            if (Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) !== r) continue
            const q = at.offset(dx, dy, dz)
            if (ok(q)) { cmd(`tp ${user} ${q.x + 0.5} ${q.y} ${q.z + 0.5}`); say('Moved you to a safer spot nearby.'); return }
          }
        }
      }
    }
    say('I could not find a good spot here. Say "surface" to go up, or "travel anywhere" for another place.')
  }

  // the server found no safe spot at all (ocean, lava, void): put you above the place, slow falling
  function onServerMessage (m) {
    if (!trip || Date.now() - trip.at > 5000 || !/could not spread/i.test(m)) return
    const { p, user } = trip
    trip = null
    say(`No safe ground right at that ${p.name}. Dropping you in from above with slow falling...`)
    cmd(`effect give ${user} minecraft:slow_falling 30 0 true`)
    cmd(`execute in minecraft:${p.dim} run tp ${user} ${p.x + 0.5} ${p.dim === 'the_nether' ? 100 : 120} ${p.z + 0.5}`)
  }

  // ---------- main entry: returns true if the message was about traveling ----------
  function handle (user, text) {
    const t = ' ' + text.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ') + ' '
    if (/\b(what|which|how many) places\b|\bplaces (do )?you know\b|\blist (the )?places\b/.test(t)) {
      const c = counts()
      const total = Object.values(c).reduce((a, b) => a + b, 0)
      if (!total) { say('I don\'t know any places yet. The place scan has to run first.'); return true }
      say(`I know ${total} places in your world:`)
      const list = Object.entries(c).sort((a, b) => b[1] - a[1]).map(([n, k]) => `${k} ${n}`)
      for (let i = 0; i < list.length; i += 8) say(list.slice(i, i + 8).join(', '))
      return true
    }
    const travelWord = /\b(travel|trip|take me|teleport me|tp me|bring me|go to|goto|lets go|let's go|let s go|warp|visit|send me|explore)\b/.test(t)
    const anywhere = /\b(anywhere|anyplace|random|somewhere|surprise|any place|wherever)\b/.test(t)
    if (!travelWord) return false
    const names = wanted(t)
    if (!names && !anywhere) return false // not a place we know: let other parts try (cave, coordinates...)
    const all = load()
    if (!all.length) { say('I don\'t know any places yet. The place scan has to run first.'); return true }
    let pool = names ? all.filter(p => names.includes(p.name)) : all
    if (!pool.length) { say(`I don't know any ${names.join(' / ')} yet.`); return true }
    // "nearest" = the closest one in the dimension you're in
    if (/\b(nearest|closest|near|nearby|close)\b/.test(t)) {
      const o = playerEntity(user)
      const bot = getBot()
      const dim = bot && bot.game && bot.game.dimension ? bot.game.dimension.replace('minecraft:', '') : 'overworld'
      const here = pool.filter(p => p.dim === dim)
      if (o && here.length) pool = [here.sort((a, b) => Math.hypot(a.x - o.position.x, a.z - o.position.z) - Math.hypot(b.x - o.position.x, b.z - o.position.z))[0]]
    }
    // random: first pick a kind of place, then one of that kind (so 2000 shipwrecks don't win every time)
    const kinds = [...new Set(pool.map(p => p.name))]
    const kind = kinds[Math.floor(Math.random() * kinds.length)]
    const ofKind = pool.filter(p => p.name === kind)
    go(user, ofKind[Math.floor(Math.random() * ofKind.length)])
    return true
  }

  return { handle, onServerMessage, counts }
}
