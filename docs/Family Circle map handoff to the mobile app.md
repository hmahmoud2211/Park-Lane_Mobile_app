# Family Circle map: handoff to the mobile app

Dec 2, 2026 · @ems

## Summary

Our own map server for Egypt is live at `https://maps.ems-iot.com`. The app's next step is to draw the Family Circle map from it with MapLibre, in place of Apple and Google Maps.

Today `CircleMap` uses `expo-maps`. That means Apple Maps on iPhone, Google Maps on Android (only in builds that carry a Google key), and no map at all on web. Switching to our server gives one map that looks the same on all three, with no Google key. And the areas people look at stay on our server instead of going to Google or Apple, which matters for a feature that shows where family members are.

Nothing changes on the backend or in the API: the server only serves map pictures (tiles, fonts, icons). Member locations keep coming from the Circle API as they do now.

&#91;embedded content: where the Circle map's data comes from · 2 paths\]

Only the map background moves to the new server (highlighted). Cloudflare answers most tile requests itself.

## Addresses

The app needs four addresses. All are public, HTTPS only, GET only, and cached by Cloudflare.

| What | Address | Notes |
| --- | --- | --- |
| Map index (TileJSON) | `https://maps.ems-iot.com/tiles/parklane.json` | Use this as the vector source `url`. It carries the tile address, zoom range 0–15, the Egypt bounds and the OpenStreetMap credit line. |
| Map tiles | `https://maps.ems-iot.com/tiles/parklane/{z}/{x}/{y}.mvt` | Vector tiles, Protomaps basemap schema v4 (`version` 4.15.2). Layers: `boundaries`, `buildings`, `earth`, `landcover`, `landuse`, `places`, `pois`, `roads`, `water`. |
| Fonts (glyphs) | `https://maps.ems-iot.com/assets/fonts/{fontstack}/{range}.pbf` | Noto Sans Regular, Medium and Italic. Arabic glyphs are included. |
| Icons (sprites) | `https://maps.ems-iot.com/assets/sprites/v4/light` | Also `dark`, `white`, `grayscale` and `black`. MapLibre adds `.json`, `.png` and `@2x` itself. |

The base address belongs in `src/config/` like every other server address: one `EXPO_PUBLIC_MAPS_URL` read in `src/config/env.ts`, default `https://maps.ems-iot.com`. No screen or component should spell it out.

What the server answers:

- **Inside Egypt, zoom 0–15:** the tile.
- **Outside Egypt:** `204 No Content`, an empty tile. MapLibre draws nothing there, which is expected.
- **Zoom 16 and above:** `404`. MapLibre never asks for these when the source comes from the map index, because the index says `maxzoom: 15`. It stretches zoom-15 tiles instead, so streets stay sharp when zooming further in.
- **Anything else, including the bare `https://maps.ems-iot.com`:** `404`. There is no web page.

## What to change in the app

Most of the change is in `CircleMap.tsx`, its config and the packages. `useGlidingMembers`, `cameraFor()` and the Circle API stay as they are. `CircleScreen.tsx` only drops its `mapAvailable` check (step 4), and the map then shows on every iPhone and Android build.

1. **Add MapLibre.** Run `npx expo install @maplibre/maplibre-react-native` (latest 11.5.2 on npm as of 2 Dec 2026). Then add `"@maplibre/maplibre-react-native"` to `plugins` in `app.json`. Version 11 needs React Native 0.80 or newer and the New Architecture. We are on React Native 0.88.1 and Expo SDK 58, so both are met ([Expo setup](https://maplibre.org/maplibre-react-native/docs/setup/expo), [requirements](https://maplibre.org/maplibre-react-native/docs/setup/getting-started)).
2. **Add the style package.** Run `npx expo install @protomaps/basemaps` (5.7.2). It contains no native code; it only builds the map's layers (next section).
3. **Rewrite `CircleMap.tsx`.** Replace `AppleMaps.View` / `GoogleMaps.View` with MapLibre's `<Map mapStyle={…}>` and the parts below. One code path covers iPhone and Android.
   - **Opening view:** `<Camera initialViewState={…}>`, built from `cameraFor(located)` as today. It is still worked out once, so moving pins don't move the camera.
   - **Pins:** one `<Marker lngLat={[lng, lat]}>` per member in `useGlidingMembers()`. Note the order: longitude first. The pin is our own React view, built on theme tokens, with the name, "(you)" and the `lastSeenLabel()` line.
   - **The phone's own dot, if we want it:** `<UserLocation>`.
4. **Remove the Google Maps code.**
   - `mapAvailable` in `src/config/maps.ts`.
   - `extra.googleMapsAndroid` and the Google key in `app.config.js`.
   - The `expo-maps` package.
   - `expo-constants`, if nothing else uses it.
   - The `GOOGLE_MAPS_ANDROID_API_KEY` variable on EAS, once the MapLibre build is in the store.
5. **Put the address in config.** Add `EXPO_PUBLIC_MAPS_URL` in `src/config/env.ts`, `.env.example` and `eas.json`. Read it from `src/config/maps.ts`.
6. **Rebuild.** MapLibre is native code, so Expo Go cannot show it. Make a new development build (`npx expo run:android` / `run:ios`, or `eas build --profile development`), and a new store build to release it. It cannot ship as an `eas update`.
7. **Fix the lockfile.** Rewrite it with `npx -y npm@10.9.9 install` and check it with `npx -y npm@10.9.9 ci --include=dev --dry-run --ignore-scripts`. EAS installs with npm 10.

The component and prop names above come from the MapLibre React Native docs for version 11: [Map](https://maplibre.org/maplibre-react-native/docs/components/map), [Camera](https://maplibre.org/maplibre-react-native/docs/components/camera), [Marker](https://maplibre.org/maplibre-react-native/docs/components/annotations/marker), [UserLocation](https://maplibre.org/maplibre-react-native/docs/components/annotations/user-location). Older tutorials (version 10) use `MapView`, `MarkerView` and `PointAnnotation`. Follow the version 11 pages, not older examples.

## The map style

The app builds the style in code from our four addresses plus the Protomaps layer set. The server has no `style.json`. A sketch, to go in `src/features/circles/services/mapStyle.ts` (no React):

```ts
import { layers, namedFlavor } from '@protomaps/basemaps';

// baseUrl comes from src/config/maps.ts (EXPO_PUBLIC_MAPS_URL, default https://maps.ems-iot.com)
export function circleMapStyle(baseUrl: string, flavor: 'light' | 'dark', lang: 'ar' | 'en') {
  return {
    version: 8 as const,
    glyphs: `${baseUrl}/assets/fonts/{fontstack}/{range}.pbf`,
    sprite: `${baseUrl}/assets/sprites/v4/${flavor}`,
    sources: {
      protomaps: { type: 'vector' as const, url: `${baseUrl}/tiles/parklane.json` },
    },
    layers: layers('protomaps', namedFlavor(flavor), { lang }),
  };
}
```

- **Plain `https://` source.** Protomaps' own docs use `pmtiles://` and the `pmtiles` package. That is for reading a whole `.pmtiles` file. Our server already cuts the file into tiles, so neither is needed.
- **Matching names.** The source name (`protomaps`) must match the first argument of `layers()`.
- **Build it once.** Wrap the style in `useMemo` and rebuild only when the theme or language changes. A new style object on every render makes the map reload.
- **`flavor`:** `light` or `dark`, to match the app's theme. The server has the icons for both.
- **`lang`:** `ar` for Arabic labels, `en` for English. Follow the app's language setting.
- **Checked against our server (2 Dec 2026):** `@protomaps/basemaps` 5.7.2 draws exactly the nine layers our tiles carry and uses only the Noto Sans fonts we serve, and `ar` is in its language list. Our tiles are basemap schema v4.15.2. Keep the package on major version 5 and check the map again before moving to a new major.
- **Our addresses only.** Don't use the `protomaps.github.io` font and icon addresses from Protomaps' examples.

MapLibre's `mapStyle` accepts a style object as well as a URL ([Map docs](https://maplibre.org/maplibre-react-native/docs/components/map)). The layer function and flavours are described in [Protomaps for MapLibre](https://docs.protomaps.com/basemaps/maplibre).

## Making it our own map

The map should look like part of Park Lane, the way Life360's map looks like Life360: our dark navy and neon colours, our own pins, our own layers on top. All of this is app code. The map server needs no change unless we want our own font on the map labels.

### Colours from the theme

Start from the `dark` flavour, because the app itself is dark navy, then override the colours that set the mood. A flavour is a plain object with one colour per part of the map: `background`, `earth`, `water`, `park_a`, `buildings`, `major`, `highway`, `roads_label_minor` and so on (the `Flavor` type in `@protomaps/basemaps` lists them all). The map colours are new tokens in `src/theme/colors.ts`, so no hex value goes into feature code.

```ts
import { layers, namedFlavor, type Flavor } from '@protomaps/basemaps';

// mapColors = the new map tokens in src/theme/colors.ts
export function parkLaneFlavor(mapColors: MapColors): Flavor {
  return {
    ...namedFlavor('dark'),
    background: mapColors.land,
    earth: mapColors.land,
    water: mapColors.water,
    park_a: mapColors.park,
    park_b: mapColors.park,
    buildings: mapColors.building,
    major: mapColors.road,
    highway: mapColors.mainRoad,
  };
}

// Drop the shop and restaurant icons so family pins stand out
const mapLayers = layers('protomaps', parkLaneFlavor(mapColors), { lang }).filter((layer) => layer.id !== 'pois');
```

Other layers that can go the same way for a calmer map: `roads_shields`, `roads_oneway` and `address_label`. These ids are from `@protomaps/basemaps` 5.7.2.

### Parts we add

| Part | How to build it | Needs a backend change? |
| --- | --- | --- |
| Member pins | `<Marker>` with our own view: initials in a ring with the theme gradient, a battery mark from `member.battery`, and the "last seen" line. | Photos only. The Circle API has no photo field yet, so that needs contract → backend → app. |
| Accuracy halo | A see-through circle `location.accuracyM` metres wide around each pin: a `<GeoJSONSource>` with a polygon and a `<Layer type="fill">`. Build the polygon in a service, because MapLibre's `circle` layer is sized in screen pixels, not metres. | No. `accuracyM` is already in the API. |
| 3D buildings | Replace the flat `buildings` layer with a `<Layer type="fill-extrusion">` that reads the tiles' `height` and `min_height` fields, and tilt the view with the Camera's `pitch`. Only buildings that have a height in OpenStreetMap rise, so look at coverage around the compound first. | No |
| Saved places (Home, School) | A circle and a name for each place, drawn the same way as the halo. | Yes. Places, and "arrived / left" alerts, are new in the API and backend. |
| Today's trail | A `<Layer type="line">` over a GeoJSON line of the day's points. | Yes. The backend keeps only each member's latest position today. |
| Compound outline, gates, amenities | Our own GeoJSON layer drawn over the base map. | No if the shapes ship with the app. Yes if staff should edit them. |
| Our font on map labels | Map fonts must be converted to glyph files (`{range}.pbf`) and served from `/assets/fonts`. | A server change: generate and copy the glyph files. |

In MapLibre version 11, give layers their look with the `paint` and `layout` props. The `style` prop on layers is deprecated and is removed in version 12. Pin, halo and place colours come from theme tokens like everything else, and the pin needs a design (see the open questions).

## Rules the map must follow

| Rule | What the app does |
| --- | --- |
| Credit OpenStreetMap | Keep MapLibre's attribution button on: never pass `attribution={false}`. It shows "© OpenStreetMap" from the map index. The licence requires the credit to be visible ([Protomaps basemaps](https://github.com/protomaps/basemaps)). The MapLibre logo (`logo`) may be turned off. |
| Egypt only | The map covers Egypt. Members abroad still get their pin, on an empty background. Don't lock the camera to Egypt, because members travel. |
| Zoom | Tiles go to zoom 15. Allow zooming to about 18; MapLibre stretches zoom-15 tiles, and streets and buildings stay sharp. |
| Rate limit | Each address may make 50 requests a second, with bursts up to 200, before getting `429`. Only requests Cloudflare doesn't already have count. Normal panning stays far below this. |
| No offline downloads | Don't use MapLibre's offline packs to download areas ahead of time without asking first. A pack of Greater Cairo down to zoom 15 is about 3,500 requests at once. MapLibre's normal cache of tiles already seen is fine. Leave it on. |
| No key | The server needs no key or token. Nothing about the map is secret, so nothing goes into EAS secrets. |
| Updates | The map data refreshes automatically on the 1st of each month at 04:00 server time. The app does nothing. Phones and Cloudflare may show the old map for up to a day after an update. |

## Web build

Keep the web app without a map for this change. `CircleMap.web.tsx` returns nothing today, and the web Circle shows the member list only. That can stay.

If we want a web map later, it needs two things:

- **A web map library.** Use MapLibre GL JS (`maplibre-gl`) with the same `circleMapStyle()`. Arabic needs no extra plugin: current MapLibre GL JS shapes Arabic itself, and `setRTLTextPlugin` is deprecated ([docs](https://maplibre.org/maplibre-gl-js/docs/API/functions/setRTLTextPlugin/)).
- **A server change first.** The map server sends no `Access-Control-Allow-Origin` header today (checked 2 Dec 2026). A browser on another address will refuse the tiles and fonts until the server allows the web app's address. Phones aren't affected: CORS is a browser rule.

## How to test it

Test on a development build on one Android phone and one iPhone. Expo Go can't load MapLibre.

- [ ] Make an Android build without `GOOGLE_MAPS_ANDROID_API_KEY` and check that the map shows. That is the point of the change.
- [ ] The Circle opens on its members, and the pins slide when positions arrive.
- [ ] Zoom into Cairo to street level (about zoom 17–18). Streets and buildings stay sharp, not blurred.
- [ ] With `lang: 'ar'`, Arabic names are joined and read right to left on both phones. MapLibre's React Native docs don't say how they handle Arabic, so check it by eye.
- [ ] The "© OpenStreetMap" credit can be found on both phones.
- [ ] Dark mode uses the dark flavour, and its icons load.
- [ ] Put the phone in airplane mode and pan over an area already seen: it still shows from MapLibre's cache.
- [ ] Run `npx tsc --noEmit`, `npx expo lint` and `npm run check:circles` from `frontend/`, and `node .claude/hooks/check-structure.mjs --changed` from the repo root.
- [ ] Compare Circle screen screenshots with `frontend/scripts/visual-regression.mjs`.

To check the server itself at any time, both of these should print `200`:

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://maps.ems-iot.com/tiles/parklane.json
curl -s -o /dev/null -w '%{http_code}\n' https://maps.ems-iot.com/tiles/parklane/15/19227/13515.mvt
```

## Open questions and contacts

@ems runs the map server. It lives on our production server next to the backend. How to run it, update the map data and roll back is in `docs/production.md`, section "The map server (Family Circle)". As of 2 Dec 2026 that section and the server files are not committed yet, so they aren't on GitHub.

- [ ] **Pin design.** `expo-maps` drew the phone's own pins and popups. With MapLibre the pin is our own view. `assets/Screens` has no Figma export for the Circle screen, so who designs it?
- [ ] **Unfinished Google key work.** The server's copy of the repo has uncommitted edits that hide the Android map when a build has no Google key. They touch `src/config/maps.ts`, `app.config.js`, `CircleMap.tsx`, `CircleScreen.tsx`, `expo-constants` and `.env.example`. Commit them as a stopgap until MapLibre ships, or drop them?
- [ ] **Web map.** Keep the web Circle as a list, or add a map? A map needs the CORS change on the server first (see "Web build").
- [ ] **Outside Egypt.** Is Egypt enough, or should the map cover more countries? That is a server setting only. The file grows with the area: Egypt down to zoom 15 is 330 MB.
