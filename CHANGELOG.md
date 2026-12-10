# Changelog

All notable changes to Nookhatch. Versions follow [semver](https://semver.org); pre-1.0 minor bumps may change saves (old saves are migrated, never wiped).

## [Unreleased] — 0.2.0 beta candidate
### Added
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
- 42 issues from the release-readiness audit (overlapping UI, off-screen rival tags, Turkish leftovers, re-collectable finds, stuck hatch ceremony, Android back button, photo save on Android).
- Quest, milestones and counters reset on every reload.
- Egg quirks were lost when a save reloaded.
- 45 bugs from the pre-release audit (saves, economy, AI, UI).

## [0.1.0] — 2026-12-10
First playable: four biomes, sixteen creatures, four guardians, three rivals, buddy, dares, Migration prestige, photo mode, nicknames, Lantern Night, English and Turkish, PWA offline play, Capacitor Android/iOS shells.
