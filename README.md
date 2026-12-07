# ClaudeBot — a smart Minecraft helper bot

A bot for **Minecraft Java Edition 26.1** (built on [Mineflayer](https://github.com/PrismarineJS/mineflayer)) that joins your world and does what you say in **normal sentences**. Everything runs offline on your own PC: no AI service, no internet needed while playing.

> "build al masjid al haram" · "give me a weapon maxed" · "let's travel to a warden city" · "make me invisible" · "digger mode" · "kill all the zombies"

## What it can do

| Area | Examples |
|---|---|
| **Talk normally** | It understands key words, typos and several commands in one sentence: "make it night and spawn 3 creepers" |
| **Whole cities** | `city` or `city 42`: a 2000×2000 city in front of you. Every number is a different city (name, theme, streets, canals, districts, landmark): skyscrapers, apartments, furnished houses, parks, markets, stadiums, cathedrals... `city info 42` describes one. A progress bar shows at the top of the screen; `progress.ps1` shows one in PowerShell |
| **Huge builds** | Al-Masjid al-Haram (≈250×250 + clock tower), castle, mansion, bridge, great wall, farm, arena, lighthouse, giant tree, skyscraper, house, tower, pyramid, pool, flatten — add *small / big / huge* or a number |
| **Enchanting expert** | All 43 enchantments: "maxed sword", "maxed armor", "everything maxed", "op bow", "pickaxe with silk touch", "sword without knockback", "enchant what I'm holding maxed", "book with mending", "what does mending do" |
| **Potion expert** | All 40 effects + brewing: "strength potion", "splash healing", "64 arrows of slowness", "god potion", "make me invisible", "heal me", "how do I brew strength", "brewing kit" |
| **Travel** | Thousands of real places of *your* world (see [Places scan](#places-scan-for-travel)): "let's travel anywhere", "take me to a warden city", "nearest village", "nether fortress", "end city" — safe landings |
| **Find & collect** | "find diamonds", "collect 20 iron", "take me there", "find a cave", "where is the nearest village" |
| **Digger mode** | Walks ahead of you with a maxed pickaxe and digs a 3×3 tunnel wherever you go (look down = stairs) |
| **Fighting** | "kill all the zombies", "kill cows instantly", "protect me" (bodyguard), "hunt" |
| **Moving** | "follow me" (also while you fly), "come", "fly", "surface", "auto torches" while you walk |
| **Game modes** | "survival" / "creative" = you · "you survival" / "you creative" = the bot |
| **Fun** | riddles, trivia, math quiz, guess the number, jokes, fun facts, memory ("remember …", "my name is …") |

Type **help** in the game chat to see the full list.

## Requirements

- **Minecraft Java Edition 26.1** — Mineflayer supports up to 26.1 (not 26.3 yet). In the launcher, make an installation with version 26.1.
- **Node.js 20 or newer** — https://nodejs.org

## Install (one time)

1. Download this project (green **Code** button → **Download ZIP**, then unzip), or `git clone` it.
2. Open **PowerShell** (or a terminal) in the project folder and run:
   ```powershell
   npm install
   ```
3. Copy `config.example.json` to `config.json` and put **your Minecraft name** in it:
   ```json
   { "owner": "YourMinecraftName", "java": "java" }
   ```
   The bot only obeys this player for sentences (others can use simple commands).

## Play

1. Start Minecraft **26.1**, load your world (creative works best).
2. Press **Esc → Open to LAN**: **Allow Commands: ON**, **Port: 25565** → **Start LAN World**.
3. In PowerShell, in the project folder:
   ```powershell
   node bot.js
   ```
4. ClaudeBot joins and teleports to you. Talk to it in chat!

- Stop it: **Ctrl+C** in PowerShell, or say **bye** in chat.
- Restart after a change: **Ctrl+C**, then **Up arrow** + **Enter**.
- You can also type commands straight into the PowerShell window.
- Everything the bot prints is also saved in `bot.log` (handy for finding errors).

**Tips**
- Hide the gray `[ClaudeBot: …]` lines: type `/gamerule log`, press **Tab**, add ` false`, Enter.
- "city" clears a 2000×2000 area starting 20 blocks in front of you (takes ~20 min) — don't face your base!
- "build al masjid al haram" clears a ~250×250 area about 150 blocks in front of you — don't face your house!
- Say **stop** to stop anything (also a big build).

## Places scan (for travel)

Travel uses `places.json`: real places of **your** world, found from your seed with Minecraft's own `/locate`. It runs a hidden copy of Mojang's official server with your seed, so **your game is never touched or lagged**. Do this once per world:

1. Get your seed: in your world type `/seed`.
2. Download Mojang's official **26.1 server.jar** (from the Minecraft website or the version list at `https://piston-meta.mojang.com/mc/game/version_manifest_v2.json`) and put it in a new folder `seedmap/` inside this project.
3. In `seedmap/` create `eula.txt` with `eula=true` (only if you accept the [Minecraft EULA](https://aka.ms/MinecraftEULA)) and `server.properties` with:
   ```properties
   level-seed=YOUR_SEED
   level-name=seedworld
   server-port=25570
   online-mode=false
   max-tick-time=-1
   view-distance=3
   simulation-distance=3
   ```
4. Set `"java"` in `config.json` to a **Java 25** `java.exe` (the Minecraft launcher has one in its `runtime\java-runtime-epsilon` folder), then run:
   ```powershell
   node scan-places.js
   ```
   It takes about 1–2 hours, saves its progress, and continues if you run it again. You can close Minecraft meanwhile.

## Files

| File | What it does |
|---|---|
| `bot.js` | Connection, commands, fighting, follow, digger, auto torches |
| `understand.js` | Turns normal sentences into commands (add words to `INTENTS` to teach it) |
| `builds.js` | Castle, mansion, bridge, wall, farm, arena, lighthouse, tree, skyscraper, flatten |
| `mecca.js` | Al-Masjid al-Haram with the Kaaba, Mataf, arcades, minarets and the Abraj Al Bait clock tower |
| `enchant.js` | Enchanting expert (rules from the game's own data) |
| `potion.js` | Potion & brewing expert |
| `travel.js` | Travel to places from `places.json`, safe landings |
| `finder.js` | Find / collect materials, caves, `/locate` |
| `brain.js` | Small talk, memory, mini games |
| `scan-places.js` | Builds `places.json` from your seed |

Not uploaded (private or too big): `config.json`, `places.json`, `memory.json`, `bot.log`, `seedmap/`, `node_modules/`.

## Known limits

- Minecraft **26.1** only (Mineflayer's newest supported version).
- The bot joins in offline mode, so it can't have a custom skin (it wears Claude-orange armor instead).
- Plain chat from the bot gets kicked by the server, so it talks with `/tellraw` instead.
