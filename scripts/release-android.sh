#!/usr/bin/env bash
# Builds the Android apps into dist/: Metakai Train (members: a Play Store bundle and an APK) and
# Metakai Coach (gym staff: an APK of the dashboard in a native shell), both signed with the same key.
# Needs the Android SDK and the upload key in ~/.metakai-signing (metakai-release.jks, credentials.txt).
# Usage: scripts/release-android.sh [train|coach]   (no argument builds both)
set -euo pipefail

ONLY="${1:-both}"
case "$ONLY" in both | train | coach) ;; *) echo "Usage: $0 [train|coach]" >&2; exit 2 ;; esac

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SIGNING="${METAKAI_SIGNING_DIR:-$HOME/.metakai-signing}"

# shellcheck disable=SC1091
. "$SIGNING/credentials.txt"
export METAKAI_KEYSTORE="$SIGNING/metakai-release.jks"
export METAKAI_KEYSTORE_PASSWORD="$ANDROID_KEYSTORE_PASSWORD"
export METAKAI_KEY_ALIAS="$ANDROID_KEY_ALIAS"
export METAKAI_KEY_PASSWORD="$ANDROID_KEY_PASSWORD"
if [ -z "${ANDROID_HOME:-}" ]; then
  if [ -n "${LOCALAPPDATA:-}" ]; then export ANDROID_HOME="$LOCALAPPDATA/Android/Sdk"; else export ANDROID_HOME="$HOME/Library/Android/sdk"; fi
fi

mkdir -p "$ROOT/dist"

if [ "$ONLY" != coach ]; then
cd "$ROOT/app"
# .env.local holds local test settings that must never reach a release.
if [ -e .env.local ]; then
  echo "app/.env.local exists and would be bundled into the release. Move it out first." >&2
  exit 1
fi

VERSION="$(node -p "require('./app.json').expo.version")"
npx expo prebuild --platform android --clean --no-install
(cd android && ./gradlew bundleRelease assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a)

cp android/app/build/outputs/bundle/release/app-release.aab "$ROOT/dist/metakai-train-$VERSION.aab"
cp android/app/build/outputs/apk/release/app-release.apk "$ROOT/dist/metakai-train-$VERSION.apk"
echo "Built dist/metakai-train-$VERSION.aab and dist/metakai-train-$VERSION.apk"
fi

if [ "$ONLY" != train ]; then
# Metakai Coach: the dashboard's web build inside its Capacitor shell (coach/android).
cd "$ROOT/coach"
# Capacitor 9 compiles with Java 21. Use one from ~/.jdks (where Android Studio keeps JDKs) if present.
J21="$(ls -d "$HOME"/.jdks/jdk-21* 2>/dev/null | head -1 || true)"
if [ -n "$J21" ]; then export JAVA_HOME="$J21"; fi
COACH_VERSION="$(node -p "require('./package.json').version")"
npm run build
npx cap sync android
(cd android && ./gradlew assembleRelease)
cp android/app/build/outputs/apk/release/app-release.apk "$ROOT/dist/metakai-coach-$COACH_VERSION.apk"
echo "Built dist/metakai-coach-$COACH_VERSION.apk"
fi
