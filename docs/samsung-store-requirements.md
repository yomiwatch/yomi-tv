# Samsung Tizen app store: what the app must deliver

Source: Samsung's Self Checklist v3.048 (`Self_Checklist_3.048.xlsx`, downloaded from Samsung Seller Office, 2026-12-01), sheet "List" (218 items). The other sheets are Samsung's internal bookkeeping. Many items carry model groups from 2015–2016 TVs; the checklist is old, but it shows what Samsung QA tests. Items for games, slideshows, quizzes, payments, advertising, 3D, keyboard/mouse and Samsung IME are left out: they do not apply to Yomi (or are only recommended).

Status in this document reflects the code on 2026-12-01 and has not been checked on a Samsung TV. `src/platform/tizen.ts` holds the Tizen side: key codes, key registration, exit and the screensaver.

## 1. Submission

- **App Description document**, filled in on Samsung's template. QA checks every menu and feature against it (items 1, 5, 18, UX150003/4).
- **Test credentials** in the upload form, valid for at least 5 years. If an account is limited in device count, provide at least 10 accounts. Samsung rejects the test without them (items 2, 6). For Yomi: a demo server with sample media plus pairing instructions.
- **QA IPs allowlisted** on the demo server (item 3):
  - Korea: 165.213.7.41, 210.94.41.88, 210.94.41.89, 211.189.57.66, 211.189.57.69, 211.189.57.94, 211.189.57.96
  - India: 118.185.56.177, 118.185.56.178, 103.81.106.248–251, 125.234.119.26
  - Poland: 217.67.201.252
  - UK: 185.109.170.194
  - Ukraine: 89.209.7.86
  - US: 63.70.73.50, 66.162.39.170, 68.64.228.126, 192.34.151.62, 201.142.162.89, 201.130.174.252, 201.170.208.53, 203.244.219.7, 207.17.191.5, 209.234.157.33, 209.234.157.34, 98.189.103.226, 108.230.255.36
  - China: 58.213.161.112–116, 121.78.240.210, 121.78.240.211, 58.240.109.18
  - Brazil: 131.255.81.7, 131.255.83.8, 131.255.83.12, 201.31.235.2, 200.213.239.46
  - Vietnam: 45.122.251.94, 171.251.156.2
  - Indonesia: 203.126.64.67–70

## 2. Package (Tizen web app)

Samsung wants a signed `.wgt`, not only a URL. `scripts/package-tizen.mjs` builds it from `tizen/config.xml` (package ID `ZaCtB37GiK`, Tizen 6.5 and later); the steps are in [operations.md](operations.md).

- Files `author-signature.xml`, `config.xml` and `signature1.xml` must exist (PA150001); file names only letters, digits, spaces and `_` (PA150002).
- `config.xml` has the required tags (PA150003), a version in `[0-255].[0-255].[0-65535]` form such as `1.0.0` (PA150004), and no ticker category or unavailable privileges (PA150008, PA160009).
- Updates: a higher version, the same Tizen application ID and the same author signature (PA150005–PA150007). Keep the author certificate safe: losing it means you cannot update the app.

## 3. Checklist against the app

Legend: ✅ in the app · ❌ missing · ❓ not checked · 📺 check on a real TV

### Navigation and remote

| Item | Requirement | Status |
| --- | --- | --- |
| 10, UX150039/40, UX160045 | One focused item, clearly visible, one consistent focus style | ✅ (📺) |
| 12, UX150009, UX150033, UX150037 | Arrows, OK and Back always work; every button reachable with the four arrows and OK | ✅ (📺) |
| 13, RC150007 | Back on the first page leaves the app (Samsung: back to Smart Hub) | ✅ "Exit Yomi?" asks first, as Titan requires; Samsung recommends a confirm popup too (UX150019) |
| 14 | Back on a sub page goes to the previous page | ✅ |
| 15, RC150006 | Exit key returns to TV; relaunch afterwards works | 📺 |
| 16, UX150010, RC150003 | Many key presses during loading, repeated Back/OK: nothing breaks | 📺 |
| 45, RC150002, RC150009 | Unused keys (digits, channel, Ch.List, Guide) do nothing harmful | 📺 |
| 8 | Menu, Info, Smart Hub, digits, channel, volume, Return and Exit during playback give the intended result | 📺 |

### Playback

| Item | Requirement | Status |
| --- | --- | --- |
| VI150003–VI150007, UX160044, VI150023 | Play, Pause, Stop, FF and RW keys on the remote work, also during loading and when pressed repeatedly; FF/RW at 2× or more, or skip | ✅ FF/RW skip like the timeline (10 s, growing to 30 and 60 s on repeated presses); Stop leaves the player. Tizen registers the keys with `tizen.tvinputdevice.registerKeyBatch` (📺) |
| UX150036 | On-screen playback controls | ✅ |
| 41, VI150019, VI150018 | Progress bar correct, starts at the start; played, remaining and total time correct | ✅ (📺 for remuxed resume, see `docs/tv-check.md`) |
| 34, VI150002 | Content plays without frequent buffering; the app exits cleanly during playback | 📺 |
| 42, VI150011, VI150021/22 | No lip sync problem; subtitles in sync and stop on pause | 📺 |
| 9, VI150001 | Screensaver does not start during playback | ✅ `platform.keepAwake`; on Tizen `webapis.appcommon.setScreenSaver`, which needs `webapis.js` in a packaged app (📺) |
| VI150009/10, 28, 40 | Volume and mute work during playback, mute survives trick-play keys | 📺 (the TV handles volume for web apps) |
| 38 | Aspect ratio kept | 📺 |

### Network and lifecycle

| Item | Requirement | Status |
| --- | --- | --- |
| 24, NE150002 | A message when the network is gone while the app loads data | ✅ a failed request shows the network error screen |
| 35, VI150014 | A message when the network drops during streaming | ✅ the player shows "retrying", then the error with Try again (📺 with a real network drop) |
| 25 | Back and Exit still leave the app while offline | 📺 |
| 26, NE150001 | The app works again after the network returns | ✅ Try again, and a network error (also in the player) retries by itself on the `online` event |
| MU150001 (mandatory), MU150002/3 | Multitasking: Smart Hub key sends the app to the background; playback pauses and resumes correctly | ✅ the player pauses on `visibilitychange` and plays on when the app is back; a session that expired meanwhile restarts at the position (📺) |
| 7 | TV features (channel, volume, signal) work after leaving the app | 📺 |
| PE150001 | First screen fully loaded within 10 seconds, thumbnails included | 📺 |

### Account and content

| Item | Requirement | Status |
| --- | --- | --- |
| 47, AC150007 | Login and logout work; wrong credentials are handled | ✅ pairing and PIN (📺) |
| AC150008 (mandatory) | Parental control is applied (age ratings or on/off) | ✅ server side: an age limit per profile (`age_restricted`), profiles with a PIN (📺 with a restricted profile) |
| AC150013 | Deactivating the device on the server takes effect on the device | ✅ a 401 on the device token clears the pairing and shows the pairing screen with a notice |
| 11 | Language follows the TV menu language | ✅ `navigator.language` (📺 on Tizen) |

### UI

| Item | Requirement | Status |
| --- | --- | --- |
| 19 | No broken layout on any page | ✅ (📺) |
| 22/23, UX150041 | Loading indicator while loading, gone afterwards | ✅ (📺) |
| 21, UX150014/15 | Long text scrolls, with a scroll bar | ✅ a cut-off synopsis gets a More button: the full text in a dialog, Up/Down scroll, with a drawn scroll bar (📺) |
| UX150042 | Errors say why and what to do | ✅ error codes with translated texts |
| 43 | Popups are on top | ✅ |
| 44, IM150006 | Text input (add, delete, special characters, spaces) works | 📺 search with the Samsung on-screen keyboard |
| UX160046 | App icon 1920×1080 | ✅ `assets/brand/samsung-icon-1920x1080.png` |

## 4. Still to do

1. Signing: a Samsung certificate profile in Tizen Studio, then `npm run package:tizen -- --version 1.0.0 --profile <name>` (see "Samsung Tizen package" in [operations.md](operations.md)). Check on a TV which `Origin` the packaged app sends, and allow it in yomi-connect (`AllowedOrigins`); yomi-server already answers with `Access-Control-Allow-Origin: *`.
2. Submission: App Description document, demo server with test accounts and the QA IPs allowlisted.
3. Everything marked 📺, on a real Samsung TV.
