# Age rating answers

Answers for the Google Play content rating (IARC questionnaire, which issues ESRB, PEGI, USK, ClassInd, ACB and others in one go) and the App Store age rating. Each answer gives the reason from the game as it is today, so a human can check it against the build before submitting.

Expected result: **ESRB Everyone, PEGI 3, USK 0, ClassInd L, ACB G, App Store 4+.** IARC may add the ESRB descriptor "Comic Mischief" because of the slapstick catch and tag; that does not change the age band.

## What the game contains (facts the answers rest on)

- A keeper (child villager) sneaks an egg past a large animal Guardian and carries it home.
- If the Guardian catches you: a "bonk" with a short screen shake, the egg rolls back to its nest and you reappear at the trail fork. No damage, no health bar, no injury, no death. Guardians "sigh and tidy up" (docs/DESIGN.md, writing rules).
- Rival kids can tag you (a touch) to knock the egg loose; you can tag them. Same rules, no harm.
- Berries are thrown on the ground to distract a Guardian. They are not thrown at anyone.
- The theme is borrowing eggs from nests. It is framed as a village game the Guardians know by heart; nothing is lost for good and the story intro ends with "Be kind."
- Night biome (Moonpine Woods) is dark blue with lanterns; the owl Guardian is drawn soft and round. No jump scares, no horror sound design.
- No chat, no multiplayer, no accounts, no user profiles. Rivals are bots.
- Players can type a nickname (max 14 characters) for their own creatures. It is stored on the device and never shown to anyone else.
- Photo mode creates an image and opens the system share sheet. The game does not post or upload anything itself.
- No in-app purchases, no ads, no real-money anything. Coins are earned in play and spent in an in-game shop.
- Hatch results are random (rarity, variant) but cost nothing and cannot be bought.
- The only network request is the Google Fonts stylesheet (see privacy-policy.md). No browser, no links out.

## Google Play — IARC questionnaire

Category: **Game**.

| Question area | Answer | Reason |
|---|---|---|
| Violence | **No** (if a "cartoon / fantasy, no injury" option is offered, choose the mildest) | Catch is a slapstick bonk with no injury; tags are touches. No weapons, no blood, no harm shown. |
| Blood / gore | No | None. |
| Fear / horror | No | Chases have tense music but nothing is scary; night level has no frightening imagery. |
| Sexuality / nudity | No | None. Characters are children and animals in ordinary clothes. |
| Language (profanity, crude humour) | No | All copy is reviewed for tone; no swearing, no toilet humour. |
| Discrimination | No | None. |
| Controlled substances (drugs, alcohol, tobacco) | No | None. |
| Gambling (real or simulated) | No | No casino games, no betting, no paid random items. Random hatch outcomes are free. |
| Criminal activity glorified | No | Egg "borrowing" is a playground game with no victim and no loss; Guardians are not harmed. If a reviewer disagrees, this is the answer to revisit. |
| Users can interact or exchange content | **No** | No chat, no multiplayer, no friend system. |
| Shares user's location | No | No location access. |
| Digital purchases | **No** | No IAP, no store SDK. |
| Unrestricted internet access | No | No web view to arbitrary pages, no links out. |
| Ads | No | No ad SDK. |
| Is the app a web browser or search engine | No | |
| Target audience (Play "Target audience and content" form) | **Ages 9–12, 13–15, 16–17, 18+** | See note below. |

**Target audience note.** The game suits younger players, but ticking any age band under 13 puts the app into Google Play's Families policy (teacher-approved rules, Families ads policy, extra review). Nookhatch already meets the main Families requirements (no ads, no data collection, no purchases), but the one third-party request (Google Fonts) must be checked against the Families "self-certified SDK" rule, or the font self-hosted first. Decision for a human: include under-13 bands (wider reach, stricter review) or start at 13+ and widen later. Do not tick "appeals to children" as No if under-13 bands are included.

## App Store — age rating questionnaire

| Item | Answer | Reason |
|---|---|---|
| Cartoon or fantasy violence | **None** (alternative: Infrequent/Mild, still 4+) | Slapstick bonk and tag with no injury. Choosing "Infrequent/Mild" is the cautious option and keeps 4+. |
| Realistic violence | None | |
| Prolonged graphic or sadistic violence | None | |
| Profanity or crude humour | None | |
| Mature or suggestive themes | None | |
| Horror / fear themes | None | |
| Medical or treatment information | None | |
| Alcohol, tobacco or drug use | None | |
| Simulated gambling | None | |
| Sexual content or nudity | None | |
| Graphic sexual content and nudity | None | |
| Contests | None | |
| Unrestricted web access | No | |
| User-generated content | No | Nicknames are private to the device. |
| Messaging and chat | No | |
| Advertising | No | |
| Parental controls / age assurance | No | Not needed: nothing to control. |
| Made for Kids | **No** (for 1.0) | The Kids category requires no third-party network requests without parental gate; the Google Fonts request would block it. Revisit after self-hosting the font. |

Expected App Store rating: **4+**.

## Other regions

IARC covers Google Play everywhere, including Turkey. Apple's rating is global. No separate submission is needed for the Turkish listing.

## When to redo this

Redo both questionnaires before release if any of these change: chat or friend visits (roadmap "async friend yard visits"), ads, purchases, paid random items, links out of the app, or any new network service.
