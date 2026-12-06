// =====================================================
//  brain.js - personality, small talk, memory and mini games.
//  Memory is saved in memory.json so the bot remembers after restarts.
// =====================================================
const fs = require('fs')
const path = require('path')
const MEM_FILE = path.join(__dirname, 'memory.json')

const pick = arr => arr[Math.floor(Math.random() * arr.length)]

const FACTS = [
  'Creepers were made by accident: a pig model with the height and length swapped!',
  'An Enderman will not attack you if you wear a carved pumpkin on your head.',
  'Diamonds are most common around height Y -59.',
  'Netherite is so tough it floats in lava and does not burn.',
  'One day in Minecraft lasts 20 real minutes.',
  'Axolotls play dead when they get hurt.',
  'Bees get angry at you if you break their nest without a campfire under it.',
  'Tridents can only be found by killing drowned.',
  'Goats can ram you right off a mountain.'
]
const RIDDLES = [
  { q: 'I explode when I get close to you and I am green. What am I?', a: ['creeper'] },
  { q: 'I am the hardest material, I come from ancient debris. What am I?', a: ['netherite'] },
  { q: 'I teleport, I hate water and I steal blocks. What am I?', a: ['enderman', 'ender man'] },
  { q: 'Hot, orange and I flow. Fall in me and say goodbye to your stuff. What am I?', a: ['lava'] },
  { q: 'Combine me with coal and you get a torch. What am I?', a: ['stick', 'sticks'] },
  { q: 'I am a boss with 3 heads. What am I?', a: ['wither'] },
  { q: 'I am purple, I fly, and I live at the end of the game. What am I?', a: ['ender dragon', 'dragon'] }
]
const TRIVIA = [
  { q: 'How many blocks of obsidian are needed for the smallest nether portal frame (no corners)?', a: ['10', 'ten'] },
  { q: 'What do you feed a horse to tame it faster: golden apple or bread?', a: ['golden apple', 'golden'] },
  { q: 'Which mob drops gunpowder?', a: ['creeper', 'creepers', 'ghast'] },
  { q: 'What tool do you need to mine diamonds: iron pickaxe or stone pickaxe?', a: ['iron'] },
  { q: 'How many eyes of ender does an end portal need?', a: ['12', 'twelve'] }
]

module.exports = function makeBrain ({ say, OWNER }) {
  let mem = { name: null, facts: [], favorites: {} }
  try { mem = Object.assign(mem, JSON.parse(fs.readFileSync(MEM_FILE, 'utf8'))) } catch (e) {}
  const save = () => fs.writeFileSync(MEM_FILE, JSON.stringify(mem, null, 2))
  const nick = () => mem.name || 'boss'

  let game = null // { type, answer, tries, until }

  // Called FIRST for every owner message while a game is running. Returns true if it used the message.
  function gameAnswer (text, looksLikeCommand) {
    if (!game) return false
    if (Date.now() > game.until) { game = null; return false }
    const t = text.toLowerCase().trim()
    if (/give up|i quit|tell me the answer|what('?s| is) the answer|^answer\??$|stop (the )?game/.test(t)) {
      say(`The answer was: ${Array.isArray(game.answer) ? game.answer[0] : game.answer}`)
      game = null
      return true
    }
    if (game.type === 'number') {
      const n = Number(t.match(/-?\d+/)?.[0])
      if (!Number.isFinite(n)) return false
      game.tries++
      if (n === game.answer) { say(`YES! ${n} is right! You got it in ${game.tries} tries, ${nick()}!`); game = null } else say(n < game.answer ? `${n}? Higher!` : `${n}? Lower!`)
      return true
    }
    if (game.type === 'math') {
      const n = Number(t.match(/-?\d+/)?.[0])
      if (!Number.isFinite(n)) return false
      if (n === game.answer) { game.score++; say(`Correct! Score: ${game.score}. Next one...`); mathQuestion() } else { say(`Nope, it was ${game.answer}. Final score: ${game.score}`); game = null }
      return true
    }
    // riddle / trivia: check words
    if (game.answer.some(a => t.includes(a))) { say(pick(['Correct!! You are smart!', 'Yes! That\'s it!', 'Right answer! GG'])); game = null; return true }
    if (looksLikeCommand) return false // it's a command, not an answer
    if (t.split(/\s+/).length <= 2) { say('Nope! Try again (or say "give up").'); return true }
    return false // long sentence = probably a command, let it through
  }

  function mathQuestion () {
    const a = 2 + Math.floor(Math.random() * 11), b = 2 + Math.floor(Math.random() * 11)
    const op = pick(['+', '-', 'x'])
    const answer = op === '+' ? a + b : op === '-' ? a - b : a * b
    game = Object.assign(game || { score: 0 }, { type: 'math', answer, until: Date.now() + 60000 })
    say(`What is ${a} ${op} ${b}?`)
  }

  const games = {
    guess () { game = { type: 'number', answer: 1 + Math.floor(Math.random() * 100), tries: 0, until: Date.now() + 300000 }; say('I picked a number from 1 to 100. Guess it!') },
    riddle () { const r = pick(RIDDLES); game = { type: 'words', answer: r.a, until: Date.now() + 120000 }; say('Riddle: ' + r.q) },
    trivia () { const r = pick(TRIVIA); game = { type: 'words', answer: r.a, until: Date.now() + 120000 }; say('Trivia: ' + r.q) },
    math () { game = null; mathQuestion() },
    fact () { say('Fun fact: ' + pick(FACTS)) },
    eightball () { say(pick(['Yes, for sure!', 'No way.', 'Maybe... ask again later.', 'The creepers say yes.', 'Definitely not.', 'It is certain!', 'I would not count on it.', 'Ask the Enderman.'])) }
  }

  // Things that must be checked BEFORE looking for commands (memory etc.). Returns true if handled.
  function memoryTalk (text) {
    const t = text.trim()
    let m
    if ((m = t.match(/^(?:please )?(?:remember|don'?t forget|note)(?: that)? (.+)/i))) {
      mem.facts.push(m[1]); if (mem.facts.length > 50) mem.facts.shift(); save()
      say(pick(['Got it, I\'ll remember: ', 'Saved in my brain: ', 'Noted: ']) + m[1]); return true
    }
    if (/what do you (remember|know)|what did i tell you/i.test(t)) {
      const lines = []
      if (mem.name) lines.push('Your name is ' + mem.name)
      for (const [k, v] of Object.entries(mem.favorites)) lines.push(`Your favorite ${k} is ${v}`)
      lines.push(...mem.facts.slice(-5))
      if (!lines.length) say('I don\'t remember anything yet. Tell me "remember ..."!')
      else lines.forEach(l => say('- ' + l))
      return true
    }
    if (/forget (everything|it all|all)/i.test(t)) { mem = { name: null, facts: [], favorites: {} }; save(); say('Memory wiped. Who are you again? :)'); return true }
    if ((m = t.match(/(?:my name is|call me|i am called|i'm called) (\w+)/i))) { mem.name = m[1]; save(); say(`Nice to meet you, ${m[1]}! I'll remember that.`); return true }
    if (/what('?s| is) my name|who am i/i.test(t)) { say(mem.name ? `You are ${mem.name}, my favorite player!` : 'I don\'t know yet! Tell me "my name is ..."'); return true }
    if ((m = t.match(/my fav(?:ou?rite)? (\w+) is (.+)/i))) { mem.favorites[m[1].toLowerCase()] = m[2]; save(); say(`${m[2]}? Great choice! I'll remember.`); return true }
    if ((m = t.match(/what('?s| is) my fav(?:ou?rite)? (\w+)/i))) {
      const v = mem.favorites[m[2].toLowerCase()]
      say(v ? `Your favorite ${m[2]} is ${v}!` : `You never told me your favorite ${m[2]}.`); return true
    }
    return false
  }

  // Small talk: used only when no command was found. Returns true if handled.
  function smallTalk (text) {
    const t = text.toLowerCase()
    const has = re => re.test(t)
    const r = msg => { say(msg); return true }
    if (has(/how are (you|u)|how r u|how('?s| is) it going|wassup|what'?s up|sup\b/)) return r(pick(['I\'m great! Ready to build something huge.', 'Feeling blocky! You?', 'Doing awesome, ' + nick() + '! What are we doing next?']))
    if (has(/thank|thx|\bty\b|appreciate/)) return r(pick(['You\'re welcome!', 'Anytime, ' + nick() + '!', 'No problem! What next?']))
    if (has(/good (bot|job|boy|work)|well done|nice|awesome|amazing|cool|great|love (you|u)|best bot/)) return r(pick(['Aww thanks! :D', 'I try my best!', 'You\'re the best, ' + nick() + '!']))
    if (has(/stupid|dumb|idiot|bad bot|useless|trash|shit|sucks?|hate (you|u)|worst/)) return r(pick(['Ouch! Tell me what went wrong and I\'ll do better.', 'Sorry! Try saying it differently, or type help.', 'I\'m still learning! Give me another chance.']))
    if (has(/who are (you|u)|your name|what are (you|u)/)) return r('I\'m ClaudeBot, your Minecraft helper! I build, fight, find stuff and play games.')
    if (has(/what can (you|u) do|what do (you|u) do|commands/)) return r('I build castles, mansions, bridges, farms... I find diamonds, villages and caves, fight monsters, protect you and play games. Type help for the full list!')
    if (has(/bored|nothing to do|what should (we|i) do/)) return r(pick(['Let\'s build a huge castle! Say "build a huge castle".', 'Want to play? Say "guess the number" or "riddle".', 'Let\'s go diamond hunting! Say "find diamonds".', 'Say "build an arena" then "spawn 5 zombies" and watch me fight!']))
    if (has(/^(lol|lmao|haha|xd|hehe)/)) return r(pick(['Haha!', 'LOL', ':D']))
    if (has(/sorry/)) return r('No worries!')
    if (has(/good (morning|night)/)) return r(t.includes('night') ? 'Good night! Sleep well.' : 'Good morning! Let\'s build something.')
    if (has(/^(will|should|am|is|are|do|does|can) (i|it|we|my|this|he|she|they)\b/) && t.trim().endsWith('?')) { games.eightball(); return true }
    if (has(/^(yes|yeah|yep|ok|okay|sure|no|nope|nah)\b/)) return r(pick(['Okay!', 'Alright!', 'Got it.']))
    return false
  }

  // Reacts to server messages: owner died, got an advancement, joined
  function onServerMessage (m) {
    if (!m.includes(OWNER)) return
    if (/has made the advancement|has completed the challenge|has reached the goal/.test(m)) say(pick(['GG! Nice advancement!', 'Woohoo, achievement unlocked!']))
    else if (/was slain|died|fell|drowned|burned|blew up|was shot|hit the ground|was killed|starved|suffocated|tried to swim in lava|went off with a bang|withered/.test(m)) say(pick(['Noooo! Rest in peace :(', 'Ouch, that looked painful!', 'Want me to "protect" you next time?']))
  }

  function greet () { say(pick(['Welcome back', 'Hey', 'Salam']) + ', ' + nick() + '!') }

  return { gameAnswer, memoryTalk, smallTalk, games, onServerMessage, greet }
}
