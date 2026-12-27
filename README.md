# X-Ray

X-ray camera and mirror for anatomy training. Point the back camera at a person and see the bones, organs, vessels, nerves, muscles and brain inside, following them as they move. Switch to the front camera and it becomes an X-ray mirror.

**Training aid only.** It shows a 3D model of a typical adult man or woman (you choose) fitted to the person in the picture. It is not a real X-ray, cannot show injuries or illness, and must not be used for diagnosis, treatment, or placing needles or tubes.

- Everything runs on the phone. No picture leaves it. Works offline after the first load.
- Android APK: **[download the latest](https://github.com/m9r1u5/Xray-/releases/latest/download/X-Ray.apk)**
- Web app for Android and iPhone: **https://m9r1u5.github.io/Xray-/** (after switching on GitHub Pages: Settings, Pages, Deploy from a branch, `main`, `/ (root)`, Save)

## What it can follow

| In the picture | What happens |
|---|---|
| Head and shoulders, or a whole body | Automatic, one person at a time |
| A hand on its own | Automatic, every finger bone, up to two hands |
| A knee, elbow, foot or belly on its own | Tap **Close-up**, pick the part and line it up by hand |

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css` | Screens and look |
| `app.js` | Camera, tracking, labels, close-up, install and update |
| `rig.js` | Fits the anatomy to the tracked points |
| `render.js` | Draws the X-ray (WebGL 2) |
| `male.bin`, `male.json`, `female.bin`, `female.json` | The two bodies, about 1,830 named parts each |
| `models/`, `vendor/` | Google MediaPipe body, face and hand tracking |
| `sw.js` | Keeps the web app on the phone |
| `signing/debug.keystore` | Test signing key, so updates install over the old version. It is public: make a private key before publishing on Google Play |
| `tools/` | The scripts that made the anatomy files (for reference) |

## Publishing an update

1. Change the version in `version.json`, `app.js` (`VERSION`) and `sw.js` (`V`). All three must match.
2. Push to `main`. GitHub builds the APK and publishes it under Releases.
3. On the phone, tap **Update** (start screen or top of the camera screen).

Credits and licences are in [CREDITS.md](CREDITS.md).
