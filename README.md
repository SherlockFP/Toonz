# Nookhatch — a Toonz game

Sneak eggs past sleepy Guardians, outrun your neighbours on the trail, hatch what you bring home and raise it in your yard.

Mobile-first 3D game built with **three.js + TypeScript + Vite**. Landscape phone is the main target; desktop works with WASD/arrows, Space/E (action), Q (berry), Shift (sneak).

![Carrying an egg with Mother Clover in pursuit](docs/screens/01-meadow-chase.jpg)

| | |
|---|---|
| ![Yard](docs/screens/02-yard.jpg) | ![Hatch](docs/screens/03-hatch.jpg) |
| ![Glassreed Marsh](docs/screens/04-marsh.jpg) | ![Moonpine Woods at night](docs/screens/05-woods-night.jpg) |
| ![Village Board](docs/screens/06-board.jpg) | |

## What's in it
- 4 biomes with their own Guardian (vision cones, naps, chases, berries to distract), 12 creatures, 4 mutations tied to a day/weather cycle
- 3 rival neighbours with routes, tags, dares and five-beat stories; a buddy creature that follows you
- Yard with incubators and pens, bonds, wardrobe, Book of stamps, village projects that open new biomes
- Migration prestige with feathers, offline progress, PWA offline play
- Everything procedural in three.js (models, world, FX); sound and music synthesized with WebAudio

## Why this game
The #1 Roblox genre of 2025–26 is the "Steal a ___" loop (*Steal an Egg* ~1–1.5M concurrent players in Nov 2026, *Steal a Brainrot* 25M record). Nookhatch keeps the loop — grab, carry past a guardian, hatch, earn, upgrade, go deeper — with original characters and world, and drops the parts players and press hated: pay-to-win speed, AFK treadmills, permanent base theft, reward feeds and streak punishment. See [`docs/DESIGN.md`](docs/DESIGN.md).

## Run
```
npm install
npm run dev      # http://localhost:5173 (also on your LAN for phone testing)
npm test         # vitest
npm run build    # dist/ (static, PWA manifest included)
node scripts/shot.mjs out.png --w 844 --h 390   # headless screenshot
```

## Layout
- `src/game` — boot, loop, camera, persistent state, map layout + geometry queries
- `src/core` — input (floating stick), events, RNG
- `src/data` — creatures, guardians, biomes, economy, all player-facing text
- `src/systems` — eggs/nests, home economy, requests, day cycle
- `src/entities` — player, rivals, guardians, procedural models
- `src/world` — terrain, props, water, sky, yard
- `src/ui`, `src/audio` — DOM HUD/panels, synthesized sound + music
- `art/` — source concept art (generated with GPT image, prompts follow `art/PROMPTING.md`)

## Mobile builds (Capacitor)
Android and iOS shells live in `android/` and `ios/` (landscape-locked, app id `com.toonz.nookhatch`).
```
npm run android   # build web, sync, open Android Studio (needs Android SDK + JDK 17)
npm run ios       # build web, sync, open Xcode (macOS)
```
