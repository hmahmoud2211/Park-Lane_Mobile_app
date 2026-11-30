# Plan: the app uses our own map (MapLibre)

Status: **draft, 30 November 2026.** Not approved, nothing built.
Needs the map server from [MAP_SERVER_PLAN.md](MAP_SERVER_PLAN.md). Changes decisions D9 and D10 of
[FAMILY_CIRCLE_PLAN.md](FAMILY_CIRCLE_PLAN.md).

## 1. The idea in one paragraph

Today `CircleMap` uses `react-native-maps`, so the map is Google's on Android and Apple's on iPhone. With this plan
the app draws the map **itself**, with **MapLibre** (free, open source), from the tiles on `maps.ems-iot.com`. The
map gets **our colours** from the app's theme, looks the same on both phones, and carries no Google look. The pins
become Life360-style round badges. The rest of Family Circle (sharing, live view, battery, the list) does not change.

## 2. What changes for people

| Who | Before | After |
|---|---|---|
| Residents | Google map (Android), Apple map (iPhone) | One Park-Lane map on both, in the app's colours, round pins with initials |
| Developers | Expo Go shows the map | Expo Go shows the Circle as a list only. The map needs a development build or a preview APK |
| Release | Google key in EAS, Play signing SHA-1 on the key | No Google key, no SHA-1 step |

## 3. Decisions to take before starting

| # | Question | Suggestion |
|---|---|---|
| A1 | Light map only, or dark too? | Light first. Dark only if the app gets a dark theme |
| A2 | Web app gets a map too? | Yes, but last (phase 3). Today the web shows a list only |
| A3 | Keep Google as a fallback while testing? | No fallback in code. Keep the Google version on `Master` until the MapLibre build passes the two-phone test |

## 4. Facts checked (30 November 2026)

- Package: `@maplibre/maplibre-react-native`. Version 11 works only with React Native's **new architecture** and
  needs React Native 0.80 or newer. This app: Expo SDK 58, React Native 0.88, new architecture on (`app.json` does
  not turn it off). It should fit, but nobody has built it here yet: phase 0 proves it.
- It has an Expo config plugin and **does not work in Expo Go**.
- The map's look comes from a **style**. `@protomaps/basemaps` (plain JavaScript, no native code) builds one for
  Protomaps tiles, and we can change its colours.
- The app reads tiles as normal `{z}/{x}/{y}` tiles through the server's TileJSON file, not the `.pmtiles` file
  directly. That works the same on Android and iPhone.
- Version numbers move fast: read the package's changelog when installing, and use `npx expo install`.

## 5. Phases

| Phase | What | Size | Needs |
|---|---|---|---|
| 0 | Proof: a blank MapLibre map in a development build, Android and iPhone | Small (half a day) | Nothing |
| 1 | The real map: our style, our pins, camera, attribution | Medium (1–2 days) | Map server steps 1–8 |
| 2 | Remove Google Maps and `react-native-maps` | Small | Phase 1 passed the two-phone test |
| 3 | Web app map (optional) | Small–medium | Server CORS for the web address |

### Phase 0. Proof that it builds

On its own branch, so nothing else is touched:

1. `cd frontend && npx expo install @maplibre/maplibre-react-native`
2. Add `"@maplibre/maplibre-react-native"` to `plugins` in `app.json`.
3. A throwaway screen change that shows a MapLibre map with MapLibre's demo style.
4. Development build for Android (`npx expo run:android` or `eas build --profile development`) and iPhone.

**Go / no-go:** both phones show a map that moves with a finger. If the build fails on React Native 0.88, stop and
report before going further. Throw the screen change away afterwards.

### Phase 1. The real map

Everything stays inside the project structure (docs/PROJECT_STRUCTURE.md):

| # | File | What |
|---|---|---|
| 1 | `frontend/src/config/env.ts` | New `mapTilesUrl: process.env.EXPO_PUBLIC_MAP_TILES_URL`, written out in full so Expo inlines it |
| 2 | `frontend/src/config/map.ts` (new) | The addresses built from it: TileJSON `…/tiles/parklane.json`, fonts `…/assets/fonts/{fontstack}/{range}.pbf`, icons `…/assets/sprites/v4/light`. Unset: the map says it is not set up |
| 3 | `frontend/.env.example`, `frontend/eas.json` | `EXPO_PUBLIC_MAP_TILES_URL=https://maps.ems-iot.com` in each build profile. Not secret, so no EAS secret needed |
| 4 | `frontend/src/theme/map.ts` (new) | The map's colours (land, water, parks, roads, buildings, labels), taken from the existing theme tokens. Colours only live in `theme/` |
| 5 | `frontend/src/features/circles/services/mapStyle.ts` (new, no React) | `buildMapStyle(config, palette)`: `@protomaps/basemaps` layers with our colours, plus the server's fonts and icons. Install with `npx expo install @protomaps/basemaps` |
| 6 | `frontend/src/features/circles/services/circleRules.ts` | `regionFor` gives lat/lng spans (what `react-native-maps` wants). Add `boundsFor` (south-west and north-east corners), which MapLibre's camera wants |
| 7 | `frontend/src/features/circles/components/MemberPin.tsx` (new) | Life360-style pin: round badge with the person's initials, a coloured ring (fixed colour per person, from the theme), small battery dot, "you" marked. The contract has no photos, so initials. Photos would be an API change, not in this plan |
| 8 | `frontend/src/features/circles/components/CircleMap.tsx` | Rebuilt on MapLibre: the style from #5, the camera from #6, one `MemberPin` per person. Pins keep sliding (`useGlidingMembers` stays). A tap on a pin shows name and "seen 5 min ago" (`lastSeenLabel` stays). The `CircleMapProps` stay the same, so `CircleScreen` does not change |
| 9 | Same file | **Expo Go guard:** check MapLibre's native module is there before using it, like `lgSetupService.ts` does for `react-native-tcp-socket`. Without it, show nothing, so Expo Go still opens the app and shows the list |
| 10 | Same file | **"© OpenStreetMap"** visible on the map (MapLibre's attribution, from the TileJSON). The licence requires it |
| 11 | `frontend/src/features/circles/services/circleRules.checks.ts` | Checks for `boundsFor` and `buildMapStyle` (right source, fonts, every colour from the palette). Runs with `npm run check:circles` |

The map shows only the area the server has (map server plan, S1). Outside it, the background colour and the pins show.

### Phase 2. Remove Google

Only after phase 1 passed the two-phone test in docs/FAMILY_CIRCLE.md:

1. `npm uninstall react-native-maps` in `frontend/` (lockfile made with npm 10, as EAS uses).
2. `frontend/app.config.js` exists only for the Google key: delete it, so `app.json` is the config again.
3. Delete `GOOGLE_MAPS_ANDROID_API_KEY` from `frontend/.env.local` and from EAS in development, preview and
   production (`npx eas-cli@latest env:delete`).
4. Turn the key off in Google Cloud Console.
5. Docs: docs/FAMILY_CIRCLE.md (section 2 "Google Maps key" goes, the map lines change), FAMILY_CIRCLE_PLAN.md
   (D9 and D10), `frontend/.env.example`.

### Phase 3. Web map (optional)

1. `npx expo install maplibre-gl`, used only in `CircleMap.web.tsx`, with the same `buildMapStyle`.
2. The map server adds `--cors=<web app address>` (map server plan, step 6).
3. Update D10 in FAMILY_CIRCLE_PLAN.md: the web shows the map and the list. Sharing from a browser stays off.

## 6. Testing

Before saying a phase is done (.claude/rules/structure.md):

1. `node .claude/hooks/check-structure.mjs --changed` from the repo root.
2. `npx tsc --noEmit`, `npx expo lint` and `npm run check:circles` in `frontend/`.
3. Visual regression for the Circle screen (`frontend/scripts/visual-regression.mjs`). The web screenshot changes
   only in phase 3.
4. On phones: a **preview APK** (our phones cannot reach the Mac) and an iPhone build. Then the two-phone test in
   docs/FAMILY_CIRCLE.md, plus:
   - The map shows streets and names in our colours. No Google or Apple logo. "© OpenStreetMap" visible.
   - Pins slide during live view, and a tap shows the name and "seen …".
   - Airplane mode after looking at the map: the parts already seen still show (MapLibre keeps them).
   - Expo Go: the app opens, the Circle screen shows the list without a map, nothing crashes.

## 7. Risks

| Risk | What we do |
|---|---|
| MapLibre does not build on React Native 0.88 | Phase 0 finds out in half a day, before real work |
| Our map looks plainer than Google's | Spend time on the colours in `theme/map.ts`. Protomaps' own styles are the starting point |
| Map server down → grey map | Pins and the list still work. Cloudflare keeps serving cached tiles for a while |
| Expo Go loses the map | The guard (phase 1, #9) keeps the rest of the app working. Test the map in a preview APK |
| Someone else uses our tiles | Cloudflare caching and nginx rate limit (map server plan, step 7) |

## 8. Order of work

1. Owner decides A1–A3 (and S1, S2 in the server plan).
2. Phase 0 (can start now, needs no server).
3. Map server steps 1–8.
4. Phase 1, preview APK, two-phone test.
5. Phase 2. Phase 3 when wanted.

## 9. Sources

- MapLibre React Native, Expo setup: <https://maplibre.org/maplibre-react-native/docs/setup/expo/>
- Protomaps styles for MapLibre (`@protomaps/basemaps`, flavours, fonts, icons): <https://docs.protomaps.com/basemaps/maplibre>
