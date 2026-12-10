# Release checklist — Nookhatch 1.0

Every step left between this repo and a live game on Google Play, the App Store and the web.
Status: **done** / **todo**. Owner: **code** (can be done in the repo) or **human** (needs an account, a device, money, a signature or a decision).
State checked against the repo on 2026-12-10 (commit a20e6ed). Tick items by changing `todo` to `done` and adding the commit or date.

## 1. Code changes before any store build

| Status | Step | Owner | Notes |
|---|---|---|---|
| todo | Self-host the "Baloo 2" font (copy the woff2 files into `public/`, replace the `@import` in `src/ui/ui.css` line 1, keep the OFL licence file next to them) | code | Today the font comes from `fonts.googleapis.com`. It is the only network request in the game; removing it makes offline play look right, makes the privacy answers "no data leaves the device" without exceptions, and unblocks Kids / Families. Then update privacy-policy.md section "What leaves your device". |
| todo | Replace the Capacitor placeholder app icons (Android `mipmap-*` and adaptive icon, iOS `AppIcon.appiconset`) with the Nookhatch icon | code | Both native shells still show the default blue Capacitor cross. Source art: `public/img/icon-512.png` (egg in nest). Needs a 1024x1024 master; `npx @capacitor/assets generate` can build all sizes from it. |
| todo | Replace the Capacitor placeholder splash screens (Android `drawable-*/splash.png`, iOS `Splash.imageset`) | code | Same default cross on white. Use the sky colour `#5ec8ff` and the icon. |
| todo | iOS: make the game landscape-only on iPad too and set `UIRequiresFullScreen` = YES in `ios/App/App/Info.plist` | code | `UISupportedInterfaceOrientations~ipad` currently allows portrait. Apple requires all four orientations for iPad apps that support multitasking unless full screen is required. |
| todo | iOS: add `ITSAppUsesNonExemptEncryption` = NO to Info.plist | code | Skips the export compliance question on every upload. The game uses no encryption beyond the system's HTTPS. |
| todo | iOS: add `PrivacyInfo.xcprivacy` to the App target (tracking: false, no collected data types, required-reason APIs as Xcode's privacy report lists them) | code | Capacitor ships its own manifest for its framework; the app target still needs one for App Store Connect. |
| todo | Haptics on native: `navigator.vibrate` does nothing on iOS, and on Android WebView it needs the `VIBRATE` permission | code | Either add `@capacitor/haptics` and call it when native, or hide the Haptics toggle where it cannot work. If `VIBRATE` is added, update the permissions line in privacy-policy.md. |
| todo | Add `*.jks`, `*.keystore`, `keystore.properties` to `.gitignore` before anyone creates a signing key in this folder | code | Not ignored today. |
| todo | Android release signing config in `android/app/build.gradle` that reads from `keystore.properties` (not committed) | code | No `signingConfig` exists yet. |
| todo | Align versions: `package.json` 0.1.0, Android `versionName "1.0"` / `versionCode 1`, iOS `MARKETING_VERSION 1.0` / `CURRENT_PROJECT_VERSION 1` | code | Set all to 1.0.0 at release; bump `versionCode` / build number on every upload. Bump `VERSION` in `public/sw.js` on every web deploy. |
| todo | One name for the first place: the Projects card says "Sunny Meadow" (`src/ui/i18n.ts` `meadowName`), the world says "Cloverbank Meadow" | code | Store copy uses Cloverbank / Mother Clover. |
| todo | Close or accept the open entries in `docs/KNOWN_ISSUES.md` (camera recenter, plaza statue collision) | code | Both minor; ROADMAP beta exit wants no open blocker or major. |
| done | CI on push: tsc, vitest, build, web artifact (`.github/workflows/ci.yml`) | code | a20e6ed |
| done | Capacitor Android and iOS shells, landscape, app id `com.toonz.nookhatch` | code | 13d6317 |
| done | Android `targetSdkVersion` 37, `minSdkVersion` 26 | code | Recheck against Play's target API rule in the month of upload. |
| done | Saves are versioned, validated, with `.prev` backup and migration of old saves | code | See CHANGELOG. |
| done | English and Turkish, picked from device language | code | |

## 2. Real-device testing

| Status | Step | Owner | Notes |
|---|---|---|---|
| todo | Play the first 30 minutes on a mid-range Android phone (not the emulator) | human | Listed as major in KNOWN_ISSUES. Note touch feel of the stick, Action and Berry buttons, camera drag. |
| todo | Frame time: p95 under 33 ms on that phone in the meadow chase and the full yard | human | ROADMAP beta exit. Chrome remote debugging > Performance works on the Capacitor WebView. |
| todo | iPhone: audio starts after the first tap, no silent game | human | iOS audio unlock is untested. Also check the mute switch. |
| todo | Notch and home indicator: HUD buttons not under the cutout in both landscape directions | human | `viewport-fit=cover` is set; check safe areas on a real notch phone. |
| todo | Background the app mid-run and mid-hatch, kill it, reopen: progress kept | human | Save on `visibilitychange` / `pagehide`. |
| todo | Airplane mode from a cold start: game loads, fallback font readable | human | Until the font is self-hosted. |
| todo | Install the previous build, play, install the new build over it: save survives | human | Do this for every store update. |
| todo | Turkish device language: no clipped text on HUD, Board, hatch card | human | |
| todo | Large text and reduce motion settings on a small phone | human | |
| todo | 10 real players, first-session notes logged | human | ROADMAP beta exit. |

## 3. Store assets

| Status | Step | Owner | Notes |
|---|---|---|---|
| done | Reference screenshots `docs/screens/01–06`, 1600x900, English UI | code | Captions in listing.en.md / listing.tr.md. |
| todo | Play phone screenshots, landscape 16:9, 1920x1080, 4–8 shots, English set and Turkish set | code | `node scripts/shot.mjs out.png --w 1920 --h 1080`; set language in Settings for the TR set. Play wants at least four 16:9 shots at 1080p or more for games to be eligible for featuring. |
| todo | App Store iPhone screenshots, 6.9" landscape 2868x1320 (or 6.5" 2778x1284), 3–10 shots per language | code | Exact pixel sizes are enforced. |
| todo | App Store iPad screenshots, 13" landscape 2752x2064 | code | Required because the app targets iPad (`TARGETED_DEVICE_FAMILY = "1,2"`). Either capture these or drop iPad support. |
| todo | Play feature graphic 1024x500, JPG or 24-bit PNG, no alpha | code | Base it on `public/img/key_art.webp` with the wordmark. Keep important art away from the edges; Play may crop or overlay it. |
| todo | Play hi-res icon 512x512, 32-bit PNG, under 1 MB | code | `public/img/icon-512.png` is 512x512 RGB; check the file size and that it reads at 48 px. |
| todo | App Store icon 1024x1024, no transparency, no rounded corners | code | Same master as section 1. |
| todo | Web: 180x180 `apple-touch-icon`, check the 512 maskable icon keeps the egg inside the safe circle | code | `index.html` points apple-touch-icon at the 192 icon today. |
| todo | Optional: 30-second gameplay video (Play takes a YouTube URL; App Store app preview 15–30 s at the screenshot size) | human | Skip for 1.0 if time is short. |
| todo | Human review of listing.en.md, listing.tr.md, age-rating.md, privacy-policy.md | human | ROADMAP beta exit. Have a native Turkish speaker read listing.tr.md. |

## 4. Privacy and legal

| Status | Step | Owner | Notes |
|---|---|---|---|
| done | Privacy policy text matching the code (`docs/store/privacy-policy.md`) | code | Re-check after the font change. |
| todo | Fill in the contact email and developer name in the privacy policy | human | Both stores also show this email publicly. |
| todo | Host the privacy policy at a stable public HTTPS URL | human | Easiest: GitHub Pages on the repo (render the markdown or add `public/privacy.html` so it ships with the web build). Both stores reject a listing without it. The URL must stay up as long as the app is listed. |
| todo | Name check: search "Nookhatch" in both stores, app trademark databases (USPTO, EUIPO, TÜRKPATENT) | human | Also judge the "Nook" part next to an existing cozy-game franchise character. |
| todo | Third-party notices: three.js (MIT), Capacitor (MIT), Baloo 2 (SIL OFL 1.1) | code | Add a short Credits / licences screen or file in the build. |
| todo | Confirm rights to the concept and creature art made with image tools (`art/`, `public/img/`) | human | Check the tool's terms for commercial use; both stores may ask. |

## 5. Google Play

| Status | Step | Owner | Notes |
|---|---|---|---|
| todo | Play Console developer account, identity verification (D-U-N-S number if registering as an organisation) | human | One-time fee. |
| todo | Create the upload key (`keytool -genkeypair ... -alias upload`), store it and its passwords outside the repo, back it up in two places | human | Losing it means a key reset request to Google. |
| todo | Enrol in Play App Signing (Google keeps the app signing key) | human | Default for new apps. |
| todo | Build a signed release AAB (`npm run cap:sync`, then Android Studio > Build > Generate Signed Bundle) | human | Needs JDK 17 and Android SDK. |
| todo | Store listing in English and Turkish from listing.en.md / listing.tr.md | human | |
| todo | Content rating questionnaire (answers in age-rating.md) | human | |
| todo | Target audience and content form; decide whether to include under-13 age bands | human | See the note in age-rating.md. |
| todo | Data safety form: no data collected, no data shared; encryption in transit N/A; deletion: in-app reset | human | If the font is still loaded from Google at submission, read Play's guidance on data sent to third-party services first. Self-hosting removes the question. |
| todo | Ads declaration: No. App access: no login needed. News, health, finance, government declarations: No | human | |
| todo | Internal testing track: upload the AAB, install from Play on a real phone | human | |
| todo | Closed testing: at least 12 testers opted in for 14 continuous days | human | Required for new personal developer accounts before production access. Start this early; it is the longest wait. |
| todo | Apply for production access, then roll out (start at 20% staged rollout) | human | |

## 6. App Store

| Status | Step | Owner | Notes |
|---|---|---|---|
| todo | Apple Developer Program membership | human | Yearly fee. |
| todo | A Mac with the current Xcode; Apple requires uploads built with the latest SDK | human | No Mac is available in this setup. |
| todo | Set the signing team in Xcode (`DEVELOPMENT_TEAM` is empty in `project.pbxproj`), automatic signing for `com.toonz.nookhatch` | human | Xcode creates the distribution certificate and profile. |
| todo | Create the app record in App Store Connect (bundle id, SKU, primary language English, add Turkish localisation) | human | |
| todo | Archive and upload (`npm run ios`, then Product > Archive > Distribute) | human | |
| todo | TestFlight: internal testers on at least one iPhone and one iPad | human | |
| todo | App Privacy labels: Data Not Collected | human | Same font caveat as Play. |
| todo | Age rating questionnaire (answers in age-rating.md) | human | |
| todo | Pricing: free, availability: all regions (or pick) | human | |
| todo | Review notes: "No login. Landscape only. All content is reachable by playing; the tutorial starts on first launch." | human | |
| todo | Submit for review, release manually after approval | human | |

## 7. Web

| Status | Step | Owner | Notes |
|---|---|---|---|
| done | Static build with relative paths (`base: './'`), PWA manifest, offline service worker | code | Works from any sub-path, so GitHub Pages and itch.io both fit. |
| todo | Pick the host: GitHub Pages (from the CI artifact) or itch.io (zip of `dist/`) | human | ROADMAP beta: web soft launch. |
| todo | Deploy workflow for the chosen host | code | CI already uploads `dist` as `nookhatch-web`. |
| todo | HTTPS on the final URL (service worker and share sheet need it) | human | Both hosts give HTTPS by default. |
| todo | Link the privacy policy from the web page and from Settings in the game | code | No link exists in the game today. |
| todo | Check the itch.io embed size and fullscreen button if itch.io is used (landscape 16:9) | human | |

## 8. Launch week

| Status | Step | Owner | Notes |
|---|---|---|---|
| todo | Update CHANGELOG with the 1.0 entry and tag `v1.0.0` | code | |
| todo | Watch Play Console vitals (crashes, ANRs) and App Store Connect crash reports for the first 7 days | human | The game has no crash reporter of its own, by design. |
| todo | Collect day-1 and day-7 return notes from testers; retune economy if needed | human | ROADMAP 1.0 exit. |
| todo | Reply to the first store reviews | human | |
