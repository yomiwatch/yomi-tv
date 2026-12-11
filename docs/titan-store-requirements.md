# Titan OS app store: what a hosted web app must deliver

Research date 2026-11-25, from public sources only (docs.titanos.tv, the public Partner Portal pages, and community threads). No login, sign-up or contact was made. Items marked **[UNCONFIRMED]** are not stated in an official Titan OS source.

## 1. Submission and onboarding

- **Partner Portal account.** You create the account at https://partners.titanos.tv/ (sign-up at https://partners.titanos.tv/sign-up). The form is company-oriented, with three fields: Company name, VAT number, and Company type (dropdown). Source: https://partners.titanos.tv/sign-up
  - **[UNCONFIRMED]** Community reports say applications are reviewed by hand, that you must apply as a software company, and that one developer needed about 2 months and repeated emails to get in. Source: https://github.com/orgs/jellyfin/discussions/15879
- **The 8 publishing steps:** (1) check compatibility with the specs, (2) create a Partner Portal account, (3) submit the app for QA, (4) allowlist IPs and provide credentials, (5) QA, (6) fix reported issues, (7) full QA on the production URL, (8) release. Source: https://docs.titanos.tv/publishing
- **"Add new app" submission** needs:
  - a test URL
  - testing info (credentials, DRM details, etc.)
  - publishing assets (icon, description)

  Source: https://docs.titanos.tv/partner-portal/submit-app
- **Paywall or geoblocking:** allowlist the IPs listed in the portal's "QA Information" section and give the QA team credentials. Source: https://docs.titanos.tv/publishing
- **QA stages:**
  - An **Intake test** checks playback and key handling. Blocking issues come back as an Intake Report with repro steps, suggested fixes and visuals.
  - A **Full QA** checks stability and compliance with "Titan OS standards" and produces a QA Report.
  - A final sanity check runs on the **production URL**.

  Source: https://docs.titanos.tv/publishing
- **Commercial terms:** release requires finalised terms and conditions with Titan OS Business Development (bd@titanos.tv). Source: https://docs.titanos.tv/publishing
- **Duration:** intake plus QA "usually takes 2 to 4 weeks". The FAQ says an HTML5 app ported from another Linux TV platform mostly needs remote-key mapping and User Agent work. Source: https://docs.titanos.tv/faq
- **Updates:**
  - Major changes (playback, DRM, navigation, core functionality, compliance) go back through the portal via "Add new version", where you state the impact of the change.
  - Minor UI tweaks and bug fixes can go straight to the production URL.

  Sources: https://docs.titanos.tv/publishing, https://docs.titanos.tv/partner-portal/submit-app
- **DevView:**
  - DevView is an app on every Titan OS TV and is described as "basically the DevTool for TitanOS". It launches an app by URL and shows TV technical info (resolution, model, DRM). Source: https://docs.titanos.tv/devviewinstall
  - How you get it:
    1. Log in to the Partner Portal and open the DevView section, where you request access ("requires Partner approval… reviewed and resolved as soon as possible").
    2. Add app URLs to the **Sandbox**.
    3. Open DevView on the TV (Apps section / Lifestyle carousel; on Philips 2020–22, the App Gallery).
    4. Pair the TV under **Device Management** using the code shown on screen.

    Sources: https://docs.titanos.tv/devviewinstall, https://docs.titanos.tv/partner-portal/app-testing
  - Sandbox testing is internal only. Official QA still goes through "Add new app". The FAQ also says to contact your BD representative about DevView. Source: https://docs.titanos.tv/faq
  - DevView settings include "Enable Debug Mode". You then use chrome://inspect on port 9222 or 7001 (Philips) or 4725 (Vestel/JVC). Philips 2020–22 TVs need a special debug firmware from apponboarding@titanos.tv. Source: https://docs.titanos.tv/debugging
- **No emulator.** Sample TVs may be provided depending on the partnership. Source: https://docs.titanos.tv/faq
- **Contacts:**
  - Onboarding/support: apponboarding@titanos.tv (https://docs.titanos.tv/introduction)
  - SDK: titan-sdk-support@titanos.tv (https://docs.titanos.tv/titan-sdk)

## 2. Technical requirements for hosted web apps

- **App type:** a hosted HTML5 app, delivered as a URL. Packaged mobile apps (APK etc.) are not supported. Source: https://docs.titanos.tv/introduction
  - **URLs:** you supply a test URL at submission and a production URL for the final sanity check. Source: https://docs.titanos.tv/publishing
- **HTTPS / TLS:**
  - Media transport is HTTP/1.1 with Range requests, TLS 1.2 with forward secrecy, RSA 2048 / EC 256 keys, and no RC4/SHA-1. Source: https://docs.titanos.tv/media-specifications
  - Server certificates must chain to a root CA on Titan's trusted list (ISRG Root X1 / Let's Encrypt is on it). Source: https://docs.titanos.tv/security-and-tools
  - **[UNCONFIRMED, important for Yomi]** Emby relayed a vendor statement that mixed content (HTTP requests from an HTTPS app) was "currently not supported", with a fix targeted for Q1 2026. Users needed an HTTPS server URL with a trusted certificate, and local HTTP or IP addresses failed. Source: https://emby.media/community/topic/133939-philips-smart-tv-titanos-emby-app/page/3/
- **Browser engine by device generation:**

  | Devices | Engine |
  | --- | --- |
  | Philips 2020–2022 ("Saphi", not Titan OS but maintained by Titan) | Chrome 84 |
  | Philips 2023–2024 | Chrome 112 |
  | Philips/JVC 2025, Philips/Sharp 2026 | Chromium 122 |

  Source: https://docs.titanos.tv/platform-versions
  - The docs' UA samples show both Chrome/122 (Philips 2025) and Chrome/112 (Sharp 2025, TitanOS/3.0). Source: https://docs.titanos.tv/user-agents-specifications
  - **[UNCONFIRMED]** Whether a store app is automatically offered on the Chrome 84 Saphi models, or whether you can opt out per model in the portal. In-app device allowlisting is documented (Titan SDK `Product.platform`, or the UA), including showing a "Not available on this device" message. Source: https://docs.titanos.tv/device-allowlisting
- **Resolution:**
  - The "Application Resolution" for almost all models is "720p and 1080p". Two JVC 2025 models (MB190, MB191) are listed as 720p only.
  - A 720p UI is upscaled by the TV.
  - RAM ranges from 1 to 3 GB per model.

  Source: https://docs.titanos.tv/platform-versions
  - **[UNCONFIRMED]** The docs set no mandated viewport size.
- **Remote keys:** Source: https://docs.titanos.tv/remote-control
  - Mandatory keycodes:

    | Key | keyCode |
    | --- | --- |
    | Enter | 13 |
    | Arrows | 37–40 |
    | 0–9 | 48–57 |
    | Back (Philips / JVC-Vestel) | 8 / 461 |
    | Red / Green / Yellow / Blue | 403 / 404 / 405 / 406 |
    | Play / Pause / Play-Pause | 415 / 19 / 179 |
    | Stop | 413 |
    | FF / Rewind | 417 / 412 |
    | Ch+ / Ch− | 33 / 34 |

  - Act on keydown **or** keyup, not both.
  - Never use 27 (ESC) as Back.
  - System keys (Settings, Source, Ambilight, branded app keys) never reach the app.
  - The app may use the colour keys for anything ("Customizable by the app"); there is no required function. Source: https://docs.titanos.tv/navigation
- **Back and exit:** Source: https://docs.titanos.tv/remote-control
  - Back goes to the previous page or state (closing a modal, leaving the player).
  - Repeated Back must eventually reach the app's main screen.
  - Back on the main screen exits, and an exit confirmation dialog ("Do you want to exit?") is **mandatory**.
  - To exit, call `SmartTvA_API.exit()` if it exists, otherwise `window.close()`.
  - Call `preventDefault()` on Back.
  - During playback, Back shows the player controls or returns to the previous screen, with no intermediate screen flash. Back must not stop playback or exit unless intended. Source: https://docs.titanos.tv/navigation
- **On-screen keyboard:** focusing an `<input>` opens the system OSKB (full width, bottom third). Either use only the system OSKB or use a custom keyboard on non-input elements, to avoid two keyboards. Source: https://docs.titanos.tv/remote-control
  - **[UNCONFIRMED]** An Emby user said the remote did not open the OSKB. Source: Emby thread above.
- **Loading, splash and error screens:** **[UNCONFIRMED]** No official requirement found. The QA intake covers playback and key handling, and full QA covers "stability". Source: https://docs.titanos.tv/publishing
- **Performance:** no numeric start-time or memory limits are published.
  - Guidance is to profile with DevTools (FCP/LCP, long tasks), keep the initial bundle small, and code-split or lazy-load.
  - When memory runs out, the OS kills the app silently.

  Sources: https://docs.titanos.tv/performance-metrics, https://docs.titanos.tv/performance-optimization-strategies
- **Titan SDK:** `npm install @titan-os/sdk`, or via CDN. It provides device info, keycodes (`getKeyCodes()`), accessibility (TTS, text magnification), and App Control.
  - It is recommended, and the navigation doc uses it to get the right Back keycode. **[UNCONFIRMED]** Whether QA strictly requires it.
  - If you use a CSP, allow `*.titanos.tv` in connect-src. Ours (the TV app's Caddy site in the website repository) has `connect-src 'self' https:`, which covers it; loading the SDK from Titan's CDN would also need its host in `script-src`.

  Source: https://docs.titanos.tv/titan-sdk
- **Accessibility (EAA):** native WAI-ARIA TTS is off by default. Call `accessibility.enableNativeReader()` to enable it, and respect text magnification. It is available on 2025+ models. Source: https://docs.titanos.tv/titan-sdk-accessibility
  - **[UNCONFIRMED]** Whether QA tests this.
- **Deeplinking:** used only for content metadata feeds, as `{AppBaseURL}/{path}` with `detail` / `watch` actions. Not needed for an app without a public catalogue. Source: https://docs.titanos.tv/metadata-feed-setup
- **Storage:** localStorage (5–10 MB) and cookies both work and persist across power cycles. Source: https://docs.titanos.tv/cookies
- **User agent:** contains `TitanOS/x.y` (Saphi models contain `WhaleTV/` or `SmartTvA/`). Parse fields; never allowlist full UA strings. Source: https://docs.titanos.tv/user-agents-specifications
- **Screensaver:** the Titan SDK has no API to turn the system screensaver off or keep the screen awake. Its modules are `deviceInfo`, `accessibility`, `apps` and remote-control key mapping only. Source: https://docs.titanos.tv/titan-sdk
  - The Titan docs say Titan OS runs on Chromium (https://docs.titanos.tv/introduction), so `navigator.wakeLock` might exist on newer models. **[UNCONFIRMED]** No page mentions it, and nobody has tested it on a TV. Chrome 84 models (Philips 2020-22, Saphi) are at the edge of Wake Lock support, so do not rely on it.
  - **[UNCONFIRMED]** Whether the system screensaver or sleep timer runs during web video playback, and its timeout (assumed about 5 minutes).
  - Decision: `keepAwake` stays a no-op in `src/platform/titan.ts`. Our own screensaver starts after 2 minutes idle, before the TV's. Support contact for questions: titan-sdk-support@titanos.tv.
- **Analytics, privacy, consent:** **[UNCONFIRMED]** No developer-facing requirement was found. Titan uses OneTrust as its own CMP (https://www.titanos.tv/blog/titan-os-selects-onetrust-to-place-user-privacy-at-the-core-of-its-personalised-tv-experience). The general GDPR obligation for any tracking still applies.

## 3. Store listing assets

Source for all images: https://docs.titanos.tv/app-assets-specifications

| Asset | Format | Size | Notes |
| --- | --- | --- | --- |
| Main Icon | JPG/PNG, no transparency | 1024×1024 | Home Screen |
| App Store Icon | JPG/PNG, no transparency | ≥960×540 | Apps page, search |
| Logo | PNG, transparent | min height 512 px, width free | Tightly cropped, must contrast on black. Home banners, Apps page, detail page |
| Background | JPG/PNG, 1–3 images | ≥1920×1080 (ideally 3840×2160) | Keep the left half clear (name and description are overlaid there) |
| Screenshots | JPG/PNG, 1–3 | ≥1920×1080 (ideally 4K) | Required for pre-2022 devices only |

Every file must be at most 10 MB.

- **Description:** required ("app icon and description"). Source: https://docs.titanos.tv/partner-portal/submit-app
  - **[UNCONFIRMED]** Length limits, languages, categories, age rating, privacy-policy URL, support contact. None of these is in the public docs; they are presumably fields inside the logged-in portal.

## 4. Content and policy for a personal media server client

- **[UNCONFIRMED]** No public content policy or rejection criteria found.
- **Login-gated apps are expected:** the docs ask for credentials and IP allowlisting for paywalled or geoblocked apps. Plan to give QA a demo server URL and account with sample media in supported codecs (HLS/DASH, H.264/H.265, AAC/E-AC-3, EBU-TT-D or WebVTT subtitles). Sources: https://docs.titanos.tv/publishing, https://docs.titanos.tv/media-specifications
- **Precedent (community, [UNCONFIRMED]):**
  - Emby and reportedly Plex have Titan OS web apps.
  - Jellyfin's maintainer has a TitanOS port in progress but reported unresponsive Titan contacts (Aug 2026).
  - One commenter says Titan "doesn't seem interested" in Jellyfin.

  Source: https://github.com/orgs/jellyfin/discussions/15879
- **Business gating:** publishing requires terms with Titan BD, so whether Titan wants the app is a commercial decision, not only a QA one. Source: https://docs.titanos.tv/publishing

## 5. QA or certification checklist

- **No public checklist.** The publishing page only names the Intake (playback and key handling) and Full QA (stability and "Titan OS standards") stages. Source: https://docs.titanos.tv/publishing
- The closest thing to testable rules is the Navigation "Common Issues" list, which covers:
  - double key handling
  - ESC used as Back
  - Back not handled
  - Back exits the app
  - intermediate screen after Back in the player
  - double OSKB

  Sources: https://docs.titanos.tv/remote-control, https://docs.titanos.tv/navigation

## Open questions we could not answer from public sources

1. Whether a non-company or very small developer can get a Partner Portal account, and the approval time for the account and for DevView access.
2. The commercial terms (fees or revenue share) and whether Titan accepts self-hosted media-server clients as a category.
3. Description length and languages, categories, age rating, privacy-policy URL and support-contact fields in the listing form.
4. Whether QA has a written checklist (splash/loading, error screens, offline handling, start time, memory) that partners receive after onboarding.
5. Whether a published app is offered on Chrome 84 (Philips 2020–22, Saphi) models, and whether distribution can be restricted per model or market in the portal.
6. Whether mixed content (HTTPS app to an HTTP LAN server) and private CAs or LAN hostnames are supported on current firmware (the Q1 2026 fix is unverified).
7. Whether the Titan SDK and accessibility (TTS, text magnification) are mandatory for certification.
8. The requirements for the reviewer test account or demo server (how long it must stay up, and the region of the QA IPs).
