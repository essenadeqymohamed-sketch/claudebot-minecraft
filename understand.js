// =====================================================
//  understand.js - turns normal sentences into bot commands, offline.
//  Example: "hey can you build me a house and make it night"
//           -> ['house', 'night']
//  To teach the bot new words, add them to the INTENTS list below.
// =====================================================

// Each intent: the words that trigger it, and what command to run.
// Earlier intents win when two match the same part of a sentence.
// need: something that must be in the sentence (item, mob, block, material, place).
// when: an extra check on the whole sentence part.
// make(ctx) builds the command; ctx has: num, item, mob, block, material, place, size.
const TRAVEL = /\b(take|bring|teleport|tp|travel|go|goto|send|warp|move)\b/
const FIND = /\b(find|where|wheres|locate|search|look|looking|nearest|closest|show|detect|scan|spot|any)\b/
const AUTO = /\b(auto|automatic|automatically|always|keep|while|everywhere|follow|walk|walking|explore|exploring)\b/
const sized = (name, c) => name + (c.num ? ' ' + c.num : c.size ? ' ' + c.size : '')

const INTENTS = [
  // games first so "play a riddle" doesn't turn into something else
  { words: ['riddle', 'riddles'], make: () => 'riddle' },
  { words: ['trivia', 'quiz', 'question'], make: () => 'trivia' },
  { words: ['guess', 'guessing'], make: () => 'guess' },
  { words: ['math', 'maths', 'calculate'], make: () => 'math' },
  { words: ['fact', 'facts'], make: () => 'fact' },
  // travel / find
  { words: ['there'], when: t => TRAVEL.test(t), make: () => 'takeme' },
  { words: ['cave', 'caves', 'cavern', 'underground'], when: t => !/torch|light|lamp|bright|dark/.test(t), make: () => 'cave' },
  { words: ['take', 'bring', 'teleport', 'tp', 'travel', 'go', 'goto', 'send', 'warp', 'visit'], need: 'place', make: c => 'travel ' + c.place },
  { words: ['find', 'where', 'wheres', 'locate', 'search', 'look', 'looking', 'nearest', 'closest', 'show', 'any'], need: 'place', make: c => 'where ' + c.place },
  { words: ['find', 'where', 'wheres', 'locate', 'search', 'look', 'looking', 'nearest', 'closest', 'show', 'detect', 'scan', 'spot', 'any'], need: 'material', make: c => 'find ' + c.material },
  { words: ['find', 'where', 'wheres', 'locate', 'search', 'look', 'looking', 'nearest', 'closest', 'show', 'detect', 'scan', 'spot', 'any'], need: 'block', make: c => 'find ' + c.block },
  { words: ['collect', 'gather', 'fetch', 'harvest', 'mine', 'dig', 'chop', 'cut', 'grab', 'farm'], need: 'material', make: c => 'collect ' + (c.num || 10) + ' ' + c.material },
  { words: ['collect', 'gather', 'fetch', 'harvest', 'mine', 'dig', 'grab'], need: 'block', make: c => 'collect ' + (c.num || 10) + ' ' + c.block },
  { words: ['out', 'outta', 'surface', 'stuck', 'trapped', 'escape'], make: () => 'surface' },
  // game modes: "survival" / "put me in creative" = you, "you survival" / "switch yourself to creative" = the bot
  { words: ['survival', 'creative', 'adventure', 'spectator'], make: (c, t) => {
    const mode = t.match(/\b(survival|creative|adventure|spectator)\b/)[1]
    const self = /\b(you|yourself|u|bot|claudebot)\b/.test(t) && !/\bme\b/.test(t)
    return mode + (self ? ' you' : '')
  } },
  // digger mode
  { words: ['digger', 'digging', 'tunnel', 'tunnels', 'excavate', 'excavator', 'dig', 'miner', 'mining'], when: t => !/\b(stop|off|end|enough|quit)\b/.test(t), make: () => 'digger on' },
  { words: ['digger', 'digging', 'tunnel', 'dig', 'mining'], make: () => 'digger off' },
  { words: ['give', 'want', 'need', 'get', 'gimme', 'spawn'], need: 'item', when: t => !/\b(spawn|summon)\b/.test(t) || !/\b(egg|eggs)\b/.test(t), make: c => 'give me ' + c.item + (c.num ? ' ' + c.num : '') },
  // light
  { words: ['torch', 'torches', 'light', 'lights', 'bright', 'lamp', 'lamps', 'dark', 'darker'], when: t => AUTO.test(t), make: () => 'autolight' },
  { words: ['autolight'], make: () => 'autolight' },
  { words: ['torch', 'torches', 'light', 'lights', 'bright', 'lamp', 'dark', 'darker'], make: c => 'torches' + (c.num ? ' ' + c.num : '') },
  // fighting
  { words: ['protect', 'guard', 'defend', 'bodyguard', 'cover', 'safe', 'save'], make: () => 'protect' },
  { words: ['kill', 'attack', 'fight', 'slay', 'destroy', 'hunt', 'murder', 'exterminate', 'eliminate', 'get rid'], need: 'mob', make: (c, t) => 'kill ' + c.mob + (/\b(instantly|instant|now|fast|immediately|command)\b/.test(t) ? ' instantly' : '') },
  { words: ['hunt', 'kill', 'attack', 'fight', 'monsters', 'mobs', 'slay', 'destroy'], make: () => 'hunt' },
  { words: ['fire', 'flame', 'flames', 'burn', 'campfire'], make: () => 'fire' },
  { words: ['lightning', 'thunderbolt', 'smite', 'zap'], make: () => 'lightning' },
  { words: ['storm', 'thunder', 'thunderstorm'], make: () => 'thunder' },
  { words: ['rain', 'raining', 'rainy'], make: (c, t) => /stop|no|clear|end/.test(t) ? 'clear' : 'rain' },
  { words: ['sunny', 'weather'], make: () => 'clear' },
  { words: ['night', 'nighttime', 'midnight', 'evening', 'sleep'], make: () => 'night' },
  { words: ['day', 'daytime', 'morning', 'sunrise', 'noon'], make: () => 'day' },
  // builds
  { words: ['mecca', 'makkah', 'haram', 'kaaba', 'kaba', 'kabah', 'masjid', 'mosque', 'harem'], make: () => 'mecca' },
  { words: ['city', 'cities', 'town', 'metropolis', 'capital'], when: p => !TRAVEL.test(p) && !/\b(warden|ancient|end|nearest|where)\b/.test(p), make: (c, p) => /\b(continue|resume|finish|keep)\b/.test(p) ? 'city continue' : 'city' + (c.num ? ' ' + c.num : '') },
  { words: ['castle', 'fort', 'kingdom', 'citadel'], make: c => sized('castle', c) },
  { words: ['mansion', 'villa', 'palace', 'manor'], make: c => sized('mansion', c) },
  { words: ['skyscraper', 'highrise', 'building', 'apartment', 'apartments', 'hotel'], make: c => sized('skyscraper', c) },
  { words: ['lighthouse'], make: c => sized('lighthouse', c) },
  { words: ['arena', 'colosseum', 'stadium', 'coliseum'], make: c => sized('arena', c) },
  { words: ['bridge'], make: c => sized('bridge', c) },
  { words: ['wall', 'walls'], make: c => sized('wall', c) },
  { words: ['farm', 'crops', 'garden', 'field', 'wheat'], make: c => sized('farm', c) },
  { words: ['tree', 'trees', 'oak'], make: c => sized('tree', c) },
  { words: ['flatten', 'flat', 'level'], make: c => sized('flatten', c) },
  { words: ['house', 'home', 'hut', 'shelter', 'cabin', 'base'], make: c => c.size && /big|large|huge|giant|massive|enormous|mega/.test(c.size) ? 'mansion' : 'house' },
  { words: ['tower'], make: c => sized('tower', c) },
  { words: ['pyramid'], make: c => sized('pyramid', c) },
  { words: ['pool', 'swim', 'swimming'], make: () => 'pool' },
  { words: ['skin', 'outfit', 'clothes', 'orange', 'costume'], make: () => 'outfit' },
  { words: ['armor', 'armour', 'suit'], make: () => 'armor' },
  { words: ['hold', 'equip', 'wield'], need: 'item', make: c => 'hold ' + c.item },
  { words: ['summon', 'spawn'], need: 'mob', make: c => 'summon ' + c.mob + (c.num ? ' ' + c.num : '') },
  { words: ['follow'], make: () => 'follow' },
  { words: ['teleport', 'tp'], make: () => 'tp' },
  { words: ['come', 'here'], make: () => 'come' },
  { words: ['stop', 'halt', 'freeze', 'cancel', 'enough'], make: () => 'stop' },
  { words: ['land', 'down'], make: () => 'land' },
  { words: ['fly', 'flying', 'up'], make: c => 'fly' + (c.num ? ' ' + c.num : '') },
  { words: ['dance', 'party', 'boogie'], make: c => 'dance' + (c.num ? ' ' + c.num : '') },
  { words: ['spin', 'twirl', 'rotate'], make: c => 'spin' + (c.num ? ' ' + c.num : '') },
  { words: ['jump', 'hop', 'bounce'], make: c => 'jump' + (c.num ? ' ' + c.num : '') },
  { words: ['wave'], make: () => 'wave' },
  { words: ['sneak', 'crouch', 'duck'], make: () => 'sneak' },
  { words: ['stand'], make: () => 'stand' },
  { words: ['seed', 'seeds'], when: t => !/(give|plant|wheat|melon|pumpkin|beetroot|torchflower|pitcher)/.test(t), make: () => 'seed' },
  { words: ['inventory', 'inv', 'carrying'], make: () => 'inv' },
  { words: ['drop', 'throw'], make: () => 'drop' },
  { words: ['joke', 'jokes', 'funny'], make: () => 'joke' },
  { words: ['coin', 'flip'], make: () => 'coin' },
  { words: ['dice', 'die', 'roll'], make: () => 'dice' },
  { words: ['help', 'commands'], make: () => 'help' },
  { words: ['bye', 'goodbye', 'leave', 'quit'], make: () => 'bye' },
  { words: ['hi', 'hello', 'hey', 'salam', 'yo'], make: () => 'hi' }
]

const SIZE_WORDS = ['tiny', 'small', 'little', 'mini', 'big', 'large', 'huge', 'giant', 'massive', 'enormous', 'mega']

// Little words that never mean anything on their own
const SKIP = new Set(['a', 'an', 'the', 'me', 'us', 'my', 'some', 'please', 'pls', 'plz', 'can', 'could',
  'you', 'u', 'would', 'i', 'to', 'it', 'make', 'build', 'put', 'place', 'of', 'for', 'and', 'then',
  'now', 'go', 'do', 'bit', 'little', 'big', 'few', 'lot', 'lots', 'more'])

// "two" -> 2 etc.
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, dozen: 12 }

// Allows one typo in words of 5+ letters: "torchs", "hosue", "armour"
function close (a, b) {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length] <= 1
}

// Finds a Minecraft name in the words: "diamond sword" -> diamond_sword, "pigs" -> pig
function findName (words, isName) {
  for (let len = 3; len >= 1; len--) {
    for (let i = 0; i + len <= words.length; i++) {
      const joined = words.slice(i, i + len).join('_')
      for (const n of [joined, joined.replace(/es$/, ''), joined.replace(/s$/, '')]) {
        if (n && isName(n)) return n
      }
    }
  }
  return null
}

// Main function. lookups = { isItem, isMob, isBlock, isMaterial, placeOf } (functions name -> true/false)
// Returns a list of commands, e.g. ['house', 'night'], or [] if nothing understood.
// options.typos = false: only exact words (used while a game waits for an answer)
function understand (text, lookups, options = {}) {
  const commands = []
  // Split "do X and do Y" / "X, then Y" into separate parts
  const parts = text.toLowerCase().replace(/[^a-z0-9_ ,.]/g, ' ').split(/,|\.|\band\b|\bthen\b|\balso\b/)
  for (const part of parts) {
    const words = part.split(/\s+/).filter(Boolean)
    if (!words.length) continue
    const ctx = { num: null, item: null, mob: null, block: null, material: null, place: null, size: null }
    for (const w of words) {
      if (/^\d+$/.test(w)) { ctx.num = Number(w); break }
      if (NUMBER_WORDS[w]) { ctx.num = NUMBER_WORDS[w]; break }
    }
    const nameWords = words.filter(w => !SKIP.has(w) && !/^\d+$/.test(w))
    ctx.item = findName(nameWords, lookups.isItem)
    ctx.mob = findName(nameWords, lookups.isMob)
    ctx.block = findName(nameWords, lookups.isBlock)
    ctx.material = lookups.isMaterial ? findName(nameWords, lookups.isMaterial) : null
    ctx.place = lookups.placeOf ? findName(nameWords, n => !!lookups.placeOf(n)) : null
    ctx.size = words.find(w => SIZE_WORDS.includes(w)) || null

    // First look for exact words; only if none match, allow typos
    let found = null
    for (const fuzzy of options.typos === false ? [false] : [false, true]) {
      for (const intent of INTENTS) {
        const hit = words.some(w => intent.words.some(k => fuzzy ? close(w, k) : w === k))
        if (!hit) continue
        if (intent.need && !ctx[intent.need]) continue
        if (intent.when && !intent.when(part)) continue
        found = intent.make(ctx, part)
        break
      }
      if (found) break
    }
    // "a diamond sword pls" with no action word -> give it
    if (!found && ctx.item && /\b(want|need|get|give|gimme)\b/.test(text)) found = 'give me ' + ctx.item + (ctx.num ? ' ' + ctx.num : '')
    if (found && !commands.includes(found)) commands.push(found)
  }
  return commands
}

module.exports = { understand }
