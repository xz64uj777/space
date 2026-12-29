# Helios Heavy

A 2D heavy-lift flight game. Launch from the pad, fly a career of orbit, deploy, dock, lunar, and spacewalk missions, or build your own stack and fly it by hand.

The simulator is a browser app. The Android project is a WebView shell around that same build.

## Play in a browser

```sh
npm install
npm run dev
```

Open the local dev server. Autopilot is the G key. Pitch is A and D. Throttle is W and S.

## GitHub Pages

The `main` branch deploys the standalone browser game to GitHub Pages using GitHub Actions. The static build does not include server-side features such as authentication or database-backed services.

## Android

The signing key is not in this repo. Copy `android/keystore.properties.example` to `android/keystore.properties` and point it at your own `android/app/helios.jks`.

From `android/`, run `gradle assembleRelease`. The script `scripts/build-apk.sh` rebuilds the bundled page and then the APK. Install over an older build only if you sign with the same key.
