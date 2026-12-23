# HoldUp

Puts a pause in front of distracting sites and apps. A Chrome extension and an Android app that share the same code.

**[Get HoldUp on the Chrome Web Store](https://chromewebstore.google.com/detail/holdup-focus-app-and-webs/knlfpkdmmfkidpalfepjlnpodnopoael)**

## What it does

1. You open a site on your list and get a wait screen.
2. After the wait you get in, for a fixed time or a time you pick on a slider.
3. When time is up you can take 1 more minute, once.
4. Then the site locks, for a fixed time or a time you pick on a slider.

**Downtime:** lock everything every day between two times, like 10 PM to 7 AM. It's in the Break tab.

**Themes:** Mist, Sunny, Sunset, Forest and Night. Pick one in Settings, or add your own at the top of `pause.css`.

**Settings icon next to a site (Chrome only):** YouTube can hide Shorts, hide thumbnails and stop autoplay. Instagram can hide Reels.

**Breaks:** lock all your sites, or switch HoldUp off, for 15 minutes to 1 day.

The wait screen also shows how long you've spent there today.

Each site also has a daily number of opens, which resets at midnight.

**Wait screens:** pause bars, breathing, fading questions, slow slider, press and hold, type a sentence, quick maths, catch the dots, or a random one.

## Install

1. Download this repo (Code > Download ZIP) and unzip it.
2. Open `chrome://extensions` and turn on Developer mode.
3. Click **Load unpacked** and pick the `extension` folder.

Click the HoldUp icon in the toolbar to add sites and change settings.

## Android app

`android/build.sh` builds `HoldUp.apk` with free tools (the packages are listed at the top of the file). Copy it to the phone, open it to install, then follow the setup screen.

It uses Android's accessibility permission to notice which app is open. That permission would let it read the screen, but it only looks at each window's app name and size, so it can tell a full-screen app from a floating video. It has no internet permission. It pauses apps, not websites.

**Block its island too** is an optional switch. It uses notification access to pause an app on your list when you leave it and hide its ongoing notification. Messages, calls and alarms still come through. A floating video window gets paused, but Android won't let HoldUp close it.

`android/src` is the Java part. The screens come straight from `extension/`.

## Demo

The demo runs the real extension code with a pretend browser:

    python3 -m http.server

Then open http://localhost:8000.

## Code

| File | Job |
| --- | --- |
| `extension/rules.js` | Works out if a site is open, ended, locked or waiting |
| `extension/background.js` | Watches tabs and shows the pause page |
| `extension/screens.js` | The wait screens. Copy one to make your own |
| `extension/pauseview.js` | Draws the pause page |
| `extension/intro.js` | The explainer you see the first time |
| `extension/timer.js` | The small timer at the bottom of a site |
| `extension/youtube.js`, `youtube.css` | The YouTube switches |
| `extension/instagram.js`, `instagram.css` | Hide Reels on Instagram |
| `extension/panel.js` | The panel behind the toolbar icon: sites and settings |

## Privacy

Your list, settings and daily counts stay in your browser. Nothing is sent anywhere. HoldUp checks the addresses of your open tabs only to see if one is on your list. It has no account, no ads and no tracking.

On YouTube and Instagram it can hide Shorts, thumbnails, autoplay and Reels, and show your time spent. For other sites, Chrome asks you before the time spent timer can show there, and HoldUp gives that access back when you take the site off your list.

The feedback link opens a Google Form, which only gets what you type and your HoldUp version.

## Tests

    pip install playwright && playwright install chromium
    python3 tests/test_extension.py

Android timing rules (needs Java and Node): see `android/test`.

To test the whole app on a pretend phone (macOS):

    python3 android/demo/demo.py

The first run downloads Android from Google (a few GB). It then installs HoldUp and Vidtown, a pretend video app, taps through everything, and saves pictures and a video in `android/demo/results`.
