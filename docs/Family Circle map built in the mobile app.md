# Family Circle map: what the mobile app built

Dec 6, 2026 · @kareemkhalled

## Summary

The app now draws the Family Circle map itself, with MapLibre, from our own map server at `https://maps.ems-iot.com`. This is the app's answer to [Family Circle map handoff to the mobile app](Family%20Circle%20map%20handoff%20to%20the%20mobile%20app.md): every step in that handoff is done, plus the first parts of "Making it our own map" (our colours, our pins, the accuracy halo).

The work is on the branch `feature/family-circle-v2`, made from `Master` (commit `d34872f`). It is not merged.

**It has not run on a phone yet.** MapLibre is native code, so the map only shows in a new development build, and nobody has made one from this branch. The code passes typecheck, lint, the Circle checks and the Android and web bundles (see "Checks run"). The first build will also show whether MapLibre 11 builds on React Native 0.88, which nobody has tried here.

Nothing changed on the backend, in the API or on the map server.

## What changed for people

| Who | Before | After |
| --- | --- | --- |
| Residents | Apple Maps on iPhone. Google Maps on Android, and only in a build that had a Google key | One Park-Lane map on both phones, in the app's navy and blue, with round pins |
| Developers | A Google key in `.env.local` to see the Android map | No key. The map needs a development build; Expo Go shows the Circle as a list |
| Release | `GOOGLE_MAPS_ANDROID_API_KEY` in EAS, and the Play signing SHA-1 on the key | Neither. The key can be deleted from EAS once this build is in the store |

## Settings

The app has one new setting. It is public, like the server itself, so nothing goes into EAS secrets.

| What | Where | Value |
| --- | --- | --- |
| The map server's address | `EXPO_PUBLIC_MAPS_URL`, read in `src/config/env.ts` | Unset: `https://maps.ems-iot.com` |
| The same, per build | `eas.json`, all four profiles | `https://maps.ems-iot.com` |
| Furthest zoom | `maxZoom` in `src/config/maps.ts` | `18` |
| Label language | `language` in `src/config/maps.ts` | `en` (`ar` gives Arabic labels) |

The four addresses under the server (map index, tiles, fonts, icons) are spelled out once, in `src/features/circles/services/mapStyle.ts`. No screen or component names the server.

`GOOGLE_MAPS_ANDROID_API_KEY` is no longer read by anything. It can be deleted from `frontend/.env.local` now, and from EAS after the release.

## What changed in the app

All paths are under `frontend/`.

| File | What |
| --- | --- |
| `src/features/circles/components/CircleMap.tsx` | The map's entry. Checks that MapLibre is in the build, then loads `CircleMapView`. Exports `circleMapAvailable` |
| `src/features/circles/components/CircleMapView.tsx` (new) | The MapLibre map: `<Map>`, `<Camera>`, the halo layers and one `<Marker>` per member |
| `src/features/circles/components/MemberPin.tsx` (new) | A member's pin |
| `src/features/circles/components/CircleMap.web.tsx` | Still no map on the web. Exports `circleMapAvailable = false` |
| `src/features/circles/services/mapStyle.ts` (new) | The MapLibre style, built in code from the server's addresses and the theme's colours |
| `src/features/circles/services/mapEngine.ts` (new) | Whether MapLibre's native code is in this build |
| `src/features/circles/services/circleRules.ts` | New rules: `boundsFor` (the box the map opens on), `memberInitials`, `accuracyHalos` |
| `src/features/circles/services/circleRules.checks.ts` | Four new checks, 11 in all |
| `src/screens/CircleScreen/CircleScreen.tsx` | Uses `circleMapAvailable` in place of the Google key check |
| `src/config/maps.ts`, `src/config/env.ts` | The server's address, in place of `mapAvailable` |
| `src/theme/colors.ts` | The map's colours (`basemap*`), the halo and the pin's name tag |
| `app.json` | The `@maplibre/maplibre-react-native` plugin, in place of `expo-maps` |
| `eas.json`, `.env.example` | `EXPO_PUBLIC_MAPS_URL`, in place of the Google key |
| `package.json`, `package-lock.json` | Added `@maplibre/maplibre-react-native` 11.5.2 and `@protomaps/basemaps` 5.7.2. Removed `expo-maps` and `expo-constants` |
| `app.config.js` | Deleted. It existed only for the Google key, so `app.json` is the whole config again |

`useGlidingMembers`, `cameraFor()` and the Circle API are unchanged, as the handoff asked.

The docs follow: `docs/FAMILY_CIRCLE.md` has a new section "The map", and `docs/PROJECT_STRUCTURE.md` and decisions D9 and D10 in `docs/plans/FAMILY_CIRCLE_PLAN.md` are updated.

## The map style

`circleMapStyle(baseUrl, colors, lang)` in `mapStyle.ts` returns the style object MapLibre takes. It follows the handoff's sketch:

```ts
export function circleMapStyle(baseUrl: string, colors: MapColors, lang: MapLanguage): StyleSpecification {
  return {
    version: 8,
    glyphs: `${baseUrl}/assets/fonts/{fontstack}/{range}.pbf`,
    sprite: `${baseUrl}/assets/sprites/v4/dark`,
    sources: {
      [SOURCE]: { type: 'vector', url: `${baseUrl}/tiles/parklane.json` },
    },
    layers: layers(SOURCE, parkLaneFlavor(colors), { lang }).filter((layer) => !HIDDEN_LAYERS.has(layer.id)),
  };
}
```

- **Plain `https://` source.** The tiles come through the map index (`parklane.json`). No `pmtiles://` and no `pmtiles` package.
- **Built once.** `CircleMapView` keeps the style in `useMemo`, so the map is not reloaded on every render.
- **Dark icons.** The app has one theme and it is dark, so the icons that remain (the dots on towns) are the server's `dark` set.
- **Our addresses only.** Nothing is loaded from `protomaps.github.io`.
- **Left out so the pins stand out:** `pois` (shop and restaurant icons), `roads_shields`, `roads_oneway` and `address_label`. The list is `HIDDEN_LAYERS` in `mapStyle.ts`.
- **Checked by `npm run check:circles`:** the source, font and icon addresses; that every layer reads our tiles; that the style asks only for the Noto Sans fonts the server has; and that no Protomaps grey is left in the flavour.

## Making it our own map

### Colours from the theme

`parkLaneFlavor()` starts from Protomaps' `dark` flavour and replaces every colour in it with a token from `src/theme/colors.ts`. To change the map's look, change these tokens. No hex value is in feature code.

| Token | Value | Used for |
| --- | --- | --- |
| `basemapLand` | `#071B44` (the app's `deepNavy`) | Land, the background, label outlines |
| `basemapUrban` | `#0A2253` | Built-up areas, hospitals, schools, industry |
| `basemapWater` | `#00112C` | The Nile and the sea: darker than the land |
| `basemapPark` | `#0A3340` | Parks, woods, scrub |
| `basemapFarm` | `#0A2C44` | Farmland: the Nile valley, seen from far out |
| `basemapSand` | `#0D2450` | Beaches and sand |
| `basemapBuilding` | `#16388A` | Buildings, drawn at half strength |
| `basemapRoadCasing` | `#04122F` | The dark edge under every road |
| `basemapTunnel` | `#12295C` | Tunnels |
| `basemapRoadMinor` | `#1A3A80` | Small streets |
| `basemapRoad` | `#2850A8` | Main streets |
| `basemapMainRoad` | `#3D6FD8` | Highways: the brightest road |
| `basemapRail` | `#3A2E7A` | Railways |
| `basemapBoundary` | `#5B7BC4` | Borders |
| `basemapLabelMinor` | `#8AA5DA` | Street and small place names |
| `basemapLabelMajor` | `#A9C8FF` | Main road and country names |
| `basemapLabelCity` | `#E3ECFF` | Town names |
| `basemapLabelWater` | `#5F86CC` | Sea names |
| `circleHaloFill`, `circleHaloStroke` | cyan at 14% and 55% | The accuracy halo |
| `circlePinTag` | `backgroundDeep` at 88% | The name tag under a pin |

### Parts we add

The table follows the handoff's "Parts we add".

| Part | Status | How it is built |
| --- | --- | --- |
| Member pins | Built | `MemberPin`: a 44dp disc with the member's initials in a 3dp gradient ring. Other people get the Glass frame's gradient (blue into pink); your own ring is cyan into blue. A battery mark sits at the corner, in the members list's chip colours (teal, amber at 30% and under, red at 15% and under). The name, "(you)" and the "last seen" line are in a tag under the disc. The disc's centre is the position |
| Accuracy halo | Built | `accuracyHalos()` builds a 48-corner circle `accuracyM` metres around each position, in a `<GeoJSONSource>` with a `fill` and a `line` layer. It slides with the pin |
| Opening view | Built | Several people: MapLibre fits a box around them (`boundsFor`), with room for the pins. One spot (within about 200 m): street level on its centre (`cameraFor`). Worked out once, so moving pins don't move the map |
| 3D buildings | Built (7 December 2026) | The map opens leaning back 45° (`pitch` in `src/config/maps.ts`; `0` gives the flat map back). `circleMapStyle(…, true)` swaps the flat `buildings` layer for a `fill-extrusion` layer, `buildings_3d`, placed above the roads and under the first label. Height comes from the tiles' `height` and `min_height`. Few buildings have one (measured from the tiles: 99 of 2,248 in downtown Cairo, 1 of 686 in New Cairo), so the rest stand 7 m, about two storeys. Buildings rise between zoom 14 and 15.5; further out the map stays flat |
| Member photos | Not built | The Circle API has no photo field: contract, then backend, then app |
| Saved places | Built (7 December 2026) | The Circle API now has places (`POST` / `DELETE /api/circles/:id/places`). Each is a violet round area (`placeAreas()`, `circlePlace*` colours) with its name in a `PlaceTag` above the centre. Pressing and holding the map chooses the spot for a new one, shown as a dashed amber circle (`circleDraft*`). See [FAMILY_CIRCLE.md](FAMILY_CIRCLE.md#places-and-alerts) |
| Speed | Built (7 December 2026) | The phone sends `speedMps` with each position. A moving member's pin reads "42 km/h · Just now" (`speedLabel()`, `memberStatusLine()`) |
| A day's rides | Built (7 December 2026) | The API now has location history (`GET /api/circles/:id/members/:userId/history`). The ride or stop chosen in the sheet comes in as the map's `highlight`: a ride is a 4dp cyan line on a dark edge with a dot at each end (`trailOf()`, `dotsOf()`, `circleTrail*` colours), a stop is a dot with a `PlaceTag`. The map is fitted to it through `focus` (`trailBounds()`). See [FAMILY_CIRCLE.md](FAMILY_CIRCLE.md#location-history) |
| Full-screen map under a sheet | Built (7 December 2026) | On phones and tablets the map fills the screen and the Circle's panels are in a `BottomSheet` over it. The map takes `insets` (what the top bar and the sheet cover): the opening view, every `focus` move, the credit button and the compass keep clear of them. A tap on a pin (`onMemberPress`) opens that person in the sheet. See [FAMILY_CIRCLE.md](FAMILY_CIRCLE.md#the-map-and-its-sheet) |
| "Here for 2 h 51 min" | Built (7 December 2026) | A member carries `hereSince`. Once they have been somewhere 10 minutes and are not moving, the pin's line reads "At School for 2 h 51 min" or "Here for 2 h 51 min" (`hereForLabel()`, `memberStatusLine()`) |
| Compound outline, gates, amenities | Not built | Needs the shapes |
| Our font on map labels | Not built | A map server change |

Layers use the `paint` prop. The deprecated `style` prop is not used anywhere.

## Rules the map follows

| Rule from the handoff | What the app does |
| --- | --- |
| Credit OpenStreetMap | `attribution` is never passed, so MapLibre's credit button stays on. It sits in the bottom right corner. The MapLibre logo is off (`logo={false}`) |
| Egypt only | The camera is not locked to Egypt. A member abroad shows on plain navy |
| Zoom | `<Camera maxZoom={18}>`. The source comes from the map index, so MapLibre never asks for tiles past zoom 15 |
| Rate limit | Nothing in the app asks for tiles outside normal panning and zooming |
| No offline downloads | Offline packs are not used. MapLibre's own cache of tiles already seen is left on |
| No key | No key or token anywhere. Nothing new in EAS secrets |
| Updates | The app does nothing |

Three more choices, not in the handoff:

- **Two fingers turn and tilt the map** (since 7 December 2026, with 3D buildings; before that north stayed up and the map was flat). The compass shows once the map is turned, and a tap on it puts north back up.
- **Android draws the map in a texture view** (`androidView="texture"`). Until 7 December 2026 the map sat in a rounded panel inside a scrolling page, and a texture view is clipped and scrolls like any other view. Since then the map fills the screen under a sheet; the same view is used.
- **The page holds still while a finger is on the map** (7 December 2026; the Circle screen no longer needs it, since its map is not inside a scrolling page any more). `dragPan` is passed although it is the default: MapLibre's Android view asks the scrolling page to leave a drag alone only when that prop was set, so without it an up-and-down drag scrolled the page instead of the map. The screen also turns its own scrolling off while the map is touched (`onTouchingChange`), which covers iPhone as well.
- **English labels first.** The Circle screen is in English. A place with only an Arabic name still shows it.

## Expo Go and the web

- **Expo Go.** MapLibre's package throws an error the moment it is imported where its native code is missing. `CircleMap` therefore asks `isMapEngineAvailable()` first and loads the MapLibre file only when it is there. In Expo Go the app opens as before and Family Circle shows the list without a map.
- **Web.** Unchanged: the list only. `CircleMap.web.tsx` draws nothing.
- **A finding for a later web map.** To look at the colours, this style was drawn in desktop Chrome with MapLibre GL JS 5 against the real server, through a local relay that added the CORS header. Arabic labels came out unjoined and left to right. The handoff says current MapLibre GL JS shapes Arabic itself, so this needs checking before a web map is planned. Phones are not affected by this test: they use MapLibre Native, a different renderer.

## How to build and test it

Make a development build from `frontend/`. Expo Go cannot show the map, and the change cannot ship as an `eas update`.

```bash
cd frontend
npx eas-cli@latest build --profile development --platform android
npx expo start --dev-client
```

Then check on one Android phone and one iPhone. None of these has been done yet.

- [ ] The build succeeds (React Native 0.88.1, MapLibre 11.5.2).
- [ ] The map shows in an Android build made without `GOOGLE_MAPS_ANDROID_API_KEY`.
- [ ] The Circle opens on its members, and nobody's pin or name tag is cut off at the edge.
- [ ] Pins and halos slide when positions arrive, and the disc's centre is the position.
- [ ] The map pans and zooms inside the scrolling page, and its corners are rounded.
- [ ] At zoom 17–18 in Cairo, streets and buildings stay sharp.
- [ ] Arabic names are joined and read right to left on both phones.
- [ ] The "© OpenStreetMap" credit can be found on both phones.
- [ ] The colours read well outdoors: roads against land, labels against both.
- [ ] In airplane mode, an area already seen still shows.
- [ ] Expo Go: the app opens and Family Circle shows the list without a map.
- [ ] Compare Circle screen screenshots with `frontend/scripts/visual-regression.mjs`.

## Checks run (6 December 2026)

| Check | Result |
| --- | --- |
| App typecheck (`npx tsc --noEmit`) | passed |
| App lint (`npx expo lint`) | passed |
| `npm run check:circles` | 11 of 11 passed |
| Structure check (`node .claude/hooks/check-structure.mjs --changed`) | 20 files, no problems |
| Android and web bundles (`npx expo export`) | built |
| Lockfile, npm 10.9.9 (`ci --include=dev --dry-run --ignore-scripts`) | passed |
| Map server (`parklane.json` and a Cairo tile) | both `200` |
| The style drawn in desktop Chrome against the real server | Streets, labels, the Nile valley and halos read well. The pins in that test were an HTML copy, not the app's component |
| `npx expo-doctor` | 1 check failed: patch versions behind on Expo packages this change did not add or bump (`expo-location`, `expo-file-system` and others) |
| Screenshot comparison | not run: the web app shows no map before or after |
| Real phones | **not yet** |

## Open questions and contacts

@kareemkhalled made the app change. @ems runs the map server.

Answers to the handoff's open questions:

- **Pin design.** Built from theme tokens without a design, because `assets/Screens` has no Figma export for the Circle screen. It still needs a designer's eye.
- **Unfinished Google key work.** Those edits are on `Master` already (commit `878bae1`). This branch removes them, so nothing more is needed from the server's copy.
- **Web map.** Kept as a list.
- **Outside Egypt.** Not changed. Still a server decision.

New questions:

- [ ] **Who makes the first build?** Nothing is proven on a phone until one exists.
- [ ] **Label language.** English first, or Arabic? One word in `src/config/maps.ts`.
- [ ] **The colours.** Chosen from the app's palette and seen only in a desktop browser. Who signs them off on a phone?
- [x] **3D buildings.** Built on 7 December 2026. Still open: does the 7 m default height look right on a phone around the compound?
- [ ] **The Google key.** Who deletes `GOOGLE_MAPS_ANDROID_API_KEY` from EAS and turns it off in Google Cloud, once the MapLibre build is in the store?
- [ ] **Arabic on a web map.** See "Expo Go and the web".
