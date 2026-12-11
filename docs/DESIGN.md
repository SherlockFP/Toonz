# NOOKHATCH — Game Design Document (v0.1)

Studio/repo: **Toonz**. Platform: mobile web (three.js) → PWA/Capacitor. Landscape first.

## Pitch
When the Wilds' nursery nests overflow each season, the keepers of Nook village race out to bring spare eggs home.
The Guardians know the game by heart and give chase when they spot a keeper carrying one of *their* eggs;
neighbours can tag you on the trail and steal the egg from your arms. Once an egg reaches your hatchery mat it is safe forever,
and what hatches becomes a creature you raise in your yard.

Genre source: the #1 Roblox genre of 2025–26 ("Steal an Egg", ~1–1.5M CCU Nov 2026; "Steal a Brainrot", 25M CCU record).
We keep the loop (grab → carry past a guardian → hatch → creature earns coins → upgrade → deeper biome) and drop its
exploitative parts (pay-to-win speed, AFK treadmill, permanent base theft, reward feeds, streak punishment, meme IP).

## Pillars
1. **A readable dare.** Every run shows the egg, the Guardian, and two ways home (short+exposed / long+covered).
2. **Commitment.** Picking up an egg changes how you move (-18% top speed, can't hide while running).
3. **A prize you can point to.** Every hatch is a creature with a name, a quirk and a visible idle behaviour in your yard.
4. **Fair reversals.** Rivals tag on the trail; the egg pops onto the path and anyone can scoop it. Nothing is lost for good.
5. **Sincere, handmade tone.** Specific small details, imperfect characters, gentle humour. No "adorable/magical/journey".

## Core run (60–90 s)
- Leave your yard → village plaza → biome fork (checkpoint) → choose route → nest clearing.
- Guardian states: `nap` (can't see; "zzz"), `patrol`, `notice` (0.75 s wind-up, "?" meter fills, sound tell),
  `startled` (a grab within 3.5 m of the nest and either within 3.5 m of the guardian or while it already watches you:
  a 0.75 s (slow guardians) or 1.2 s (fast) double-take, no catching; the notice sting plays as the chase starts.
  Reeds start about 8.5-28 m from the nests, so they do not save a close grab),
  `chase` (only if you carry one of *its* eggs; otherwise it just shoos you away), `search` (lost you: "something's missing…"),
  `return`. Leash radius around its nest.
- Caught while carrying → bonk, egg rolls back to its nest, you respawn at the biome fork (not home).
- Escape unseen → **Clean Run** bonus (+50% hatch coins bonus & a stamp). Near-miss (< 1.5 m) → "phew" stamp.
- Hide: tall grass/reeds hide you if you are walking (stick < 70%). Rocks/trees block sight.
- **Berries** (consumable, 2 max, +1 per Deeper Pockets level): throw to distract a Guardian for 4 s.
- Rivals (bots) run the same rules: Guardians chase them too. Tag (Action near a carrying rival) knocks their egg loose.
  Tagged keeper gets 2 s grace. Loose eggs roll back to their nest after 20 s.
- Deposit: crossing your hatchery mat banks the egg. Banked eggs are permanently safe.

## Home loop
- Incubators (1 → 3). Hatch time by rarity & biome, reduced by Warm Lamp. Ready eggs wait forever; tap to hatch (ceremony).
- Pens (3 → 12). Each creature earns coins/sec. If pens are full the hatchling waits on the porch until you make room.
- Pat a creature (Action near it) → bond hearts. Bond levels 1–5: +5% income per level, learns a yard trick at 3 and 5.
- Retire to the Sanctuary: frees the pen, pays 30 s of its income, keeps its Book entry.

## Biomes (spokes around the village)
| Biome | Guardian | Unlock | Notes |
|---|---|---|---|
| Cloverbank Meadow (N) | Mother Clover (huge hen-sheep, naps often) | start | footbridge (exposed) vs reed bend (cover) |
| Glassreed Marsh (NE) | Old Pondmaw (big frog, sees far over water, hops in arcs) | project *Mend the Boardwalk* | boardwalk vs lily stones |
| Moonpine Woods (NW) | Hushwing (owl: dozes by day, sharp at night) | project *Light the Lantern Path* | log bridge vs fern trail |
| Cinderstep Bluffs (far N) | Grumbleram (ram: charges in straight lines; sidestep it) | project *Hang the Rope Ladder* | switchback vs goat track |

Creatures (3 per biome; common / uncommon / rare) — see `src/data/creatures.ts`.

## Systems that keep you playing (ethical retention)
- **Always-visible next goal** (HUD goal chip): the nearest project / request / Book stamp.
- **Village Board — Requests**: 3 open requests from named villagers ("Bring me a dewy egg", "Get one home unseen",
  "Hatch two Tasselhops"). Rewards: coins, berries, stamps, cosmetics. A finished request is replaced immediately; no timers.
- **Village Projects**: coin sinks that open biomes, shortcuts and yard features (community framing — you chip in).
- **Book**: 12 species × 5 variants (plain + 4 mutations) = 60 stamps. Full rows give yard decorations.
- **Weather & time** (in-game day ≈ 8 min: dawn → day → shower → dusk → night). Mutations depend on it:
  `dewy` at dawn, `mossy` in rain, `starry` at night, `golden` rare anytime. The board shows a forecast ("Rain at dusk").
- **Rival stories**: Tansy (whistles before ducking through the hedge shortcut), Bram (takes the wide path; jumps at
  the guardian's snort), Nell (remembers your last escape and asks for a rematch). Each has 5 story beats unlocked by
  dares (race them to a marked egg). Winning gives gifts and dialogue, never a penalty for losing.
- **Runaway Egg** events: occasionally a golden egg rolls around a biome; chase it down.
- **Migration** (prestige, later): send your grown creatures off on migration for Feathers (permanent small boosts, new
  hats, season egg patterns).
- **Offline**: incubators finish offline; creatures earn 50% income, capped at 4 h. On return a villager's letter summarises.
- Never: streak resets, expiring rewards, energy, paid speed, interstitials, notification spam.

## Controls (mobile)
Floating left stick (dynamic origin, 12% dead zone, ~44 CSS px travel). Partial tilt walks (quiet, can hide), full tilt runs.
Right side: one 72 px **Action** button (Grab / Tag / Pat / Hatch, auto-targets within 1.6 m) and a 56 px **Berry** button.
Fixed-yaw camera, ~52° pitch, 150 ms follow easing, lead in travel direction. Desktop: WASD/arrows + Space/E + Q (berry).

## Tech rules
DPR ≤ 1.5 (adaptive down to 1), antialias on only when DPR ≤ 1, no shadow maps (blob shadows), MeshToonMaterial with a shared
3-step gradient, inverted-hull outlines on characters only, < 150 draw calls, InstancedMesh for repeated props, fog.
Pause + save on `visibilitychange`; clamp dt to 0.05. Versioned JSON save in localStorage, debounced.

## Writing rules
One specific, slightly embarrassing detail per character. Characters take small stakes very seriously. Nobody is hurt; guardians sigh
and tidy up. Ban words: adorable, magical, journey, whimsical, epic, ultimate, legendary (as adjective), "Oops!". No emoji in copy.

## Director log
- 2026-12-10 — GPT review #1 (scores: hook 4, run 6, retention 5, visuals 5, UI 4). Adopted: retire payout 300→30 s of income (was an exploit), offline cap 8→4 h,
  biome gates marsh 2 hatches+120, woods 6+1800, bluffs 12+18000; HUD declutter; compact card for duplicate hatches; next-biome project as default goal;
  signpost fast-travel to visited forks (empty-handed only); guaranteed easy first egg. Rejected for now: splitting earning vs cosmetic pens, teleporting the first run.
- 2026-12-10 — Round 3: balance sim (tests/balance.test.ts) found guardians could never catch a straight runner (catch range 1.0 < keeper gap + one
  frame). Catch range → 1.3; speeds Clover 8.0, Pondmaw 10.0 (water forces it onto the boardwalk), Grumbleram 12.5 (committed charge). Hushwing unchanged.
  Target: exposed straight run from 3–5 m usually caught, from 8 m usually escapes, berry thrown early saves a 5 m grab.
  Added story intro (first launch), biome postcards on project cards, PWA offline cache, world perf pass (≤78 calls / ≤116k tris per view).
- 2026-12-10 — Round 4 (GPT quota out; director's own design): Buddy companion (bond ≥ 2 creature follows you; perk by its biome:
  meadow +4% speed, marsh guardians notice 15% slower, woods hidden range 1.5 m, bluffs +1 berry). Rival dares: a ribbon egg in the
  rival's biome, bank it first → coins, a story beat (RIVAL_STORY) and a wardrobe unlock; losing costs nothing. Wardrobe hats/colours
  unlocked by dares and stamps. Title screen shows progress (biomes, Book, stamps, best friend). Ground/paths simplified (flat fills).
- 2026-12-10 — Round 5: Migration (prestige) with Feathers (+5% income, +2% hatch speed each; 3 → hedge gap pre-built, 6 → two incubators,
  10 → double golden chance). Economy sim (tests/economy.test.ts) showed pacing 2–3× too fast; retuned to marsh ~4 min, woods ~18, bluffs ~51,
  Migration ~108 min (lanterns 40k/14 hatches, bigBell 500k/22, ladder 2.5M/34, Migration needs 65 hatches; feathers = floor(√(earned/1M))).
- 2026-12-10 — Round 6–7: tutorial now finishes in ~2 min with a keyboard-only adaptive bot; Mother Clover sleeps and Tansy stays home until the
  first bank. Touch e2e (CDP multi-touch) 40/40. Second-run route-driver playtest: straight run + instant grab → caught 2/2; reeds/sneak/nap/berry
  → banked 4/4 — matches the design target. Added hit-stop/shake on catches, near-miss slow-mo, clean-run streak bonus.
- 2026-12-10 — Round 9: Turkish language (auto from device language, switch in Settings), reduce-motion + large-text settings, save hardening
  (field-by-field validation, `.prev` backup, corrupt saves kept under `.corrupt`), creatures merged to one skinned draw call each (yard with
  12 creatures 149 → 102 calls), audio peak/RMS/leak check in headless Chromium. Goals now carry `short` + `panel` so UI never parses English text.
- 2026-12-10 — Round 10: photo mode (orbit, zoom, shutter → share sheet or download with a wordmark), creature nicknames (reveal card + Yard panel,
  tags near the player), Lantern Night every third night (starry ×2, faster nests, rivals gather at the plaza, paper + sky lanterns).
  Capacitor Android/iOS shells committed (landscape, app id com.toonz.nookhatch). three.js split into its own cached chunk.
- 2026-12-10 — Round 12: four epics (Mistlewick dawn/meadow, Puddlequill shower/marsh, Lanterncub Lantern Night/woods, Starhoof night/bluffs);
  1 in 12 nest eggs while the condition holds, never otherwise. Forecast chip announces upcoming epic windows. Portraits made with ChatGPT in the
  browser (Codex quota out) using the anti-slop spec; Book now 16 species.
- 2026-12-10 — Gap analysis (5-lens panel) → Wave A juice: notice sting (hit-stop, FOV kick, '!'), chase FOV/speed lines/shake, grab arc + bank hop
  into the incubator, hatch ceremony v2 tiered by rarity (focus/dolly/slow-mo), coin bubbles collected by walking (never lost), number pops + fly-to-pill,
  first-10-minutes quest strip, 31 milestones, sprint (double-tap Action). Balance: Swift Sneakers +2%/level (+4% broke catches), Grumbleram 13.5,
  carrying dash is a 0.6 s dodge + 0.8 s stumble (net distance ~even) — berries remain the escape tool. Rejected from the panel: base raiding, spin wheels.
- 2026-12-10 — Wave B: egg risk dial (heavy x3 coins/slower/louder, shiny x2 coins/seen far, wobbly drops on a dash; unseen carry bonus +1%/s to +30%),
  five talkable villagers with idle tells and context barks, yard decorations (12 items, 8 lawn slots, cosmetic only) + bonded creatures wander,
  sleep at night and bring small gifts, daily basket (one pick per local day, stores 2, nothing expires), Pocket Finds (6 per biome, weather-gated,
  sets unlock decorations). Balance: heavy straight runs from 8 m caught ~77%, with a berry ~12%.
- 2026-12-10 — Camera: player feedback "can't look around". Lower pitch (~42°), right-half drag orbits the camera (Z/C keys, mouse drag),
  pinch / wheel zoom 0.7–1.4, stick is camera-relative. Photo mode keeps its own orbit.
- 2026-12-11 — Wave C after a Codex critique (adopted selectively): Prism mutation kept as a flex, not a payday (income = golden, 1/250, skippable
  ceremony) because x25 would skip biome gates; nest rolls seeded from the save (no reload farming). Egg Stand sells two named Book-gap eggs, stock
  refilled by wild banks (no clock, no lottery); bought eggs never count toward gates. Rankings board rejected (rewards grinding) in favour of Rival
  Time Trials with a fixed loadout. Second egg teaches the reeds/berry escape.
- 2026-12-11 — Emotion audit (4 lenses incl. a headless play, + Codex): fun ~20 min, carried by the writing; creatures felt like income tokens,
  the world forgot its own story, first heists rarely became chases. Wave D = memory: run origin + per-individual trait on every creature,
  startled double-take before a chase (0.75 s slow / 1.2 s fast guardians; sleepers sleep through a quiet grab), pets notice/cheer/comfort/grow,
  bond by time together (no decay), named goodbyes + Sanctuary album (Migration now really keeps buddy history), rival arc memory, Wren payoff.
  Rejected: bond decay, 'misses you' pushes, size rolls that add income.
