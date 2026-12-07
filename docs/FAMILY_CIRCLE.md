# Family Circle

Location and battery sharing between family members, like Life360. Built on the branch `feature/family-circle`
on 18 November 2026. The full plan, with the decisions and later phases, is
[plans/FAMILY_CIRCLE_PLAN.md](plans/FAMILY_CIRCLE_PLAN.md).

**Status:** built and checked (tests, typecheck, lint, bundles). **Not yet tested on real phones.** Ship it as an
update **after** the first Play Store release, because background location starts a new Google review.

## What's new

| # | Update | Where |
|---|---|---|
| 1 | **Circles**: groups of people who share their location. Not tied to a unit: anyone with a Park-Lane account can join, even someone outside the compound | backend + app |
| 2 | **Invite codes**: the owner makes a code (`XXXX-XXXX`, works once, for 24 hours) and shares it by WhatsApp or text | backend + app |
| 3 | **Own sharing switch**: each person turns their sharing on or off themselves, per Circle. Nobody can turn it on for someone else | backend + app |
| 4 | **Map and list**: everyone who shares is a pin on our own map (MapLibre, the same on iPhone and Android), with "seen 5 min ago" and their battery | app |
| 5 | **Background sharing**: the phone keeps sending its position when the app is closed, about every 100 m or every minute | app |
| 6 | **Live view**: while someone has the map open, the people they watch send their position every ~3 seconds | backend + app |
| 7 | **Sliding pins**: pins slide smoothly to each new position instead of jumping | app |
| 8 | **Home tile** "Family Circle" opens the new screen | app |
| 9 | **Privacy**: positions stored encrypted, deleted when someone stops sharing, leaves, or deletes their account | backend |
| 10 | **Our own map** (6 December 2026): drawn by MapLibre from `maps.ems-iot.com` in the app's colours, with our own pins. No Google key, and the places people look at stay on our server. See [The map](#the-map) | app |
| 11 | **3D buildings** (7 December 2026): the map opens leaning back and buildings stand up. Two fingers turn and tilt it; the compass puts north back up | app |
| 12 | **Speed** (7 December 2026): someone on the move shows "42 km/h" under their pin and in the people list | backend + app |
| 13 | **Saved places and alerts** (7 December 2026): a Circle saves places like Home and School. Everyone is told when someone who shares arrives or leaves. See [Places and alerts](#places-and-alerts) | backend + app |
| 14 | **Map touch fix** (7 December 2026): dragging the map up or down moves the map, and the page behind holds still | app |
| 15 | **Full-screen map with a sheet** (7 December 2026): the map fills the screen, on phones and tablets, and everything else is in a sheet drawn up from the bottom, in the app's own colours. See [The map and its sheet](#the-map-and-its-sheet) | app |
| 16 | **"Here for 2 h 51 min"** (7 December 2026): someone who has stopped shows how long they have been there, under their pin and in the list | backend + app |
| 17 | **Location history** (7 December 2026): each person's stops and the rides between them, by day, for 30 days. A ride ends where the person then stayed for 10 minutes. See [Location history](#location-history) | backend + app |

Not included, by the owner's choice: AirTag, Tile or other tracker tags.

Updates 11 to 17 are on the branch `feature/family-circle-v2`. Speed, places, alerts and history need the new
backend on the server first; with the old backend the app works as before and shows no speed and no places, and
the history panel says "History isn't switched on for this server yet."

## How it works (father and son)

1. **The father** opens Home → **Family Circle**, makes a Circle called "Family", and taps **Make an invite code**.
   The share sheet opens with a message that has the code.
2. **The son** signs in to his own account on his phone (he doesn't need to live in the unit), opens
   **Family Circle**, taps **Join with a code**, and enters the code. The app shows "Join Family?" first.
3. **The son turns on "Share my location".** The app first explains what will happen (Google requires this), then
   the phone asks for permission. He should choose **"Allow all the time"** (iPhone: **"Always"**).
4. **The father sees the son** on the map: where he is, when that was, and his battery.
5. **The son can turn sharing off** at any time. His pin disappears from the father's map within seconds, and his
   saved position is deleted.

Owners can remove people. Anyone can leave a Circle. When the last owner leaves, the longest member becomes the
owner. When the last member leaves, the Circle is deleted.

## Live view

Sending the position every few seconds all the time would empty the battery in about a day. So phones go live
**only while someone is watching**.

```
Father opens the map
   │  every 30 s: POST /api/location/watch
   ▼
Server: "son is live for the next 60 s"
   ├──▶ son's app open:   realtime event location.live ──▶ switches at once
   └──▶ son's app closed: answer to his next report (liveUntil) ──▶ switches within ~1 min / 100 m
                                   │
Son's phone sends every ~3 s ──────┘──▶ server ──▶ father's map: pin slides
```

- The father's map shows a red **Live** chip while live.
- After **10 minutes** live view pauses, with a **Watch live again** button.
- When the father closes the map, or his app goes to the background, the son's phone goes back to normal updates
  within about a minute.
- The son can see it happening: on Android the notification says "watching your location live right now", and on
  iPhone the blue location pill appears.
- If the son's phone loses signal while live, it goes back to normal 30 seconds after the last live time.

A faster start with the son's app closed (a silent push that wakes his phone) needs push notifications. That is
Phase 2 in the plan.

## Places and alerts

Added on 7 December 2026.

**Saving a place.** Under the map is the **Places** panel. Press and hold the map where the place is (a dashed
yellow circle appears), or tap **Add a place** and then **Use where I am now**. Give it a name (Home, School and
Work are one tap) and a size: 100, 250 or 500 m around the spot. Anyone in the Circle can save a place, up to 10
in a Circle. Whoever saved it, or an owner, can remove it.

**What everyone sees.** The place is a violet circle on the map with its name. A person inside it reads
"At School" under their pin and in the people list, and the place's row says "Here now: Mona".

**Alerts.** When someone who shares in the Circle arrives at a place or leaves it, everyone else in that Circle gets
"Mona arrived at School" or "Mona left School" in Notifications.

| Rule | Why |
|---|---|
| Arriving counts inside the circle; leaving counts a quarter of the radius past the edge (at least 50 m) | A phone standing at the edge wobbles a few metres, and would otherwise arrive and leave again and again |
| A rough position (worse than 100 m and worse than the place's size) is skipped | It cannot say which side of the edge the person is on |
| People already inside when a place is saved get no alert | They did not arrive |
| Turning sharing off, or leaving the Circle, forgets where the person was, with no alert | Not sharing means not telling |
| People can turn these alerts off: Notifications → "Family Circle: arriving and leaving places" | The same switch as every other kind |

**No push notifications yet.** An alert shows at once in an open app and waits in the Notifications inbox
otherwise. A closed phone does not buzz. Push notifications are Phase 2 in the plan.

**Speed.** The phone sends its speed with every position. Someone moving faster than a slow walk (about 3 km/h)
shows it, as "42 km/h", for two minutes after the position was taken. Standing still shows nothing. The speed is the
phone's own GPS reading: it can be a little off, and it is missing indoors or just after sharing starts.

## Location history

Added on 7 December 2026. The backend turns the positions a phone reports into two kinds of entry:

- a **stop**: the person stayed in one spot for 10 minutes or more;
- a **ride**: how they got from one stop to the next, with its way on the map, how far it was and the top speed.

**When a ride ends.** While someone is on the move, every position is a possible stopping point. If they move on
(more than 150 m), it is forgotten. If they are still within 150 m of it 10 minutes later, the ride ends there, at
the moment they got there, and a stop begins at that spot. That end location is what is saved. A stop ends, and
the next ride begins, with the first position more than 250 m away.

| Rule | Value | Why |
|---|---|---|
| A stop | 10 minutes within 150 m | The owner's rule: the ride ends where the person stayed 10 minutes |
| Leaving a stop | 250 m from it | GPS drifts indoors; a drift must not start a ride |
| A rough position | accuracy worse than 150 m is skipped | It cannot tell a stop from a move |
| A ride that goes nowhere | under 300 m is dropped; under 1 km and back where it began joins the stop again | A walk around the building is not a ride |
| A phone that went quiet | then turns up more than 1 km away, at driving speed | Counted as a ride without signal, not a stop |
| A ride's way | a point about every 40 m, at most 400 points | Enough to draw; small to store |
| Kept | 30 days | The plan's figure. One constant: `KEPT_DAYS` in `backend/src/circles/history.ts` |

A phone standing still sends nothing, so the saved rows catch up with the next position. Reading the history
fills the gap: someone whose phone has been quiet since they stopped reads as "there since 9:43". The same moment
is `hereSince` on a member, which the pin and the list show as "Here for 2 h 51 min" or "At School for 2 h 51 min".

**In the app.** Tap a pin, or "Where they've been" in the people list. The sheet shows that person: where they
are now and one day of history, newest first, with arrows for earlier days. Tapping a stop or a ride shows it on
the map: a cyan line with a dot at each end for a ride, a name tag for a stop. A stop inside a saved place reads
"At School"; anywhere else it reads "Stopped" (there is no address lookup). A ride reads "Ride" or "Walk" by its
speed. "Where I've been" shows your own, with **Delete my history**.

## Privacy rules

1. A person's location and battery are seen only by people in a Circle with them, and only in a Circle where they
   turned sharing on.
2. Nobody can turn sharing on for someone else, not even the Circle owner.
3. Positions and history are stored encrypted. Of positions, only each person's **latest** is kept; history is
   kept for 30 days.
4. Once someone shares in no Circle any more (they turned it off, left or were removed), or deletes their
   account, the saved position and the whole history are deleted.
5. The background task's login token can **only** send location reports, and signing out ends it.
6. A saved place's position and size are stored encrypted, like positions. Everyone in the Circle sees the
   Circle's places, and nobody outside it does.
7. Arriving and leaving alerts are sent only about people who share in that Circle, and only to that Circle.
8. History is saved only while the person shares in at least one Circle.
9. A Circle sees a member's history only from the moment they turned sharing on in that Circle, never what came
   before. People see their own history in full.
10. Anyone deletes their own history at any time ("Delete my history").

## Before testing: setup

### 1. Put the new backend on the server

The phone builds talk to `api-iot-2.ems-iot.com`. Deploy this branch's `backend/` the usual way
([on_server.md](on_server.md)). Without it, the screen says "Not available yet". The database migration runs by
itself when the backend starts.

### 2. The map server

The map needs no key. It is drawn from our own map server, `https://maps.ems-iot.com`
([production.md](production.md), "The map server"). Both of these should print `200`:

```
curl -s -o /dev/null -w '%{http_code}\n' https://maps.ems-iot.com/tiles/parklane.json
curl -s -o /dev/null -w '%{http_code}\n' https://maps.ems-iot.com/tiles/parklane/15/19227/13515.mvt
```

To use another server, set `EXPO_PUBLIC_MAPS_URL` (`frontend/.env.local`, and per build profile in `eas.json`).
The old `GOOGLE_MAPS_ANDROID_API_KEY` is no longer read: delete it from `.env.local` and from EAS
(`npx eas-cli@latest env:delete`) once the MapLibre build is in the store.

### 3. Development build

Background location and the map (MapLibre is native code) don't work in Expo Go: there the app opens and Family
Circle shows the list without a map. Make a development build and install it on both phones:

```
cd frontend
npx eas-cli@latest build --profile development --platform android
npx expo start --dev-client
```

Use **two Android phones** for now: iPhone builds need the Apple developer account.

## How to test on phones

| Step | Phone | Do this | Expect |
|---|---|---|---|
| 1 | A (father) | Home → Family Circle → make "Family" → Make an invite code → share | A code like `K7Q4-9MXD` |
| 2 | B (son) | Sign in with another account → Family Circle → enter the code → Join | "You joined Family" |
| 3 | B | Turn on Share my location → Continue → Allow all the time | The Android notification "Sharing your location" appears |
| 4 | A | Look at the map | Son's pin, "Seen just now", his battery, and the red **Live** chip |
| 5 | B | App open, walk around | On A, the pin slides every few seconds |
| 6 | B | Close the app, keep walking | Within about a minute, live continues |
| 7 | A | Close the map | Within about a minute, B's notification goes back to "Sharing your location" |
| 8 | A | Leave the map closed; B walks 200 m | The pin moves about once a minute (normal mode) |
| 9 | B | Turn sharing off | On A, the pin disappears within seconds |
| 10 | A | Remove the son from the Circle | B no longer sees the Circle |

Updates of 7 December 2026 (do these before step 9; the new backend must be on the server):

| Step | Phone | Do this | Expect |
|---|---|---|---|
| 11 | A | Zoom in on a street | Buildings stand up. Two fingers turn and tilt the map; the compass puts north back up |
| 12 | A | Drag the map up and down, then drag the page outside the map | The map moves and the page stays; outside the map the page scrolls |
| 13 | A | Press and hold the map near B, name it "School", 100 m, Save place | A violet circle "School" on both phones within seconds |
| 14 | B | Walk into the circle, then 100 m past its edge | On A: "… arrived at School", later "… left School" in Notifications; B's pin reads "At School" while inside |
| 15 | B | Ride in a car | On A: B's pin and row show a speed such as "42 km/h" |
| 16 | A | Remove the place | The circle disappears on both phones |

The map sheet and location history (7 December 2026; the new backend must be on the server):

| Step | Phone | Do this | Expect |
|---|---|---|---|
| 17 | A | Open Family Circle with B sharing | The map fills the screen, with a back ring and "Family Circle" at the top and a sheet at half height: the Circle's name, "2 people · 1 sharing", then People |
| 18 | A | Drag the sheet by its handle down, then all the way up; scroll its list | It rests at three heights. The list scrolls inside it and the map stays put |
| 19 | A | Type a place name in the sheet | The sheet goes all the way up and the field stays above the keyboard |
| 20 | B | Take a ride of a kilometre or more, then stay where you arrive for 12 minutes | — |
| 21 | A | Tap B's pin (or "Where they've been") | The map goes to B. The sheet shows B, "Here for 12 min", and today's history: "Stopped" since the arrival time, under it "Ride" with its times, distance and top speed, under that the stop it began from |
| 22 | A | Tap the ride, then the stop | The ride's way as a cyan line with a dot at each end, fitted above the sheet; then the stop's tag |
| 23 | A | Tap the arrow for the earlier day, then back; then the ring beside B's name | "Yesterday" (empty on the first day); then the Circle's panels again and the map on everyone |
| 24 | B | Family Circle → "Where I've been" → Delete my history → Yes, delete | B's list is empty, and so is B's history on A |
| 25 | B | Stop at a red light for 2 minutes during a ride | The ride is one entry: the short stop does not split it |
| 26 | B | Turn sharing off in every Circle, then on again | The earlier history is gone for everyone |

**Watch step 6 closely.** It hasn't been tested on a real phone yet: Android has to switch the update speed while
the app is closed. The app changes the running settings in place instead of restarting tracking, because Android
may refuse to restart location tracking from the background.

Also check the battery after a day of sharing with no one watching. It should be close to normal.

## API

All under `routes/circles.ts`. Details: [API_DOCUMENTATION.md](API_DOCUMENTATION.md#family-circle--routescirclests).
Types: `shared/contracts/circles.ts`.

| Method | Path | What |
|---|---|---|
| GET | `/api/circles` | My Circles, members, and the positions I may see |
| POST | `/api/circles` | Make a Circle |
| PATCH / DELETE | `/api/circles/:id` | Rename / delete (owners) |
| PUT | `/api/circles/:id/sharing` | My own sharing on or off |
| POST / GET | `/api/circles/:id/invites` | Make a code / codes not used yet (owners) |
| DELETE | `/api/circles/:id/invites/:inviteId` | Cancel a code (owners) |
| POST | `/api/circles/invites/check` | Which Circle a code is for |
| POST | `/api/circles/join` | Join with a code |
| DELETE | `/api/circles/:id/members/:userId` | Remove someone (owners), or leave (own id) |
| POST | `/api/circles/:id/places` | Save a place (anyone in the Circle; new) |
| DELETE | `/api/circles/:id/places/:placeId` | Remove a place (whoever saved it, or an owner; new) |
| POST | `/api/location/report` | The phone sends its position, speed and battery |
| POST | `/api/location/token` | The background task's narrow token |
| POST | `/api/location/watch` | The map is open: go live (new) |
| GET | `/api/circles/:id/members/:userId/history?from=&to=` | A member's stops and rides in a time window (new, 7 December 2026) |
| DELETE | `/api/location/history` | Delete my own history (new, 7 December 2026) |

A member in `GET /api/circles` and in `location.updated` also carries `hereSince`: since when they have been where
they are.

Realtime events: `location.updated` (someone moved), `location.live` (go live now, new), `circle.updated`
(re-read the Circles; also sent when a place is saved or removed), and `notification.new` for an arriving or
leaving alert (notification kind `circles`).

## Where the code lives

**Contract:** `shared/contracts/circles.ts`, and the events in `shared/contracts/events.ts`.

**Backend** (`backend/src/`):

| File | What |
|---|---|
| `ems/db.ts` | The migration: `circles`, `circle_members`, `circle_invites`, `member_locations`, triggers |
| `repositories/circles.ts`, `circleInvites.ts`, `memberLocations.ts` | The SQL |
| `circles/circles.ts` | Circles, members, sharing, invites, joining |
| `ems/db.ts` (the newest migration) | `circle_places`, `circle_place_presence` (who is inside which place), triggers |
| `repositories/circlePlaces.ts` | The SQL for places |
| `circles/places.ts` | Saved places, and the arriving and leaving alerts |
| `circles/location.ts` | Reports: checks, speed, encryption, who may see them |
| `ems/db.ts` (the newest migration) | `location_history`, `location_tracks`, `circle_members.sharing_since`, and the triggers that delete history when someone shares nowhere |
| `repositories/locationHistory.ts`, `locationTracks.ts` | The SQL for history: finished and open stops and rides, and where each person's tracking stands |
| `circles/history.ts` | Location history: the rules that turn positions into stops and rides (`advance()`), who may read them, forgetting |
| `circles/live.ts` | Live view: who is being watched, until when (in memory) |
| `routes/circles.ts` | The routes |
| `ems/auth.ts`, `repositories/tokens.ts` | The `location` token kind |
| `ems/accountDeletion.ts` | Leaving every Circle when an account is deleted |
| `test/circles.test.ts` | 23 tests, 5 of them on location history |

**App** (`frontend/`):

| File | What |
|---|---|
| `src/screens/CircleScreen/` | The screen: map, Live chip, places (`PlacesPanel.tsx`), sharing switch, people, invites, make or join; on a phone, the full-screen map with its sheet; one person and their history (`MemberDetail.tsx`) |
| `src/components/layout/BottomSheet.tsx` | The sheet over the map: rests at set heights, dragged by its handle and header, scrolling body. Any screen may use it |
| `src/features/circles/services/historyRules.ts` | History's wording and shapes: the day looked at, "Ride" or "Walk", times, distance, a ride's line and dots for the map |
| `src/features/circles/hooks/useMemberHistory.ts` | One member's history for one day; reads it again every minute for today |
| `src/features/circles/components/CircleMap.types.ts` | The map's props, the same for the phone's map and the web's stand-in |
| `src/features/circles/services/circlesApi.ts` | The API calls |
| `src/features/circles/services/backgroundTask.ts` | The background task (imported first in `index.ts`) |
| `src/features/circles/services/locationSharing.ts` | Permissions, start and stop |
| `src/features/circles/services/updateMode.ts` | Normal (every ~100 m / 1 min) and live (every ~3 s) updates |
| `src/features/circles/services/locationReport.ts` | One report, with speed and battery |
| `src/features/circles/services/circleRules.ts` | "Seen 5 min ago", battery colours, speed ("42 km/h"), which place someone is in, map camera and bounds, pin sliding, pin initials, accuracy halos and place areas |
| `src/features/circles/services/mapStyle.ts` | The MapLibre style: the Protomaps layers over our tiles, in the theme's `basemap*` colours, with buildings standing up when the map is tilted |
| `src/features/circles/services/mapEngine.ts` | Whether MapLibre is in this build (not in Expo Go) |
| `src/features/circles/hooks/` | `useCircles`, `useCircleInvites`, `useLocationSharing`, `useLiveWatch`, `useGlidingMembers` |
| `src/features/circles/components/CircleMap.tsx` | The map's entry: checks MapLibre is there, then loads `CircleMapView.tsx` (`.web.tsx`: none on the web) |
| `src/features/circles/components/CircleMapView.tsx` | The MapLibre map: camera (moved by `focus`, fitted into what `insets` leaves free), places, accuracy halos, a ride or stop from history (`highlight`), one marker per member (a tap opens them), press and hold to choose a spot |
| `src/features/circles/components/MemberPin.tsx` | A member's pin: initials in a gradient ring, battery mark, name, and a line with the place, the speed and "last seen" |
| `src/features/circles/components/PlaceTag.tsx` | A saved place's name on the map |
| `src/hooks/useNow.ts` | A clock for wording that goes stale ("Just now", a speed) |
| `src/features/circles/context/CirclesProvider.tsx` | Goes live on `location.live`; stops sharing on sign-out |
| `app.json` | The `expo-location`, `expo-task-manager` and `@maplibre/maplibre-react-native` plugins and the permission texts |
| `src/config/maps.ts` | The map server's address (`EXPO_PUBLIC_MAPS_URL`), the furthest zoom, the label language and the tilt (`pitch`) |
| `src/theme/colors.ts` | The map's colours (`basemap*`), the halo, the pin's name tag, saved places (`circlePlace*`), a place being made (`circleDraft*`), a ride from history (`circleTrail*`) and the sheet (`sheetFill`, `sheetHandle`) |

New packages: `expo-location`, `expo-task-manager`, `expo-battery`, `@maplibre/maplibre-react-native`,
`@protomaps/basemaps`. `expo-maps` and `app.config.js` (the Google key) were removed on 6 December 2026.

## The map

Since 6 December 2026 the map is our own: MapLibre draws it from `maps.ems-iot.com`, so iPhone and Android show
the same map, no build needs a Google key, and the areas people look at are not sent to Google or Apple. The
handoff with the server's addresses and rules is
[Family Circle map handoff to the mobile app.md](Family%20Circle%20map%20handoff%20to%20the%20mobile%20app.md).

| Part | How |
|---|---|
| Colours | The Protomaps `dark` layers with every colour replaced by a `basemap*` token in `src/theme/colors.ts`: navy land, darker water, roads in the app's blues. Change the look there |
| Left out | Shop and restaurant icons, road number shields, one-way arrows and house numbers, so the pins stand out (`HIDDEN_LAYERS` in `mapStyle.ts`) |
| Labels | English first (`language` in `src/config/maps.ts`); a place with only an Arabic name shows it. `ar` gives Arabic labels |
| Pins | `MemberPin`: initials in a ring (the Glass gradient; your own is cyan), a battery mark in the list's chip colours, the name, and under it "At School · 42 km/h · Just now" (each part only when it applies) |
| 3D buildings | The map opens leaning back 45° (`pitch` in `src/config/maps.ts`; `0` gives the flat map back) and buildings stand up from zoom 14 (`buildings_3d` in `mapStyle.ts`). Few buildings in Egypt have a height in OpenStreetMap, so the rest stand 7 m (`UNMEASURED_HEIGHT_M`) |
| Saved places | A violet round area per place with its name above the centre (`PlaceTag`); a place being made is a dashed amber circle. Press and hold the map to choose the spot |
| Touch | One finger pans, two zoom, turn and tilt. The compass shows once the map is turned. `dragPan` is set so that Android leaves a drag to the map. The map is no longer inside a scrolling page (see below); `onTouchingChange` stays for a map that is |
| Accuracy halo | A faint cyan disc `accuracyM` metres around each pin, moving with it |
| Opening view | Several people: fitted as a box with room for the pins. One spot: street level on it. Worked out once, so moving pins don't move the map |
| Zoom | To 18. The server's tiles stop at 15 and MapLibre stretches them |
| Credit | MapLibre's credit button stays on and shows "© OpenStreetMap" (the licence requires it). Never pass `attribution={false}` |
| Outside Egypt | The server has no tiles there: the pin shows on plain navy. The camera is not locked to Egypt |

Keep `@protomaps/basemaps` on major version 5 (it matches the server's tiles and fonts), and don't use MapLibre's
offline packs without asking: one pack is thousands of requests to the map server at once.

### The map and its sheet

Since 7 December 2026, in any build with the map and with at least one person on it, phones and tablets alike,
the map fills the whole screen and the rest of the screen is a sheet over it (`BottomSheet`), in the app's own navy
and type. Nothing in the theme changed; four colour tokens were added (`sheetFill`, `sheetHandle`, `circleTrail`,
`circleTrailEdge`).

| Part | How |
|---|---|
| Top | A back ring and "Family Circle" on navy discs, under the status bar. There is no bottom bar on this layout |
| Sheet heights | A peek (handle and header), 46% of the screen, and up to the top bar. Dragged by the handle or header; a tap on the handle steps to the next height. It opens at 46% |
| Sheet header | The Circle's name, "3 people · 2 sharing" and the Live chip; or the opened person's name, their line ("At School for 2 h 51 min") and a ring back to everyone |
| Sheet body | People first, then Places, Sharing, Invite, join or make another. Someone who has not turned sharing on gets Sharing first. A place being made comes to the top |
| One person | Tap a pin or "Where they've been": the map goes to them, the sheet shows them and their history (`MemberDetail`). Android's back button closes the person first |
| The map under it | People and rides are fitted into the part the top bar and the sheet (up to its half height) leave free (`insets`). The credit button and the compass sit under the top bar |
| Keyboard | Opening it draws the sheet all the way up, so the field stays in view |

On a tablet the layout is the same: the sheet is as wide as a phone and sits in the middle of the bottom edge,
and the side rail is not shown (the back ring leaves the screen). The first version kept tablets on the scrolling
page with the map in a panel; that was changed the same day, after it was seen on a Galaxy Tab S7+.

The scrolling page stays only where there is no map: a Circle with nobody on the map yet, Expo Go and the web
(no history panel there).

Not built yet: member photos (needs the API first), the compound's outline, and a web map (needs MapLibre GL JS and the server to allow the web app's address; in a
browser test of this style with MapLibre GL JS 5, Arabic labels came out unjoined and left to right, so a web map
needs that solved too).

**Not yet seen on a phone.** The code passes typecheck, lint and `npm run check:circles`, but MapLibre needs a
new development build, and nobody has made one from this change yet. Check on one Android phone and one iPhone:

- [ ] The build succeeds (React Native 0.88, MapLibre 11) and the map shows, with no Google key in the build.
- [ ] The Circle opens on its members; pins and halos slide when positions arrive; the disc's centre is the position.
- [ ] The map pans and zooms inside the scrolling page, and its corners are rounded.
- [ ] At zoom 17-18 in Cairo, streets and buildings stay sharp.
- [ ] Arabic names are joined and read right to left.
- [ ] The credit button shows "© OpenStreetMap".
- [ ] The colours read well in daylight: roads against land, labels against both.
- [ ] In airplane mode, an area already seen still shows.
- [ ] Expo Go: the app opens and Family Circle shows the list without a map.

Added on 7 December 2026 (seen only in a desktop browser preview of the style, not on a phone):

- [ ] Buildings stand up from street level and the labels stay readable over them.
- [ ] Dragging the map up and down moves the map, not the page, on Android and on iPhone.
- [ ] Two fingers turn and tilt the map; the compass appears and puts north back up.
- [ ] Press and hold drops the dashed circle; the saved place shows its name; pins stay on top of places.

## Checks run (18 November 2026)

| Check | Result |
|---|---|
| Backend typecheck (`npm run typecheck`) | passed |
| Backend tests (`npm test`) | 293 of 293 passed. `gateway-containers.test.ts` was left out: it hangs on this Windows machine with or without these changes |
| App typecheck (`npx tsc --noEmit`) | passed |
| App lint (`npx expo lint`) | passed |
| `npm run check:circles` | 7 of 7 passed |
| Android and web bundles (`npx expo export`) | built |
| Structure check | passed for every changed file (the root `package-lock.json` it flags was there before) |
| Screenshot comparison | not run |
| Real phones | **not yet** |

## Checks run (7 December 2026: 3D buildings, speed, places, touch)

| Check | Result |
|---|---|
| Backend typecheck (`npm run typecheck`) | passed |
| Backend tests | 299 of 299 passed, 18 of them in `circles.test.ts`. `gateway-containers.test.ts` was left out again: it hangs on this Windows machine |
| App typecheck (`npx tsc --noEmit`) | passed |
| App lint (`npx expo lint`) | passed |
| `npm run check:circles` | 16 of 16 passed |
| Android bundle (`npx expo export --platform android`) | built |
| Structure check (`check-structure.mjs --changed`) | no problems |
| The 3D style | drawn in a desktop browser (MapLibre GL JS) against the real map server: downtown Cairo and New Cairo |
| Screenshot comparison | not run: the map does not draw on the web, where the comparison runs |
| Real phones | **not yet** for these four updates |

## Checks run (7 December 2026: map sheet, "here for", location history)

| Check | Result |
|---|---|
| Backend typecheck (`npm run typecheck`) | passed |
| Backend tests | 304 of 304 passed, 23 of them in `circles.test.ts` (5 new, on history). `gateway-containers.test.ts` was left out again: it hangs on this Windows machine |
| App typecheck (`npx tsc --noEmit`) | passed |
| App lint (`npx expo lint`) | passed |
| `npm run check:circles` | 23 of 23 passed (7 new) |
| Android bundle (`npx expo export --platform android`) | built |
| Structure check (`check-structure.mjs --changed`) | no problems |
| Screenshot comparison | not run: the map layout needs the map, which does not draw on the web, where the comparison runs |
| Real phones | **not yet**. The sheet's drag, the keyboard, the map under it and the history rules against real GPS have not been seen on a phone |

## Limits

- **History is worked out from the positions the phone sends.** With the app closed that is about one a minute or
  every 100 m, so a ride's start and end can be up to a minute, or 100 m, off, and its way cuts corners.
- **A stop under 10 minutes is not saved**, by the rule. A ride with a shorter stop in it stays one ride.
- **A stop has no address.** It reads "At School" inside a saved place and "Stopped" anywhere else.
- **History starts when this backend goes on the server.** Nothing from before is filled in.
- **The history panel needs the map**, so the web app and Expo Go do not show it.
- **The map layout has no bottom bar and, on tablets, no side rail.** The back ring leaves the screen.

- **Arriving and leaving alerts do not buzz a closed phone.** They wait in Notifications until the app is opened.
  Push notifications (Phase 2) would fix this.
- **An alert comes with the next position**, so with the app closed and nobody watching it can be up to about a
  minute, or 100 m, late.
- **Speed** is the phone's own reading. It is missing indoors and when the phone has only a rough position.

- **Live view with the son's app closed** starts at his next normal update (up to about a minute, or 100 m), not at
  once. Push notifications (Phase 2) would fix this.
- **A force-closed app** on Android stops sharing until it is opened again. Life360 has the same limit.
- **Battery savers** on some Android phones (Samsung, Xiaomi, Huawei) can stop background apps.
- **The web app** shows the list only: no map, and it can't share its own location.
- **iPhone** needs the Apple developer account before it can be built and tested.
- **The Home screen** now has 9 tiles, so the last row has a single tile.

## Next steps

1. Test on two Android phones (the table above).
2. Commit the branch, then merge it when the Play Store update is ready to submit.
3. Store steps: Google Play's background location declaration with a short video, the Data safety form, and the
   privacy page (`backend/src/public/privacy.html`).
4. Put the backend with places, speed and history on the server, then test steps 11 to 26 on two phones.
5. Later: push notifications, so place alerts reach a closed phone (Phase 2 in the plan).
6. Before the store update: say in the privacy page and in Google Play's Data safety form that location history
   is kept for 30 days.
