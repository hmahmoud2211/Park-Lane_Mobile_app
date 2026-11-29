# App Store screenshots: report (29 Nov 2026)

Parklane Smart Living · `com.emsiot.parklane` · version 1.0.0 · submitted build 13

## Result

| Category in App Store Connect | Folder | Count | Size (px) | Status |
|---|---|---|---|---|
| iPhone with Dynamic Island (medium display) | `iphone-dynamic-island-medium/` | 10 | 1206 × 2622 | Valid, ready to upload |
| iPad 13-inch display | `ipad-13-inch/` | 10 | 2064 × 2752 | Valid, ready to upload (see layout note) |
| iPhone Duo | `iphone-duo/` | 0 | — | **Blocked**: no simulator yet (see `iphone-duo/README.md`). Not required before April 2027 |

Folders: `docs/store-release/app-store-screenshots/` in the repository. The repository's rules do not allow new
top-level folders, so this folder is under `docs/store-release/` and not at the root.

The earlier captures in `docs/store-release/graphics/ios/` (iPhone 6.9", iPhone 6.3", one iPad picture) were not
changed. The 6.9" set (1320 × 2868, "large display") is still valid if you want to upload it too.

## Devices

| Category | Simulator | iOS | Appearance | Status bar |
|---|---|---|---|---|
| iPhone medium display | iPhone 17 (6.3", same size as iPhone 17 Pro) | 26.5 | Dark (the app's design) | 9:41, Wi-Fi 3 bars, cellular 4 bars, 100 % charged |
| iPad 13-inch | iPad Pro 13-inch (M5) | 26.5 | Dark | same |
| iPhone Duo | not available (Xcode 27.2, iOS 27.2 runtime installed, device type not supported by it) | — | — | — |

## Screens (same order on both devices)

| # | File | Screen |
|---|---|---|
| 01 | `01-home-dashboard.png` | Home: greeting and service tiles |
| 02 | `02-smart-home-controls.png` | Smart Home: rooms, lighting, AC, curtains, TV |
| 03 | `03-air-conditioning.png` | Bedroom AC: mode, temperature, fan |
| 04 | `04-lighting-and-devices.png` | Ceiling light: on, brightness, warm/cool |
| 05 | `05-visitor-passes.png` | Visitor Access: new pass form and a QR pass |
| 06 | `06-maintenance-requests.png` | Maintenance: categories and a request with its status |
| 07 | `07-amenities-booking.png` | Amenities: pool, gym, hall |
| 08 | `08-community.png` | Community: news, an event, alerts, a poll |
| 09 | `09-smart-assistant.png` | Parklane Assistant: the consent screen before first use |
| 10 | `10-my-unit.png` | My Unit: apartment, overview, financial status |

Not captured: **Energy monitoring** (no such screen in the store build; BMS is left out of it), Notifications and
Deliveries (the demo inbox has test wording), Household (its screen needs an invite code to open directly).

## Validation

`automation/validate-screenshots.py` checked every file. All 20 pass:

- PNG signature and format; decodes without warnings
- exact accepted size for the category; portrait
- no alpha channel (App Store Connect refuses transparency); RGB, 8 bits per sample
- no duplicates (hash of the pixels); 1 to 10 files per category

Every picture was also looked at: no keyboard, no spinner, no error message, no developer menu, nothing cut off.
Results per file: `SCREENSHOT_MANIFEST.json`.

## How they were made

Real screens of the app, captured with `xcrun simctl io screenshot` at the device's native size. Nothing resized,
cropped, edited or generated.

- **App**: a local Release simulator build of the current source in store mode (no Health, clinic, parking, BMS
  or demo tools), made on 27 Nov. Not an EAS build; nothing was uploaded or submitted.
- **Data**: a backend on this Mac over a **copy** of the development database (the demo compound: every name and
  number is made up), with the test suite's fake smart home attached. No real device was switched, and the
  production server was not used or changed (except that the assistant screen checks that the real assistant
  service is up; no question was sent). In the copy only, the demo owner was named "Omar Hassan", the apartment
  "A-101", and the demo event, poll and welcome text were given realistic wording and future dates.
- **Navigation**: one sign-in with an XCUITest (`automation/ShotUI/`), because this Xcode has no Simulator app
  window; then each screen opens directly through the app's screenshot aid (`-visualPath visual/<Screen>`).

### How this build differs from build 13

Same app code, two build settings differ: it talks to the backend on this Mac instead of
`api-iot-2.ems-iot.com`, and the screenshot aid is switched on. Screens and features are the ones in build 13.
The devices shown are simulated. Tell the reviewer so (the App Review notes already say the demo apartment's
devices are simulated).

## Issues found

1. **iPad 13-inch layout**: the screens use the tablet layout with the side menu, but on this large screen the
   content fills roughly the top third to half, and the rest is empty background. Apple accepts it, but it looks
   sparse. Improving it means changing the app's tablet layout, which needs a new build, so it was not done here.
2. **Assistant screen** shows the consent step (honest, but plain). A screenshot of a real answer needs agreeing
   and sending a question to the live assistant service; ask if you want that.
3. **iPhone Duo**: blocked, as above.

## Uploading to App Store Connect

1. App Store Connect → your app → iOS App **1.0** (version page) → **Previews and Screenshots**.
2. **iPhone** tab → the "iPhone with Dynamic Island (medium display)" box (shown as 6.3") → drag in the 10
   files from `iphone-dynamic-island-medium/` in order 01 to 10.
3. **iPad** tab → "iPad 13-inch display" box → drag in the 10 files from `ipad-13-inch/`.
4. Optional: the 6.9" box ("large display") with `docs/store-release/graphics/ios/iphone-6.9/`.
5. Leave iPhone Duo empty. Click **Save** at the top right.

## Doing it again

```bash
# 1. Copy the dev database (never use production data)
mkdir -p /tmp/shot-data && sqlite3 backend/data/ems.db ".backup /tmp/shot-data/ems.db"
# 2. Development backend with a fake smart home, in its own terminal
cd backend && SHOT_DATA_DIR=/tmp/shot-data node ../docs/store-release/app-store-screenshots/automation/shot-backend.ts
# 3. Capture (demo account of the copy; the password comes from the environment, never from a file)
SHOT_EMAIL=... SHOT_PASSWORD=... bash docs/store-release/app-store-screenshots/automation/capture-screenshots.sh \
  iphone-dynamic-island-medium <iPhone 17 UDID>
SHOT_EMAIL=... SHOT_PASSWORD=... SHOT_WAIT=11 bash docs/store-release/app-store-screenshots/automation/capture-screenshots.sh \
  ipad-13-inch <iPad Pro 13-inch UDID>
# 4. Check
python3 docs/store-release/app-store-screenshots/automation/validate-screenshots.py
```

The capture script needs a Release simulator build with `EXPO_PUBLIC_VISUAL_ROUTES=1` and the backend URL
`http://localhost:8787` (the command is at the top of the script). Old files are moved to `_previous/`, never
overwritten. The data edits named above (names, dates, the visitor pass, the light switched on) were made by hand
on the copy and are not in the script.
