// =====================================================
//  enchant.js - ClaudeBot's enchanting expert.
//
//  Knows every enchantment of the game version (from the game's own data):
//  max level, which items it fits, which enchantments it conflicts with.
//
//  Examples it understands:
//    "give me a weapon maxed"           -> netherite sword with the best max enchantments
//    "maxed armor" / "god pickaxe"      -> best possible legit enchantments
//    "op sword" / "overpowered bow"     -> levels up to 255 (only possible with commands)
//    "diamond sword with sharpness 5 and fire aspect"
//    "bow with infinity and power 10"   -> power above max is allowed, it says so
//    "pickaxe with silk touch maxed"    -> silk touch instead of fortune
//    "enchant what I'm holding maxed"   -> upgrades the item in your hand
//    "book with mending"                -> enchanted book
//    "what does mending do" / "best enchantments for boots" / "can mending go with infinity"
// =====================================================

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']
const roman = n => ROMAN[n] || String(n)
const pretty = name => name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

// What each enchantment does (short, kid-friendly)
const INFO = {
  protection: 'Less damage from almost everything. Best all-round armor enchant.',
  fire_protection: 'Less fire and lava damage, and you burn for less time.',
  blast_protection: 'Less explosion damage and knockback (creepers, TNT).',
  projectile_protection: 'Less damage from arrows, tridents and fireballs.',
  feather_falling: 'Much less fall damage. Boots only.',
  respiration: 'Breathe longer underwater. Helmets only.',
  aqua_affinity: 'Mine at normal speed underwater. Helmets only.',
  thorns: 'Hurts mobs that hit you, but uses up armor durability faster.',
  depth_strider: 'Walk fast underwater. Boots only. Can\'t be with Frost Walker.',
  frost_walker: 'Turns water into ice when you walk on it. Can\'t be with Depth Strider.',
  soul_speed: 'Run fast on soul sand and soul soil. Boots only.',
  swift_sneak: 'Walk fast while sneaking. Leggings only.',
  binding_curse: 'CURSE: you can\'t take the item off until you die.',
  vanishing_curse: 'CURSE: the item disappears when you die.',
  sharpness: 'More damage to every mob. Best general damage enchant.',
  smite: 'Lots of extra damage to undead (zombies, skeletons, wither).',
  bane_of_arthropods: 'Extra damage to spiders, bees, silverfish and endermites.',
  knockback: 'Hits push mobs farther away.',
  fire_aspect: 'Sets the mob on fire (cooked food drops!).',
  looting: 'Mobs drop more loot and rare items more often.',
  sweeping_edge: 'Stronger sweep attacks that hit mobs around your target. Swords only.',
  efficiency: 'Mine and chop faster.',
  silk_touch: 'Mined blocks drop themselves (glass, ores, grass...). Can\'t be with Fortune.',
  unbreaking: 'Item loses durability slower, lasts much longer.',
  fortune: 'More drops from ores and crops (more diamonds!). Can\'t be with Silk Touch.',
  power: 'Bow arrows do more damage.',
  punch: 'Bow arrows push mobs back.',
  flame: 'Bow arrows set mobs on fire.',
  infinity: 'Bow never uses up normal arrows (you need 1). Can\'t be with Mending.',
  luck_of_the_sea: 'Fishing gives more treasure.',
  lure: 'Fish bite faster.',
  loyalty: 'Thrown trident flies back to you. Can\'t be with Riptide.',
  impaling: 'Trident does extra damage to sea mobs (and mobs in rain/water).',
  riptide: 'Throwing the trident in water or rain launches YOU. Can\'t be with Loyalty or Channeling.',
  channeling: 'Trident calls lightning on the mob during a thunderstorm.',
  multishot: 'Crossbow shoots 3 arrows at once. Can\'t be with Piercing.',
  quick_charge: 'Crossbow reloads faster.',
  piercing: 'Crossbow arrows go through several mobs. Can\'t be with Multishot.',
  mending: 'XP you pick up repairs the item. The best durability enchant. Can\'t be with Infinity.',
  density: 'Mace hits harder the farther you fall before hitting.',
  breach: 'Mace ignores part of the target\'s armor.',
  wind_burst: 'Mace launches you back up after a smash attack, so you can chain hits.',
  lunge: 'Spear dashes you forward when you attack.'
}

// Words people use -> real enchantment name
const ALIASES = {
  sharp: 'sharpness', sharpness: 'sharpness', smite: 'smite', bane: 'bane_of_arthropods', arthropods: 'bane_of_arthropods',
  knockback: 'knockback', kb: 'knockback', fire_aspect: 'fire_aspect', fireaspect: 'fire_aspect', looting: 'looting', loot: 'looting',
  sweeping: 'sweeping_edge', sweeping_edge: 'sweeping_edge', sweep: 'sweeping_edge',
  efficiency: 'efficiency', eff: 'efficiency', effi: 'efficiency', haste: 'efficiency', fortune: 'fortune', silk: 'silk_touch', silk_touch: 'silk_touch',
  unbreaking: 'unbreaking', unbreak: 'unbreaking', mending: 'mending', mend: 'mending',
  protection: 'protection', prot: 'protection', protect: 'protection', fire_protection: 'fire_protection', fire_prot: 'fire_protection',
  blast_protection: 'blast_protection', blast: 'blast_protection', blast_prot: 'blast_protection',
  projectile_protection: 'projectile_protection', projectile: 'projectile_protection', proj: 'projectile_protection',
  feather_falling: 'feather_falling', feather: 'feather_falling', respiration: 'respiration', resp: 'respiration',
  aqua_affinity: 'aqua_affinity', aqua: 'aqua_affinity', thorns: 'thorns', thorn: 'thorns',
  depth_strider: 'depth_strider', depth: 'depth_strider', strider: 'depth_strider', frost_walker: 'frost_walker', frost: 'frost_walker',
  soul_speed: 'soul_speed', soul: 'soul_speed', swift_sneak: 'swift_sneak', swift: 'swift_sneak',
  power: 'power', punch: 'punch', flame: 'flame', infinity: 'infinity', infinite: 'infinity',
  multishot: 'multishot', multi: 'multishot', piercing: 'piercing', pierce: 'piercing', quick_charge: 'quick_charge', quick: 'quick_charge', quickcharge: 'quick_charge',
  loyalty: 'loyalty', impaling: 'impaling', impale: 'impaling', riptide: 'riptide', channeling: 'channeling', channelling: 'channeling',
  luck_of_the_sea: 'luck_of_the_sea', luck: 'luck_of_the_sea', lure: 'lure',
  density: 'density', breach: 'breach', wind_burst: 'wind_burst', wind: 'wind_burst', lunge: 'lunge',
  binding: 'binding_curse', binding_curse: 'binding_curse', vanishing: 'vanishing_curse', vanishing_curse: 'vanishing_curse'
}

// Item words -> item kind (the part after the material)
const KINDS = {
  sword: 'sword', swords: 'sword', blade: 'sword', katana: 'sword',
  axe: 'axe', axes: 'axe', hatchet: 'axe',
  pickaxe: 'pickaxe', pickaxes: 'pickaxe', pick: 'pickaxe', picks: 'pickaxe', pickax: 'pickaxe',
  shovel: 'shovel', shovels: 'shovel', spade: 'shovel', hoe: 'hoe', hoes: 'hoe',
  spear: 'spear', spears: 'spear', lance: 'spear',
  helmet: 'helmet', helmets: 'helmet', helm: 'helmet', hat: 'helmet', cap: 'helmet',
  chestplate: 'chestplate', chestplates: 'chestplate', chest: 'chestplate', tunic: 'chestplate',
  leggings: 'leggings', legging: 'leggings', legs: 'leggings', pants: 'leggings',
  boots: 'boots', boot: 'boots', shoes: 'boots',
  mace: 'mace', hammer: 'mace', bow: 'bow', bows: 'bow', crossbow: 'crossbow', crossbows: 'crossbow',
  trident: 'trident', tridents: 'trident', elytra: 'elytra', wings: 'elytra', shield: 'shield', shields: 'shield',
  rod: 'fishing_rod', fishing_rod: 'fishing_rod', shears: 'shears', lighter: 'flint_and_steel', flint_and_steel: 'flint_and_steel',
  brush: 'brush', turtle_helmet: 'turtle_helmet', turtle_shell: 'turtle_helmet',
  book: 'enchanted_book', books: 'enchanted_book'
}
const GROUPS = {
  armor: ['helmet', 'chestplate', 'leggings', 'boots'], armour: ['helmet', 'chestplate', 'leggings', 'boots'],
  gear: ['helmet', 'chestplate', 'leggings', 'boots'], outfit: ['helmet', 'chestplate', 'leggings', 'boots'],
  tools: ['pickaxe', 'axe', 'shovel', 'hoe'], tool: ['pickaxe', 'axe', 'shovel', 'hoe'],
  weapons: ['sword', 'axe', 'spear', 'mace', 'bow', 'crossbow', 'trident'],
  weapon: ['sword'],
  everything: ['sword', 'axe', 'spear', 'mace', 'bow', 'crossbow', 'trident', 'pickaxe', 'shovel', 'hoe', 'helmet', 'chestplate', 'leggings', 'boots', 'elytra', 'shield', 'fishing_rod'],
  kit: null, loadout: null, inventory: null // same as everything
}
GROUPS.kit = GROUPS.loadout = GROUPS.inventory = GROUPS.everything
const MATERIALS = { wooden: 'wooden', wood: 'wooden', stone: 'stone', copper: 'copper', iron: 'iron', golden: 'golden', gold: 'golden', diamond: 'diamond', netherite: 'netherite', leather: 'leather', chainmail: 'chainmail', chain: 'chainmail' }

// When two enchantments can't be together, which one "maxed" picks (first = preferred)
const PREFER = ['sharpness', 'density', 'smite', 'breach', 'bane_of_arthropods', 'impaling',
  'protection', 'blast_protection', 'fire_protection', 'projectile_protection',
  'fortune', 'silk_touch', 'mending', 'infinity', 'multishot', 'piercing',
  'loyalty', 'channeling', 'riptide', 'depth_strider', 'frost_walker']

// For "op" mode: some enchantments break the item above a level, so they're capped
const OP_CAP = { knockback: 10, punch: 10, lure: 5, quick_charge: 5, riptide: 5, depth_strider: 3, swift_sneak: 5, soul_speed: 10, loyalty: 10, wind_burst: 5, lunge: 5, sweeping_edge: 10, frost_walker: 10, respiration: 10, luck_of_the_sea: 50, multishot: 1, infinity: 1, flame: 1, mending: 1, channeling: 1, silk_touch: 1, aqua_affinity: 1 }

module.exports = function makeEnchanter ({ getBot, say, cmd, playerEntity, nearOwner }) {
  const reg = () => getBot().registry
  const ench = name => reg().enchantmentsByName[name]

  // Every enchantment that can normally go on this item (from the game data)
  function fitsOn (itemName) {
    if (itemName === 'enchanted_book') return reg().enchantmentsArray.map(e => e.name)
    const it = reg().itemsByName[itemName]
    const cats = (it && it.enchantCategories) || []
    return reg().enchantmentsArray.filter(e => cats.includes(e.category)).map(e => e.name)
  }
  const conflicts = (a, b) => {
    const ea = ench(a), eb = ench(b)
    return !!((ea && (ea.exclude || []).includes(b)) || (eb && (eb.exclude || []).includes(a)))
  }

  // Builds the enchantment list.
  // requested: [{ name, level }] the player asked for. mode: 'max' | 'op' | 'only'
  function plan (itemName, requested, mode, force, without = []) {
    const out = new Map()
    const notes = []
    const allowed = fitsOn(itemName)
    for (const r of requested) {
      const e = ench(r.name)
      if (!allowed.includes(r.name) && !force) { notes.push(`${pretty(r.name)} doesn't go on ${pretty(itemName)} (say "force" to add it anyway)`); continue }
      let level = r.level === 'max' ? e.maxLevel : r.level || e.maxLevel
      if (mode === 'op' && !r.level) level = Math.min(255, OP_CAP[r.name] || 255)
      if (level > 255) level = 255
      if (level > e.maxLevel && mode !== 'op') notes.push(`${pretty(r.name)} ${level} is above the normal max (${roman(e.maxLevel)}), only possible with commands`)
      for (const [other] of out) {
        if (conflicts(other, r.name) && !force) { notes.push(`${pretty(r.name)} normally can't be with ${pretty(other)}`) }
      }
      out.set(r.name, level)
    }
    if (mode === 'max' || mode === 'op') {
      // fill with everything else that fits, best choice first, no curses
      const rest = allowed.filter(n => !ench(n).curse && !out.has(n) && !without.includes(n))
      rest.sort((a, b) => (PREFER.indexOf(a) + 1 || 99) - (PREFER.indexOf(b) + 1 || 99))
      for (const n of rest) {
        if (itemName === 'enchanted_book') break // books: only what was asked
        if (mode === 'max' && [...out.keys()].some(o => conflicts(o, n))) continue
        out.set(n, mode === 'op' ? Math.min(255, OP_CAP[n] || 255) : ench(n).maxLevel)
      }
    }
    return { enchants: out, notes }
  }

  function itemFor (kind, material, mode) {
    const r = reg().itemsByName
    if (r[kind]) return kind // bow, mace, trident...
    const tryMats = material ? [material] : (mode ? ['netherite'] : ['netherite', 'diamond'])
    for (const m of tryMats) if (r[`${m}_${kind}`]) return `${m}_${kind}`
    if (material) { const n = `${material}_${kind}`; return r[n] ? n : null }
    return null
  }

  function giveCommand (user, itemName, enchants, unbreakable) {
    const list = [...enchants].map(([n, l]) => `${n}:${l}`).join(',')
    const comps = []
    if (list) comps.push(itemName === 'enchanted_book' ? `stored_enchantments={${list}}` : `enchantments={${list}}`)
    if (unbreakable) comps.push('unbreakable={}')
    return `give ${user} ${itemName}${comps.length ? '[' + comps.join(',') + ']' : ''} 1`
  }
  const describe = enchants => [...enchants].map(([n, l]) => pretty(n) + (ench(n).maxLevel === 1 && l === 1 ? '' : ' ' + roman(l))).join(', ')

  // ---------- understanding a sentence ----------
  function parse (text) {
    const t = ' ' + text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' '
    // join two-word names: "fire aspect" -> fire_aspect
    let j = t
    for (const two of ['fire aspect', 'fire protection', 'fire prot', 'blast protection', 'blast prot', 'projectile protection', 'feather falling', 'aqua affinity', 'depth strider', 'frost walker', 'soul speed', 'swift sneak', 'silk touch', 'quick charge', 'luck of the sea', 'bane of arthropods', 'sweeping edge', 'wind burst', 'fishing rod', 'flint and steel', 'turtle helmet', 'turtle shell', 'curse of binding', 'curse of vanishing']) {
      j = j.replace(new RegExp(' ' + two + ' ', 'g'), ' ' + two.replace(/ of /g, '_of_').replace(/ /g, '_').replace('curse_of_binding', 'binding_curse').replace('curse_of_vanishing', 'vanishing_curse') + ' ')
    }
    const words = j.trim().split(' ')
    const requested = []
    const without = []
    let kinds = []
    let material = null
    for (let i = 0; i < words.length; i++) {
      const w = words[i]
      const e = ALIASES[w]
      if (e && /^(no|without|except|minus|not)$/.test(words[i - 1] || '')) { without.push(e); continue } // "without knockback"
      if (e) {
        // level right after: number, roman numeral, or "max"
        const nx = words[i + 1]
        let level = null
        if (nx && /^\d+$/.test(nx)) level = Math.min(255, Number(nx))
        else if (nx && ROMAN.indexOf(nx.toUpperCase()) > 0) level = ROMAN.indexOf(nx.toUpperCase())
        else if (nx && /^(max|maxed)$/.test(nx)) level = 'max'
        if (!requested.some(r => r.name === e)) requested.push({ name: e, level })
        continue
      }
      if (KINDS[w] && !kinds.includes(KINDS[w])) kinds.push(KINDS[w])
      if (GROUPS[w]) for (const k of GROUPS[w]) if (!kinds.includes(k)) kinds.push(k)
      if (MATERIALS[w]) material = MATERIALS[w]
    }
    // "fire" alone near a weapon = fire aspect; "protection" handled by alias
    const op = /\b(op|overpowered|broken|hacked|255|insane|cheat|cheated|godly)\b/.test(t)
    const max = /\b(max|maxed|maxxed|maximum|best|god|full|fully|perfect|ultimate|all enchant\w*|strongest|upgraded)\b/.test(t)
    const mode = op ? 'op' : max ? 'max' : null
    const force = /\b(force|anyway|illegal)\b/.test(t)
    const unbreakable = /\bunbreakable\b/.test(t) || op
    const holding = /\b(holding|my hand|in hand|held|this item|my item|current item|this one)\b/.test(t)
    const question = (/\b(what|which|how|explain|tell me about|can|does|do|is|are|list)\b/.test(t) ||
      /\b(best|good|top) (enchant\w*|enchants)\b|\b(enchant\w*|enchants) (for|on)\b/.test(t)) &&
      !/\b(give|gimme|get me|make me|i want|i need)\b/.test(t) && !holding && !/^ enchant\b/.test(t)
    return { requested, kinds, material, mode, force, unbreakable, holding, question, without, text: t }
  }

  // ---------- answering questions ----------
  function answer (p) {
    const t = p.text
    // "can X go with Y" / "is X compatible with Y"
    if (p.requested.length >= 2 && /\b(with|and|together|compatible|combine)\b/.test(t)) {
      const [a, b] = p.requested
      say(conflicts(a.name, b.name) ? `No: ${pretty(a.name)} and ${pretty(b.name)} can't be on the same item.` : `Yes: ${pretty(a.name)} and ${pretty(b.name)} can be together (if both fit the item).`)
      return true
    }
    // about one enchantment
    if (p.requested.length === 1 && !p.kinds.length) {
      const e = ench(p.requested[0].name)
      const on = reg().itemsArray.filter(i => (i.enchantCategories || []).includes(e.category)).map(i => i.name)
      const types = [...new Set(on.map(n => n.replace(/^(wooden|stone|copper|iron|golden|diamond|netherite|leather|chainmail)_/, '')))].slice(0, 12).map(pretty)
      say(`${pretty(e.name)} (max ${roman(e.maxLevel)}): ${INFO[e.name] || ''}`)
      say(`Goes on: ${types.join(', ')}.${(e.exclude || []).length ? ' Not with: ' + e.exclude.map(pretty).join(', ') + '.' : ''}${e.treasureOnly ? ' Treasure enchant: not from the enchanting table.' : ''}`)
      return true
    }
    // about an item: what can go on it / best enchantments
    if (p.kinds.length) {
      const item = itemFor(p.kinds[0], p.material, 'max') || p.kinds[0]
      const all = fitsOn(item)
      const best = plan(item, [], 'max', false).enchants
      say(`Best for ${pretty(item)}: ${describe(best)}.`)
      say(`Everything that fits: ${all.map(n => pretty(n) + ' ' + roman(ench(n).maxLevel)).join(', ')}.`)
      return true
    }
    return false
  }

  // Enchantments already on an item, whatever format mineflayer gives them in
  function heldEnchants (item) {
    const raw = item.enchants
    const list = Array.isArray(raw) ? raw : (raw && raw.enchantments) || []
    return list.map(x => {
      const name = x.name || (reg().enchantments[x.id] && reg().enchantments[x.id].name)
      return name ? { name, level: x.lvl || x.level || 1 } : null
    }).filter(Boolean)
  }

  // ---------- main entry: returns true if the message was about enchanting ----------
  async function handle (user, text) {
    const p = parse(text)
    const t = p.text
    const enchantWord = /\benchant\w*\b/.test(t)
    const wantsItem = /\b(give|gimme|get me|make me|i want|i need|craft me|spawn me)\b/.test(t)
    // words like "chest", "pick", "rod" alone are too unclear for a plain "give me a ..."
    const AMBIG = /\b(chest|pick|picks|rod|book|books|legs|hat|cap|wings|lighter|hammer|blade|tool|tools|gear|kit|inventory|outfit)\b/
    const triggered =
      (p.kinds.length && (p.requested.length || p.mode || p.unbreakable || enchantWord)) || // "maxed sword", "sword with mending"
      (p.kinds.length && wantsItem && !AMBIG.test(t)) || // "give me a bow"
      (p.requested.length && (p.question || enchantWord || wantsItem || /\bbook\b/.test(t))) || // "what does mending do", "give me sharpness 5"
      (p.holding && (p.requested.length || p.mode || enchantWord))
    if (!triggered) return false
    if (p.question && answer(p)) return true

    // enchant the item in your hand
    if (p.holding || (!p.kinds.length && /\benchant\b/.test(p.text))) {
      let e = playerEntity(user)
      if (!e || !e.heldItem) { await nearOwner(user); e = playerEntity(user) } // come closer to see your hand
      const held = e && e.heldItem
      if (!held) { say('Hold the item in your main hand first, then ask again!'); return true }
      // keep what's already on it; with "maxed"/"op" those get upgraded to the top level too
      const have = heldEnchants(held).filter(h => !p.without.includes(h.name)).map(h => p.mode ? { name: h.name, level: null } : h)
      const req = have.filter(h => !p.requested.some(r => r.name === h.name)).concat(p.requested)
      const { enchants, notes } = plan(held.name, req, p.mode || 'only', p.force, p.without)
      if (!enchants.size) { say(`I can't put that on ${pretty(held.name)}. ${notes.join('. ')}`); return true }
      const give = giveCommand(user, held.name, enchants, p.unbreakable).replace(/^give \S+ /, '').replace(/ 1$/, '')
      cmd(`item replace entity ${user} weapon.mainhand with ${give}`)
      say(`Enchanted your ${pretty(held.name)}: ${describe(enchants)}`)
      notes.slice(0, 3).forEach(n => say('Note: ' + n))
      return true
    }

    // which items? none named = guess from the enchantments ("give me sharpness 5" -> sword)
    let kinds = p.kinds
    if (!kinds.length) {
      const first = p.requested[0] && ench(p.requested[0].name)
      const guess = { sharp_weapon: 'sword', weapon: 'sword', melee_weapon: 'sword', fire_aspect: 'sword', sweeping: 'sword', mining: 'pickaxe', mining_loot: 'pickaxe', bow: 'bow', crossbow: 'crossbow', trident: 'trident', mace: 'mace', lunge: 'spear', fishing: 'fishing_rod', armor: 'chestplate', head_armor: 'helmet', foot_armor: 'boots', leg_armor: 'leggings', durability: 'enchanted_book', equippable: 'enchanted_book', vanishing: 'enchanted_book' }
      kinds = [first ? (guess[first.category] || 'enchanted_book') : 'sword']
    }
    for (const kind of kinds) {
      const item = kind === 'enchanted_book' ? 'enchanted_book' : itemFor(kind, p.material, p.mode)
      if (!item) { say(`There's no ${p.material} ${kind} in this version.`); continue }
      // only use the enchantments that fit THIS item when several items were asked for
      const req = kinds.length > 1 && !p.force ? p.requested.filter(r => fitsOn(item).includes(r.name)) : p.requested
      const { enchants, notes } = plan(item, req, p.mode || 'only', p.force, p.without)
      // asked only for enchantments that don't fit: explain instead of giving a plain item
      if (!enchants.size && req.length && !p.mode && !p.unbreakable) { notes.slice(0, 2).forEach(n => say(n)); continue }
      cmd(giveCommand(user, item, enchants, p.unbreakable && item !== 'enchanted_book'))
      say(`${pretty(item)}${p.mode === 'op' ? ' (OP)' : ''}: ${enchants.size ? describe(enchants) : 'no enchantments'}${p.unbreakable && item !== 'enchanted_book' ? ', Unbreakable' : ''}`)
      notes.slice(0, 2).forEach(n => say('Note: ' + n))
    }
    return true
  }

  return { handle, parse, plan, fitsOn }
}
