#!/usr/bin/env bash
# Captures the App Store screenshots of one device category from the real app on an iOS simulator.
#
#   SHOT_EMAIL=... SHOT_PASSWORD=... \
#     bash docs/store-release/app-store-screenshots/automation/capture-screenshots.sh <category> <simulator UDID>
#
#   <category>  iphone-dynamic-island-medium | ipad-13-inch | iphone-duo (folder name next to automation/)
#
# Needs, before it runs:
#  1. A Release simulator build of the store app with the screenshot aid on (no EAS build, nothing uploaded):
#       cd frontend && EXPO_PUBLIC_STORE_MODE=1 EXPO_PUBLIC_DEMO_TOOLS=0 EXPO_PUBLIC_VISUAL_ROUTES=1 \
#         EXPO_PUBLIC_DEVICE_BACKEND_URL=http://localhost:8787 \
#         EXPO_PUBLIC_ASSISTANT_URL=https://attal-voice-2.ems-iot.com \
#         npx expo run:ios --configuration Release
#     The app is then in DerivedData; set PARKLANE_APP to use another .app.
#  2. The development screenshot backend on 127.0.0.1:8787 (shot-backend.ts) over a COPY of the dev database.
#     It has a fake smart home: no real device is ever switched.
#  3. SHOT_EMAIL / SHOT_PASSWORD of a demo account on that copy (seed-dev's demo owner). They are passed to the
#     UI test through the environment only; never write them into this file or the report.
#
# What it does: boots the simulator, installs the app, sets dark mode and a clean status bar (9:41, full bars,
# full battery), signs in once with the XCUITest in ShotUI/ (no Simulator window needed), then opens each screen
# with the app's `-visualPath visual/<Route>` launch argument and saves `xcrun simctl io screenshot` at the
# device's native size, alpha removed. An existing file is moved to _previous/<timestamp>/ first, never overwritten.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
CATEGORY="${1:?category (folder name) required}"
UDID="${2:?simulator UDID required}"
APP="${PARKLANE_APP:-$(ls -d "$HOME"/Library/Developer/Xcode/DerivedData/Parklane-*/Build/Products/Release-iphonesimulator/Parklane.app 2>/dev/null | head -1)}"
WAIT="${SHOT_WAIT:-9}"
BUNDLE=com.emsiot.parklane
: "${SHOT_EMAIL:?set SHOT_EMAIL}" "${SHOT_PASSWORD:?set SHOT_PASSWORD}"
[ -d "$APP" ] || { echo "No Parklane.app Release simulator build found (set PARKLANE_APP)." >&2; exit 1; }
curl -fsS -m 5 http://127.0.0.1:8787/api/health >/dev/null 2>&1 || curl -sS -m 5 -o /dev/null http://127.0.0.1:8787/ ||
  { echo "Start the screenshot backend (shot-backend.ts) first." >&2; exit 1; }

# file name | visual route (with params)
SHOTS=(
  "01-home-dashboard|Home"
  "02-smart-home-controls|SmartHome"
  "03-air-conditioning|DeviceDetail?deviceId=dev-ac"
  "04-lighting-and-devices|DeviceDetail?deviceId=dev-light"
  "05-visitor-passes|VisitorAccess"
  "06-maintenance-requests|Maintenance"
  "07-amenities-booking|AmenitiesBooking"
  "08-community|Community"
  "09-smart-assistant|Assistant"
  "10-my-unit|MyUnit"
)

OUT="$ROOT/$CATEGORY"
mkdir -p "$OUT"
STAMP="$(date +%Y%m%d-%H%M%S)"

echo "== $CATEGORY on $UDID"
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl install "$UDID" "$APP"
xcrun simctl ui "$UDID" appearance dark
xcrun simctl status_bar "$UDID" override --time 9:41 --dataNetwork wifi --wifiMode active --wifiBars 3 \
  --cellularMode active --cellularBars 4 --operatorName "" --batteryState charged --batteryLevel 100

echo "-- signing in (XCUITest)"
xcrun simctl terminate "$UDID" "$BUNDLE" 2>/dev/null || true
( cd "$HERE/ShotUI" &&
  TEST_RUNNER_SHOT_EMAIL="$SHOT_EMAIL" TEST_RUNNER_SHOT_PASSWORD="$SHOT_PASSWORD" \
  xcodebuild test -project ShotUI.xcodeproj -scheme ShotUITests -destination "id=$UDID" \
    -derivedDataPath "${TMPDIR:-/tmp}/parklane-shotui-dd" -only-testing:ShotUITests/SignInTests/testSignIn \
    >"${TMPDIR:-/tmp}/parklane-shotui-$UDID.log" 2>&1 ) ||
  { echo "Sign-in UI test failed; log: ${TMPDIR:-/tmp}/parklane-shotui-$UDID.log" >&2; exit 1; }

for entry in "${SHOTS[@]}"; do
  name="${entry%%|*}"
  route="${entry#*|}"
  xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE" -visualPath "visual/$route" >/dev/null
  sleep "$WAIT"
  tmp="${TMPDIR:-/tmp}/parklane-shot-$$.png"
  xcrun simctl io "$UDID" screenshot --type=png "$tmp" >/dev/null 2>&1
  if [ -f "$OUT/$name.png" ]; then
    mkdir -p "$ROOT/_previous/$STAMP/$CATEGORY"
    mv "$OUT/$name.png" "$ROOT/_previous/$STAMP/$CATEGORY/"
  fi
  # App Store Connect refuses alpha channels: write 8-bit sRGB without alpha (no resize, no crop).
  magick "$tmp" -alpha off -colorspace sRGB -depth 8 "PNG24:$OUT/$name.png"
  rm -f "$tmp"
  echo "   $name  <- visual/$route"
done
xcrun simctl status_bar "$UDID" clear
echo "== done: $OUT"
