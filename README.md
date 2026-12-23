# beatlab

An electronic music studio for iPad. It runs in the browser, works offline, and has no accounts, ads or uploads.

| Screen | What it does |
| --- | --- |
| Live | Launch drum, bass, chord and lead clips in time, mix them, and play effects |
| Make | Build patterns on a grid: 12 drum lanes, notes that stay in key, 1 to 4 bars, rolls, undo |
| Play | Finger drums and keys, with repeat, arpeggio and loop recording into the pattern |
| Decks | Two turntables with scratching, cues, loops, EQ and beat matching |
| Sounds | Record eight sounds of your own, then trim, pitch or reverse them |
| Songs | Every recording with its title, plus the beat behind it. Play, rename, share, delete |

The red Record button captures everything that is played, on any screen, for up to 6 minutes. Songs are WAV files.

## Run it

```
npm start        # then open http://localhost:8080
npm test         # music theory, file format and sound checks
npm run e2e      # drives the app in Chromium and measures the audio (needs Playwright)
npm run e2e -- turntables   # one scene
BASE_URL=https://captaincoder.github.io/beatlab/ npm run e2e   # the live site
```

There is no build step and there are no dependencies. Any static host works, but it must use HTTPS: browsers only allow the audio engine and the microphone on secure pages.

## Put it on an iPad

Open https://captaincoder.github.io/beatlab/ in Safari, tap Share, then Add to Home Screen. This matters for more than looks: Safari can delete a website's saved data after seven days without a visit, and Home Screen apps are treated separately. Share favourite songs to Files as a backup.

## How it fits together

- `js/engine.js` is the clock, clip launching, effects, decks and recording. It schedules notes 120 ms ahead, so screen work never disturbs the beat.
- `js/worklets.js` runs on the audio thread: hold effects, recorder and turntables.
- `js/rack.js` is the instruments and mixer. The same code plays live and renders loops for the decks.
- `js/drums.js` and `js/voices.js` make every sound from maths, so there are no samples to license.
- `js/project.js` is the beat format and the starter beats.
- `js/store.js` keeps songs, beats and sounds in IndexedDB on the device.
- `js/views/` has one file for each screen.

When you add a file, list it in `sw.js` too, or it will not work offline.

The Lexend font is under the SIL Open Font License (`fonts/LICENSE-lexend.txt`).
