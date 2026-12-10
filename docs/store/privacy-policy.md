# Nookhatch privacy policy

Last updated: 2026-12-10 · Applies to: Nookhatch on Android, iOS and the web (version 1.0 and later until this page says otherwise)

Contact: **[contact email — human fills in before publishing]** · Developer: **Toonz**

## The short version

Nookhatch has no accounts, no ads, no analytics, no in-app purchases and no servers of its own. Your game is saved on your device and never sent to us. We do not collect, sell or share personal data.

One thing does leave your device: the game's font is downloaded from Google Fonts. Details below.

## What the game stores, and where

Everything is kept in your device's local storage for the app (or, on the web, for the site you play on):

| Stored item | Key | What is in it |
|---|---|---|
| Save game | `nookhatch.save` | Coins, creatures, nicknames you typed, yard layout, settings, progress counters, the time you last played (used for offline progress) |
| Backup of the previous save | `nookhatch.save.prev` | The save before the latest one, so a broken write can be undone |
| Unreadable save, if one ever happens | `nookhatch.save.corrupt` | The damaged save, kept instead of deleted so it is not lost |
| Language choice | `nookhatch.lang` | `en` or `tr` |
| Web only: offline cache | service worker cache `nookhatch-v1` | Copies of the game's own files so it runs without a connection |

None of this is sent anywhere by the game.

**Device backups.** Your phone's own backup can include app data. On Android, Nookhatch allows Android Auto Backup, so if backup is on in your device settings, your save may be stored in your Google account backup. On iOS, app data is included in iCloud or computer backups you make. These backups are run by Google or Apple under their terms, not by us, and we cannot read them.

## What leaves your device

We checked the source code for every way a web page or app can reach the network (`fetch`, `XMLHttpRequest`, `WebSocket`, `navigator.sendBeacon`, `EventSource`, remote scripts, styles and images) and for third-party SDKs. This is what we found:

1. **Google Fonts.** The game's stylesheet loads the "Baloo 2" font from `fonts.googleapis.com`, which serves the font files from `fonts.gstatic.com`. When this happens, your device's IP address, browser or WebView user agent and the referring page are sent to Google, as with any web request. Nookhatch sends nothing else to Google. Google's handling of this is described at https://developers.google.com/fonts/faq/privacy. If you are offline, the font fails to load and the game uses a system font.
2. **Loading the game on the web.** If you play in a browser, your browser downloads the game's files from the site that hosts it. That host sees a normal web request (IP address, user agent) as with any website. The game itself adds no tracking to these requests.
3. **Nothing else.** The only `fetch` call in the project is in the web version's service worker, and it only fetches the game's own files from the same site. There is no analytics SDK, no crash reporter, no ad SDK, no social login and no payment SDK. The app's only runtime dependencies are three.js (3D drawing) and Capacitor (the Android/iOS wrapper); neither sends data in this game.

## Things that happen only when you ask

- **Photo mode.** When you press the shutter, the picture is made on your device. On devices with a share sheet, the system share sheet opens and you choose where it goes; otherwise the picture is downloaded as a file. We never receive it.
- **Creature nicknames** (up to 14 characters) stay in your save. They are not shown to anyone else.
- **Vibration** is used for small taps if Haptics is on in Settings.

## Things the game reads but does not keep or send

- Your device language, once, to pick English or Turkish on first launch.
- The number of processor cores and the user agent, to choose lower graphics settings on slower phones.
- The device clock, for the daily basket (one per local day), offline progress and the date printed on photos. The in-game day and night run on their own clock, not your local time.

## Permissions

- Android: `INTERNET` only (part of the Capacitor template; the game uses it only for the font). No location, camera, microphone, contacts or storage permission.
- iOS: no permission prompts.
- Web: the browser may ask to keep the game's storage persistent so your save is not cleared automatically. Saying no does not change anything else.

## Children

Nookhatch is made to be suitable for all ages. Because the game does not collect personal data from anyone, it does not collect personal data from children. There is no chat, no way to contact other players and no account.

## Deleting your data

- In the game: Settings > Reset progress, then confirm twice. This erases the save, its backup and any damaged copy. The language choice stays.
- On Android or iOS: uninstall the app, or clear its storage in the system settings.
- On the web: clear site data for the site you play on in your browser settings.

We hold no copy, so there is nothing for us to delete on our side.

## Changes

If a future version changes any of the above (for example, if it stops loading the font from Google, or adds anything that sends data), this page will be updated before that version is released and the date at the top will change.
