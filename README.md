# Training Planer

Create interval timers (HIIT), strength, breathing and meditation sessions and
plan them in a repeating training plan. Works offline on every device.

Free and open source (GPL-3.0). No ads, no tracking, no accounts.

> Status: early development. You can create, edit, duplicate, delete, reorder and run sessions,
> plan them in training plans and see them in a calendar. It can be installed as an offline
> web app.
> Four example sessions are included (Tabata, Tabata 3 sets, Wim Hof breathing, Push-ups & squats).
> A sync folder keeps sessions and plans in step across devices (Chrome / Edge and the Android app),
> and the plan can be shown in calendar programs (calendar file).
> The Android app (Capacitor) keeps the screen on, vibrates, reads names aloud, can use a
> sync folder and keeps the timer going with the screen off. The desktop app (Tauri) runs on
> Windows, macOS and Linux and can do the same (sync folder, reading aloud, screen on).

## Home page

The app opens on the home page:

- **Today**: big buttons that start the sessions planned for today right away.
- **This week**: sessions without a fixed day (e.g. "2x HIIT per week") that are still open.
- **Menu**: **Sessions**, **Training plan** and **Calendar**.

Today and This week are filled from all **active** training plans. Sessions already done
today show a ✓.

## Calendar

The **Calendar** page shows a month. Each day lists its sessions:
**✓ done** (green), **● planned** (blue) and **✕ missed** (red). On phones the days show
coloured dots instead of names.

- **‹ ›** change the month, **Today** jumps back to today.
- Tap a day to see its details below the month: planned, done and missed sessions, and how
  many flexible sessions are done in that week (or unit). Today's sessions and missed ones
  that can still be caught up have a **▶ Start** button.
- Keyboard: arrow keys move between days, Page Up / Page Down change the month,
  Home / End go to the start / end of the week.

## Training plans

On the **Training plan** page, press **+ New plan**:

- **Repeats**: *every week* (choose the day the week starts), or *every few days from a
  start date* (e.g. every 10 days from 2026-12-01). One such period is called a *unit*.
- **On fixed days**: a session on certain days of the unit (e.g. Monday, Wednesday and
  Friday), with an optional time. Tap the days to choose them, or press **Every day**.
- **Flexible**: a session to do any day in the unit, e.g. "HIIT 2 times per week".
- **Active**: several plans can be active at the same time (e.g. running + strength).
  Switch a plan off with its **Active** checkbox.

A session counts as **done** when its Finished screen appears. If you ended it early
(with ▶| or the held ▶▶|), the app asks "Count it as done?". A fixed session that was
missed stays under **This week** until the unit ends, so you can still catch up.
Deleting a plan keeps your sessions and the list of finished sessions.

Each page has its own address (`#/sessions`, `#/plan`, `#/calendar`), so the browser's back
button works. **← Home** in the top bar (or the app name) goes back to the home page.

## Sessions

- **+ New session** creates a session (it appears at the top of the list), **✎ Edit** changes one.
- Every session needs its own name ("HIIT" and "hiit" count as the same name), so they
  can be told apart, e.g. in a training plan.
- **⧉ Duplicate** makes a copy named "… (copy)", "… (copy 2)", … (placed right below the original), **🗑 Delete** removes a
  session (after asking; it also tells you if another session uses it).
- **Sessions inside sessions**: add a **Session** block (or write `session Warm-up`), e.g. to
  put the same warm-up into several sessions. It stays linked: change "Warm-up" once and
  every session that uses it changes too. The timer shows it like a loop:
  "Round 1 / 3 › Warm-up".
- **Change the order**: drag a card by its **⠿** handle, or use its **↑ ↓** buttons.
  The order is saved.
- Sessions are saved in the browser (IndexedDB), on your device only.
- The example sessions are added the first time the app starts. After that they are
  normal sessions: you can change or delete them.

### The editor

There are two ways to edit a session. Switch between them with the **Blocks** / **Code** tabs;
both change the same session.

- **Blocks**: add timed, button, breathing, loop and session blocks with the **+** buttons.
  A timed block's **Time** can be seconds (`90`), minutes (`1:30`) or hours (`1:00:00`).
  Each block has ↑ ↓ (move), ⧉ (duplicate) and ✕ (delete). A loop contains its own blocks.
  - **Drag and drop**: grab a block at its **⠿** handle and drop it where the blue line shows,
    also into or out of loops. Drop it on the lower half of a loop's header to put it at the
    top of that loop. A dragged loop takes everything inside it along. `Esc` cancels.
  - **↑ ↓** also move blocks into and out of loops: ↑ on the first block in a loop moves it
    out (above the loop), ↑ below a loop moves it into that loop (at the end); ↓ works the
    same way downwards.
  Inside a loop you can give an interval several names (one per round) and tick
  **Skip in last round**.
- **Code**: write the session as text (see below). Mistakes are shown with their line number
  at the bottom. You can only save or switch to Blocks when the code has no mistakes.

The bar at the bottom shows the length of the session, or what is wrong.

## Using the timer

- The **back button** (browser or Android) never jumps out of the app by accident: in an
  editor it works like **Cancel**, on the running screen it pauses and asks
  "Stop this session?", and in a question dialog it answers **Cancel**.
- **Start** a session on its card.
- While running: **Pause** (or the Space bar). On a button step, press **Done ✓** when you are finished.
- While paused:
  - **▶ Play**: continue
  - **|◀◀**: beginning of the session
  - **|◀**: beginning of this interval (press again: previous interval)
  - **▶|**: next interval
  - **▶▶|** (red): end the session. Press and hold it for 1 second, so it cannot happen by accident.
- Beeps in the last 3 seconds and when a new interval starts. On the **Settings** page
  (⚙ button) you can change the number of countdown seconds (1 to 10) or switch the
  countdown beeps off. The screen also flashes
  (for people who cannot hear the beep), phones vibrate, and screen readers announce each interval.
- **Breathing sound**: during breathing intervals a soft "air" sound rises while you breathe in
  and falls while you breathe out, so you can follow the breaths without looking.
  Switch it on or off on the **Settings** page (there you can also listen to one breath).
- **Read interval names aloud**: switch it on on the **Settings** page (⚙ button at the top,
  next to the theme button). You can choose a voice and test it. Only voices installed on
  your device are used, never online voices, so nothing leaves your device.
  In the Android app the phone's own text-to-speech voices are used (also only offline ones);
  the desktop app on macOS uses the Mac's voices (`say`); on Linux it uses speech-dispatcher
  or espeak-ng, and you may have to install voices first.
- The screen stays on while the timer screen is open (in browsers that support it).

## Run it on your computer

The app uses JavaScript modules, which browsers only load from a web server
(double-clicking `index.html` does not work). Python has a small built-in one:

```powershell
python -m http.server 8000 --directory www
```

Then open <http://localhost:8000> in your browser. Stop the server with `Ctrl+C`.

### Offline and installing

After the first visit the app works **without internet**: a *service worker* (`www/sw.js`)
keeps a copy of all app files in the browser. Your data is stored in the browser anyway.

- **Install it** (Chrome / Edge): the install icon in the address bar, or the menu
  → *Install Training Planer*. On Android Chrome: menu → *Add to home screen* / *Install app*.
  It then opens in its own window with its own icon.
- **Updates**: the app always starts from the saved copy. After it has started, the new
  version is downloaded in the background, **all files at once**: the copy is only replaced
  when every file arrived, so a start never mixes old and new files. A new version shows up
  at the **next** start. While developing, press **Ctrl+F5**: that always loads the
  newest files.

### Online version (GitHub Pages)

The web app is published at <https://mabpet.github.io/training-planer/>.
Every push to `main` publishes the `www/` folder there automatically
(`.github/workflows/pages.yml`; progress in the repository's **Actions** tab).
After the first visit it works offline like the local version.

One-time setup per repository: on github.com, *Settings → Pages →
Source: GitHub Actions*.

## Sync folder

Settings → **Sync folder** → *Choose folder*. The app then keeps your sessions and training
plans in that folder as small files:

```
session/<id>.json      one file per session
plan/<id>.json         one file per training plan
completion/<id>.json   one file per finished session (what Home and the Calendar show as done)
session-order.json     the order of your session list
training-planer.ics    your training plan for calendar programs (see below)
```

Sync the folder to your other devices with a program like **Syncthing** or **Nextcloud**
and choose the same folder there. The app itself sends nothing anywhere.

- It syncs when the app starts, when you come back to it, and a second after you save something.
  *Sync now* does it at once.
- When the same session was changed on two devices, the newer change wins.
- Deleted sessions and plans keep a tiny file with `"deleted": true`, so another device
  does not bring them back. Don't delete those files.
- Syncthing conflict copies (`…sync-conflict-….json`) are not used; the Settings page lists
  them so you can check the item and delete the copy.
- *Stop syncing* only makes the app forget the folder; the files stay.
- Works in **Chrome and Edge** (Firefox and Safari cannot open folders). After restarting the
  browser it may ask again: press *Allow and sync* in Settings.
- Works in the **Android app** too: *Choose folder* opens Android's folder picker; pick (or
  create) a folder and press *Use this folder* → *Allow*. The app can only use that one
  folder, and it keeps the access after a restart. Point Syncthing (or the Nextcloud app)
  at the same folder.
- Works in the **desktop app** too (Windows: like Edge; macOS: the system's folder dialog;
  Linux: needs the program *zenity* or *kdialog*, which most desktops have).
- Settings (sounds, voice, theme) stay per device and are not synced.

## Calendar file (Google Calendar, Nextcloud, Etar)

The app can make a calendar file, `training-planer.ics`, that calendar programs can show
next to your other appointments. It contains the same as the Calendar page, for the
**last 4 weeks** and the **next 8 weeks**:

- sessions on fixed days, at their time (or all day): `Tabata`, `✓ Tabata` (done),
  `✕ Tabata (missed)`
- other finished sessions, at the time you did them
- flexible sessions: one all-day entry at the start of each week, e.g.
  `Flexible (Winter plan): HIIT 1/2`

Calendar programs can only **show** it: moving an entry there does not change your plan.

How to get it:

- **With a sync folder**: the app keeps `training-planer.ics` in that folder up to date
  (every time it syncs, only when something changed).
- **Without**: Settings → **Save calendar file** downloads it (every browser). Import it into
  your calendar program; save it again after you change your plan.

Showing it in your calendars (when the sync folder is synced with **Nextcloud**):

1. In Nextcloud *Files*, share `training-planer.ics` with a **share link** and copy the link
   (add `/download` at the end of the link).
2. **Nextcloud Calendar**: *+ New calendar → New subscription from link*, paste the link.
3. **Etar (Android)**: with **DAVx⁵** (F-Droid) your Nextcloud calendars, including this
   subscription, appear in Etar. Or subscribe to the link directly with **ICSx⁵** (F-Droid).
4. **Google Calendar** (in a web browser): *Other calendars → + → From URL*, paste the link.
   Google only checks it about every 12–24 hours.

Anyone who has the share link can see your training times, so do not post it anywhere.

## Session code

Sessions can be written as short text, one item per line:

```
10 Get ready                  # timed interval: seconds (or m:ss / h:mm:ss, e.g. 1:30) + name
8x {                          # repeat 8 times
  20 [Push-ups, Squats]       # list of names: the next name in every round
  10 Rest !last               # !last: left out in the last round (no rest at the end)
}
b 10 push-ups                 # button interval: counts up until you press the button
breath 1.5 1.5 30 Breathe     # breathing: seconds in, seconds out, number of breaths
session Warm-up               # another session (stays linked, see "Sessions")
```

Options like `!last` go at the end of a line (for a loop: after its `}`).
Everything after `#` is a comment. A name may be left out (a default name is used).
Names with special characters (`, [ ] # !`) can be put in "double quotes", e.g.
`b ["Rest, then squats", Squats]`.

Loops can have a name, which the timer shows instead of "Round":

```
10x Warm-up {                 # shown as "Warm-up 3 / 10"
  30 Jumping jacks
}
```

Loops can be inside loops. For example 3 Tabata sets with a 2 minute rest in between:

```
3x Set {
  8x {
    20 Work
    10 Rest !last
  }
  120 Long rest !last
}
```

The timer then shows both loops, outer first: "Set 2 / 3 › Round 5 / 8".
Without names: "Round 2 / 3 › 5 / 8".

## Android app (Capacitor)

The Android app is the same app from `www/`, wrapped in a small Android app by
[Capacitor](https://capacitorjs.com) (free and open source, MIT). The files are built into the
app, so it works offline without a server. It uses no Google services, so it can go to F-Droid.

One-time setup: install **Android Studio** and **Node.js**, then in the project folder:

```powershell
npm install
```

After every change in `www/`, copy the files into the Android project and open it:

```powershell
npm run sync
```

```powershell
npm run open
```

In Android Studio press the green **▶ Run** button: the app starts on an emulator
(*Device Manager → Create device* once) or on your phone (*Settings → About phone →* tap
*Build number* 7 times, then *Developer options → USB debugging* on, and connect it by USB).

The Android app keeps the screen on during a session, vibrates at each new interval, and the
phone's back button works like in the browser (closes editors and the running screen, goes back
a page). It reads interval names aloud with the phone's own voices and can use a sync
folder (see "Sync folder"). It has no internet permission: it cannot go online at all.

**Timer with the screen off:** while a session is open, the app shows a notification with
the session, the current interval and its time (tap it to go back to the app). When the
screen is off or another app is open, the beeps, the vibration and the spoken names still
come on time. At the first session Android asks whether the app may show notifications; if
you say no, the timer still works, but the notification stays hidden.
A button interval (e.g. "10 push-ups") waits until you are back in the app and press Done.

## Desktop app (Tauri)

The desktop app (Windows, macOS and Linux) is the same app from `www/` in its own
window, made with [Tauri 2](https://tauri.app) (free and open source, MIT / Apache-2.0). It
uses the browser engine that is already on the computer (on Windows: WebView2 from Edge), so
it stays small. The files are built into the program; it loads nothing from the internet (its
security rule, the "CSP" in `src-tauri/tauri.conf.json`, does not even allow it).

One-time setup: install **Rust** (https://rustup.rs, on Windows with the "Desktop development
with C++" build tools of Visual Studio) and **Node.js**, then in the project folder:

```powershell
npm install
```

Start the desktop app while working on it (the first start compiles for a few minutes):

```powershell
npm run desktop
```

Make the finished program and its installers (in `src-tauri/target/release/bundle/`):

```powershell
npm run desktop:build
```

On **Windows** the browser engine (WebView2) already brings the sync folder, reading names
aloud (with the Windows voices) and keeping the screen awake, like Chrome and Edge. On macOS
and Linux the engines cannot do this, so the app has small Rust commands of its own
(`src-tauri/src/folder.rs`, `speech.rs`, `awake.rs`). They use programs that come with the
system, so the app needs no extra libraries:

| Feature         | macOS                         | Linux                                             |
|-----------------|-------------------------------|---------------------------------------------------|
| Sync folder     | the system's folder dialog    | `zenity` or `kdialog` (folder dialog)             |
| Reading aloud   | `say` (the Mac's voices)      | `spd-say` (speech-dispatcher) or `espeak-ng`      |
| Screen stays on | `caffeinate`                  | `gnome-session-inhibit` or `systemd-inhibit`      |

The Rust parts have tests: in `src-tauri`, run `cargo test`.

## Releases (the apps built by GitHub)

GitHub builds the desktop app for all three systems (you cannot build the Mac version on
Windows) and the Android app. The workflow `.github/workflows/release.yml` ("Release") runs on
a Windows, a Mac and two Linux computers at GitHub **only when you publish a release**. It runs
the Rust tests, asks the system for its voices (so the voice list is checked with the real
`say` / espeak), builds the apps and adds the files to the release, where everyone can download
them.

### One-time setup: the Android signing key

Android only installs updates that are signed with the same key as the installed app, so the
app needs its own key. Make it **once** (PowerShell; it asks for a password, choose a long one,
and for your name etc., which may stay empty):

```powershell
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore "$HOME\Documents\training-planer-release.jks" -storetype PKCS12 -alias training-planer -keyalg RSA -keysize 4096 -validity 10000
```

**Keep the file `training-planer-release.jks` and its password safe, with a backup** (e.g. a
USB stick and a password manager). If they are lost, nobody can get updates of the APK any
more. Never put the file into the project folder or into git.

Then give it to GitHub as two encrypted "secrets" (only the workflow can use them):

1. Copy the key file as text to the clipboard:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\Documents\training-planer-release.jks")) | Set-Clipboard
   ```
2. On github.com: your repository → **Settings** → **Secrets and variables** → **Actions** →
   *New repository secret*: name `ANDROID_KEYSTORE_BASE64`, paste the text, *Add secret*.
3. Another secret: name `ANDROID_KEYSTORE_PASSWORD`, the password you chose.

### Making a release

1. Choose the new version number and write it in **two** places, then commit and push:
   - `package.json`: `"version": "0.2.0"` (the desktop app takes its version from there)
   - `android/app/build.gradle`: `versionName "0.2.0"`, and raise `versionCode` by 1
     (1 → 2 → 3 …; Android uses it to know which version is newer)
   - `fastlane/metadata/android/en-US/changelogs/<versionCode>.txt` (e.g. `3.txt`): what is
     new, in a few short sentences (F-Droid shows it; at most 500 characters)
2. On github.com: **Releases** → *Draft a new release* → *Choose a tag* → type `v0.2.0` (a "v"
   plus the same number) → *Create new tag*. Write a title and what is new, then *Publish
   release*.
3. After about 15 minutes the files appear on the release page under **Assets**. If the
   version numbers or the tag do not match, or the Android key is missing, the workflow stops
   with a message saying so.

GitHub's Macs are sometimes all busy: then the Mac job waits and may be cancelled ("not
acquired by Runner"). Open the run (**Actions** tab) and press *Re-run jobs* → *Re-run failed
jobs* later.

For a test build without a release: **Actions** tab → *Release* → *Run workflow*. The
files are then only on the run's page under **Artifacts** (a .zip, kept for 14 days).

Installing (from the release's **Assets**):

- **Android** (`training-planer-….apk`): open it on the phone and allow installing from this
  source (the browser or file manager) when asked. The app from F-Droid has the same
  signature, so you can switch between the two without uninstalling. A test ("debug") version you installed from your own PC
  must also be uninstalled first.

- **Windows** (`Training Planer_…_x64-setup.exe`): start it. The app is not signed with a paid
  certificate, so Windows warns "Windows protected your PC" the first time: click *More info*
  → *Run anyway*. Some virus scanners also warn about new, unsigned programs.
- **macOS** (`….dmg`, for all Macs: Apple Silicon and Intel): open the .dmg and
  drag *Training Planer* into *Applications*. The app is not signed with a paid Apple
  developer account, so macOS blocks it the first time ("damaged" or "cannot be opened"). Open
  the *Terminal* app once and run `xattr -cr "/Applications/Training Planer.app"`, then start
  it normally (or: right-click the app → *Open* → *Open*).
- **Linux**: the `.AppImage` runs on most systems (right-click →
  Properties → allow running as a program, or `chmod +x` it); the `.deb` installs on Debian
  and Ubuntu (`sudo apt install ./training-planer_*.deb`). The AppImage is big (about 80 MB)
  because it carries its own browser engine; the .deb uses the system's and is small.

What to try there: *Settings → Choose folder* (the system's folder dialog opens, files appear
in the folder), *Read interval names aloud → Test the voice* (you hear a voice), and start a
session and leave the computer alone (the screen should not dim).

## F-Droid

F-Droid builds the Android app itself, from the source code of each release tag. The build
is **reproducible**: GitHub (the release workflow) and F-Droid build exactly the same file,
byte for byte. F-Droid compares its build with the APK on the GitHub release and, if they
match, publishes **our** signed APK. So the app from GitHub and the app from F-Droid carry
the same signature and can update each other. If they do not match, F-Droid skips that
version.

How both sides build the same app:

- `scripts/prepare-android.sh` prepares `android/` without Node (F-Droid has no Node 24, which
  Capacitor's tool needs): it copies `www/` into the app and takes Capacitor's Android
  library from `android/capacitor-src`, a **git submodule** with Capacitor's source code at
  version 9.1.1 (the same code as the npm package). GitHub and F-Droid both run it.
- Both build on Debian Trixie with Debian's Java 21. Gradle must not download another Java by
  itself (`android/gradle.properties`); a Java 25 it once downloaded made the builds differ.
- `android/app/build.gradle` turns off what comes out different on every build (the
  "baseline profile") and leaves git information out of the APK.
- The APK is signed with `apksigner` from build-tools 34 and not changed in any other way
  (newer apksigner versions do not work with F-Droid's check).

Tested: two builds in different folders with 1 and 8 CPU cores gave the same file, and
F-Droid's tool `apksigcopier compare` accepted a signed build against the other build.

The recipe for F-Droid's repository [fdroiddata](https://gitlab.com/fdroid/fdroiddata) on
GitLab is copied in `fdroid/metadata/io.github.mabpet.trainingplaner.yml`. It names the
GitHub APK (`Binaries`) and the fingerprint of our signing certificate
(`AllowedAPKSigningKeys`). F-Droid wants the full commit hash of the release tag in
`commit:` (`git rev-parse v0.2.0^{commit}`).

The store page (name, texts, icon, screenshots, "What's new") comes from
`fastlane/metadata/android/en-US/` in this repository; F-Droid reads it from the release
tag. Screenshots: `images/phoneScreenshots/1.png`, `2.png`, … (taken on the emulator).

Updates: F-Droid checks the tags about once a day. A new tag `v0.2.0` with matching
`versionName` / `versionCode` in `android/app/build.gradle` is built automatically
(`UpdateCheckMode: Tags`, `AutoUpdateMode: Version`), usually within a few days.

Updating Capacitor later: change the versions in `package.json` and move the submodule to the
same version (`git -C android/capacitor-src fetch --tags` and
`git -C android/capacitor-src checkout 9.2.0`, then commit).

After cloning this repository, get the submodule with `git submodule update --init` (or
clone with `git clone --recursive`). It is only needed for release builds; `npm run sync` and
Android Studio use the npm package in `node_modules/`.

## Project folders

| Folder        | What is inside                                       |
|---------------|------------------------------------------------------|
| `www/`        | The whole app (HTML, CSS, JavaScript)                |
| `www/js/`     | `app.js` starts the app, `presets.js` holds the example sessions, `session-code.js` turns sessions into text code, `steps.js` turns a session into a flat list of steps, `timer.js` is the timer engine, `sound.js` makes the beeps, `run-screen.js` is the running screen, `editor.js` is the session editor, `db.js` saves data in IndexedDB, `dialog.js` shows "Are you sure?" questions, `list-drag.js` lets you drag session cards, `home.js` is the home page, `plan.js` calculates what is due in a training plan, `plan-page.js` is the plan list and plan editor, `dates.js` has date helpers, `calendar.js` is the calendar, `names.js` keeps session names unique, `settings.js` saves the settings and runs the Settings page, `speech.js` reads text aloud, `back-button.js` makes the back button close editors, the running screen and dialogs, `icons.js` draws the small line icons (Edit, Duplicate, Delete), `sync.js` is the sync folder, `ics.js` makes the calendar file, `native.js` calls the Android app's own Java plugins and the desktop app's Rust commands |
| `www/css/`    | Styles, light and dark theme                         |
| `www/icons/`  | App icon (a stopwatch and a whistle): `icon.svg` is the original, the PNGs (192 and 512 pixels, and a "maskable" one for Android) are made from it |
| `www/sw.js`, `www/manifest.webmanifest` | Offline support (service worker) and app name / icons for installing |

`.github/workflows/pages.yml` publishes the web app on GitHub Pages.
`fastlane/` holds the texts and pictures for the F-Droid page, `fdroid/` a copy of the F-Droid
recipe, `scripts/prepare-android.sh` prepares release builds, `android/capacitor-src/` is
Capacitor's source code (git submodule; see "F-Droid").

`android/` is the Android project (made by Capacitor, only packaging); `package.json` and
`capacitor.config.json` belong to it. `src-tauri/` is the desktop app (Tauri, only packaging:
`tauri.conf.json` = window and settings, `src/lib.rs` = the small Rust program, `src/folder.rs`,
`src/speech.rs` and `src/awake.rs` = sync folder, reading aloud and screen on for macOS and
Linux, `icons/` = made
from `www/icons/icon.svg` with `npx tauri icon`).

## License

Training Planer is free software: you can redistribute it and/or modify it under the terms
of the **GNU General Public License version 3** (GPL-3.0), or (at your option) any later
version. It comes **without any warranty**. The full text is in [LICENSE](LICENSE).

In short: everyone may use, study, share and change the app. Whoever shares a changed
version must also share its source code under the same license.
