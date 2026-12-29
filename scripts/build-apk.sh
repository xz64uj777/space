#!/bin/sh
set -eu
cd /workspace

echo "Building standalone Helios bundle..."
npx vite build --config scripts/vite.standalone.config.ts

WWW=android/app/src/main/assets/www
rm -rf "$WWW"
mkdir -p "$WWW/assets"
cp dist-helios/assets/* "$WWW/assets/"
# Serve as /assets/www/index.html inside the WebView asset loader.
sed 's|../assets/|./assets/|g' dist-helios/scripts/helios-standalone.html > "$WWW/index.html"
# Keep a copy of the standalone HTML for the browser download too.
mkdir -p public/downloads artifacts
cp "$WWW/index.html" dist-helios/downloads/HeliosHeavy.html 2>/dev/null || true

echo "Packaging Android APK..."
export ANDROID_HOME=/tmp/android-sdk
export ANDROID_SDK_ROOT=/tmp/android-sdk
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
GRADLE=/tmp/gradle-8.7/bin/gradle
if [ ! -x "$GRADLE" ]; then
  echo "Gradle 8.7 not found at $GRADLE" >&2
  exit 1
fi
"$GRADLE" -p android assembleRelease --no-daemon --console=plain

APK=android/app/build/outputs/apk/release/app-release.apk
cp "$APK" public/downloads/HeliosHeavy.apk
cp "$APK" artifacts/HeliosHeavy.apk
ls -lh public/downloads/HeliosHeavy.apk artifacts/HeliosHeavy.apk
