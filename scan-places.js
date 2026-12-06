// =====================================================
//  scan-places.js - logs thousands of places of YOUR world (same seed) into places.json.
//
//  It does NOT touch the real world: it starts a hidden copy of Minecraft's world generator
//  (Mojang's official 26.1 server in the seedmap folder, same seed, port 25570, no players)
//  and asks it /locate from a grid of points in the Overworld, the Nether and the End.
//  Same seed + same version = exactly the same places as the real world.
//
//  Run:   node scan-places.js          (saves progress; run again to continue)
//         node scan-places.js --limit=40   (quick test: one search per place type)
// =====================================================
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')
const FILE = path.join(__dirname, 'places.json')
const PROGRESS = path.join(__dirname, 'places-progress.json')
const SERVER_DIR = path.join(__dirname, 'seedmap')
const CONFIG = (() => { try { return require('./config.json') } catch (e) { return {} } })()
const JAVA = process.env.MC_JAVA || CONFIG.java || 'java' // Java 25+, set it in config.json
const LIMIT = Number((process.argv.find(a => a.startsWith('--limit=')) || '').split('=')[1]) || 0

// [dimension, kind, id, name, grid step (blocks), grid radius (blocks)]
const JOBS = [
  // Overworld structures
  ['overworld', 'structure', 'minecraft:village_plains', 'plains village', 1500, 12000],
  ['overworld', 'structure', 'minecraft:village_desert', 'desert village', 3000, 12000],
  ['overworld', 'structure', 'minecraft:village_savanna', 'savanna village', 2000, 12000],
  ['overworld', 'structure', 'minecraft:village_snowy', 'snowy village', 2000, 12000],
  ['overworld', 'structure', 'minecraft:village_taiga', 'taiga village', 2000, 12000],
  ['overworld', 'structure', 'minecraft:pillager_outpost', 'pillager outpost', 2000, 12000],
  ['overworld', 'structure', 'minecraft:desert_pyramid', 'desert temple', 4000, 12000],
  ['overworld', 'structure', 'minecraft:jungle_pyramid', 'jungle temple', 2500, 12000],
  ['overworld', 'structure', 'minecraft:swamp_hut', 'witch hut', 2500, 12000],
  ['overworld', 'structure', 'minecraft:igloo', 'igloo', 2500, 12000],
  ['overworld', 'structure', 'minecraft:shipwreck', 'shipwreck', 1500, 12000],
  ['overworld', 'structure', 'minecraft:ocean_ruin_warm', 'warm ocean ruins', 2500, 12000],
  ['overworld', 'structure', 'minecraft:ocean_ruin_cold', 'cold ocean ruins', 2500, 12000],
  ['overworld', 'structure', 'minecraft:monument', 'ocean monument', 2500, 12000],
  ['overworld', 'structure', 'minecraft:ruined_portal', 'ruined portal', 1500, 12000],
  ['overworld', 'structure', 'minecraft:trail_ruins', 'trail ruins', 2500, 12000],
  ['overworld', 'structure', 'minecraft:ancient_city', 'ancient city', 2000, 12000],
  ['overworld', 'structure', 'minecraft:trial_chambers', 'trial chambers', 2000, 12000],
  ['overworld', 'structure', 'minecraft:mansion', 'woodland mansion', 4000, 16000],
  ['overworld', 'structure', 'minecraft:stronghold', 'stronghold', 3000, 15000],
  ['overworld', 'structure', 'minecraft:mineshaft', 'mineshaft', 3000, 9000],
  ['overworld', 'structure', 'minecraft:buried_treasure', 'buried treasure', 3000, 9000],
  // Overworld biomes (slower to search, so a wider grid)
  ['overworld', 'biome', 'minecraft:cherry_grove', 'cherry grove', 4000, 12000],
  ['overworld', 'biome', 'minecraft:mushroom_fields', 'mushroom island', 7500, 15000],
  ['overworld', 'biome', 'minecraft:ice_spikes', 'ice spikes', 4000, 12000],
  ['overworld', 'biome', 'minecraft:badlands', 'badlands', 6000, 12000],
  ['overworld', 'biome', 'minecraft:jungle', 'jungle', 4000, 12000],
  ['overworld', 'biome', 'minecraft:deep_dark', 'deep dark', 4000, 12000],
  ['overworld', 'biome', 'minecraft:lush_caves', 'lush cave', 4000, 12000],
  ['overworld', 'biome', 'minecraft:pale_garden', 'pale garden', 4000, 12000],
  ['overworld', 'biome', 'minecraft:jagged_peaks', 'mountain peaks', 4000, 12000],
  ['overworld', 'biome', 'minecraft:desert', 'desert', 6000, 12000],
  // Nether (1 nether block = 8 overworld blocks, so a smaller area)
  ['the_nether', 'structure', 'minecraft:fortress', 'nether fortress', 400, 3000],
  ['the_nether', 'structure', 'minecraft:bastion_remnant', 'bastion', 400, 3000],
  ['the_nether', 'structure', 'minecraft:ruined_portal_nether', 'nether ruined portal', 500, 3000],
  ['the_nether', 'structure', 'minecraft:nether_fossil', 'nether fossil', 600, 3000],
  ['the_nether', 'biome', 'minecraft:crimson_forest', 'crimson forest', 800, 3000],
  ['the_nether', 'biome', 'minecraft:warped_forest', 'warped forest', 800, 3000],
  ['the_nether', 'biome', 'minecraft:soul_sand_valley', 'soul sand valley', 800, 3000],
  ['the_nether', 'biome', 'minecraft:basalt_deltas', 'basalt deltas', 800, 3000],
  // End (end cities start ~1000 blocks from the center)
  ['the_end', 'structure', 'minecraft:end_city', 'end city', 800, 8000]
]

const places = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : []
const seen = new Set(places.map(p => `${p.dim}|${p.id}|${p.x}|${p.z}`))
const done = fs.existsSync(PROGRESS) ? new Set(JSON.parse(fs.readFileSync(PROGRESS, 'utf8'))) : new Set()

let tasks = []
for (const [dim, kind, id, name, step, radius] of JOBS) {
  for (let x = -radius; x <= radius; x += step) {
    for (let z = -radius; z <= radius; z += step) {
      const key = `${dim}|${id}|${x}|${z}`
      if (!done.has(key)) tasks.push({ dim, kind, id, name, x, z, key })
    }
  }
}
if (LIMIT) { const per = {}; tasks = tasks.filter(t => (per[t.id] = (per[t.id] || 0) + 1) === 1).slice(0, LIMIT) }
// nearest points first: useful places near spawn are found early
tasks.sort((a, b) => (Math.abs(a.x) + Math.abs(a.z)) * (a.dim === 'overworld' ? 1 : 8) - (Math.abs(b.x) + Math.abs(b.z)) * (b.dim === 'overworld' ? 1 : 8))
console.log(`${tasks.length} searches to do (${done.size} already done), ${places.length} places known so far.`)

const save = () => {
  fs.writeFileSync(FILE, JSON.stringify(places))
  fs.writeFileSync(PROGRESS, JSON.stringify([...done]))
}

console.log('Starting the hidden world generator (first start takes a minute)...')
const server = spawn(JAVA, ['-Xmx3G', '-jar', 'server.jar', 'nogui'], { cwd: SERVER_DIR })
let waiting = null
let ready = false
let buf = ''
server.stdout.on('data', chunk => {
  buf += chunk.toString()
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1)
    if (/Done \(/.test(line)) ready = true
    if (/ERROR|Exception|FATAL/.test(line) && !waiting) console.log('server:', line.trim())
    if (!waiting) continue
    const hit = line.match(/The nearest (\S+?)(?: \(\S+\))? is at \[(-?\d+), (~|-?\d+), (-?\d+)\]/)
    if (hit) { waiting({ x: Number(hit[2]), y: hit[3] === '~' ? null : Number(hit[3]), z: Number(hit[4]) }); continue }
    if (/[Cc]ould not find|There is no|Unknown|Incorrect argument|Invalid/.test(line)) waiting({ fail: line.trim().replace(/^.*?INFO\]: /, '') })
  }
})
server.stderr.on('data', d => process.stderr.write(d))
server.on('exit', code => { console.log('generator stopped (code ' + code + ')'); save(); process.exit(0) })
const send = c => server.stdin.write(c + '\n')
const ask = t => new Promise(resolve => {
  waiting = r => { waiting = null; resolve(r) }
  send(`execute in minecraft:${t.dim} positioned ${t.x} 64 ${t.z} run locate ${t.kind} ${t.id}`)
})
const stop = () => { save(); send('stop') }
process.on('SIGINT', stop)

;(async () => {
  const t0 = Date.now()
  while (!ready) { if (Date.now() - t0 > 600000) { console.log('generator did not start'); return stop() } await new Promise(r => setTimeout(r, 500)) }
  console.log(`Generator ready after ${Math.round((Date.now() - t0) / 1000)} s. Searching...`)
  const t1 = Date.now()
  let n = 0
  const slow = []
  for (const t of tasks) {
    const s0 = Date.now()
    const r = await ask(t)
    const took = Date.now() - s0
    if (took > 5000) slow.push(`${t.name} ${took}ms`)
    n++
    done.add(t.key)
    if (r && r.fail) { if (LIMIT) console.log(`  ${t.name}: ${r.fail}`) } else if (r) {
      const k = `${t.dim}|${t.id}|${r.x}|${r.z}`
      if (!seen.has(k)) { seen.add(k); places.push({ dim: t.dim, kind: t.kind, id: t.id.replace('minecraft:', ''), name: t.name, x: r.x, y: r.y, z: r.z }) }
      if (LIMIT) console.log(`  ${t.dim} ${t.name}: ${r.x} ${r.y === null ? '~' : r.y} ${r.z}  (${took} ms)`)
    }
    if (n % 50 === 0) {
      save()
      const rate = n / ((Date.now() - t1) / 1000)
      console.log(`${n}/${tasks.length} searches, ${places.length} places, about ${Math.round((tasks.length - n) / rate / 60)} min left`)
    }
  }
  save()
  console.log(`DONE in ${Math.round((Date.now() - t1) / 60000)} min: ${places.length} places saved to places.json`)
  if (slow.length) console.log('slow searches:', slow.slice(0, 10).join(', '))
  const byName = {}
  for (const p of places) byName[`${p.dim} | ${p.name}`] = (byName[`${p.dim} | ${p.name}`] || 0) + 1
  for (const [k, v] of Object.entries(byName).sort()) console.log(`  ${k}: ${v}`)
  stop()
})()
