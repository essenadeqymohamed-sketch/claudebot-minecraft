// =====================================================
//  ClaudeBot - MEGA version
//  Type "help" in Minecraft chat to see all commands.
// =====================================================

// Everything the bot prints also goes into bot.log (so Claude can read it without screenshots).
// The file starts fresh each time the bot starts.
{
  const fs = require('fs')
  const logFile = process.env.BOT_LOG || require('path').join(__dirname, process.env.BOT_NAME ? 'test-bot.log' : 'bot.log') // test bots don't overwrite the real log
  fs.writeFileSync(logFile, `=== bot started ${new Date().toLocaleString()} ===\n`)
  const write = (args) => { try { fs.appendFileSync(logFile, `[${new Date().toLocaleTimeString()}] ${args.map(a => typeof a === 'string' ? a : (a && a.stack) || JSON.stringify(a)).join(' ')}\n`) } catch (e) {} }
  const origLog = console.log, origErr = console.error
  console.log = (...a) => { origLog(...a); write(a) }
  console.error = (...a) => { origErr(...a); write(a) }
  process.on('exit', code => write([`=== bot stopped (code ${code}) ===`]))
}
const mineflayer = require('mineflayer')
const { Vec3 } = require('vec3')
const { understand } = require('./understand')
const makeBuilds = require('./builds')
const makeFinder = require('./finder')
const makeBrain = require('./brain')
const makeEnchanter = require('./enchant')
const makePotions = require('./potion')
const makeTravel = require('./travel')

// Pathfinder = walking brain. Optional: bot still works without it.
let pf = null
try {
  pf = require('mineflayer-pathfinder')
} catch (e) {
  console.log('>> mineflayer-pathfinder is not installed: walking commands are off.')
  console.log('>> To turn them on, stop the bot and run:  npm install mineflayer-pathfinder')
}
const { GoalNear, GoalFollow, GoalBlock } = pf ? pf.goals : {}

// Your settings (your Minecraft name...) are in config.json, which is NOT uploaded to GitHub.
// Copy config.example.json to config.json and put your name in it.
const CONFIG = (() => { try { return require('./config.json') } catch (e) { return {} } })()
const OWNER = process.env.BOT_OWNER || CONFIG.owner || 'YourMinecraftName'
const NAME = process.env.BOT_NAME || 'ClaudeBot'
const SAY_TO = process.env.BOT_SAY_TO || '@a' // who sees the bot's messages

let bot = null

// ---------- Message queue (so the server doesn't kick us for spam) ----------
const queue = []
let sending = false
function send (text) {
  queue.push(text)
  if (!sending) flush()
}
// Minecraft adds 20 "spam points" per message, removes 20 per second, and kicks above 200.
// We stay under 160, so short bursts go out instantly and long builds go about 1 per second.
let spam = 0
let spamTime = Date.now()
function flush () {
  if (queue.length === 0) { sending = false; return }
  sending = true
  const now = Date.now()
  spam = Math.max(0, spam - (now - spamTime) / 50) // 20 points per second
  spamTime = now
  if (spam + 20 > 160) { setTimeout(flush, 1050); return }
  spam += 20
  bot.chat(queue.shift())
  setTimeout(flush, 150)
}
// Sends a command right now, skipping the queue (used for follow teleports).
// Tested: the server does not kick for commands, even 8 per second.
// Sends ONE command and waits for the server's answer (for very big builds: no flooding,
// and we know if each command worked). Our own [ClaudeBot] messages are not answers.
let replyWaiter = null
function cmdWait (text, ms = 20000) {
  return new Promise(resolve => {
    if (!bot) return resolve('no bot')
    const t = setTimeout(() => { replyWaiter = null; resolve('timeout') }, ms)
    replyWaiter = m => { clearTimeout(t); replyWaiter = null; resolve(m) }
    try { bot.chat('/' + text) } catch (e) { clearTimeout(t); replyWaiter = null; resolve('not connected') }
  })
}
function cmdNow (text) {
  if (!bot) return false
  bot.chat('/' + text)
  return true
}
function say (text) {
  // Normal chat gets the bot kicked (chat_validation_failed), so we talk through a command instead
  send('/tellraw ' + SAY_TO + ' ' + JSON.stringify('[ClaudeBot] ' + String(text)))
}
function cmd (text) { send('/' + text) }

// ---------- Helpers ----------
function num (value, def, max) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return def
  return Math.min(n, max)
}
function playerEntity (name) {
  if (!bot || !bot.players) return null // not connected right now
  const p = bot.players[name]
  return p && p.entity
}
function basePos (user) {
  const e = playerEntity(user) || bot.entity
  return e.position.floored()
}
function needPath () {
  if (!pf) {
    say('I need my walking brain first! Run: npm install mineflayer-pathfinder')
    return false
  }
  return true
}
function nearestHostile (maxDist) {
  return bot.nearestEntity(e =>
    e !== bot.entity &&
    e.type !== 'player' &&
    (e.type === 'hostile' || e.kind === 'Hostile mobs') && e.isValid &&
    bot.entity.position.distanceTo(e.position) <= maxDist
  )
}

// ---------- Modules ----------
const builds = makeBuilds({ say, cmd })
const finder = makeFinder({ getBot: () => bot, say, cmd, playerEntity })
const brain = makeBrain({ say, OWNER })
const travel = makeTravel({ getBot: () => bot, say, cmd, playerEntity, NAME })
const potions = makePotions({ getBot: () => bot, say, cmd, playerEntity })
const mecca = require('./mecca')({ say })
let meccaBuilding = false
let meccaAbort = false
const cityMaker = require('./city')({ say })
let cityBuilding = false
let cityAbort = false
const enchanter = makeEnchanter({ getBot: () => bot, say, cmd, playerEntity, nearOwner: u => nearOwner(u) })

// Direction the player is looking, as a straight line (x or z)
function facing (user) {
  const e = playerEntity(user) || bot.entity
  const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw)
  return Math.abs(fx) > Math.abs(fz) ? { x: Math.sign(fx), z: 0 } : { x: 0, z: Math.sign(fz) }
}
// Bot only sees blocks near itself, so go to the player first if far away
async function nearOwner (user) {
  const e = playerEntity(user)
  if (e && e.position.distanceTo(bot.entity.position) < 24) return
  cmd(`tp ${bot.username} ${user}`)
  await new Promise(r => setTimeout(r, 2500))
}
const wait = ms => new Promise(r => setTimeout(r, ms))

// ---------- Timers / modes ----------
let jumpTimer = null
let animTimer = null
let animStop = null
let huntTimer = null
let guardTimer = null
let lightTimer = null
let followTimer = null
let digTimer = null

function stopAll () {
  clearTimeout(jumpTimer); clearInterval(animTimer); clearTimeout(animStop)
  clearInterval(huntTimer); clearInterval(guardTimer); clearInterval(lightTimer); clearInterval(followTimer); clearInterval(digTimer)
  jumpTimer = animTimer = animStop = huntTimer = guardTimer = lightTimer = followTimer = digTimer = null
  bot.clearControlStates()
  bot.creative.stopFlying() // gravity back on after follow/digger hovering
  if (pf) bot.pathfinder.setGoal(null)
}

function animate (everyMs, seconds, step) {
  clearInterval(animTimer); clearTimeout(animStop)
  animTimer = setInterval(step, everyMs)
  animStop = setTimeout(() => {
    clearInterval(animTimer); animTimer = null
    bot.setControlState('sneak', false)
  }, seconds * 1000)
}

// ---------- Builds ----------
function buildHouse (p) {
  const x = p.x + 3, y = p.y, z = p.z - 3
  say('Building a house next to you!')
  cmd(`fill ${x} ${y - 1} ${z} ${x + 6} ${y + 4} ${z + 6} oak_planks hollow`)
  cmd(`fill ${x} ${y} ${z + 3} ${x} ${y + 1} ${z + 3} air`)
  cmd(`setblock ${x + 6} ${y + 2} ${z + 3} glass`)
  cmd(`setblock ${x + 3} ${y + 2} ${z} glass`)
  cmd(`setblock ${x + 3} ${y + 2} ${z + 6} glass`)
  cmd(`setblock ${x + 3} ${y + 4} ${z + 3} glowstone`)
  cmd(`setblock ${x + 5} ${y} ${z + 5} crafting_table`)
  cmd(`setblock ${x + 5} ${y} ${z + 1} chest`)
  say('House done! The door is on the side facing you.')
}

function buildTower (p, h) {
  const x = p.x + 3, y = p.y, z = p.z
  say(`Building a tower of ${h} blocks!`)
  cmd(`fill ${x} ${y} ${z} ${x + 2} ${y + h - 1} ${z + 2} stone_bricks hollow`)
  cmd(`setblock ${x + 1} ${y + h} ${z + 1} lantern`)
}

function buildPyramid (p, n) {
  const x = p.x + 3, y = p.y, z = p.z - (n - 1)
  say(`Building a pyramid of size ${n}... (one layer per second)`)
  for (let i = 0; i < n; i++) {
    cmd(`fill ${x + i} ${y + i} ${z + i} ${x + 2 * n - 2 - i} ${y + i} ${z + 2 * n - 2 - i} sandstone`)
  }
  cmd(`setblock ${x + n - 1} ${y + n} ${z + n - 1} gold_block`)
}

function buildPool (p) {
  const x = p.x + 3, y = p.y, z = p.z - 4
  say('Building a pool!')
  cmd(`fill ${x} ${y - 4} ${z} ${x + 8} ${y - 1} ${z + 8} quartz_block`)
  cmd(`fill ${x + 1} ${y - 3} ${z + 1} ${x + 7} ${y - 1} ${z + 7} water`)
}

// Finds dark spots with solid floor near the player (using what the bot can see) and lights them
const recentTorches = []
function placeTorches (user, count, quiet = false) {
  const c = basePos(user)
  const spots = []
  for (let dx = -14; dx <= 14; dx++) {
    for (let dz = -14; dz <= 14; dz++) {
      for (let dy = -4; dy <= 4; dy++) {
        const here = bot.blockAt(c.offset(dx, dy, dz))
        const below = bot.blockAt(c.offset(dx, dy - 1, dz))
        if (!here || !below) continue
        if (here.name !== 'air' && here.name !== 'cave_air') continue
        if (below.boundingBox !== 'block' || /leaves|log|planks|wood|glass|ice/.test(below.name)) continue
        const dist = Math.sqrt(dx * dx + dz * dz)
        if (dist < 3) continue
        // dark = no lamp light nearby AND (no sky above OR it's night)
        const night = bot.time && bot.time.timeOfDay > 13000 && bot.time.timeOfDay < 23000
        const sky = here.skyLight === undefined ? 0 : here.skyLight
        const light = Math.max(here.light || 0, night ? 0 : sky)
        if (recentTorches.some(t => t.distanceTo(here.position) < 6)) continue
        spots.push({ p: here.position, light, dist })
      }
    }
  }
  // darkest first, then closest; keep torches at least 6 blocks apart
  spots.sort((a, b) => a.light - b.light || a.dist - b.dist)
  const chosen = []
  for (const s of spots) {
    if (chosen.length >= count) break
    if (s.light >= 8) break
    if (chosen.every(o => o.distanceTo(s.p) >= 6)) chosen.push(s.p)
  }
  if (!chosen.length) { if (quiet) return; say('Everything near you is already bright, or there is no floor to put torches on.'); return }
  if (!quiet) say(`Lighting up ${chosen.length} dark spots around you!`)
  for (const p of chosen) { cmd(`setblock ${p.x} ${p.y} ${p.z} torch`); recentTorches.push(p); if (recentTorches.length > 300) recentTorches.shift() }
}

// ---------- Actions ----------
async function mine (name) {
  if (!needPath()) return
  const b = bot.registry.blocksByName[name]
  if (!b) { say('I don\'t know the block "' + name + '". Try: oak_log, stone, dirt...'); return }
  const block = bot.findBlock({ matching: b.id, maxDistance: 32 })
  if (!block) { say('No ' + name + ' within 32 blocks.'); return }
  say('Going to mine ' + name + '...')
  await bot.pathfinder.goto(new GoalNear(block.position.x, block.position.y, block.position.z, 2))
  await bot.dig(block)
  say('Mined ' + name + '!')
}

function attackNow (t) {
  bot.lookAt(t.position.offset(0, (t.height || 1.8) * 0.8, 0), true)
  bot.attack(t)
}
// Hunt: fights mobs one after another until none are left nearby.
//   hunt()         -> every monster within 32 blocks
//   hunt('zombie') -> only that kind of mob (any mob: cows, phantoms, creepers...), within 48 blocks
// If it can't reach a mob by walking (flying, across water...) for 3 s, it teleports next to it.
function hunt (mob) {
  cmd(`item replace entity ${NAME} weapon.mainhand with netherite_sword`)
  const label = mob ? mob.replace(/_/g, ' ') : 'monster'
  const find = () => mob
    ? bot.nearestEntity(e => e.name === mob && e.isValid && bot.entity.position.distanceTo(e.position) <= 48)
    : nearestHostile(32)
  let target = null
  let kills = 0
  let idle = 0
  let chasingSince = 0
  // count only real deaths (a mob can also "disappear" when the bot teleports)
  const onDead = e => { if (mob ? e.name === mob : (e.type === 'hostile' || e.kind === 'Hostile mobs')) kills++ }
  bot.on('entityDead', onDead)
  say(mob ? `Going after every ${label} nearby!` : 'Hunting every monster nearby!')
  huntTimer = setInterval(() => {
    if (target && !target.isValid) target = null
    if (!target) {
      target = find()
      if (!target) {
        if (++idle > 6) {
          clearInterval(huntTimer); huntTimer = null
          bot.removeListener('entityDead', onDead)
          if (pf) bot.pathfinder.setGoal(null)
          say(kills ? `All clear! I killed ${kills} ${label}${kills > 1 ? 's' : ''}.` : `No ${label} nearby. Try: spawn 3 ${mob || 'zombie'}s`)
        }
        return
      }
      idle = 0
      chasingSince = Date.now()
      if (pf) bot.pathfinder.setGoal(new GoalFollow(target, 1), true)
    }
    const d = bot.entity.position.distanceTo(target.position)
    if (d < 3.5) { attackNow(target); chasingSince = Date.now(); return }
    if (Date.now() - chasingSince > 3000) { // stuck: jump right next to it
      const p = target.position
      cmdNow(`tp ${NAME} ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${(p.z + 1.5).toFixed(1)}`)
      chasingSince = Date.now()
    }
  }, 300)
}

// Protect: stays next to the owner and kills monsters that get near them
function toggleGuard (user) {
  if (guardTimer) {
    clearInterval(guardTimer); guardTimer = null
    if (pf) bot.pathfinder.setGoal(null)
    say('Bodyguard mode OFF.')
    return
  }
  cmd(`item replace entity ${NAME} weapon.mainhand with netherite_sword`)
  say('Bodyguard mode ON! I stay with you and kill any monster that comes close. Say "stop" to end.')
  let chasing = null
  guardTimer = setInterval(() => {
    const owner = playerEntity(user)
    if (!owner) { cmd(`tp ${NAME} ${user}`); return }
    if (chasing && (!chasing.isValid || chasing.position.distanceTo(owner.position) > 16)) chasing = null
    if (!chasing) {
      chasing = bot.nearestEntity(e => e.type === 'hostile' && e.position.distanceTo(owner.position) < 12)
      if (pf) bot.pathfinder.setGoal(chasing ? new GoalFollow(chasing, 1) : new GoalFollow(owner, 2), true)
    }
    if (chasing && bot.entity.position.distanceTo(chasing.position) < 3.5) attackNow(chasing)
    if (owner.position.distanceTo(bot.entity.position) > 30) cmd(`tp ${NAME} ${user}`)
  }, 400)
}

// Hover in place: no gravity, no drifting (the bot doesn't move itself while you fly)
function hover (on) {
  if (on) { bot.creative.startFlying(); bot.entity.velocity.set(0, 0, 0) } else bot.creative.stopFlying()
}

// Is this player in the air? (2 empty blocks under their feet)
function inAir (e) {
  const b1 = bot.blockAt(e.position.offset(0, -0.5, 0))
  const b2 = bot.blockAt(e.position.offset(0, -1.5, 0))
  return !!(b1 && b2 && b1.boundingBox === 'empty' && b2.boundingBox === 'empty')
}

// Follow:
//  - you walk  -> bot walks after you (pathfinder)
//  - you fly   -> the SERVER teleports the bot next to you (1 right, 2 behind you).
//                 The bot never moves itself in the air, so the server never pulls it back
//                 (that pulling back was the "comes and goes back" bug).
//  - you land  -> after 1 second on the ground the bot drops down and walks again.
function startFollow (user) {
  let mode = '' // 'walk' or 'fly'
  let groundSince = 0
  let lastTp = 0
  followTimer = setInterval(() => {
    const o = playerEntity(user)
    if (!o) { if (Date.now() - lastTp > 2000) { cmdNow(`tp ${NAME} ${user}`); lastTp = Date.now() } return }
    const me = bot.entity.position
    const dist = o.position.distanceTo(me)
    const ownerInAir = inAir(o)

    if (mode !== 'fly' && (ownerInAir || o.position.y - me.y > 3)) {
      mode = 'fly'
      bot.pathfinder.setGoal(null)
      hover(true)
    }

    if (mode === 'fly') {
      bot.entity.velocity.set(0, 0, 0)
      groundSince = ownerInAir ? 0 : (groundSince || Date.now())
      if (groundSince && Date.now() - groundSince > 1000) {
        hover(false) // fall down next to you, then walk
        mode = ''
        groundSince = 0
        return
      }
      // Teleport spot is 2.2 blocks from you; it only teleports again once you're 4.5+ blocks away,
      // so small drifting doesn't cause nonstop teleports. Up to 5 per second when you really fly.
      if (dist > 4.5 && Date.now() - lastTp > 200 && cmdNow(`execute at ${user} run tp ${NAME} ^1 ^ ^-2 facing entity ${user}`)) lastTp = Date.now()
      return
    }

    if (dist > 24 && Date.now() - lastTp > 2000) { cmdNow(`tp ${NAME} ${user}`); lastTp = Date.now(); return }
    if (mode !== 'walk') {
      bot.pathfinder.setGoal(new GoalFollow(o, 2), true)
      mode = 'walk'
    }
  }, 150)
}

// Digger mode: the bot holds the strongest enchanted pickaxe and walks ~3 blocks AHEAD of you,
// swinging it, while a 3 wide x 3 high tunnel is cleared from right in front of you to 5 blocks
// ahead, wherever you walk. Clearing uses /fill (instant, so it keeps up even when you sprint)
// and only touches blocks a tool can mine, so bedrock, water and lava stay. Look clearly down
// while walking = stairs down, clearly up = stairs up. Say "digger" again (or "stop") to end.
// (Old version dug block by block: too slow when walking, it skipped slices and left walls.)
const DIG_TAGS = ['#minecraft:mineable/pickaxe', '#minecraft:mineable/shovel', '#minecraft:mineable/axe', '#minecraft:mineable/hoe', '#minecraft:replaceable']
const DIG_AHEAD = 5
function toggleDigger (user) {
  if (digTimer) {
    clearInterval(digTimer); digTimer = null
    hover(false)
    if (pf) bot.pathfinder.setGoal(null)
    say('Digger mode OFF.')
    return
  }
  clearInterval(followTimer); followTimer = null
  clearInterval(lightTimer); lightTimer = null
  if (pf) bot.pathfinder.setGoal(null)
  const best = enchanter.plan('netherite_pickaxe', [], 'max', false).enchants
  const list = [...best].map(([n, l]) => `${n}:${l}`).join(',')
  cmd(`item replace entity ${NAME} weapon.mainhand with netherite_pickaxe[enchantments={${list}}]`)
  say('Digger mode ON! I walk ahead of you with a maxed netherite pickaxe and dig a 3x3 tunnel wherever you go. Look straight down = stairs down, straight up = stairs up. Say "digger" again to stop.')
  let d = null // current direction, kept until you clearly turn
  let lastKey = ''
  hover(true) // the bot floats along the tunnel instead of falling into holes
  digTimer = setInterval(() => {
    const o = playerEntity(user)
    if (!o) { cmdNow(`tp ${NAME} ${user}`); return }
    // direction along x or z; only switch when you have clearly turned (more than ~55 degrees)
    const fx = -Math.sin(o.yaw), fz = -Math.cos(o.yaw)
    const ax = Math.abs(fx), az = Math.abs(fz)
    if (!d || (d.x !== 0 && az > ax * 1.5) || (d.z !== 0 && ax > az * 1.5) || (d.x !== 0 && Math.sign(fx) !== d.x && ax > 0.5) || (d.z !== 0 && Math.sign(fz) !== d.z && az > 0.5)) {
      d = ax > az ? { x: Math.sign(fx), z: 0 } : { x: 0, z: Math.sign(fz) }
    }
    const side = { x: d.z !== 0 ? 1 : 0, z: d.x !== 0 ? 1 : 0 }
    const dy = o.pitch < -0.85 ? -1 : o.pitch > 0.85 ? 1 : 0 // ~50 degrees: clearly looking down / up
    const you = o.position.floored()

    // clear the tunnel from 1 to DIG_AHEAD blocks in front of you (stairs: one step per block)
    const key = `${you}|${d.x},${d.z}|${dy}`
    if (key !== lastKey) {
      lastKey = key
      for (let k = 1; k <= DIG_AHEAD; k++) {
        const y = you.y + dy * k
        const x = you.x + d.x * k, z = you.z + d.z * k
        if (!sliceHasBlocks(x, y, z, side)) continue
        for (const tag of DIG_TAGS) cmdNow(`fill ${x - side.x} ${y} ${z - side.z} ${x + side.x} ${y + 2} ${z + side.z} air replace ${tag}`)
      }
    }
    // the bot: 3 blocks ahead of you, in the tunnel, facing the way you go, swinging the pickaxe
    const spot = o.position.offset(d.x * 3, dy * 3, d.z * 3)
    if (spot.distanceTo(bot.entity.position) > 0.9) {
      cmdNow(`tp ${NAME} ${spot.x.toFixed(2)} ${spot.y.toFixed(2)} ${spot.z.toFixed(2)} facing ${(spot.x + d.x * 5).toFixed(2)} ${(spot.y + 1.2 + dy * 5).toFixed(2)} ${(spot.z + d.z * 5).toFixed(2)}`)
    }
    if (o.position.distanceTo(o.lastDigPos || o.position) > 0.3 || Math.random() < 0.3) bot.swingArm('right')
    o.lastDigPos = o.position.clone()
  }, 150)
}

// Is there anything solid (not water/lava/bedrock) in this 3x3 slice? Saves useless commands.
function sliceHasBlocks (x, y, z, side) {
  for (let h = 0; h <= 2; h++) {
    for (let s = -1; s <= 1; s++) {
      const b = bot.blockAt(new Vec3(x + side.x * s, y + h, z + side.z * s))
      if (!b) return true // not loaded yet: try anyway
      if (b.name === 'air' || b.name === 'cave_air' || /water|lava|bedrock|barrier/.test(b.name)) continue
      return true
    }
  }
  return false
}

// Auto-torches: the bot walks a few blocks IN FRONT of you, holding torches, and places
// them by hand (looks at the spot, swings, places) wherever it's dark. Say it again to stop.
function isDark (here) {
  const night = bot.time && bot.time.timeOfDay > 13000 && bot.time.timeOfDay < 23000
  const sky = here.skyLight === undefined ? 0 : here.skyLight
  return Math.max(here.light || 0, night ? 0 : sky) < 8
}
// A dark floor spot the bot can reach from where it stands, away from other torches
function darkSpotInReach () {
  const me = bot.entity.position.floored()
  const torchIds = ['torch', 'wall_torch'].map(n => bot.registry.blocksByName[n]).filter(Boolean).map(b => b.id)
  const torches = bot.findBlocks({ matching: torchIds, maxDistance: 12, count: 100 }).concat(recentTorches)
  let best = null
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let dy = -2; dy <= 1; dy++) {
        const p = me.offset(dx, dy, dz)
        const d = Math.hypot(dx, dz)
        if (d < 1.5 || d > 3.5) continue // not where the bot stands, not out of reach
        const here = bot.blockAt(p), below = bot.blockAt(p.offset(0, -1, 0))
        if (!here || !below || here.boundingBox !== 'empty' || here.name.includes('water') || here.name.includes('lava')) continue
        if (below.boundingBox !== 'block' || /leaves|glass|ice/.test(below.name)) continue
        if (!isDark(here)) continue
        if (torches.some(t => t.distanceTo(p) < 6)) continue
        if (!bot.canSeeBlock(below)) continue // not behind a wall
        if (!best || d < best.d) best = { p, below, d }
      }
    }
  }
  return best
}

function toggleAutoLight (user) {
  if (lightTimer) {
    clearInterval(lightTimer); lightTimer = null
    if (pf) bot.pathfinder.setGoal(null)
    say('Auto-torches OFF.')
    return
  }
  clearInterval(followTimer); followTimer = null // walking in front replaces follow
  cmd(`item replace entity ${NAME} weapon.mainhand with torch 64`)
  say('Auto-torches ON! I walk in front of you and light up the dark. Say "autolight" again to stop.')
  let busy = false
  let lastGoal = null
  let placed = 0
  lightTimer = setInterval(async () => {
    if (busy) return
    const o = playerEntity(user)
    if (!o) { cmdNow(`tp ${NAME} ${user}`); return }
    if (o.position.distanceTo(bot.entity.position) > 20) { cmdNow(`tp ${NAME} ${user}`); return }
    // walk to a spot 4 blocks in front of you (where you're looking)
    const ahead = o.position.offset(-Math.sin(o.yaw) * 4, 0, -Math.cos(o.yaw) * 4)
    if (pf && (!lastGoal || lastGoal.distanceTo(ahead) > 1.5)) {
      bot.pathfinder.setGoal(new GoalNear(ahead.x, ahead.y, ahead.z, 1), false)
      lastGoal = ahead
    }
    const spot = darkSpotInReach()
    if (!spot) return
    busy = true
    try {
      let torch = bot.inventory.items().find(i => i.name === 'torch')
      if (!torch) { cmd(`item replace entity ${NAME} weapon.mainhand with torch 64`); busy = false; return }
      if (!bot.heldItem || bot.heldItem.name !== 'torch') await bot.equip(torch, 'hand')
      await bot.lookAt(spot.p.offset(0.5, 0.1, 0.5), true)
      await bot.placeBlock(spot.below, new Vec3(0, 1, 0))
      placed++
      console.log(`>> placed torch #${placed} at ${spot.p}`)
    } catch (e) {
      console.log('>> could not place torch:', e.message)
    }
    recentTorches.push(spot.p) // don't retry the same spot either way
    if (recentTorches.length > 300) recentTorches.shift()
    busy = false
  }, 250)
}

const jokes = [
  'Why don\'t creepers have friends? They always blow up the conversation.',
  'Diamonds are forever. Unless you fall in lava.',
  'Bot math: 1 bot + 1 creeper = 0 bot.',
  'I asked an enderman for directions. He just stared at me and left.',
  'My favorite function: f(x) = mine(x) + craft(x). It is continuous on [day, night].'
]

const helpLines = [
  'Just talk to me normally! Examples: "build a huge castle", "find diamonds", "take me to a village", "protect me".',
  'CITY: city (random) or city 42 = a whole 2000x2000 city in front of you, 100+ different ones. "stop" pauses, "city continue" finishes it later. "city info 42" tells what it is.',
  'BUILD: castle, mansion, bridge, wall, farm, arena, lighthouse, tree, skyscraper, house, tower, pyramid, pool, flatten (add small/big/huge or a number)',
  'TRAVEL: let us travel anywhere, take me to a warden city, nearest village, take me to a nether fortress, end city, what places do you know',
  'FIND: find <diamonds/iron/wood...>, collect <n> <thing>, take me there, cave, where is <village/temple/desert...>, go to <place>',
  'FIGHT: kill <mob> ("kill all the zombies", "kill cows instantly"), hunt, protect, hold <item>, armor | LIGHT: torches [n], autolight',
  'POTIONS: "strength potion", "splash healing", "64 arrows of slowness", "op speed potion", "god potion", "make me invisible", "heal me", "clear my effects", "how do i brew strength", "brewing guide", "brewing kit"',
  'ENCHANT: "maxed sword", "maxed armor", "everything maxed", "op bow", "pickaxe with silk touch", "sword without knockback", "enchant what im holding maxed", "book with mending", "what does mending do", "best enchantments for boots"',
  'MOVE: come, follow, stop, goto x y z, tp, fly [h], land, surface | DIG: digger (3x3 tunnel ahead of you, look down/up = stairs), stop digging',
  'MODES: survival / creative / adventure / spectator = YOU. "you survival" / "you creative" = the BOT',
  'WORLD: day, night, clear, rain, thunder, give me <item> [n], summon <mob> [n], lightning, fire',
  'FUN: dance, spin, jump, wave, joke, fact, riddle, trivia, math, guess the number, rps, coin, dice | remember <thing>, my name is <name> | bye'
]

// ---------- Claude look ----------
// Real skins need a paid account (the bot is offline mode), so instead: leather armor dyed
// Claude orange (#D97757 = 14251863) and an orange name with a star, using a team.
const CLAUDE_ORANGE = 14251863
function claudeLook () {
  for (const [slot, item] of [['armor.head', 'leather_helmet'], ['armor.chest', 'leather_chestplate'], ['armor.legs', 'leather_leggings'], ['armor.feet', 'leather_boots']]) {
    cmd(`item replace entity ${NAME} ${slot} with ${item}[dyed_color=${CLAUDE_ORANGE},unbreakable={}]`)
  }
  cmd('team add claudebot')
  cmd('team modify claudebot color gold')
  cmd('team modify claudebot prefix {text:"✦ ",color:"#D97757"}')
  cmd(`team join claudebot ${NAME}`)
}

// ---------- Command brain ----------
const FILLER = new Set(['me', 'the', 'a', 'an', 'some', 'is', 'are', 'nearest', 'closest', 'please', 'pls', 'for', 'to', 'of', 'any', 'more'])
// "diamonds" -> diamond, "diamond sword" -> diamond_sword (checks the game's real names)
function realName (words, table) {
  const reg = bot.registry[table]
  const joined = words.join('_').toLowerCase()
  for (const n of [joined, joined.replace(/es$/, ''), joined.replace(/s$/, '')]) if (n && reg[n]) return n
  return joined || null
}
async function handle (user, c, args) {
  if (['find', 'collect', 'where', 'travel', 'give', 'summon'].includes(c)) args = args.filter(a => !FILLER.has(a.toLowerCase()))
  switch (c) {
    case 'help': helpLines.forEach(say); break
    case 'hi': case 'hello': case 'salam': brain.greet(); break

    // MOVE
    case 'come': {
      if (!needPath()) break
      const e = playerEntity(user)
      if (!e) { say('Too far to see you, teleporting!'); cmd(`tp ${NAME} ${user}`); break }
      stopAll()
      bot.pathfinder.setGoal(new GoalNear(e.position.x, e.position.y, e.position.z, 1))
      say('Coming!')
      break
    }
    case 'follow': {
      if (!needPath()) break
      stopAll()
      startFollow(user)
      say('Following you! I walk when you walk and fly when you fly. Type stop to stop.')
      break
    }
    case 'goto': {
      if (!needPath()) break
      const [x, y, z] = args.map(Number)
      if ([x, y, z].some(v => !Number.isFinite(v))) { say('Usage: goto x y z'); break }
      stopAll()
      bot.pathfinder.setGoal(new GoalBlock(x, y, z))
      say(`Going to ${x} ${y} ${z}`)
      break
    }
    case 'tp': cmd(`tp ${NAME} ${user}`); break
    case 'stop': stopAll(); meccaAbort = true; cityAbort = true; say('Stopped everything.'); break
    case 'fly': {
      const h = num(args[0], 10, 100)
      bot.creative.startFlying()
      say(`Flying up ${h} blocks!`)
      await bot.creative.flyTo(bot.entity.position.offset(0, h, 0))
      break
    }
    case 'land': bot.creative.stopFlying(); say('Landing...'); break

    // FUN
    case 'jump': {
      const s = num(args[0], 0.5, 120)
      clearTimeout(jumpTimer)
      bot.setControlState('jump', true)
      jumpTimer = setTimeout(() => bot.setControlState('jump', false), s * 1000)
      if (s > 1) say(`Jumping for ${s} seconds!`)
      break
    }
    case 'spin': {
      const s = num(args[0], 5, 60)
      let yaw = bot.entity.yaw
      animate(50, s, () => { yaw += 0.35; bot.look(yaw, 0, true) })
      say('Weeeee!')
      break
    }
    case 'dance': {
      const s = num(args[0], 10, 120)
      let yaw = bot.entity.yaw
      let down = false
      animate(300, s, () => {
        down = !down
        yaw += Math.PI / 2
        bot.setControlState('sneak', down)
        bot.look(yaw, 0, true)
        bot.swingArm('right')
      })
      say('Dance time!')
      break
    }
    case 'wave': {
      let n = 0
      const t = setInterval(() => { bot.swingArm('right'); if (++n >= 8) clearInterval(t) }, 200)
      say('Hello there!')
      break
    }
    case 'sneak': bot.setControlState('sneak', true); break
    case 'stand': bot.setControlState('sneak', false); break
    case 'look': {
      const e = playerEntity(user)
      if (e) bot.lookAt(e.position.offset(0, 1.6, 0))
      break
    }

    // BUILD
    case 'house': buildHouse(basePos(user)); break
    case 'tower': buildTower(basePos(user), sizeArg(args, 15, 4, 100)); break
    case 'pyramid': buildPyramid(basePos(user), sizeArg(args, 8, 3, 30)); break
    case 'pool': buildPool(basePos(user)); break

    // FIGHT / MINE
    case 'hunt': stopAll(); hunt(); break
    case 'kill': {
      // kill zombie / kill all creepers / kill zombies instantly
      const words = args.map(a => a.toLowerCase()).filter(a => !['all', 'the', 'every', 'those', 'that', 'them', 'nearby', 'near', 'me', 'instantly', 'now', 'fast'].includes(a))
      if (!words.length) { stopAll(); hunt(); break }
      const mob = realName(words, 'entitiesByName')
      if (!bot.registry.entitiesByName[mob]) { say(`I don't know the mob "${words.join(' ')}". Try: kill zombie`); break }
      if (mob === 'player') { say('I only fight mobs, not players!'); break }
      if (args.some(a => /^(instantly|now|fast)$/i.test(a))) {
        cmd(`execute at ${user} run kill @e[type=minecraft:${mob},distance=..64]`)
        say(`Zapped every ${mob.replace(/_/g, ' ')} within 64 blocks!`)
        break
      }
      stopAll()
      hunt(mob)
      break
    }
    case 'guard': case 'protect': stopAll(); toggleGuard(user); break
    case 'autolight': toggleAutoLight(user); break
    case 'digger': case 'dig': // "digger" toggles, "digger off" stops
      if (args[0] && !/^(on|off|start|stop|end|mode)$/i.test(args[0])) return false // "dig diamonds" = collecting, not digger
      if (args[0] && /^(off|stop|end)$/i.test(args[0])) { if (digTimer) toggleDigger(user); else say('Digger mode is already off.'); break }
      if (args[0] && /^(on|start)$/i.test(args[0]) && digTimer) { say('Digger mode is already on!'); break }
      toggleDigger(user)
      break

    // GAME MODES: "survival" = you, "you survival" = the bot
    case 'survival': case 'creative': case 'adventure': case 'spectator': {
      const self = args.some(a => /^(you|yourself|bot|self|me_bot)$/i.test(a))
      const who = self ? NAME : user
      cmd(`gamemode ${c} ${who}`)
      if (self) say(c === 'survival' ? "I'm in SURVIVAL now. I can get hurt and digging takes real time!" : `I'm in ${c.toUpperCase()} now.`)
      else say(`You're in ${c.toUpperCase()} mode now!`)
      break
    }
    case 'hold': {
      if (!args[0]) { say('Usage: hold diamond_sword'); break }
      cmd(`item replace entity ${NAME} weapon.mainhand with ${args[0]}`)
      break
    }
    case 'outfit': case 'skin': claudeLook(); say('Back in my Claude orange!'); break
    case 'armor':
      cmd(`item replace entity ${NAME} armor.head with diamond_helmet`)
      cmd(`item replace entity ${NAME} armor.chest with diamond_chestplate`)
      cmd(`item replace entity ${NAME} armor.legs with diamond_leggings`)
      cmd(`item replace entity ${NAME} armor.feet with diamond_boots`)
      say('Suited up!')
      break
    case 'mine':
      if (!args[0]) { say('Usage: mine oak_log'); break }
      stopAll()
      await mine(args[0].toLowerCase())
      break

    // WORLD
    case 'day': cmd('time set day'); break
    case 'night': cmd('time set night'); break
    case 'clear': cmd('weather clear'); break
    case 'rain': cmd('weather rain'); break
    case 'thunder': cmd('weather thunder'); break
    case 'give': {
      // give me diamond 64
      const n = num(args.find(a => Number(a) > 0), 1, 6400)
      const item = realName(args.filter(a => !(Number(a) > 0)), 'itemsByName')
      if (!item) { say('Usage: give me diamond 64'); break }
      cmd(`give ${user} ${item} ${n}`)
      break
    }
    case 'summon': {
      const mob = realName(args.filter(a => !(Number(a) > 0)), 'entitiesByName')
      if (!mob) { say('Usage: summon pig 3'); break }
      const n = num(args.find(a => Number(a) > 0), 1, 20)
      for (let i = 0; i < n; i++) cmd(`execute at ${user} run summon ${mob} ~${i % 3} ~ ~${3 + Math.floor(i / 3)}`)
      break
    }
    case 'lightning': cmd(`execute at ${user} run summon lightning_bolt ~6 ~ ~`); break

    // INFO
    case 'seed': cmd('seed'); break // the answer comes back as a server message (see messagestr)
    case 'pos': {
      const p = bot.entity.position.floored()
      say(`I am at ${p.x} ${p.y} ${p.z}`)
      break
    }
    case 'coords': {
      const e = playerEntity(user)
      if (!e) { say('I can\'t see you.'); break }
      const p = e.position.floored()
      say(`You are at ${p.x} ${p.y} ${p.z}`)
      break
    }
    case 'inv': {
      const items = bot.inventory.items().map(i => i.count + ' ' + i.name)
      say(items.length ? 'I have: ' + items.join(', ') : 'My inventory is empty.')
      break
    }
    case 'drop':
      for (const it of bot.inventory.items()) await bot.tossStack(it)
      say('Dropped everything!')
      break

    // GAMES
    case 'rps': {
      const options = ['rock', 'paper', 'scissors']
      const you = (args[0] || '').toLowerCase()
      if (!options.includes(you)) { say('Usage: rps rock / rps paper / rps scissors'); break }
      const me = options[Math.floor(Math.random() * 3)]
      const beats = { rock: 'scissors', paper: 'rock', scissors: 'paper' }
      const result = you === me ? 'Draw!' : beats[you] === me ? 'You win!' : 'I win!'
      say(`You: ${you} | Me: ${me} -> ${result}`)
      break
    }
    case 'coin': say(Math.random() < 0.5 ? 'Heads!' : 'Tails!'); break
    case 'dice': say('Rolled a ' + (1 + Math.floor(Math.random() * 6))); break
    case 'joke': say(jokes[Math.floor(Math.random() * jokes.length)]); break

    case 'bye': say('Bye! See you next time.'); quitting = true; setTimeout(() => bot.quit(), 1500); break

    case 'torches': case 'light': await nearOwner(user); placeTorches(user, num(args[0], 8, 30)); break

    // BIG BUILDS (castle big, mansion 31, bridge 60 ...)
    case 'mecca': case 'haram': case 'kaaba': {
      if (meccaBuilding) { say('I am already building it! Say "stop" to cancel.'); break }
      const o = playerEntity(user) || bot.entity
      const d = facing(user)
      const { C, Y } = mecca.plan(o.position, d)
      if (Y > 230) { say('Too high up here for the minarets and the clock tower. Go lower and ask again!'); break }
      meccaBuilding = true
      meccaAbort = false
      const t0 = Date.now()
      try {
        const r = await mecca.build({ run: c => cmdWait(c), C, d, Y, user, isAborted: () => meccaAbort })
        const v = mecca.viewSpot(C, d, Y)
        cmd(`tp ${user} ${v.x} ${v.y} ${v.z} facing ${v.lx} ${v.ly} ${v.lz}`)
        say(`Al-Masjid al-Haram is done! ${r.count} commands in ${Math.round((Date.now() - t0) / 60000)} min. You are on the Mataf, facing the Kaaba.`)
        if (r.errors) console.log(`>> mecca finished with ${r.errors} errors`)
      } catch (e) {
        say(e.message === 'aborted' ? 'Building stopped.' : 'Building failed: ' + e.message)
      }
      meccaBuilding = false
      break
    }
    case 'city': case 'town': {
      if (args[0] === 'info') {
        const n = Math.max(1, Math.floor(Number(args[1])) || 1)
        const c = cityMaker.generate(n, 0, 0, 64, 'north')
        say(`City #${n} is "${c.name}": ${c.theme} style, landmark: ${c.landmark}, ${c.blocks} city blocks${c.canals ? ', ' + c.canals + ' canal(s)' : ''}.`)
        break
      }
      if (cityBuilding) { say('I am already building a city! Say "stop" to pause it.'); break }
      const progressFile = require('path').join(__dirname, 'city-progress.json')
      let resume = null
      if (['continue', 'resume', 'finish'].includes(args[0])) {
        try { resume = JSON.parse(require('fs').readFileSync(progressFile, 'utf8')) } catch (e) {}
        if (!resume) { say('There is no stopped city to continue.'); break }
      }
      const o = playerEntity(user) || bot.entity
      if (!String(bot.game.dimension).includes('overworld')) { say('Cities only work in the overworld.'); break }
      const Y = Math.floor(o.position.y)
      if (Y < -40 || Y > 200) { say('Stand somewhere between y -40 and y 200 so the towers fit, then ask again.'); break }
      const worldDir = cityMaker.findWorld(process.env.BOT_WORLD || CONFIG.world)
      if (!worldDir) { say('I could not find your world folder. Put "world": "C:\\\\path\\\\to\\\\saves\\\\YourWorld" in config.json.'); break }
      const n = resume ? resume.num : Number(args[0]) >= 1 ? Math.floor(Number(args[0])) : 1 + Math.floor(Math.random() * 100)
      cityBuilding = true
      cityAbort = false
      const d = facing(user)
      if (!resume) say(`Building city #${n} (2000 x 2000 blocks) in front of you. This takes a while and the game may lag a bit. Say "stop" to pause, "city continue" to finish it later.`)
      const saveState = s => { try { require('fs').writeFileSync(progressFile, JSON.stringify(s)) } catch (e) {} }
      try {
        const r = await cityMaker.build({ num: n, pos: o.position, d, run: c => cmdWait(c, 60000), isAborted: () => cityAbort, user, worldDir, botName: NAME, gameMode: bot.game.gameMode, resume, saveState })
        try { require('fs').unlinkSync(progressFile) } catch (e) {}
        const [gx, gz] = r.city.gate, [cx, cz] = r.city.center
        cmd(`tp ${user} ${gx + 0.5} ${r.Y} ${gz + 0.5} facing ${cx} ${r.Y + 20} ${cz}`)
        say(`Welcome to ${r.city.name} (city #${r.num})! Built in ${r.minutes} min. Walk straight ahead to reach the ${r.city.landmark}.`)
        if (r.errors) console.log(`>> city finished with ${r.errors} errors`)
      } catch (e) {
        if (e.message === 'aborted') say('City paused. Say "city continue" any time to finish it (even after a restart).')
        else if (e.message !== 'disconnected') say('City failed: ' + e.message + ' - say "city continue" to try again.')
        console.log('>> city stopped:', e.message)
      }
      cityBuilding = false
      break
    }
    case 'castle': case 'mansion': case 'bridge': case 'wall': case 'farm': case 'arena':
    case 'lighthouse': case 'tree': case 'skyscraper': case 'flatten':
      builds[c](basePos(user), facing(user), args.map(a => a.toLowerCase()))
      break

    // FIND / COLLECT / TRAVEL
    case 'find': if (!args[0]) { say('Usage: find diamonds'); break } await nearOwner(user); await finder.find(user, args.join('_').toLowerCase()); break
    case 'collect': {
      const n = args.find(a => Number(a) > 0)
      const what = args.filter(a => !(Number(a) > 0)).join('_').toLowerCase()
      if (!what) { say('Usage: collect 10 diamonds'); break }
      await nearOwner(user)
      await finder.collect(user, what, num(n, 10, 64))
      break
    }
    case 'takeme': finder.takeMe(user); break
    case 'cave': await nearOwner(user); await finder.cave(user); break
    case 'where': case 'travel': {
      const place = finder.placeOf(args.join('_').toLowerCase())
      if (!place) { say('I can find: village, temple, mansion, stronghold, monument, outpost, shipwreck, ancient city, desert, jungle, snow, cherry, mushroom...'); break }
      finder.locate(user, place, c === 'travel')
      break
    }

    // GAMES & FUN
    case 'guess': brain.games.guess(); break
    case 'riddle': brain.games.riddle(); break
    case 'trivia': case 'quiz': brain.games.trivia(); break
    case 'math': brain.games.math(); break
    case 'fact': brain.games.fact(); break
    case '8ball': brain.games.eightball(); break

    case 'surface': // only you and the bot, never other players
      cmd(`execute at ${user} run spreadplayers ~ ~ 0 1 false ${user}`)
      cmd(`tp ${NAME} ${user}`)
      say('Up to the surface!')
      break
    case 'fire': {
      // ring of fire 3 blocks out, only on non-flammable ground
      for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) {
        cmd(`execute at ${user} positioned ~${dx} ~ ~${dz} if block ~ ~ ~ air unless block ~ ~-1 ~ #minecraft:logs unless block ~ ~-1 ~ #minecraft:planks unless block ~ ~-1 ~ air run setblock ~ ~ ~ fire`)
      }
      say('Fire!')
      break
    }

    // Make the bot talk: say Hello everyone
    case 'say': if (args.length) say(args.join(' ')); break

    default: return false // not a known command
  }
  return true
}

// ---------- Start + auto-reconnect ----------
function start () {
  queue.length = 0
  sending = false
  stopAllSafe()

  bot = mineflayer.createBot({
    host: 'localhost',
    port: Number(process.env.BOT_PORT || 25565),
    username: NAME,
    auth: 'offline',
    version: '26.1'
  })
  if (pf) bot.loadPlugin(pf.pathfinder)

  bot.once('spawn', () => {
    if (pf) {
      const moves = new pf.Movements(bot)
      moves.allowSprinting = true
      bot.pathfinder.setMovements(moves)
    }
    console.log('>> ClaudeBot is in the game! (you can also type commands here in PowerShell)')
    say('Online! Type help to see everything I can do.')
    cmd(`tp ${NAME} ${OWNER}`)
    claudeLook()
  })

  bot.on('chat', (user, message, translate) => {
    if (user === bot.username) return
    if (!bot.players[user]) return // not a real player (for example our own /tellraw text)
    // "[Name: Gave 1 ...]" = the server reporting a command someone ran, NOT them talking
    if (translate && /admin|announcement|emote/.test(translate)) return
    console.log(`<${user}> ${message}`)
    run(user, message)
  })

  // Command results (like /locate) so Claude can read them in the log
  bot.on('messagestr', (m, position) => {
    if (position !== 'system') return
    if (replyWaiter && !m.startsWith('[') && !/joined the game|left the game|has made the advancement/.test(m)) replyWaiter(m)
    console.log('>> SERVER: ' + m)
    finder.onServerMessage(m)
    travel.onServerMessage(m)
    if (m.startsWith('Seed: [')) say('Your world ' + m)
    brain.onServerMessage(m)
  })
  bot.on('playerJoined', (p) => { if (p.username === OWNER && bot.entity) setTimeout(() => { brain.greet(); cmd(`tp ${NAME} ${OWNER}`) }, 3000) })
  bot.on('death', () => say('I died... respawning!'))
  bot.on('kicked', (reason) => console.log('KICKED:', JSON.stringify(reason)))
  bot.on('error', (err) => console.log('ERROR:', err.message))
  bot.on('end', () => {
    if (quitting) { console.log('>> Bye!'); process.exit(0) }
    stopAllSafe() // stop follow/torch/guard loops: they would crash without a connection
    console.log('>> Bot disconnected. Reconnecting in 5 seconds...')
    setTimeout(start, 5000)
  })
}

function stopAllSafe () {
  clearTimeout(jumpTimer); clearInterval(animTimer); clearTimeout(animStop)
  clearInterval(huntTimer); clearInterval(guardTimer); clearInterval(lightTimer); clearInterval(followTimer); clearInterval(digTimer)
  jumpTimer = animTimer = animStop = huntTimer = guardTimer = lightTimer = followTimer = digTimer = null
}

// Runs one chat line. Short lines starting with a command word run directly (fast path);
// anything else goes through understand.js, which picks out key words offline.
async function run (user, message) {
  console.log(`>> heard <${user}> ${message}`)
  const words = message.trim().split(/\s+/)
  const c = (words[0] || '').toLowerCase()
  if (!c) return
  try {
    const owner = user === OWNER
    // 1. a game is running and this is an answer
    if (owner && brain.gameAnswer(message, understand(message, lookups, { typos: false }).length > 0)) return
    // 1b. enchanting ("maxed sword", "bow with infinity", "what does mending do")
    if (owner && travel.handle(user, message)) return // travel to known places of this world
    if (owner && potions.handle(user, message)) return // potions & effects
    if (owner && await enchanter.handle(user, message)) return
    // 2. short message that starts with a command word: run it directly
    if (words.length <= 4 && await handle(user, c, words.slice(1))) return
    if (!owner) return // only the owner gets the smart understanding
    // 3. memory ("remember...", "my name is...")
    if (brain.memoryTalk(message)) return
    // 4. find commands inside the sentence
    const cmds = understand(message, lookups)
    console.log('>> understood:', JSON.stringify(message), '->', cmds.join(' | ') || '(nothing)')
    if (cmds.length) {
      for (const line of cmds) {
        const w = line.split(' ')
        await handle(user, w[0], w.slice(1))
      }
      return
    }
    // 5. just chatting
    if (brain.smallTalk(message)) return
    say("Sorry, I didn't get that. Try other words, or type help.")
  } catch (err) {
    console.log('ERROR in command:', err.message)
    say('Oops, that failed: ' + err.message)
  }
}

// Name checks used by understand.js ("diamond sword" -> diamond_sword)
const lookups = {
  isMaterial: n => finder.isMaterial(n),
  placeOf: n => finder.placeOf(n),
  isItem: n => !!(bot && bot.registry.itemsByName[n]),
  isMob: n => !!(bot && bot.registry.entitiesByName[n] && n !== 'player'),
  isBlock: n => !!(bot && bot.registry.blocksByName[n] && n !== 'air')
}

// Type commands directly in PowerShell too (example: house)
let quitting = false
require('readline').createInterface({ input: process.stdin }).on('line', line => {
  if (bot && bot.entity) run(OWNER, line)
  else console.log('>> Bot not in the game yet, wait a second.')
})

// Safety net: log unexpected errors instead of crashing (so auto-reconnect keeps working)
process.on('uncaughtException', err => console.log('>> UNEXPECTED ERROR (bot keeps running):', err.stack || err.message))

start()
