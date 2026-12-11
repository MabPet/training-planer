#!/bin/sh
# Prepares android/ for a release build, without Node or npm.
# Used by the release workflow on GitHub and by F-Droid, so both build exactly the same app
# (F-Droid compares its build with the APK on GitHub: "reproducible builds").
# It does what "npx cap sync android" does for this app:
#   - copies www/ into the app (android/app/src/main/assets/public)
#   - writes capacitor.config.json and capacitor.plugins.json (no Capacitor plugins from npm)
#   - takes Capacitor's Android library from the git submodule android/capacitor-src
#     (the same code as the npm package @capacitor/android)
# For everyday testing on your own computer, "npm run sync" is still the way.
set -eu
cd "$(dirname "$0")/.."

if [ ! -f android/capacitor-src/android/capacitor/build.gradle ]; then
  echo "android/capacitor-src is empty: run  git submodule update --init" >&2
  exit 1
fi

assets=android/app/src/main/assets
rm -rf "$assets/public"
mkdir -p "$assets"
cp -R www "$assets/public"
cp capacitor.config.json "$assets/capacitor.config.json"
printf '[]\n' > "$assets/capacitor.plugins.json"

cat > android/capacitor.settings.gradle <<'EOF'
// Written by scripts/prepare-android.sh (release builds). "npx cap sync" writes it back.
include ':capacitor-android'
project(':capacitor-android').projectDir = new File('capacitor-src/android/capacitor')
EOF

echo "android/ is ready for: cd android && ./gradlew assembleRelease"
