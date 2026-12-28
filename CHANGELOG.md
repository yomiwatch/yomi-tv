# Changelog

What changed in each release of the Yomi TV app, for the people who watch Yomi on their TV. New entries go under [Unreleased]; a release moves them under its version (`docs/operations.md`).

## [Unreleased]

### Changes & Improvements

- **The menu on a collection's page.** A collection you open from Home now has the menu on the left too, as the other pages do: press left to go to another section or switch profile, Back closes it.

## [0.18.0] - 2026-12-28

### New Features

- **Trailers on a film's or series' page.** When a title has a trailer, it starts without sound in the background of its page after a moment and fades back to the picture at its end; choose Trailer to watch it with sound (Back stops it), or Sound on while it plays. Turn the automatic start off under Settings → Play trailers automatically in the player.
- **Remove a title from Continue watching.** Hold OK on a card in the Continue watching row on Home and choose Remove from Continue watching; a series goes out as a whole, your place is kept and it comes back when you play it again. Needs an updated server.

## [0.17.0] - 2026-12-17

### Bug Fixes

- **Fixed: watching a watched film or episode again started from the beginning.** It now resumes where you stopped, shows the time left and stays marked as watched; once you finish it again it starts from the beginning next time.

## [0.16.0] - 2026-12-16

### Changes & Improvements

- **Rows stay calm when they update.** After you watch something or mark it watched, a row now updates only what changed, such as a progress bar or a check mark, instead of drawing all its pictures again.
- **Home opens faster.** Home and a series page now load the pictures of the rows you can see and the ones right next to them, instead of every row at once, so they open faster and leave the TV more room.

## [0.15.0] - 2026-12-15

### Changes & Improvements

- **Smoother rows.** When you move to the next title in a row, the selected title now opens wide and the previous one folds back more smoothly and settles softly, and the white frame around it grows along with it instead of jumping to full width.
- **Back to a film or series page without waiting.** Going back to a page you just saw now shows it at once, with its pictures, instead of loading it again; your progress and watched marks still update.
- **A calm background on a film's page.** The rows below a film, such as More like this, no longer change the background to the picture of the selected title; the film's own picture stays, as on Home and on a series page.
- **The same progress bar wherever you continue watching.** A series page and the large banner on Home now show a bar with the minutes left above the Continue watching button, as a film's page already did; the button itself no longer shows the time.

## [0.14.0] - 2026-12-15

### Changes & Improvements

- **A peek at the next title in a row.** Rows on Home and on a detail page now show the start of a fifth title at the right edge, so you can see there is more to scroll to.

## [0.13.0] - 2026-12-13

### Changes & Improvements

- **Skip intro without a dark frame.** The Skip intro and Skip recap button now sits on the picture by itself instead of in a dark box.
- **Watched episodes without a full bar.** A watched episode on a series page now shows only its check mark, without a progress bar filled to the end.

### Bug Fixes

- **Fixed episodes playing the recap after "Recap skipped".** When an episode started with a recap, the player showed "Recap skipped" while it was still loading and then played the recap anyway; the episode now starts right after the recap, and "Recap skipped" shows once it plays.

## [0.12.0] - 2026-12-12

### New Features

- **Subtitles without a black box.** Subtitles now show as white text with a dark outline; choose Box under Settings → Subtitle background in the player for the old look.

### Changes & Improvements

- **The Next episode button fills up instead of counting down.** With autoplay on, the button slowly fills with white and the next episode starts when it is full; it waits while you pause or have a menu open.
- **A calm background on Home.** The rows on Home now sit on a plain black background instead of the picture of the selected film or series; the large banner at the top keeps its picture.
- **Related films on a film's page.** A film's page now shows the other films of its series of films and More like this, films from your library in the same genres, instead of Recently added.

### Bug Fixes

- **Fixed Home not starting at the top after switching profile.** After choosing another profile, Home sometimes opened on a row where the previous profile had been; it now always starts at the large banner at the top.

## [0.11.0] - 2026-12-11

### New Features

- **Skip intros and recaps.** A button skips the intro of a movie or the intro or recap of an episode; a recap Yomi is sure about is skipped by itself.
- **Next episode when the credits start.** The "Next episode" card now appears as soon as the credits begin, when Yomi knows where they start.

### Changes & Improvements

- **Calmer detail lines.** Facts such as kind and year, runtime or audio channels and codec stand side by side with space instead of dots, the first in full brightness and the rest dimmed; "New" and "Forced" are shown as labels, and the season and episode code still reads S4 · E7.

## [0.10.0] - 2026-12-11

### New Features

- **More on Home.** Home now also shows new episodes of series you follow, your collections, your favorites and titles to discover; open a collection to see all its films together.
- **Back to your profile's tracks.** In the player's Audio & subtitles panel, "Use profile default" undoes the audio and subtitle choice you made for a title.

### Changes & Improvements

- **Watched episodes are no longer dimmed.** On a series' page the still of an episode you have watched keeps its full brightness; the check at the top right shows it is watched, now in the same style as on the posters.
- **OK pauses at once.** While a film or episode plays, one press on OK pauses it straight away, also when the controls are hidden; before, the first press only showed the controls.

### Security

- **Your TV only connects to your server over a secure connection.** When the TV is linked to your server, and every time it starts, it only uses a server address that starts with https. An insecure address is refused, so your TV's login is never sent across the network unencrypted.

## [0.9.0] - 2026-12-10

### Changes & Improvements

- **Watched titles are no longer dimmed.** In the Movies and Series overviews a title you have watched keeps its full poster; the check at the top right shows it is watched.
- **No "0 min left" for the next episode.** In Continue watching on Home, an episode you have not started yet shows only its season and episode, and the big button says Play instead of "Continue watching · 0 min left".
- **Lighter blur on hidden spoilers.** With Hide spoilers on, the stills of episodes you have not seen are blurred less, so you can still make out roughly what they show.

## [0.8.0] - 2026-12-10

### New Features

- **Screensaver.** After 2 minutes without the remote, Yomi shows backdrops from your own library, mostly titles you have not watched yet and new ones more often. Any button takes you back to where you were.

### Changes & Improvements

- **Two rows fully visible in Movies and Series.** In the Movies and Series overviews the row you are on and the row below it are both shown at full brightness; only the rows further away are dimmed.
- **Clearer playback info.** In the player under Settings → Playback info, a video that plays without any conversion now says "Original picture and sound" instead of "Remux, straight from the server".

### Bug Fixes

- **Fixed the text and buttons jumping on a movie or series page.** While a page opens, the description and buttons no longer shift down when the title logo appears; they stay where they are from the start.
- **Fixed the player keeping Audio & subtitles selected.** When the player controls come back after hiding (by pausing, or pressing a key), the play/pause button is selected again, instead of Audio & subtitles or Settings.

## [0.7.0] - 2026-12-09

### New Features

- **Mark as watched.** On a movie or series page the check button next to the heart marks it watched or not watched. Hold OK on an episode for a menu that marks that episode or its whole season.
- **Hide spoilers.** When "Hide spoilers" is on for your profile (set in Yomi on the web), episodes you have not started show a blurred picture in the episode rows of a series and on the "Next episode" card at the end of an episode, as on the web. Home shows everything as before.

### Changes & Improvements

- **Player buttons like the rest of the app.** The buttons in the player (play/pause, audio & subtitles, settings, next episode) turn white when selected, instead of getting a white border.

## [0.6.0] - 2026-12-09

### Changes & Improvements

#### Look and navigation

- **Focused keys and menu items turn white.** Like the buttons, the key you are on in the on-screen keyboard (also on Search) and the item you are on in the menu, your profile too, turn white with dark text instead of getting a white ring.
- **The open menu shows the Yomi wordmark.** When you open the menu, the full "Yomi" name fades in next to the logo.
- **The favorite heart is a square button.** On a movie or series page the heart has the same height and corners as the other buttons, instead of being round.

#### Pairing and profiles

- **Easier to type the server address.** The keyboard for entering an address by hand starts with a row of digits and has cursor keys, so you can fix a typo in the middle; Connect and Back sit next to the keyboard. The "What to look out for" notes and the install hint are gone.
- **A cleaner Who's watching screen.** The "Connected to …" line and the TMDB line at the bottom are gone.

## [0.5.0] - 2026-12-08

### New Features

- **Your audio and subtitle choices are remembered per title.** The audio track and subtitles you pick are saved on your server, so a movie or series plays with them again next time. Audio without a language is remembered as Original; picking a subtitle without a language does not turn subtitles off for the whole title.

## [0.4.1] - 2026-12-05

### Changes & Improvements

- **Focused buttons turn white.** The button you are on turns white with dark text instead of getting a white ring; the play icon and the heart stay visible either way.

## [0.4.0] - 2026-12-03

### Changes & Improvements

- **A finer Yomi logo.** The fold in the logo's Y is shaded so the right arm clearly tucks under the top ribbon.

## [0.3.0] - 2026-12-02

### Changes & Improvements

- **Open source under MPL-2.0.** The Yomi TV app is licensed under the Mozilla Public License 2.0, like the shared core it uses.

## [0.2.0] - 2026-12-02

No changes in the app: the same build as 0.1.0.

## [0.1.0] - 2026-12-02

The first release of the Yomi TV app: watch your Yomi library on a TV that runs web apps (Titan OS first, with a Samsung Tizen package), served at `https://tv-app.yomi.watch`.

### New Features

#### Pairing and profiles

- **Pair with a code or a QR code.** The TV shows a code and a QR code to pair it with your server through Yomi Connect; each code is bound to this TV, so someone who only sees it on screen cannot use it first. You can also type the server address by hand.
- **Finds your server at home and away.** The TV tries your server's local address first and falls back to its public address.
- **Profiles with a PIN.** Pick who's watching on the Who's watching screen and enter the PIN when a profile has one. A TV locked to a profile goes straight to it and cannot switch.

#### Browsing

- **Home, Movies, Series, Favorites and Search.** Home shows your rows; Movies and Series are poster grids that load as you scroll; Favorites lists what you saved; Search uses an on-screen keyboard. The menu remembers where you were in each section.
- **Movie and series pages.** Details, seasons and episodes, a heart to add a favorite, and More to read the full synopsis when it does not fit.

#### Playback

- **A player for the remote.** Choose audio, subtitles and quality, seek with the timeline or the FF and RW keys, and Stop to leave. Playback starts where you asked, even when the stream starts at an earlier point.
- **Quality that fits your connection.** The app measures the stream's speed, steps down after a long stall and says when the quality is matched to your connection.
- **Keeps going.** Playback restarts by itself after a stall, pauses when the app goes to the background and resumes when it comes back, and retries when the network is back.

#### On the TV

- **Fits any screen** and **asks before exiting** with Back from the main screen.
- **English and Dutch.**
- **Update notice.** The app says so when your server is too old for it.
