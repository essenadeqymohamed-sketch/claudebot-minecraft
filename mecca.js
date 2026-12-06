// =====================================================
//  mecca.js - builds Al-Masjid al-Haram (the Great Mosque of Mecca), very big.
//
//  ~250 x 250 blocks + the Abraj Al Bait clock tower behind it.
//  Kaaba (kiswa, golden band, door, Black Stone, mizab, shadhirwan), Hijr Ismail,
//  Maqam Ibrahim, white marble Mataf with lamps, Ottoman arcades with domes,
//  3-floor outer building with arched windows, columns, red prayer carpets, lights,
//  4 grand gates, 12 minarets, and the clock tower with 4 clock faces and a golden crown.
//
//  Placed in front of the player, centered ~150 blocks ahead. Uses run(cmd) which sends
//  ONE command at a time and waits for the server's answer (no freezing, no lost commands),
//  and force-loads the area first because it is bigger than what the game keeps loaded.
// =====================================================

module.exports = function makeMecca ({ say }) {
  // ---- local coordinates: v = sideways (right), u = forward (away from the player) ----
  function setup (C, d) {
    const r = { x: -d.z, z: d.x }
    const W = (v, u) => ({ x: C.x + r.x * v + d.x * u, z: C.z + r.z * v + d.z * u })
    return W
  }

  async function build (ctx) {
    const { run, C, d, Y, user, isAborted } = ctx
    const W = setup(C, d)
    let count = 0
    let errors = 0
    // send one command, retry while the area is still loading
    async function c (cmd) {
      if (isAborted()) throw new Error('aborted')
      for (let i = 0; i < 25; i++) {
        const reply = await run(cmd)
        if (/not loaded|is not loaded/i.test(reply)) { await new Promise(r => setTimeout(r, 1500)); continue }
        if (/Unknown|Incorrect|Expected|Invalid|Too many blocks|Malformed/i.test(reply)) { errors++; if (errors < 6) console.log('>> mecca build error:', reply, '<=', cmd) }
        count++
        return reply
      }
      errors++
    }
    // fill a local box (any size: split into pieces of max 32768 blocks)
    async function box (v1, y1, u1, v2, y2, u2, block, mode = '') {
      const a = W(v1, u1), b = W(v2, u2)
      await world(Math.min(a.x, b.x), Math.min(y1, y2), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(y1, y2), Math.max(a.z, b.z), block, mode)
    }
    async function world (x1, y1, z1, x2, y2, z2, block, mode) {
      const dx = x2 - x1 + 1, dy = y2 - y1 + 1, dz = z2 - z1 + 1
      if (dx * dy * dz <= 32768) return c(`fill ${x1} ${y1} ${z1} ${x2} ${y2} ${z2} ${block}${mode ? ' ' + mode : ''}`)
      if (dx >= dy && dx >= dz) { const m = x1 + Math.floor(dx / 2) - 1; await world(x1, y1, z1, m, y2, z2, block, mode); return world(m + 1, y1, z1, x2, y2, z2, block, mode) }
      if (dz >= dy) { const m = z1 + Math.floor(dz / 2) - 1; await world(x1, y1, z1, x2, y2, m, block, mode); return world(x1, y1, m + 1, x2, y2, z2, block, mode) }
      const m = y1 + Math.floor(dy / 2) - 1; await world(x1, y1, z1, x2, m, z2, block, mode); return world(x1, m + 1, z1, x2, y2, z2, block, mode)
    }
    const set = (v, y, u, block) => box(v, y, u, v, y, u, block)
    // flat disc (horizontal) and upright discs (on a wall facing u or facing v)
    async function disc (vc, uc, rad, y, block) {
      for (let du = -rad; du <= rad; du++) { const h = Math.floor(Math.sqrt(rad * rad - du * du)); await box(vc - h, y, uc + du, vc + h, y, uc + du, block) }
    }
    async function wallDiscU (vc, yc, u, rad, block) { // wall facing the u direction
      for (let dy = -rad; dy <= rad; dy++) { const h = Math.floor(Math.sqrt(rad * rad - dy * dy)); await box(vc - h, yc + dy, u, vc + h, yc + dy, u, block) }
    }
    async function wallDiscV (v, yc, uc, rad, block) { // wall facing the v direction
      for (let dy = -rad; dy <= rad; dy++) { const h = Math.floor(Math.sqrt(rad * rad - dy * dy)); await box(v, yc + dy, uc - h, v, yc + dy, uc + h, block) }
    }

    const TOP = 318 // highest buildable block
    const R = 125 // half size of the mosque
    const tower = { u: 192, half: 28 } // clock tower position (behind the mosque)
    const towerH = Math.max(120, Math.min(232, TOP - Y - 2))

    // ================= 0. load the whole area =================
    say('Bismillah! Building Al-Masjid al-Haram... this takes a few minutes. Loading the area first.')
    const a = W(-R - 5, -R - 5), b = W(R + 5, tower.u + tower.half + 5)
    const cx1 = Math.floor(Math.min(a.x, b.x) / 16), cx2 = Math.floor(Math.max(a.x, b.x) / 16)
    const cz1 = Math.floor(Math.min(a.z, b.z) / 16), cz2 = Math.floor(Math.max(a.z, b.z) / 16)
    const loaded = []
    for (let x = cx1; x <= cx2; x += 16) {
      for (let z = cz1; z <= cz2; z += 16) {
        const area = `${x * 16} ${z * 16} ${Math.min(cx2, x + 15) * 16 + 15} ${Math.min(cz2, z + 15) * 16 + 15}`
        loaded.push(area)
        await c(`forceload add ${area}`)
      }
    }
    try {
      // ================= 1. clear and level the ground =================
      say('Step 1/9: clearing and leveling the ground...')
      await box(-R - 2, Y, -R - 2, R + 2, Y + 75, R + 2, 'air')
      await box(-tower.half - 4, Y, tower.u - tower.half - 4, tower.half + 4, Y + 75, tower.u + tower.half + 4, 'air')
      await box(-R - 2, Y - 7, -R - 2, R + 2, Y - 2, R + 2, 'stone')
      await box(-R - 2, Y - 1, -R - 2, R + 2, Y - 1, R + 2, 'polished_diorite')
      await box(-tower.half - 4, Y - 7, tower.u - tower.half - 4, tower.half + 4, Y - 1, tower.u + tower.half + 4, 'smooth_stone')

      // ================= 2. the Mataf (white marble circle) =================
      say('Step 2/9: the Mataf, white marble around the Kaaba...')
      await disc(0, 0, 48, Y - 1, 'smooth_quartz')
      // prayer circles: thin rings of white marble lines
      for (const rr of [44, 36, 28, 20]) { await disc(0, 0, rr, Y - 1, 'chiseled_quartz_block'); await disc(0, 0, rr - 1, Y - 1, 'smooth_quartz') }

      // ================= 3. the Kaaba =================
      say('Step 3/9: the Kaaba...')
      await box(-6, Y, -7, 6, Y, 6, 'smooth_quartz_slab') // shadhirwan (marble base)
      await box(-5, Y, -6, 5, Y + 12, 5, 'black_concrete') // kiswa
      await box(-5, Y + 8, -6, 5, Y + 8, 5, 'gold_block') // golden band (hizam)
      await box(-5, Y + 9, -6, 5, Y + 9, 5, 'yellow_glazed_terracotta') // calligraphy
      await box(-5, Y + 10, -6, 5, Y + 10, 5, 'gold_block')
      await box(-5, Y + 4, -6, 5, Y + 4, 5, 'black_glazed_terracotta') // lower embroidered line
      await box(-4, Y + 12, -5, 4, Y + 12, 4, 'black_concrete')
      // the door (golden, raised above the ground, near the Black Stone corner), facing the player
      await box(-4, Y + 1, -7, 0, Y + 7, -7, 'raw_gold_block') // frame
      await box(-3, Y + 2, -7, -1, Y + 6, -7, 'gold_block') // door
      await set(-2, Y + 4, -7, 'yellow_glazed_terracotta') // sitara center
      await box(-4, Y, -8, 0, Y, -8, 'smooth_quartz_stairs') // steps toward the door
      // the Black Stone: corner, in a silver frame
      await box(-6, Y + 1, -7, -5, Y + 2, -6, 'iron_block')
      await set(-6, Y + 1, -7, 'blackstone')
      // mizab (golden rain spout) toward Hijr Ismail
      await box(6, Y + 11, -1, 8, Y + 11, 0, 'gold_block')

      // ================= 4. Hijr Ismail and Maqam Ibrahim =================
      say('Step 4/9: Hijr Ismail and Maqam Ibrahim...')
      const done = new Set()
      for (let t = -80; t <= 80; t += 3) {
        const v = Math.round(5 + 9 * Math.cos(t * Math.PI / 180)), u = Math.round(9 * Math.sin(t * Math.PI / 180))
        const k = v + ',' + u
        if (done.has(k) || v <= 5) continue
        done.add(k)
        await box(v, Y, u, v, Y + 1, u, 'quartz_bricks')
        await set(v, Y + 2, u, 'smooth_quartz_slab')
      }
      // Maqam Ibrahim: golden cage with a crystal dome, in front of the door
      const mv = -2, mu = -17
      await box(mv - 1, Y, mu - 1, mv + 1, Y, mu + 1, 'smooth_quartz')
      await box(mv - 1, Y + 1, mu - 1, mv + 1, Y + 3, mu + 1, 'glass')
      for (const [a1, b1] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) await box(mv + a1, Y + 1, mu + b1, mv + a1, Y + 3, mu + b1, 'gold_block')
      await set(mv, Y + 1, mu, 'gold_block')
      await box(mv - 1, Y + 4, mu - 1, mv + 1, Y + 4, mu + 1, 'gold_block')
      await set(mv, Y + 5, mu, 'gold_block')
      await set(mv, Y + 6, mu, 'lightning_rod')
      // Mataf lamp posts
      for (let ang = 0; ang < 360; ang += 30) {
        const v = Math.round(46 * Math.cos(ang * Math.PI / 180)), u = Math.round(46 * Math.sin(ang * Math.PI / 180))
        await box(v, Y, u, v, Y + 3, u, 'diorite_wall')
        await set(v, Y + 4, u, 'sea_lantern')
      }

      // ================= 5. the Ottoman arcades (old portico) =================
      say('Step 5/9: the Ottoman arcades with their domes...')
      const Ai = 60, Bi = 58, Ao = 70, Bo = 68, H = 12
      const strips = [[-Ao, -Bo, Ao, -Bi], [-Ao, Bi, Ao, Bo], [-Ao, -Bi, -Ai, Bi], [Ai, -Bi, Ao, Bi]]
      for (const [v1, u1, v2, u2] of strips) {
        await box(v1, Y, u1, v2, Y + H, u2, 'smooth_sandstone') // solid
        await box(v1 + 1, Y, u1 + 1, v2 - 1, Y + H - 3, u2 - 1, 'air') // halls inside
        await box(v1 + 1, Y + H - 3, u1 + 1, v2 - 1, Y + H - 3, u2 - 1, 'smooth_quartz') // white ceiling
        await box(v1 + 1, Y - 1, u1 + 1, v2 - 1, Y - 1, u2 - 1, 'smooth_quartz') // marble floor
        await box(v1 + 1, Y, u1 + 1, v2 - 1, Y, u2 - 1, 'red_carpet')
      }
      // open arches on the courtyard side, pillars every 4 blocks
      async function arcade (side) {
        for (let i = -Ai + 2; i <= Ai - 2; i += 4) {
          const [v, u] = side === 'S' ? [i, -Bi] : side === 'N' ? [i, Bi] : side === 'W' ? [-Ai, i] : [Ai, i]
          if (side === 'S' || side === 'N') { await box(v + 1, Y, u, v + 3, Y + 6, u, 'air'); await set(v + 1, Y + 6, u, 'smooth_sandstone'); await set(v + 3, Y + 6, u, 'smooth_sandstone') } else { await box(v, Y, u + 1, v, Y + 6, u + 3, 'air'); await set(v, Y + 6, u + 1, 'smooth_sandstone'); await set(v, Y + 6, u + 3, 'smooth_sandstone') }
          await set(v, Y + 7, u, 'chiseled_sandstone') // pillar capital
        }
      }
      for (const s of ['S', 'N', 'W', 'E']) await arcade(s)
      // rows of small domes on the arcade roof
      async function dome (v, u) {
        await box(v - 2, Y + H + 1, u - 2, v + 2, Y + H + 1, u + 2, 'smooth_quartz')
        await box(v - 1, Y + H + 2, u - 1, v + 1, Y + H + 2, u + 1, 'smooth_quartz')
        await set(v, Y + H + 3, u, 'smooth_quartz')
        await set(v, Y + H + 4, u, 'lightning_rod')
      }
      for (let i = -Ao + 4; i <= Ao - 4; i += 7) { await dome(i, -(Bi + Bo) / 2 | 0); await dome(i, (Bi + Bo) / 2 | 0) }
      for (let i = -Bi + 4; i <= Bi - 4; i += 7) { await dome(-(Ai + Ao) / 2 | 0, i); await dome((Ai + Ao) / 2 | 0, i) }

      // ================= 6. the great outer building (3 floors) =================
      say('Step 6/9: the great outer building, 3 floors with carpets and lights...')
      const OH = 33
      const rings = [[-R, -R, R, -Bo - 1], [-R, Bo + 1, R, R], [-R, -Bo, -Ao - 1, Bo], [Ao + 1, -Bo, R, Bo]]
      for (const [v1, u1, v2, u2] of rings) {
        for (const fy of [Y - 1, Y + 10, Y + 21, Y + OH]) await box(v1, fy, u1, v2, fy, u2, fy === Y + OH ? 'smooth_quartz' : 'polished_diorite') // floors + roof
        for (const fy of [Y, Y + 11, Y + 22]) await box(v1, fy, u1, v2, fy, u2, 'red_carpet') // prayer carpets
        const mid = [(v1 + v2) / 2 | 0, (u1 + u2) / 2 | 0]
        for (const fy of [Y + 10, Y + 21, Y + OH]) { // lines of lights in the ceilings
          if (v2 - v1 > u2 - u1) await box(v1 + 2, fy, mid[1], v2 - 2, fy, mid[1], 'sea_lantern'); else await box(mid[0], fy, u1 + 2, mid[0], fy, u2 - 2, 'sea_lantern')
        }
        // columns every 12 blocks through all floors
        for (let v = v1 + 6; v <= v2 - 4; v += 12) for (let u = u1 + 6; u <= u2 - 4; u += 12) await box(v, Y, u, v, Y + OH - 1, u, 'quartz_pillar')
      }
      // outer walls with tall arched windows on every floor
      async function facade (fixed, along, axis) { // axis 'u' = wall at u=fixed, running along v
        if (axis === 'u') await box(-R, Y, fixed, R, Y + OH, fixed, 'smooth_quartz'); else await box(fixed, Y, -R, fixed, Y + OH, R, 'smooth_quartz')
        for (const fy of [Y + 2, Y + 13, Y + 24]) {
          if (axis === 'u') await box(-R + 2, fy, fixed, R - 2, fy + 6, fixed, 'light_blue_stained_glass'); else await box(fixed, fy, -R + 2, fixed, fy + 6, R - 2, 'light_blue_stained_glass')
          for (let i = -R + 2; i <= R - 2; i += 6) { if (axis === 'u') await box(i, fy, fixed, i, fy + 7, fixed, 'quartz_pillar'); else await box(fixed, fy, i, fixed, fy + 7, i, 'quartz_pillar') }
        }
        if (axis === 'u') await box(-R, Y + OH + 1, fixed, R, Y + OH + 1, fixed, 'smooth_quartz_slab'); else await box(fixed, Y + OH + 1, -R, fixed, Y + OH + 1, R, 'smooth_quartz_slab')
      }
      await facade(-R, null, 'u'); await facade(R, null, 'u'); await facade(-R, null, 'v'); await facade(R, null, 'v')
      // inner walls facing the courtyard (above the arcades)
      await box(-Ao - 1, Y + H + 1, -Bo - 1, Ao + 1, Y + OH, -Bo - 1, 'smooth_quartz'); await box(-Ao - 1, Y + H + 1, Bo + 1, Ao + 1, Y + OH, Bo + 1, 'smooth_quartz')
      await box(-Ao - 1, Y + H + 1, -Bo, -Ao - 1, Y + OH, Bo, 'smooth_quartz'); await box(Ao + 1, Y + H + 1, -Bo, Ao + 1, Y + OH, Bo, 'smooth_quartz')
      for (let i = -Ao + 3; i <= Ao - 3; i += 6) { await box(i - 1, Y + H + 4, -Bo - 1, i + 1, Y + H + 10, -Bo - 1, 'light_blue_stained_glass'); await box(i - 1, Y + H + 4, Bo + 1, i + 1, Y + H + 10, Bo + 1, 'light_blue_stained_glass') }
      for (let i = -Bo + 3; i <= Bo - 3; i += 6) { await box(-Ao - 1, Y + H + 4, i - 1, -Ao - 1, Y + H + 10, i + 1, 'light_blue_stained_glass'); await box(Ao + 1, Y + H + 4, i - 1, Ao + 1, Y + H + 10, i + 1, 'light_blue_stained_glass') }

      // ================= 7. the 4 grand gates =================
      say('Step 7/9: the four grand gates...')
      async function gate (side) {
        const along = side === 'S' || side === 'N'
        const out = side === 'S' || side === 'W' ? -1 : 1
        const fromTo = [out * (Ai - 1), out * (R + 1)]
        const lo = Math.min(...fromTo), hi = Math.max(...fromTo)
        if (along) {
          await box(-8, Y + 19, out * R, 8, Y + 26, out * (R + 2), 'smooth_quartz') // gate block on the facade
          await box(-8, Y + 26, out * R, 8, Y + 26, out * (R + 2), 'gold_block')
          await box(-7, Y, lo, 7, Y + 18, hi, 'air') // the passage
          await box(-7, Y + 18, out * (R + 2), 7, Y + 18, out * (R + 2), 'chiseled_quartz_block')
          await box(-8, Y, out * (R + 2), -8, Y + 18, out * (R + 2), 'chiseled_quartz_block'); await box(8, Y, out * (R + 2), 8, Y + 18, out * (R + 2), 'chiseled_quartz_block')
          await box(-7, Y - 1, lo, 7, Y - 1, hi, 'smooth_quartz')
          await box(-2, Y + 20, out * (R + 2), 2, Y + 24, out * (R + 2), 'gold_block') // golden emblem above the gate
        } else {
          await box(out * R, Y + 19, -8, out * (R + 2), Y + 26, 8, 'smooth_quartz')
          await box(out * R, Y + 26, -8, out * (R + 2), Y + 26, 8, 'gold_block')
          await box(lo, Y, -7, hi, Y + 18, 7, 'air')
          await box(out * (R + 2), Y + 18, -7, out * (R + 2), Y + 18, 7, 'chiseled_quartz_block')
          await box(out * (R + 2), Y, -8, out * (R + 2), Y + 18, -8, 'chiseled_quartz_block'); await box(out * (R + 2), Y, 8, out * (R + 2), Y + 18, 8, 'chiseled_quartz_block')
          await box(lo, Y - 1, -7, hi, Y - 1, 7, 'smooth_quartz')
          await box(out * (R + 2), Y + 20, -2, out * (R + 2), Y + 24, 2, 'gold_block')
        }
      }
      for (const s of ['S', 'N', 'W', 'E']) await gate(s)

      // ================= 8. twelve minarets =================
      say('Step 8/9: twelve minarets...')
      async function minaret (v, u) {
        const top = Math.min(TOP - 2, Y + 95)
        await box(v - 3, Y, u - 3, v + 3, Y + 34, u + 3, 'smooth_quartz')
        await box(v - 2, Y + 35, u - 2, v + 2, Y + 60, u + 2, 'quartz_bricks')
        await box(v - 3, Y + 61, u - 3, v + 3, Y + 61, u + 3, 'smooth_quartz_slab') // balcony 1
        await box(v - 3, Y + 62, u - 3, v + 3, Y + 62, u + 3, 'diorite_wall', 'outline')
        await box(v - 1, Y + 62, u - 1, v + 1, Y + 80, u + 1, 'quartz_pillar')
        await box(v - 2, Y + 81, u - 2, v + 2, Y + 81, u + 2, 'smooth_quartz_slab') // balcony 2
        await box(v - 1, Y + 82, u - 1, v + 1, Y + 84, u + 1, 'sea_lantern') // lantern room
        await box(v - 1, Y + 85, u - 1, v + 1, Y + 85, u + 1, 'gold_block')
        await box(v, Y + 86, u, v, top - 1, u, 'gold_block') // golden spire
        await set(v, top, u, 'lightning_rod') // crescent tip
      }
      const mins = [[-12, -R - 3], [12, -R - 3], [-12, R + 3], [12, R + 3], [-R - 3, -12], [-R - 3, 12], [R + 3, -12], [R + 3, 12], [-R, -R], [R, -R], [-R, R], [R, R]]
      for (const [v, u] of mins) await minaret(v, u)

      // ================= 9. Abraj Al Bait clock tower =================
      say('Step 9/9: the Abraj Al Bait clock tower...')
      const tu = tower.u, th = tower.half
      const yb = Y + Math.round(towerH * 0.58) // top of the tower body
      await box(-th, Y, tu - th, th, Y + 40, tu + th, 'smooth_sandstone') // podium
      for (const fy of [Y + 6, Y + 16, Y + 26, Y + 36]) { await box(-th, fy, tu - th, th, fy + 3, tu - th, 'light_blue_stained_glass'); await box(-th, fy, tu + th, th, fy + 3, tu + th, 'light_blue_stained_glass'); await box(-th, fy, tu - th, -th, fy + 3, tu + th, 'light_blue_stained_glass'); await box(th, fy, tu - th, th, fy + 3, tu + th, 'light_blue_stained_glass') }
      await box(-12, Y + 41, tu - 12, 12, yb, tu + 12, 'white_concrete') // tower
      for (const s of [-8, 0, 8]) { await box(s - 1, Y + 41, tu - 12, s + 1, yb, tu - 12, 'light_blue_stained_glass'); await box(s - 1, Y + 41, tu + 12, s + 1, yb, tu + 12, 'light_blue_stained_glass'); await box(-12, Y + 41, tu + s - 1, -12, yb, tu + s + 1, 'light_blue_stained_glass'); await box(12, Y + 41, tu + s - 1, 12, yb, tu + s + 1, 'light_blue_stained_glass') }
      await box(-13, yb + 1, tu - 13, 13, yb + 28, tu + 13, 'white_concrete') // clock section
      const cy = yb + 14
      // 4 clock faces: green ring, white face, golden center, hour marks and hands
      await wallDiscU(0, cy, tu - 14, 12, 'lime_concrete'); await wallDiscU(0, cy, tu - 14, 10, 'white_concrete')
      await wallDiscU(0, cy, tu + 14, 12, 'lime_concrete'); await wallDiscU(0, cy, tu + 14, 10, 'white_concrete')
      await wallDiscV(-14, cy, tu, 12, 'lime_concrete'); await wallDiscV(-14, cy, tu, 10, 'white_concrete')
      await wallDiscV(14, cy, tu, 12, 'lime_concrete'); await wallDiscV(14, cy, tu, 10, 'white_concrete')
      for (let hr = 0; hr < 12; hr++) {
        const dv = Math.round(8 * Math.sin(hr * Math.PI / 6)), dyy = Math.round(8 * Math.cos(hr * Math.PI / 6))
        await set(dv, cy + dyy, tu - 14, 'gold_block'); await set(dv, cy + dyy, tu + 14, 'gold_block')
        await set(-14, cy + dyy, tu + dv, 'gold_block'); await set(14, cy + dyy, tu + dv, 'gold_block')
      }
      for (const [fv, fu, isV] of [[0, tu - 14, false], [0, tu + 14, false], [-14, tu, true], [14, tu, true]]) {
        if (!isV) { await box(fv, cy, fu, fv, cy + 7, fu, 'black_concrete'); await box(fv, cy, fu, fv + 5, cy, fu, 'black_concrete'); await set(fv, cy, fu, 'gold_block') } else { await box(fv, cy, fu, fv, cy + 7, fu, 'black_concrete'); await box(fv, cy, fu, fv, cy, fu + 5, 'black_concrete'); await set(fv, cy, fu, 'gold_block') }
      }
      // golden crown in tiers, then the spire with a crescent tip
      let y = yb + 29
      for (const [hw, h, blk] of [[11, 4, 'gold_block'], [9, 4, 'white_concrete'], [7, 4, 'gold_block'], [5, 5, 'white_concrete'], [3, 5, 'gold_block']]) {
        if (y + h > TOP - 6) break
        await box(-hw, y, tu - hw, hw, y + h - 1, tu + hw, blk)
        y += h
      }
      const spireTop = Math.min(TOP - 2, Y + towerH)
      if (y < spireTop) { await box(-1, y, tu - 1, 1, Math.min(y + 8, spireTop), tu + 1, 'gold_block'); if (y + 9 < spireTop) await box(0, y + 9, tu, 0, spireTop - 1, tu, 'gold_block') }
      await set(0, spireTop, tu, 'lightning_rod')
      await box(-1, spireTop - 6, tu, 1, spireTop - 6, tu, 'gold_block') // crescent arms
    } finally {
      for (const area of loaded) await run(`forceload remove ${area}`)
    }
    return { count, errors }
  }

  // where to put it: center ~150 blocks in front of the player
  function plan (p, d) {
    const C = { x: Math.round(p.x + d.x * 150), z: Math.round(p.z + d.z * 150) }
    return { C, Y: Math.floor(p.y) }
  }
  // the spot on the Mataf facing the Kaaba door, for the end
  function viewSpot (C, d, Y) {
    const W = setup(C, d)
    const s = W(-2, -28), look = W(-2, 0)
    return { x: s.x + 0.5, y: Y, z: s.z + 0.5, lx: look.x + 0.5, ly: Y + 6, lz: look.z + 0.5 }
  }

  return { build, plan, viewSpot }
}
