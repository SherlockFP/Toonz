# Changelog

All notable changes to Nookhatch. Versions follow [semver](https://semver.org); pre-1.0 minor bumps may change saves (old saves are migrated, never wiped).

## [Unreleased] — 0.2.0 beta candidate
### Added
- Memory: every creature remembers how it came home (the run, the weather, who saw you) and has one habit of its own; you see both when it hatches and in the yard.
- A real chase: grabbing near an awake guardian gives a short double-take before she runs; a napping guardian sleeps through a quiet grab.
- Pets notice you: they turn to look, cheer when you bank, comfort you after a catch, gather at the gate after a long time away, and grow as you spend time together.
- Bond grows from time together (first pat of the day counts most), never decays; level-ups get a moment of their own.
- Goodbyes by name: retiring is a send-off card and a walk to the gate; the Book's Sanctuary keeps everyone you let go, including the flock that flew south on Migration.
- Duplicate hatches can be greeted and named; rivals remember their story after the finale; Wren rings her ferry bell; your buddy gets credit when it saves a run.
- Prism: the rarest variant (about 1 in 250 wild eggs). Golden-level income, a skippable rainbow hatch, a beam over your yard, and the village notices.
- Egg Stand in the plaza (after the Marsh opens): two named eggs that fill gaps in your Book; restocks when you bring home wild eggs. Bought eggs never count toward project gates.
- Rival Time Trials: start at a biome's flag, beat Tansy, Bram and Nell's times on a fixed loadout, keep your best, earn colours.
- The second egg teaches a real escape: hide in tall grass or throw a berry, with a coach line the first time a guardian spots you.
- Real app icons and splash screens; version, privacy and credits in Settings; saves mirrored to native storage on phones.
- Camera recentre (double-tap the look side or X); the keeper slides around round rocks.
- Stone cairn decoration for the Bluffs Pocket Finds set.
- Free camera: drag the right half of the screen to look around, pinch or wheel to zoom; the stick follows the camera.
- Migration rank: a laurel on your keeper each season, a rank chip, and a plaza statue of each season's best earner.
- Risky eggs: heavy (x3 coins, slower, louder), shiny (x2 coins, seen from far), wobbly (drops if you dash).
- Five villagers in the plaza with their own chores and lines.
- Yard decorations on eight lawn spots; bonded creatures wander, sleep at night and bring small gifts.
- Daily basket (one pick per day, stores two, nothing expires) and 24 Pocket Finds across the biomes.
- Juice: notice sting, chase tension, egg grab and bank moments, rarity-tiered hatch ceremony, coin bubbles you walk over to collect.
- First-ten-minutes quest strip, 31 milestones, sprint dodge, Swift Sneakers upgrade.
- Four condition-only epic creatures (dawn, rain shower, Lantern Night, starry night).

### Changed
- Draw calls cut about in half (plaza 173 to 87): each keeper is one skinned mesh, glowing plants merged into plant cells.
- No third-party requests: the web font is no longer loaded from Google Fonts.

### Fixed
- Nest eggs no longer reroll on reload (no reload farming).
- 42 issues from the release-readiness audit (overlapping UI, off-screen rival tags, Turkish leftovers, re-collectable finds, stuck hatch ceremony, Android back button, photo save on Android).
- Quest, milestones and counters reset on every reload.
- Egg quirks were lost when a save reloaded.
- 45 bugs from the pre-release audit (saves, economy, AI, UI).

## [0.1.0] — 2026-12-10
First playable: four biomes, sixteen creatures, four guardians, three rivals, buddy, dares, Migration prestige, photo mode, nicknames, Lantern Night, English and Turkish, PWA offline play, Capacitor Android/iOS shells.
