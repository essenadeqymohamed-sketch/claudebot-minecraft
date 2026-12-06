// =====================================================
//  potion.js - ClaudeBot's potion & brewing expert.
//
//  Knows every effect of the game version (from the game's data: 40 effects),
//  every brewable potion, its ingredient, durations, level II / long versions,
//  splash, lingering and tipped arrows.
//
//  Examples it understands:
//    "give me a strength potion"        -> Potion of Strength (3:00)
//    "strength 2 potion" / "long swiftness potion"
//    "maxed healing potion"             -> strongest normal version (Healing II)
//    "op speed potion"                  -> custom potion, much higher level, never runs out
//    "splash healing" / "lingering poison" / "64 arrows of slowness"
//    "potion of haste 3 for 10 minutes" -> custom potion (haste can't be brewed)
//    "god potion"                       -> one potion with all the good effects
//    "make me invisible", "give me speed 2 effect", "heal me", "clear my effects"
//    "how do i brew strength", "what does slow falling do", "brewing guide", "brewing kit"
// =====================================================

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']
const roman = n => ROMAN[n] || String(n)
const pretty = n => n.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
const time = s => s < 0 ? 'forever' : s === 0 ? 'instant' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

// Brewable potions (vanilla Java). base = what you add the ingredient to.
// dur = seconds [normal, long (redstone), strong (glowstone)], level of the strong one.
const POTIONS = {
  night_vision: { effect: 'night_vision', ingredient: 'golden_carrot', base: 'awkward', dur: [180, 480] },
  invisibility: { effect: 'invisibility', ingredient: 'fermented_spider_eye', base: 'night_vision', dur: [180, 480] },
  leaping: { effect: 'jump_boost', ingredient: 'rabbit_foot', base: 'awkward', dur: [180, 480, 90] },
  fire_resistance: { effect: 'fire_resistance', ingredient: 'magma_cream', base: 'awkward', dur: [180, 480] },
  swiftness: { effect: 'speed', ingredient: 'sugar', base: 'awkward', dur: [180, 480, 90] },
  slowness: { effect: 'slowness', ingredient: 'fermented_spider_eye', base: 'swiftness or leaping', dur: [90, 240, 20], strongLevel: 4 },
  turtle_master: { effect: 'slowness + resistance', ingredient: 'turtle_helmet', base: 'awkward', dur: [20, 40, 20], note: 'Slowness IV + Resistance III (strong: Slowness VI + Resistance IV)' },
  water_breathing: { effect: 'water_breathing', ingredient: 'pufferfish', base: 'awkward', dur: [180, 480] },
  healing: { effect: 'instant_health', ingredient: 'glistering_melon_slice', base: 'awkward', dur: [0, null, 0] },
  harming: { effect: 'instant_damage', ingredient: 'fermented_spider_eye', base: 'healing or poison', dur: [0, null, 0] },
  poison: { effect: 'poison', ingredient: 'spider_eye', base: 'awkward', dur: [45, 90, 21.6] },
  regeneration: { effect: 'regeneration', ingredient: 'ghast_tear', base: 'awkward', dur: [45, 90, 22.5] },
  strength: { effect: 'strength', ingredient: 'blaze_powder', base: 'awkward', dur: [180, 480, 90] },
  weakness: { effect: 'weakness', ingredient: 'fermented_spider_eye', base: 'water bottle', dur: [90, 240] },
  slow_falling: { effect: 'slow_falling', ingredient: 'phantom_membrane', base: 'awkward', dur: [90, 240] },
  wind_charged: { effect: 'wind_charged', ingredient: 'breeze_rod', base: 'awkward', dur: [180] },
  weaving: { effect: 'weaving', ingredient: 'cobweb', base: 'awkward', dur: [180] },
  oozing: { effect: 'oozing', ingredient: 'slime_block', base: 'awkward', dur: [180] },
  infested: { effect: 'infested', ingredient: 'stone', base: 'awkward', dur: [180] },
  luck: { effect: 'luck', ingredient: null, base: null, dur: [300], note: 'Can\'t be brewed, creative/commands only' }
}
// effect -> the brewable potion that gives it
const POTION_FOR = {}
for (const [p, d] of Object.entries(POTIONS)) if (!d.effect.includes('+')) POTION_FOR[d.effect] = p

// What every effect does
const INFO = {
  speed: 'Run faster.', slowness: 'Move slower.', haste: 'Mine and attack faster.', mining_fatigue: 'Mine much slower.',
  strength: 'Melee hits do more damage.', instant_health: 'Heals instantly (hurts undead).', instant_damage: 'Hurts instantly (heals undead).',
  jump_boost: 'Jump higher, less fall damage.', nausea: 'Screen wobbles.', regeneration: 'Slowly heals you over time.',
  resistance: 'Take less damage (level V = no damage at all).', fire_resistance: 'No damage from fire and lava.',
  water_breathing: 'Breathe underwater.', invisibility: 'Become invisible (armor still shows).', blindness: 'Can barely see.',
  night_vision: 'See clearly in the dark and underwater.', hunger: 'Get hungry faster.', weakness: 'Melee hits do less damage.',
  poison: 'Hurts over time (can\'t kill you).', wither: 'Hurts over time and CAN kill you.', health_boost: 'Extra max hearts.',
  absorption: 'Extra yellow hearts that soak up damage.', saturation: 'Fills your food bar.', glowing: 'Glowing outline seen through walls.',
  levitation: 'Float up into the air.', luck: 'Better loot from fishing and chests.', unluck: 'Worse loot.',
  slow_falling: 'Fall slowly, no fall damage.', conduit_power: 'Breathe, see and mine fast underwater.',
  dolphins_grace: 'Swim much faster.', bad_omen: 'Starts a raid or ominous trial when you enter a village/trial chamber.',
  hero_of_the_village: 'Villagers give discounts and gifts.', darkness: 'Screen goes dark in pulses (Warden).',
  trial_omen: 'Trial spawners become ominous.', raid_omen: 'A raid is about to start.',
  wind_charged: 'Bursts a gust of wind when you die.', weaving: 'Leaves cobwebs when you die, move faster in cobwebs.',
  oozing: 'Spawns slimes when you die.', infested: 'Silverfish can come out when you get hurt.',
  breath_of_the_nautilus: 'Keeps your air from running out underwater.'
}

// Words -> effect id
const EFFECT_WORDS = {
  speed: 'speed', fast: 'speed', faster: 'speed', swiftness: 'speed', swift: 'speed', quick: 'speed',
  slowness: 'slowness', slow: 'slowness', haste: 'haste', mining_fatigue: 'mining_fatigue', fatigue: 'mining_fatigue',
  strength: 'strength', healing: 'instant_health', heal: 'instant_health', health: 'instant_health', instant_health: 'instant_health',
  harming: 'instant_damage', damage: 'instant_damage', instant_damage: 'instant_damage',
  jump: 'jump_boost', jump_boost: 'jump_boost', leaping: 'jump_boost', nausea: 'nausea', regeneration: 'regeneration', regen: 'regeneration',
  resistance: 'resistance', fire_resistance: 'fire_resistance', fireproof: 'fire_resistance', water_breathing: 'water_breathing',
  invisibility: 'invisibility', invisible: 'invisibility', invis: 'invisibility', blindness: 'blindness', blind: 'blindness',
  night_vision: 'night_vision', hunger: 'hunger', weakness: 'weakness', weak: 'weakness', poison: 'poison', wither: 'wither',
  health_boost: 'health_boost', absorption: 'absorption', saturation: 'saturation', glowing: 'glowing', glow: 'glowing',
  levitation: 'levitation', levitate: 'levitation', float: 'levitation', luck: 'luck', lucky: 'luck', unluck: 'unluck', bad_luck: 'unluck',
  slow_falling: 'slow_falling', conduit_power: 'conduit_power', conduit: 'conduit_power', dolphins_grace: 'dolphins_grace', dolphin: 'dolphins_grace',
  bad_omen: 'bad_omen', hero_of_the_village: 'hero_of_the_village', hero: 'hero_of_the_village', darkness: 'darkness',
  trial_omen: 'trial_omen', raid_omen: 'raid_omen', wind_charged: 'wind_charged', weaving: 'weaving', oozing: 'oozing', infested: 'infested',
  breath_of_the_nautilus: 'breath_of_the_nautilus', turtle_master: 'turtle_master', turtle: 'turtle_master'
}
const TWO_WORDS = ['night vision', 'fire resistance', 'water breathing', 'slow falling', 'jump boost', 'instant health', 'instant damage',
  'mining fatigue', 'health boost', 'bad luck', 'conduit power', 'dolphins grace', 'dolphin grace', 'bad omen', 'hero of the village',
  'trial omen', 'raid omen', 'wind charged', 'make me strong', 'make me stronger', 'breath of the nautilus', 'turtle master', 'fire res', 'see in the dark', 'breathe underwater', 'jump higher']
const TWO_MAP = { make_me_strong: 'make_me strength', make_me_stronger: 'make_me strength', fire_res: 'fire_resistance', see_in_the_dark: 'night_vision', breathe_underwater: 'water_breathing', jump_higher: 'jump_boost', dolphin_grace: 'dolphins_grace', hero_of_the_village: 'hero_of_the_village' }

// "op" levels (amplifier = level - 1). Effects not listed: level I.
const OP_LEVEL = { speed: 10, haste: 10, strength: 20, jump_boost: 5, regeneration: 5, resistance: 5, health_boost: 10, absorption: 10,
  instant_health: 10, instant_damage: 10, poison: 5, wither: 5, slowness: 6, levitation: 2, luck: 10, dolphins_grace: 1, conduit_power: 1 }
// "god potion": the good stuff, all at once
const GOD = [['regeneration', 3], ['resistance', 4], ['strength', 3], ['speed', 3], ['haste', 3], ['jump_boost', 2], ['fire_resistance', 1],
  ['water_breathing', 1], ['night_vision', 1], ['health_boost', 5], ['absorption', 5], ['saturation', 1]]

const COLORS = { speed: 3402751, slowness: 9154528, haste: 14270531, strength: 16762624, instant_health: 16262179, instant_damage: 11101546,
  jump_boost: 16646020, regeneration: 13458603, resistance: 9520880, fire_resistance: 16750848, water_breathing: 10017472, invisibility: 16185078,
  night_vision: 12779366, weakness: 4738376, poison: 8889187, health_boost: 16284963, absorption: 2445989, luck: 5882118, slow_falling: 15978425, god: 16766720 }

module.exports = function makePotions ({ getBot, say, cmd, playerEntity }) {
  // ---------- understanding ----------
  function parse (text) {
    let t = ' ' + text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' '
    for (const two of TWO_WORDS) {
      const id = two.replace(/ /g, '_')
      t = t.replace(new RegExp(' ' + two + ' ', 'g'), ' ' + (TWO_MAP[id] || id) + ' ')
    }
    const words = t.trim().split(' ')
    const effects = [] // { id, level }
    for (let i = 0; i < words.length; i++) {
      const id = EFFECT_WORDS[words[i]] || (INFO[words[i]] ? words[i] : null)
      if (!id) continue
      const nx = words[i + 1]
      let level = null
      if (nx && /^\d+$/.test(nx) && Number(nx) <= 255 && !/^(min|minute|minutes|sec|second|seconds|s|m)$/.test(words[i + 2] || '')) level = Number(nx)
      else if (nx && ROMAN.indexOf(nx.toUpperCase()) > 0) level = ROMAN.indexOf(nx.toUpperCase())
      if (!effects.some(e => e.id === id)) effects.push({ id, level })
    }
    // duration: "for 5 minutes", "30 seconds", "forever"
    let seconds = null
    const m = t.match(/ (\d+) ?(min|mins|minute|minutes|m|sec|secs|second|seconds|s|hour|hours|h) /)
    if (m) seconds = Number(m[1]) * (/^h/.test(m[2]) ? 3600 : /^m/.test(m[2]) ? 60 : 1)
    if (/\b(forever|infinite|infinity|permanent|always|unlimited)\b/.test(t)) seconds = -1
    const form = /\b(arrow|arrows|tipped)\b/.test(t) ? 'tipped_arrow' : /\b(lingering|cloud)\b/.test(t) ? 'lingering_potion' : /\b(splash|throw|throwable|throwing)\b/.test(t) ? 'splash_potion' : 'potion'
    // "3 potions" = count, but "strength 2 potion" = level 2
    let countMatch = t.match(/ (\w+) (\d+) (potions|potion|arrows|arrow|bottles|splash|lingering) /)
    countMatch = countMatch && !(EFFECT_WORDS[countMatch[1]] || INFO[countMatch[1]]) ? [null, countMatch[2]] : null
    return {
      t, effects, seconds, form,
      count: countMatch ? Math.min(64, Number(countMatch[1])) : (form === 'tipped_arrow' ? 64 : 1),
      long: /\b(long|longer|extended|redstone)\b/.test(t),
      strong: /\b(strong|stronger|ii|level 2|glowstone)\b/.test(t) && !/\bmake me strong\b/.test(t),
      maxed: /\b(max|maxed|maximum|best|strongest|full)\b/.test(t),
      op: /\b(op|overpowered|broken|insane|godly|hacked)\b/.test(t),
      god: /\b(god potion|god|all effects|all good effects|every effect|super potion|ultimate potion)\b/.test(t),
      potionWord: /\b(potion|potions|splash|lingering|arrow|arrows|tipped|bottle|elixir|brew)\b/.test(t),
      effectWord: /\b(effect|effects)\b/.test(t),
      question: /\b(how|what|which|why|explain|tell me about|does|do i|can i|list|guide|recipe|recipes|ingredient|ingredients)\b/.test(t) && !/\b(give|gimme|get me|i want|i need|can i have|can i get|make_me)\b/.test(t),
      want: /\b(give|gimme|get me|make me|i want|i need|brew me|craft me|apply|put)\b/.test(t)
    }
  }

  // ---------- making items ----------
  // The best NORMAL potion id for an effect: strong if it exists, else long
  function vanillaId (pot, p) {
    const d = POTIONS[pot]
    const hasLong = d.dur[1] !== undefined && d.dur[1] !== null
    const hasStrong = d.dur[2] !== undefined
    if ((p.strong || p.maxed) && hasStrong) return 'strong_' + pot
    if ((p.long || p.maxed) && hasLong) return 'long_' + pot
    return pot
  }
  function vanillaText (id) {
    const pot = id.replace(/^(long_|strong_)/, '')
    const d = POTIONS[pot]
    const strong = id.startsWith('strong_'), long = id.startsWith('long_')
    const lvl = strong ? (d.strongLevel || 2) : 1
    const secs = strong ? d.dur[2] : long ? d.dur[1] : d.dur[0]
    return `${pretty(pot)}${lvl > 1 ? ' ' + roman(lvl) : ''} (${secs === 0 ? 'instant' : time(secs)})`
  }
  function give (user, form, contents, count, name) {
    const comps = [`potion_contents=${contents}`]
    // custom_name, not item_name: potions ignore item_name and show "Uncraftable Potion" (tested in 26.1)
    if (name) comps.push(`custom_name={text:${JSON.stringify(name)},italic:false,color:"gold"}`)
    cmd(`give ${user} ${form}[${comps.join(',')}] ${count}`)
  }
  const formName = f => ({ potion: 'Potion', splash_potion: 'Splash Potion', lingering_potion: 'Lingering Potion', tipped_arrow: 'Tipped Arrows' })[f]

  function customPotion (user, p, list, title) {
    const secs = p.seconds !== null ? p.seconds : (p.op || p.god ? -1 : 480)
    const ticks = secs < 0 ? -1 : Math.round(secs * 20)
    const parts = list.map(([id, lvl]) => `{id:"minecraft:${id}",amplifier:${Math.max(0, lvl - 1)},duration:${ticks},show_particles:false,show_icon:true}`)
    const color = COLORS[list.length > 3 ? 'god' : list[0][0]] || 16766720
    give(user, p.form, `{custom_color:${color},custom_effects:[${parts.join(',')}]}`, p.count, title)
    say(`${formName(p.form)}${p.count > 1 ? ' x' + p.count : ''} "${title}": ${list.map(([id, l]) => pretty(id) + (l > 1 ? ' ' + roman(l) : '')).join(', ')} (${time(secs)})`)
  }

  function givePotions (user, p) {
    if (p.god) {
      customPotion(user, p, p.op ? GOD.map(([id, l]) => [id, Math.max(l, OP_LEVEL[id] || l)]) : GOD, p.op ? 'OP God Potion' : 'God Potion')
      return
    }
    for (const e of p.effects) {
      const pot = e.id === 'turtle_master' ? 'turtle_master' : POTION_FOR[e.id]
      // a normal brewable potion fits: use the real one (looks and works exactly like a brewed one)
      const normalLevel = !e.level || e.level === 1 || (e.level === 2 && pot && POTIONS[pot].dur[2] !== undefined)
      if (pot && !p.op && p.seconds === null && normalLevel) {
        const id = vanillaId(pot, Object.assign({}, p, { strong: p.strong || e.level === 2 }))
        give(user, p.form, `{potion:"minecraft:${id}"}`, p.count)
        let extra = ''
        if (p.form === 'lingering_potion') extra = ' (lingering lasts 1/4 as long per hit)'
        if (p.form === 'tipped_arrow') extra = ' (arrows last 1/8 as long)'
        say(`${formName(p.form)}${p.count > 1 ? ' x' + p.count : ''}: ${vanillaText(id)}${extra}`)
        continue
      }
      if (e.id === 'turtle_master') { give(user, p.form, '{potion:"minecraft:strong_turtle_master"}', p.count); say(`${formName(p.form)}: Turtle Master (strong)`); continue }
      // custom: any effect, any level, any time
      const level = e.level || (p.op ? (OP_LEVEL[e.id] || 1) : p.maxed ? Math.max(2, OP_LEVEL[e.id] ? 3 : 1) : 1)
      customPotion(user, p, [[e.id, Math.min(255, level)]], `${p.op ? 'OP ' : ''}Potion of ${pretty(e.id)}`)
      if (!pot && !p.op) say(`Note: ${pretty(e.id)} can't be brewed in survival, so this is a special (command) potion.`)
    }
  }

  // ---------- effects straight on you ----------
  function applyEffects (user, p) {
    if (/\b(clear|remove|cure|stop|no more)\b/.test(p.t)) { cmd(`effect clear ${user}`); say('All your effects are cleared! (Milk does that too.)'); return }
    if (p.god) { for (const [id, l] of GOD) cmd(`effect give ${user} minecraft:${id} ${p.seconds === null || p.seconds < 0 ? 'infinite' : p.seconds} ${l - 1} true`); say('You got the God effects! Say "clear my effects" to remove them.'); return }
    for (const e of p.effects) {
      if (e.id === 'turtle_master') { cmd(`effect give ${user} minecraft:slowness 20 3`); cmd(`effect give ${user} minecraft:resistance 20 2`); continue }
      const healMe = e.id === 'instant_health' && /\bheal me\b/.test(p.t) // big heal
      const level = e.level || (healMe ? 3 : p.op ? (OP_LEVEL[e.id] || 1) : p.maxed || p.strong ? 2 : 1)
      const secs = p.seconds !== null ? (p.seconds < 0 ? 'infinite' : p.seconds) : (e.id === 'instant_health' || e.id === 'instant_damage' ? 1 : 300)
      cmd(`effect give ${user} minecraft:${e.id} ${secs} ${Math.min(255, level) - 1} true`)
      say(`${pretty(e.id)}${level > 1 ? ' ' + roman(level) : ''} on you${secs === 1 ? '' : ' for ' + (secs === 'infinite' ? 'ever' : time(secs))}! ${INFO[e.id] || ''}`)
    }
  }

  // ---------- knowledge ----------
  function brewSteps (pot) {
    const d = POTIONS[pot]
    if (!d.ingredient) return `${pretty(pot)}: ${d.note}`
    const base = d.base === 'awkward' ? 'Water Bottle + Nether Wart = Awkward Potion, then add' : d.base === 'water bottle' ? 'Water Bottle +' : `Potion of ${pretty(d.base)} +`
    return `${pretty(pot)}: ${base} ${pretty(d.ingredient)}.${d.dur[1] ? ' Redstone = longer (' + time(d.dur[1]) + ').' : ''}${d.dur[2] !== undefined ? ' Glowstone = level ' + roman(d.strongLevel || 2) + '.' : ''}`
  }
  function answer (p) {
    const t = p.t
    if (/\b(guide|basics|how (does|do) brewing|how to brew|brewing work)\b/.test(t) && !p.effects.length) {
      say('Brewing: Brewing Stand + Blaze Powder (fuel). Put Water Bottles in, add Nether Wart = Awkward Potion. Then add an ingredient (Sugar = Swiftness, Blaze Powder = Strength...).')
      say('Then: Redstone = lasts longer, Glowstone = level II, Fermented Spider Eye = opposite effect, Gunpowder = Splash, then Dragon\'s Breath = Lingering. Lingering + 8 arrows = 8 tipped arrows.')
      return true
    }
    if (/\b(list|all potions|which potions|what potions)\b/.test(t)) {
      say('Brewable: ' + Object.keys(POTIONS).filter(k => POTIONS[k].ingredient).map(pretty).join(', ') + '. Luck is commands-only.')
      return true
    }
    if (!p.effects.length) return false
    const e = p.effects[0]
    const pot = e.id === 'turtle_master' ? 'turtle_master' : POTION_FOR[e.id]
    if (/\b(how long|duration|last|lasts)\b/.test(t) && pot) {
      const d = POTIONS[pot]
      say(`${pretty(pot)}: ${time(d.dur[0])}${d.dur[1] ? ', long ' + time(d.dur[1]) : ''}${d.dur[2] !== undefined ? ', level ' + roman(d.strongLevel || 2) + ' ' + time(d.dur[2]) : ''}. Splash: same, lingering: 1/4, arrows: 1/8.`)
      return true
    }
    if (/\b(how|brew|make|recipe|ingredient|ingredients|craft)\b/.test(t)) {
      say(pot ? brewSteps(pot) : `${pretty(e.id)} can't be brewed. ${INFO[e.id] || ''} I can still make you a special potion of it!`)
      return true
    }
    say(`${pretty(e.id)}: ${INFO[e.id] || ''}${pot && POTIONS[pot].ingredient ? ' Brew it with ' + pretty(POTIONS[pot].ingredient) + '.' : pot ? '' : ' Not brewable (commands only).'}`)
    return true
  }

  function brewingKit (user) {
    const items = [['brewing_stand', 1], ['blaze_powder', 64], ['nether_wart', 64], ['glass_bottle', 64], ['cauldron', 1], ['water_bucket', 1],
      ['redstone', 64], ['glowstone_dust', 64], ['gunpowder', 64], ['dragon_breath', 64], ['fermented_spider_eye', 64],
      ['sugar', 64], ['golden_carrot', 64], ['magma_cream', 64], ['rabbit_foot', 64], ['glistering_melon_slice', 64], ['spider_eye', 64],
      ['ghast_tear', 64], ['pufferfish', 64], ['phantom_membrane', 64], ['turtle_helmet', 1], ['breeze_rod', 64], ['cobweb', 64], ['slime_block', 64], ['stone', 64]]
    for (const [n, c] of items) cmd(`give ${user} ${n} ${c}`)
    say('Brewing kit delivered: stand, fuel, nether wart, bottles and EVERY ingredient. Say "brewing guide" if you need help!')
  }

  // ---------- main entry ----------
  function handle (user, text) {
    const p = parse(text)
    const t = p.t
    if (/\bbrewing (kit|stuff|setup|set|station|everything|items|ingredients)\b|\b(all|every) (the )?ingredients\b/.test(t)) { brewingKit(user); return true }
    const aboutPotions = p.potionWord || /\b(brew|brewing)\b/.test(t)
    const aboutEffects = p.effectWord || /\bmake_me strength\b/.test(t) || /\bmake me (invisible|fast|faster|strong|stronger|glow|float|lucky|fireproof|jump higher)\b|\bheal me\b|\b(see in the dark|breathe underwater)\b/.test(t) || /\b(clear|remove|cure) (my |all )?(the )?effects\b/.test(t)
    if (!aboutPotions && !aboutEffects && !(p.effects.length && p.question)) return false
    // enchanting questions are not ours ("fire aspect", "protection")
    if (/\benchant/.test(t)) return false

    if (p.question && answer(p)) return true
    if (aboutEffects && !p.potionWord) {
      if (!p.effects.length && !p.god && !/\b(clear|remove|cure)\b/.test(t)) { say('Which effect? Example: "give me speed 2 effect".'); return true }
      applyEffects(user, p)
      return true
    }
    if (p.god || p.effects.length) { givePotions(user, p); return true }
    if (/\b(give|gimme|get me|i want|i need)\b/.test(t)) { say('Which potion? Example: "strength potion", "splash healing", "op speed potion", "god potion".'); return true }
    return answer(p)
  }

  return { handle, parse }
}
