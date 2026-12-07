# API documentation

This covers the **EMS device backend** (`backend/`), which the app calls at `EXPO_PUBLIC_DEVICE_BACKEND_URL` (production: `https://api-iot-2.ems-iot.com`). The CUBE Gateway has its own API, documented in [gateway/API.md](../gateway/API.md). The Parklane Assistant is an external service.

Health Passport (`/health/...`, plain JSON without the envelope below) is in [HEALTH_PASSPORT.md](HEALTH_PASSPORT.md#the-api-it-expects), and the clinic (`/api/clinic/...`) in [CLINIC.md](CLINIC.md).

The types named below are in [`shared/contracts`](../shared/contracts), which the app and the backend both import.

## Conventions

**Envelope.** Every JSON answer is one of:

```json
{ "ok": true, "data": … }
{ "ok": false, "error": { "code": "hub_offline", "message": "Your home hub is not available right now." } }
```

`ApiEnvelope<T>` and `ApiErrorCode` in `shared/contracts/envelope.ts` and `errors.ts`. Messages are written for residents and may be shown as they are.

**Errors.**

| Code | HTTP | Meaning |
|---|---|---|
| `bad_request` | 400 | The body or a field is wrong (also: a body that is not a JSON object, over 16 KB) |
| `unauthorized` | 401 | No token, a wrong one, an expired one, or a token of a kind this route does not take |
| `forbidden` | 403 | Allowed caller, refused action (an assistant token unlocking or opening a door, or disarming the alarm) |
| `not_found` / `no_home` | 404 | No such route, record or device; `no_home`: the account is not in a unit yet |
| `conflict` / `not_available` | 409 | Already exists, a device still busy, a brand not enabled on this hub, an action the device can't do |
| `flow_expired` | 410 | A linking flow older than 30 minutes, or someone else's |
| `rate_limited` | 429 | Too many requests (limits below) |
| `internal` | 500 | Anything unexpected; details stay in the server log |
| `hub_auth` / `ha_rejected` | 502 | The unit's Home Assistant refused the backend / a device or its cloud refused a command |
| `gateway_rejected` | 502 | The unit's CUBE gateway refused the backend's signed request, or a command (assistant tokens only) |
| `invite_expired` / `invite_used` | 410 | A family invite code that was real has run out (or its owner left), or someone already used it |
| `provisioning` / `hub_offline` / `not_configured` | 503 | The unit's hub is being set up / unreachable / a server setting is missing |
| `gateway_offline` | 503 | The unit's CUBE gateway didn't answer through its relay, or has no relay address (assistant tokens only) |

**Routing rules** (pinned by `backend/test/routing.test.ts`):
- A path with a method it does not take answers **404**, like an unknown path. There is no 405.
- Routes check the caller first: a protected path answers **401** without a valid token, whatever the method.
- Every answer, errors included, carries CORS headers (`Access-Control-Allow-Origin: CORS_ORIGIN`, default `*`) and `Cache-Control: no-store`. `OPTIONS` on any path answers **204**.
- The access log prints method, path, status and time, never the query string or bodies.

**Authentication.** `Authorization: Bearer <token>`. There are three kinds:

| Token | From | Accepted by |
|---|---|---|
| Session | `POST /api/auth/login` or `/register`; 30 days, 12 hours for doctors and desk staff | every resident route; the clinic's doctor and desk routes also check the role |
| Assistant | `POST /api/auth/assistant-token`; ≤ 12 hours, never longer than its session | `GET /api/home`, `GET /api/devices`, `GET /api/devices/:id`, `GET /api/rooms`, `POST /api/devices/:id/commands` only; every command audited, `lock.unlock`, `lock.open` and `alarm_control_panel.alarm_disarm` refused |
| Admin key | `ADMIN_API_KEY` | `/api/health` (open while no key is set) and `/api/admin/*` (off until a key is set) |

**Rate limits** (per IP before sign-in, per user after; one-minute windows, `backend/src/http/rateLimits.ts`): register and login 10, assistant token 20, device commands 60, starting a link flow 20, answering a flow step 60, refreshing accounts 6, creating rooms 20, gateway passes 20, gateway member checks 30 (per gateway), joining a unit or checking a code 10 (per account and per IP, together); invites 20 an hour. Behind `TRUST_PROXY=1` the IP is Cloudflare's `CF-Connecting-IP`, else the right-most `X-Forwarded-For` entry; IPv6 callers count per /64.

## Accounts — `routes/auth.ts`

| Method & path | Body | Answer |
|---|---|---|
| `POST /api/auth/register` | `{ email, password, name? }` (password 8–128 characters) | `SignedIn`: `{ user, token }`; `409 conflict` if the email is taken |
| `POST /api/auth/login` | `{ email, password }`; `email` is the account's email, or `ems` for the [default account](production.md#the-default-account) | `SignedIn`; `401` for a wrong email or password (same timing either way) |
| `POST /api/auth/logout` | — | `{ signedOut: true }`; revokes the session and its assistant tokens |
| `GET /api/auth/me` | — | `{ user }` (`User`, with `role`: `resident`, `doctor` or `clinic_staff`) |
| `POST /api/auth/assistant-token` | — | `AssistantToken`: `{ token, expiresAt }` |
| `POST /api/auth/logout-others` | — | `SignedOutOthers`: `{ revoked }`; every other session of the account ends (a lost phone), and their CUBE gateway access within five minutes |
| `POST /api/auth/change-password` | `ChangePassword`: `{ currentPassword, newPassword }` | `{ user }`; at least 10 characters, not the current one, not the email; the same session stays valid, the others end. 401 for a wrong current password |
| `POST /api/auth/delete-account` | `{ password }` | `{ deleted: true, clinicRecordsKept }`; deletes the signed-in resident's account and data (`ems/accountDeletion.ts`): sign-ins and live sockets, apartment membership, Health Passport data and files, invites; upcoming clinic visits are cancelled. Past clinic visits stay, and then the account row is kept with no name, email or usable password (`clinicRecordsKept: true`). 401 for a wrong password; 403 for staff accounts and the shared demo account |

**The shared demo account** (`EMS_DEFAULT_USERNAME`) cannot change its password, sign out its other sessions or be
deleted (403): everyone who tries the app signs in with it.

**Public pages** (no sign-in; strict CSP): `GET /privacy`, the privacy policy, and `GET /account/delete`, where an
account can be deleted without the app (Google Play asks for this address). The operator's name and contact come from
`LEGAL_OPERATOR_NAME` and `LEGAL_CONTACT_EMAIL` (`PRIVACY_POLICY_DATE` for the date); until both are set, `/privacy`
shows a draft notice. The texts are in `backend/src/public/`.

**Temporary passwords.** An account an admin created or reset has `user.mustChangePassword: true`. Until it changes
its password, every route except `GET /api/auth/me`, `POST /api/auth/logout` and `POST /api/auth/change-password`
answers 403 `password_change_required`.

## Sites and the inbox — `routes/sites.ts`, `routes/notifications.ts`

| Method & path | Who | Answer |
|---|---|---|
| `GET /api/sites/me` | resident in a unit | `{ site: SiteView, settings: SiteSettings }`; `404 no_home` without a unit |
| `GET /api/admin/sites` | admin | every site with its settings |
| `GET`, `PUT /api/admin/sites/:id/settings` | admin | `SiteSettings`; PUT takes any part (`SiteSettingsPatch`), `422 invalid` with `field` for a bad value |
| `GET /api/notifications?before=&limit=` | signed in | `NotificationPage`: newest first, `unread`, `next` for older ones |
| `POST /api/notifications/read` | signed in | `{ ids }` or `{ all: true }` → `{ unread }` |
| `GET`, `PUT /api/notifications/prefs` | signed in | `NotificationPrefs`; PUT `{ <kind>: boolean }`. A kind turned off is neither stored nor sent |

Realtime: `notification.new` `{ notification, unread }`. Errors may carry `field` (the input that was refused).
The kind `circles` is Family Circle's "arrived at" / "left" a saved place.
Notifications are kept 180 days.

## My Unit and Bills — `routes/unitFinance.ts`

Money is integer piastres (EGP × 100); dates are `YYYY-MM-DD` in the compound's zone. Finance is for the unit's owners.

| Method & path | Who | Answer |
|---|---|---|
| `GET /api/unit/overview` | resident in a unit | `UnitOverview`: details, `finance` (null for members), meters (this month vs last), documents with 2-hour signed URLs |
| `GET /api/unit/charges?group=bills\|installments` | owner | `Charge[]` with `paid`, `outstanding`, `status` (paid / partial / due / overdue / void) |
| `GET /api/unit/payments` | owner | `Payment[]` with server-issued `receiptNo` (`RCP-YYYY-NNNNN`) |
| `GET /api/unit/meters?months=12` | resident | readings, newest first |
| `GET /api/unit/documents/:id/file` | member, or a signed link | the file (`nosniff`) |
| `PUT /api/admin/units/:id/details` · `GET …/finance` | admin | details · everything plus the owner's summary |
| `POST /api/admin/units/:id/contracts` | admin | `{ kind, price, signedOn?, schedule?: { downPayment?, downPaymentDueOn?, installments, firstDueOn, everyMonths } }`: whole-pound installments, the last takes the remainder |
| `POST /api/admin/units/:id/charges` · `POST /api/admin/charges/:id/void` | admin | a bill (`INV-YYYY-NNNNN`) · cancel one with no payments |
| `POST /api/admin/units/:id/payments` | admin | `{ chargeId?, amount, paidOn, method, note? }`; never more than what is left on the charge |
| `PUT /api/admin/units/:id/meters` | admin | `{ readings: [{ meter, period, value, readOn? }] }` |
| `POST /api/admin/units/:id/documents?kind=&title=` · `DELETE /api/admin/documents/:id` | admin | the file as the body: PDF, PNG or JPEG, checked by its bytes, 10 MB |

## Visitors and parcels — `routes/visitors.ts`

| Method & path | Who | Answer |
|---|---|---|
| `GET`, `POST /api/visitors` · `POST /api/visitors/:id/revoke` | resident in a unit | the unit's passes; a new one follows the compound's rules (`422 invalid` with `field`) and holds a QR `code` (`PLV1.<id>.<token>`) |
| `GET /api/parcels` | resident | waiting parcels, then the last 30 days |
| `POST /api/security/visitors/check { code }` | `security` or admin | `GateCheck`: admit / exit / too_early / expired / revoked / used / unknown (records nothing) |
| `POST /api/security/visitors/:id/entry \| /exit { gate? }` | `security` or admin | only one gate can admit a pass; entry tells the unit |
| `GET /api/security/visitors/today` | `security` or admin | today's passes on the site |
| `GET`, `POST /api/security/parcels` · `POST …/:id/collect \| /return` · `GET /api/security/units` | `security` or admin | waiting parcels; log one (`PCL-YYYY-NNNNN`, the unit is told); hand over once; apartment names only |

Realtime: `visitor.updated`, `parcel.updated` to the unit's residents. Past passes are deleted after the compound's
`visitors.retentionDays` (90 by default).

## Maintenance, housekeeping and moving — `routes/requests.ts`

| Method & path | Who | Answer |
|---|---|---|
| `GET /api/requests/options?kind=maintenance\|housekeeping\|moving` | resident in a unit | `ServiceRequestOptions`: active categories, visit windows (`HH:MM-HH:MM`), first and last day, the emergency number (or null), time zone, apartment name |
| `GET`, `POST /api/requests` | resident in a unit | the unit's requests, newest first; a new one follows the compound's rules (`422 invalid` with `field`: `category`, `title`, `details`, `preferredDate`, `preferredWindow`) and gets `REQ-YYYY-NNNNN` |
| `POST /api/requests/:id/cancel` | any resident of the unit | only while `submitted` or `assigned` (`409 invalid_transition` after) |
| `POST /api/requests/:id/comments { note }` | any resident of the unit | not on a cancelled request |
| `POST /api/requests/:id/photos` (JPEG or PNG as the body, 5 MB) | any resident of the unit | up to 4 per open request; checked by its first bytes; sealed on disk |
| `GET /api/requests/photos/:id/file` | a resident of the unit, an admin, or a two-hour signed link | the photo |
| `GET /api/admin/requests?status=open\|…&kind=&site=` | admin | the queue: open first, urgent on top |
| `POST /api/admin/requests/:id/assign { technicianId, scheduledDate, scheduledWindow, note? }` | admin | books an active technician of the same compound; again to change the booking, until work starts |
| `POST /api/admin/requests/:id/status { status, note? }` | admin | `in_progress` (from assigned), `completed` (from assigned or in progress), `cancelled` (needs a note); only one of two people acting at once wins |
| `POST /api/admin/requests/:id/comments { note }` | admin | a message to the unit |
| `GET`, `POST /api/admin/technicians` · `PUT /api/admin/technicians/:id` | admin | technicians on record (not app accounts); the phone is sealed and shown to the resident once booked |
| `GET /api/admin/service-categories` · `PUT /api/admin/service-categories/:kind/:id { active }` | admin | which categories residents may choose |

Realtime: `request.updated` to the unit's residents. Management's steps and messages also go to their inbox
(kind `requests`). The request stays with the apartment when the person who made it deletes their account.

## Community — `routes/community.ts`

| Method & path | Who | Answer |
|---|---|---|
| `GET /api/community` | resident in a unit | `CommunityFeed`: live notices and alerts, upcoming events (with `rsvp`: going / open / soon / full / closed), the open poll, the last 5 closed polls, the compound's time zone |
| `POST /api/community/events/:id/rsvp { going }` | resident | places are counted inside one transaction (`409 conflict` when full; `409 invalid_transition` before registration opens or after it closes) |
| `POST /api/community/polls/:id/vote { optionId }` | resident | one vote per resident, changeable until the poll closes |
| `GET`, `POST /api/community/feedback { topic, message }` | resident | topic suggestion / concern / compliment / other, message 10–500 characters, sealed at rest; the list shows management's reply |
| `GET /api/admin/community` · `GET /api/admin/pictures` | admin | everything published (expired too) · the picture names the app ships |
| `POST /api/admin/community/announcements` · `PUT`, `DELETE …/:id` · `POST …/:id/expire` | admin | publishing tells residents (inbox kind `community`); `picture` must be one of the listed names |
| `POST /api/admin/community/events` · `PUT …/:id` · `POST …/:id/cancel { note? }` · `GET …/:id/attendees` | admin | a new event tells residents; a change of time or place, or a cancellation, tells those registered |
| `POST /api/admin/community/polls { question, closesAt, opensAt?, options }` · `POST …/:id/close` · `DELETE …/:id` | admin | 2–6 options, up to 90 days |
| `GET /api/admin/community/feedback?status=` · `POST …/:id/reply { reply }` · `POST …/:id/close` | admin | the reply goes to the resident's inbox |

Realtime: `community.updated` to the compound's residents whenever management changes something.

## Reports of AI answers — `routes/aiReports.ts`

Google Play's AI-Generated Content policy: anyone using the app flags an AI answer without leaving it, from the
Parklane Assistant (chat and voice) and Health Passport (spoken summaries, the AI's reading of a document). Types in
`shared/contracts/aiReports.ts`.

| Method & path | Who | Answer |
|---|---|---|
| `POST /api/ai-reports { source, reason, note?, excerpt }` | anyone; a session is optional | `AiReportReceipt` `{ id, receivedAt }`. `source` assistant / assistant_voice / health_summary / health_review, `reason` offensive / harmful / wrong / other, `note` up to 500 characters, `excerpt` (the AI's text) 1–4000 characters, both trimmed; `422 invalid` with `field` otherwise. Body up to 32 KB |
| `GET /api/admin/ai-reports?status=new\|reviewed` | admin | `AdminAiReportView[]`, new first, at most 300; without `status`, both |
| `POST /api/admin/ai-reports/:id/reviewed` | admin | the report, now `reviewed` (a second call keeps the first time); recorded in the admin log |

- **Signed in or not.** A live session links the report to the account and its apartment. A missing, expired,
  revoked or made-up token is taken as a guest's report (never `401`): it is then linked to no one, so nobody is
  named who could not be checked, and a report of harmful content is not lost because a sign-in ran out.
- **Privacy.** The excerpt can hold health information, so it is sealed at rest with the note, and neither is ever
  logged (the log says only that a report came in, with its source and reason). Deleting an account deletes the
  reports it sent; guests' reports name no one and stay.
- **Limits.** 10 an hour per account (per address for a guest), and 30 an hour per address for everyone together.
- The admin dashboard lists them under **AI reports** (`admin/pages/ai-reports.js`).

## Amenities — `routes/amenities.ts`

| Method & path | Who | Answer |
|---|---|---|
| `GET /api/amenities` | resident in a unit | `AmenityOptions`: active amenities, the days that can be booked, the time zone |
| `GET /api/amenities/:id/slots?date=YYYY-MM-DD` | resident | each slot's places left (shared) or 1 / 0 (exclusive), whether it is the apartment's, whether it has started |
| `POST /api/amenities/:id/bookings { date, start, people }` | resident | `BK-NNNNN`; `409 slot_taken` when there is no room, the court is taken, or the apartment already has that slot. Checked in one transaction, and the database refuses a second booking of an exclusive slot or of the same slot by one apartment |
| `GET /api/amenities/bookings` · `POST /api/amenities/bookings/:id/cancel` | anyone in the apartment | until the amenity's cut-off before the start |
| `GET`, `POST /api/admin/amenities` · `PUT /api/admin/amenities/:id` | admin | the catalogue; switching one off stops new bookings and keeps those made |
| `GET /api/admin/amenities/:id/bookings?date=` · `POST /api/admin/amenity-bookings/:id/cancel { note }` | admin | a day's bookings with apartment names; a cancellation tells the apartment |

Realtime: `amenity.updated` to the compound's residents on every booking or cancellation. Deleting an account
cancels that person's bookings that haven't started.

## Parking — `routes/parking.ts`

The parking rules (`backend/src/parking/engine/`, ported from the app) run on the server. Each request is one SQLite
transaction: load what a rule can touch, run the due rules (no-shows, overdue visits, charging windows), run the
step, write back only what changed. A rule's refusal is `409 parking_refused` with the rule's code in `field`
(`space-unavailable`, `guest-limit`, `stale`, `checked-in`, …). Pass and invitation tokens are never stored, only
their hashes; the server re-creates them from its key for the people allowed to see them.

| Method & path | Who | Answer |
|---|---|---|
| `GET /api/parking/snapshot` | resident in a unit | the store as the apartment may see it: the layout and live occupancy, its own bookings (90 days) with their passes and links (`displayToken`, `inviteToken`), other apartments' open bookings as bay and time only, `me`, `inviteBase`, `securityPhone` |
| `POST /api/parking/search { kind, start, end, connectorType?, chargingStart?, chargingEnd? }` | resident | bays and whether each is free for that time (times in ms) |
| `POST /api/parking/reservations` | resident | a booking for a guest (or the resident's own EV); the apartment and person come from the session |
| `POST /api/parking/reservations/:id/cancel \| replace-pass \| reassign \| share \| plug-in \| stop \| extend \| edit` | anyone in the apartment | the apartment's bookings only (`404` otherwise); `extend` and `edit` take `expectedVersion` |
| `POST /api/parking/notifications/read` · `GET`, `POST /api/parking/vehicles` · `DELETE …/:id` | resident | up to 5 vehicles; one with an open booking can't be removed |
| `GET /api/parking/pass/:token` · `POST …/plate \| help \| plug-in \| stop` | the visitor (no account; the link is the key) | that booking only, with its QR while it can open a gate; rate limited per address |
| `GET /parking/pass/:token` | the visitor | the pass page (`no-store`, `no-referrer`, strict CSP) |
| `GET /api/security/parking` | `security` or admin | gates, expected arrivals, who is inside, upcoming visits, bays, chargers, open alerts |
| `POST /api/security/parking/scan { code, gateId, direction }` | `security` or admin | the gate's decision; only one scan admits a pass |
| `POST /api/security/parking/reservations/:id/entry \| exit { gateId, reason, plate? }` · `…/moved-out \| reassign \| stop-charging` | `security` or admin | by hand, with a reason (plates checked) |
| `POST /api/security/parking/spaces/:id/occupancy \| serviceability { state, note }` · `…/chargers/:id/fault \| restore` · `…/alerts/:id/resolve` | `security` or admin | |

Realtime: `parking.updated` to the compound's residents after any change. The rules' alerts go to the inbox (kind
`parking`): the owner's to the resident who booked, operator alerts to `security` and admin accounts. A sweep runs
the due rules every minute. Deleting an account cancels that person's upcoming bookings (the pass and link stop
working) and keeps past ones as the gate's log without them.

## Quarter-hour series and weather — `routes/series.ts`, `routes/sites.ts`

Readings are stored one per quarter hour (`slot = floor(epoch ms / 900 000)`). Rows may be written ahead (the
generator fills through 2029), but **no query reads a slot after now**, so one new reading per series appears every
15 minutes by itself. Answers carry `source` (`simulated` for a demo compound, `live` otherwise).

| Method & path | Who | Answer |
|---|---|---|
| `GET /api/sites/me/bms/latest` | resident in a unit | `BmsLatest` (power, solar, MDB, generator, water and pumps, air, fans, internet, cameras, elevator, gates, fire panel, any non-safety fault, health) or `null`; `Cache-Control: private, max-age=<seconds to the next quarter>`, `ETag` (a match gets `304`) |
| `GET /api/sites/me/bms/series?metrics=kw,co2&from&to&bucket=15m\|1h\|1d` | resident | average, min and max per bucket (days follow Cairo's calendar), at most 2,000 points; metrics `kw kwh solar_kw grid_cost co2 temp humidity net_down ping water_tank` |
| `GET /api/units/me/energy/latest` | resident | `EnergyLatest`: this quarter hour and today since midnight, by lighting, AC, media and other; or `null` |
| `GET /api/units/me/energy/series?…` | resident | metrics `total lighting ac media other` (kWh per quarter hour, averaged per bucket) |
| `GET /api/admin/sites/:id/bms/latest` | admin | the compound's latest reading |
| `GET /api/weather` | resident | `{ temperatureC, symbol, updatedAt, credit }` from MET Norway, or `null` while `WEATHER_CONTACT` is unset |

Realtime: `bms.reading` to the compound's residents and `energy.reading` to the apartment's members when a new
quarter hour becomes current (a timer re-aligned at every tick).

Generator: `node scripts/generate-series.ts --site <demo site> [--create "Name" --demo-units N] --from 2026-01-01
--to "2029-12-31 23:45" --seed 42 --units all [--yes-i-am-sure]`. It writes only to a demo site, refuses a database
with real residents without `--yes-i-am-sure` (checked before anything is written), and never writes an alarm.

## Scenes and automations — `routes/home.ts`

| Method & path | Who | Answer |
|---|---|---|
| `GET /api/home/scenes` · `POST /api/home/scenes/:id/activate` | resident (assistant tokens may read) | the scenes in the apartment's Home Assistant (hidden or disabled ones left out); activating calls `scene.turn_on` only |
| `GET /api/home/automations` · `PATCH /api/home/automations/:id { action: enable \| disable \| run }` | resident | `automation.turn_on`, `turn_off` or `trigger` only; anything else is `404` or `422` |

## The home — `routes/home.ts`

| Method & path | Body | Answer |
|---|---|---|
| `GET /api/home` | — | `Home`: `{ unit, hub: { status, haVersion, lastSeen }, rooms, deviceCount }`. A failed setup shows as `provisioning`. `404 no_home` until the resident is in a unit |
| `GET /api/devices` | — | `Device[]`: kind, room, capabilities with their values, sensors, pending command, last error |
| `GET /api/devices/:id` | — | `Device`; another unit's device is `404` |
| `POST /api/devices/:id/commands` | `CommandRequest`: `{ capability, action, value?, entityId? }` | the `Device` as the hub then reports it |
| `PATCH /api/devices/:id` | `{ name?, roomId? }` | the renamed or moved `Device` (session only) |
| `GET /api/rooms` | — | `Room[]` |
| `POST /api/rooms` | `{ name }` | the new `Room` (session only) |

**The unit's CUBE gateway, for the assistant** (`backend/src/gateway/`). With an assistant token, `GET /api/devices`
also lists the devices on the unit's CUBE gateway, with ids `gw.<device id>`, `integration: "cube_gateway"`, and each
capability's `entityId` set to the gateway's capability key. `GET /api/devices/gw.…` and `POST /api/devices/gw.…/commands`
reach the gateway through its relay address. Every request carries its own token, signed with the backend's gateway key.
The token names the gateway, the resident, and the exact method and path, lasts a minute and works once
(`ems/gatewayAccess.ts` `deviceCallToken`). Only these commands are sent, and only when the device lists the matching
gateway command: power `on`/`off`/`toggle`, brightness `set`, color_temp `set`, color `set`, climate
`set_temperature`/`set_mode`/`set_fan_mode`, cover `open`/`close`/`stop`/`set_position`, fan `set_percentage`, and
media `play`/`pause`/`play_pause` (pause when playing, else play)/`next`/`previous`/`set_volume` (0–1)/`volume_up`/
`volume_down`/`mute`/`select_source`. A gateway device's `can…` flags come from the commands it lists (`canPlay` from
`media_play`, `canVolumeStep` from `volume_up` and `volume_down`…); what the gateway has no command for (presets,
swing, tilt, sound modes, shuffle, repeat, stop) is false, null or empty. Each one is audited with `hub_id`
`gw:<gateway id>`. A gateway that doesn't answer keeps its devices in the list as last seen, with `online: false`. The
app's own session never sees these devices: the app talks to its gateway directly.

**Capabilities** (`shared/contracts/home.ts`, built in `backend/src/ha/mapping.ts` from each entity's
`supported_features` bits and attributes). A capability lists only what the entity reports it can do: a `can…` flag
that is false, a null value or an empty list means "not on this device", and the matching command is refused with
`409 not_available` before Home Assistant hears of it.

| Home Assistant domain | Capabilities |
|---|---|
| `light` | `power`; `brightness`, `color_temp`, `color` from its colour modes; `option` (role `effect`, label "Effect") with the EFFECT bit |
| `switch`, `input_boolean`, `siren` | `power` |
| `fan` | `power`; `fan` with any of SET_SPEED (`percentage`, `percentageStep`), PRESET_MODE, OSCILLATE (`oscillating`), DIRECTION (`direction`) |
| `cover` | `cover`: `canPosition`, `canStop`, tilt (`tilt`, `canTilt` = OPEN/CLOSE_TILT, `canSetTilt` = SET_TILT_POSITION) |
| `climate` | `climate`: `target` (TARGET_TEMPERATURE), `targetLow`/`targetHigh` (TARGET_TEMPERATURE_RANGE), fan modes, presets, swing modes, `targetHumidity` (TARGET_HUMIDITY; `minHumidity`/`maxHumidity` default 30/99), `currentHumidity` |
| `lock` | `lock`, with `canOpen` (OPEN: unlatch) |
| `media_player` | `power` (TURN_ON / TURN_OFF); `media`: volume, mute, sources, sound modes, shuffle, repeat, `canPlay`/`canPause`/`canStop`/`canNext`/`canPrevious`, `canVolumeStep` (VOLUME_STEP or VOLUME_SET) |
| `vacuum` | `vacuum`: `battery` (older integrations' BATTERY bit; current Home Assistant reports it as a sensor), fan speeds, `canPause`/`canStop`/`canReturn`/`canLocate`/`canSpot` |
| `humidifier` | `power`; `humidifier`: target (min/max default 0/100), modes (MODES) |
| `water_heater` | `power` (ON_OFF); `water_heater`: target (TARGET_TEMPERATURE), operation modes (OPERATION_MODE), `away` (AWAY_MODE) |
| `valve` | `valve`: `canPosition`, `canStop` |
| `alarm_control_panel` | `alarm`: `modes` from the ARM_HOME / ARM_AWAY / ARM_NIGHT / ARM_VACATION / ARM_CUSTOM_BYPASS bits; `codeRequired` when the panel has a `code_format` |
| `lawn_mower` | `mower`: `canPause`, `canDock` |
| `remote` | `power`; `option` (role `activity`, label "Activity") with the ACTIVITY bit |
| `select`, `input_select` | `option` (role `setting`) |
| `number`, `input_number` | `number`: min, max, step, unit |
| `button`, `input_button` | `press` |

A device's **settings** (Home Assistant `config` entities: child lock, power-on behaviour, LED brightness…) come after
its everyday controls with `advanced: true`; the app keeps them under "More settings". They never decide the device's
`kind`, and a command without `entityId` goes to the everyday control of that type first. Diagnostic, hidden and
disabled controls are left out. Kinds, most specific first: `alarm`, `climate`, `water_heater`, `humidifier`,
`vacuum`, `mower`, `lock`, `valve`, `cover`, `media`, `fan`, `light`, `switch`/`plug`; else `sensor` or `other`.

Commands, by capability (checked against `backend/src/ha/commands.ts`; each becomes exactly one Home Assistant service
with fixed data keys, numbers clamped, choices checked against the entity's own list):

| Capability | Actions (value) → service |
|---|---|
| `power` | `on`, `off`, `toggle` → `turn_on` / `turn_off` / `toggle` (a water heater's toggle is `turn_on` or `turn_off`: it has no toggle service) |
| `brightness` | `set` (0–100; 0 turns off) |
| `color_temp` | `set` (kelvin, clamped to the light's range) |
| `color` | `set` (`{ h: 0–360, s: 0–100 }`) |
| `climate` | `set_temperature` (clamped), `set_temperature_range` (`{ low, high }`, clamped, low ≤ high → `set_temperature` with `target_temp_low`/`high`), `set_mode`, `set_fan_mode`, `set_preset` → `set_preset_mode`, `set_swing_mode`, `set_humidity` (whole %, clamped) |
| `cover` | `open`, `close`, `stop`, `set_position` (0–100), `open_tilt`, `close_tilt`, `stop_tilt` (needs `canTilt` and `canStop`), `set_tilt` (0–100) → `set_cover_tilt_position` |
| `lock` | `lock`, `unlock`, `open` (unlatch; needs `canOpen`). `unlock` and `open` are audited and refused for assistant tokens |
| `fan` | `set_percentage` (0–100), `set_preset`, `set_oscillating` (boolean) → `oscillate`, `set_direction` (`forward` / `reverse`) |
| `media` | `play`, `pause`, `play_pause` (needs both), `stop`, `next`, `previous`, `set_volume` (0–1), `volume_up`, `volume_down`, `mute` (boolean), `select_source`, `select_sound_mode`, `set_shuffle` (boolean) → `shuffle_set`, `set_repeat` (`off` / `one` / `all`) → `repeat_set` |
| `press` | `press` |
| `option` | `select` (one of `options`) → `select.select_option` / `input_select.select_option`, a light's `turn_on { effect }`, a remote's `turn_on { activity }` |
| `number` | `set` → `set_value`, clamped and rounded to the step |
| `vacuum` | `start`, `pause`, `stop`, `return_to_base`, `locate`, `clean_spot`, `set_fan_speed` (one of `fanSpeeds`) |
| `humidifier` | `set_humidity` (whole %, clamped), `set_mode` |
| `water_heater` | `set_temperature` (clamped), `set_mode` → `set_operation_mode`, `set_away` (boolean) → `set_away_mode` |
| `valve` | `open` → `open_valve`, `close` → `close_valve`, `stop` → `stop_valve`, `set_position` (0–100) → `set_valve_position` |
| `alarm` | `arm` (`{ mode, code? }`, mode one of `modes`) → `alarm_arm_<mode>`; `disarm` (`{ code? }`) → `alarm_disarm`. Both audited; `disarm` refused for assistant tokens |
| `mower` | `start` → `start_mowing`, `pause`, `dock` |

**Safety.** Audited for every caller: `lock.unlock`, `lock.open`, `alarm_control_panel.alarm_disarm` and every
`alarm_control_panel.alarm_arm_*`; every assistant command is audited too. Refused (`403 forbidden`) to assistant
tokens: `lock.unlock`, `lock.open` and `alarm_control_panel.alarm_disarm`: a door opens and the alarm goes off only
with the resident's own tap. An alarm code is text of 1–32 characters. It goes to Home Assistant only and is never
stored, logged or audited. A panel with `codeRequired` refuses `disarm` without one (`400`). Arming passes the code when
given; panels that want it only to disarm (Home Assistant's `code_arm_required: false`) arm without it, and Home
Assistant answers a wrong or missing code with `502 ha_rejected`.

The contract has no flag for a few actions, so these are sent and Home Assistant decides: `vacuum start`, `mower
start`, `valve open`/`close`, `cover open`/`close`. With TARGET_TEMPERATURE_RANGE, `targetLow`/`targetHigh` can be
null outside `heat_cool`; the range is then refused until the device reports one.

A command is pushed as `pending` to every open app, then the device's reported state follows. Reads keep serving the last known state while the hub is offline.

## Linking brand accounts — `routes/accounts.ts`

All need the session token.

| Method & path | Body | Answer |
|---|---|---|
| `GET /api/accounts/integrations` | — | `IntegrationOption[]`: `id`, `name`, `method` (`credentials`, `qr`, `oauth`), `hint`, `available` |
| `GET /api/accounts` | — | `LinkedAccount[]` |
| `POST /api/accounts/flows` | `{ integration }` | `FlowStep`: `form` (typed, labelled fields), `menu`, `external` (open `url`), `progress`, `done` or `abort` |
| `GET /api/accounts/flows/:id` | — | the current `FlowStep` |
| `POST /api/accounts/flows/:id` | `{ data }` | the next `FlowStep` |
| `DELETE /api/accounts/flows/:id` | — | `{ cancelled: true }` |
| `POST /api/accounts/refresh` | — | `{ refreshed, failed: [{ id, brand, message }] }`: reloads every account, picking up devices added in brand apps |
| `POST /api/accounts/:id/reconnect` | — | `{ step }`: the brand's "sign in again" flow, or `null` when a reload was enough |
| `POST /api/accounts/:id/reload` | — | `{ reloaded: true }` |
| `DELETE /api/accounts/:id` | — | `{ removed: true }`; its devices leave the home |
| `GET /api/accounts/oauth/auth/external/callback` | (browser redirect from a brand) | `302` to `APP_RETURN_URL?result=ok|error|expired&flow=…`; carries no EMS token |

## Operations — `routes/ops.ts`

All need `Authorization: Bearer <ADMIN_API_KEY>`, or the session of an EMS account with the `admin` role that has
chosen its own password (the admin dashboard at `/admin` signs in this way). A resident's session gets 403. Changes
are logged with who made them.

| Method & path | Body | Answer |
|---|---|---|
| `GET /api/health` | — | `{ status: 'ok' }` |
| `GET /api/admin/features` | — | `{ gatewayContainers }`: whether this server makes each unit's CUBE gateway (`GATEWAY_RELAY_ENROLL_TOKEN` set) |
| `GET /api/admin/units` | — | units, each with its `hub` and `gatewayContainer` |
| `POST /api/admin/units` | `{ name, building?, provision?, gateway? }` | the unit with its `hub` and `gatewayContainer`. Provisions a Home Assistant container unless `provision: false`, and starts its CUBE gateway when the server makes them, unless `gateway: false` |
| `DELETE /api/admin/units/:id` | — | `{ deleted: true }`; removes its Home Assistant and gateway containers, keeping their data (`/config` folder, gateway volume) |
| `POST /api/admin/units/:id/provision` | — | the hub; starts or retries provisioning |
| `POST /api/admin/units/:id/gateway` | `{ update? }` | the `gatewayContainer`. Starts the unit's gateway, or retries one that failed, or starts a removed one again with the same id and devices. With `update: true`, pulls the image again and recreates it with the same settings. 409 `conflict` when another gateway (a box at home) is linked; 503 `not_configured` when the server makes none |
| `DELETE /api/admin/units/:id/gateway` | — | `{ removed }`; stops and removes the container and unlinks it. Its volume and id are kept |
| `POST /api/admin/units/:id/members` | `{ email, role? }` | `{ unitId, user, role }`; puts an existing account in the unit (`owner` or `member`) |
| `DELETE /api/admin/units/:id/members/:userId` | — | `{ removed }`; takes a resident out of the unit |
| `GET /api/admin/units/:id` | — | the unit with its `hub`, `gateway`, `gatewayContainer` and `members` (`userId, name, email, role, since`) |

`gatewayContainer` is the gateway the server runs for the unit, or `null`: `{ unitId, gatewayId, containerName, port,
status, lastError }`. `status` is `provisioning` (starting, until it has checked in and answers through the relay, up
to three minutes), `running`, `failed` (`lastError` says why) or `removed`.
| `GET /api/admin/users?q=` | — | accounts matching name or email (newest first, 200 at most), each with `role`, `mustChangePassword` and its `unit` |
| `POST /api/admin/users` | `{ email, name?, role?, unitId?, unitRole? }` | `{ user, temporaryPassword, unitId }`; `role` is `resident` (default) or `admin`; the temporary password is shown only here |
| `POST /api/admin/users/:id/reset-password` | — | `{ temporaryPassword }`; signs the account out everywhere; it must choose a new password |
| `GET /api/admin/clinic` | — | `{ specialties, doctors }`: every specialty (`id, en, ar, doctors`) and every doctor, active or not, with sign-in `email`, `mustChangePassword` and weekly `schedule` (`routes/clinic.ts`, the dashboard's Clinic tab) |
| `POST /api/admin/clinic/specialties` | `{ en, ar? }` | the specialty; its `id` comes from the English name (`General Medicine` → `general-medicine`); 409 when it exists |
| `POST /api/admin/clinic/doctors` | `{ email, name, specialtyId, consultationMinutes?, nameAr?, title?, titleAr?, bio?, bioAr?, yearsExperience?, feeEgp?, languages?, schedule? }` | `{ doctor, temporaryPassword }`: a `doctor` account, its profile and its weekly hours (`[{ weekday 0–6, start, end }]`, no overlaps, each long enough for one visit), saved together or not at all. The doctor replaces the password at the first sign-in to the clinic web app |
| `PATCH /api/admin/clinic/doctors/:id` | any of those fields but `email` | the doctor; only the fields sent change; a new `schedule` replaces the old one and does not move booked appointments |
| `POST /api/admin/clinic/doctors/:id/active` | `{ active }` | the doctor; inactive doctors leave the residents' directory and cannot use the clinic web app; booked appointments stay |
| `GET /api/admin/hubs` | — | all hubs |
| `POST /api/admin/hubs` | `{ unitId, baseUrl, token }` | attaches a separately run Home Assistant (address inside `HA_ALLOWED_NETWORKS`) |
| `GET /api/admin/gateways` | — | the CUBE gateways attached to units, with `lastSync` |
| `POST /api/admin/gateways` | `{ unitId, gatewayId, secret, url? }` | attaches a CUBE gateway to a unit; `secret` (32+ characters) is the one the gateway was started with (`CUBE_EMS_SECRET`), `url` its https relay address |
| `DELETE /api/admin/gateways/:id` | — | `{ deleted }` |

## The resident's apartment — `routes/unit.ts`

App sessions only (`backend/src/ems/membership.ts`). Joining a unit gives an account both the unit's brand-account
devices (Home Assistant) and its CUBE gateway (passes go only to members); removing a member ends both, Home Assistant
at once and the gateway at its next member check.

| Method & path | Body | Answer |
|---|---|---|
| `GET /api/unit` | — | `MyUnit`: `{ unit, role, members }`; members' emails only for owners; 404 `no_home` without a unit |
| `POST /api/unit/invites` | `{ role? }` | `UnitInvite`: `{ id, code, link, role, expiresAt }`; owners only; single use, 24 hours, at most 10 open per unit. `link` is `${PUBLIC_URL}/join#<code>` (null without `PUBLIC_URL`) |
| `GET /api/unit/invites` | — | `OpenUnitInvite[]` (`{ id, role, invitedBy, createdAt, expiresAt }`, newest first): invites nobody has used yet; owners only. Codes are never shown again |
| `DELETE /api/unit/invites/:id` | — | `OpenUnitInvite[]` still open; owners only; 404 if already used or cancelled. The code stops working at once |
| `POST /api/unit/invites/check` | `{ code }` | `UnitInvitePreview`: `{ unit: { name, building }, invitedBy, role, expiresAt, alreadyMember }`, without joining. Refused like join |
| `POST /api/unit/join` | `{ code }` | `MyUnit`; 422 `invalid` (no such code), 410 `invite_expired` / `invite_used`, 409 `conflict` (already in another unit). A code for your own unit answers with it and isn't used up. Owners get an `account` notification |
| `DELETE /api/unit/members/:userId` | — | `MyUnit`; owners only, not themselves |

`code` may be typed loosely (any case, spaces) or be a whole pasted invite message or link. An invite works only while
the owner who made it is still an owner of that unit: a trigger deletes an owner's unused invites when they leave, move
or become a member. Codes are stored as a keyed hash (`sign()`), and an invite's `id` is its row number, unrelated to
the code. Changes to the unit (join, removal, invites) send the realtime event `unit.updated` to its members, and to a
removed member. `GET /join#<code>` (and `/join/<code>`) is a static public page with an "Open in the Parklane app"
button (`parklane://join/<code>`), the store link and the code; it looks nothing up, and `/join/…` paths are logged
without the code.

## Family Circle — `routes/circles.ts`

Location and battery sharing between accounts, like Life360 (`backend/src/circles/`,
`docs/plans/FAMILY_CIRCLE_PLAN.md`, types in `shared/contracts/circles.ts`). A Circle is not tied to a unit: its maker
is its owner and invites anyone with an account. Each member turns their own sharing on or off per Circle (off when
they join); a member's `location` and `battery` are filled only in Circles where they share. App sessions only, except
`POST /api/location/report`.

| Method & path | Body | Answer |
|---|---|---|
| `GET /api/circles` | — | `Circle[]`: `{ id, name, role, sharing, members, places }` (my role and sharing); members `{ userId, name, role, you, since, sharing, location, battery }`, where `location` is `{ lat, lng, accuracyM, at, speedMps }` (`speedMps`: metres a second, or null when the phone gave none); `places` are `CirclePlace[]`: `{ id, name, lat, lng, radiusM, addedBy, createdAt, removable }`, oldest first |
| `POST /api/circles` | `{ name }` | `Circle`; the maker is its owner. 409 `conflict` when already in 10 Circles |
| `PATCH /api/circles/:id` | `{ name }` | `Circle`; owners only |
| `DELETE /api/circles/:id` | — | `{ deleted: true }`; owners only |
| `PUT /api/circles/:id/sharing` | `{ sharing: boolean }` | `Circle`; my own sharing only. Sharing nowhere deletes my saved position |
| `POST /api/circles/:id/invites` | — | `CircleInvite`: `{ id, code, expiresAt }`; owners only; single use, 24 hours, at most 10 open, 20 members |
| `GET /api/circles/:id/invites` | — | `OpenCircleInvite[]` (`{ id, invitedBy, createdAt, expiresAt }`, newest first); owners only |
| `DELETE /api/circles/:id/invites/:inviteId` | — | `OpenCircleInvite[]` still open; owners only |
| `POST /api/circles/invites/check` | `{ code }` | `CircleInvitePreview`: `{ circle: { name, members }, invitedBy, expiresAt, alreadyMember }`. Refused like join |
| `POST /api/circles/join` | `{ code }` | `Circle`; 422 `invalid`, 410 `invite_expired` / `invite_used`, 409 `conflict` (Circle full, or 10 Circles) |
| `DELETE /api/circles/:id/members/:userId` | — | `Circle[]` (mine); owners remove others, anyone removes themselves (leaving). The last owner leaving makes the longest member owner; the last member leaving deletes the Circle |
| `POST /api/circles/:id/places` | `NewCirclePlace`: `{ name (up to 40), lat, lng, radiusM (50–2000) }` | `Circle` with the place in it; anyone in the Circle. 400 `bad_request` for a bad value, 409 `conflict` at 10 places. Sharing members already inside are marked inside without an alert. 30 an hour |
| `DELETE /api/circles/:id/places/:placeId` | — | `Circle` without it; whoever saved the place, or an owner (403 otherwise) |
| `POST /api/location/report` | `LocationReport`: `{ points: LocationPoint[] (1–200), battery }` | `LocationReportResult`: `{ accepted, sharing, liveUntil }`. A point may carry `speedMps`, metres a second (capped at 300; missing or negative is stored as unknown). Session or `location` token. `sharing: false` (shares nowhere, nothing saved) tells the phone to stop; `liveUntil` (ms, or null) tells it to send fast updates until then (live view). Points with accuracy worse than 1 km, more than 2 minutes ahead or older than 24 hours are dropped; only the newest point is kept, and only if newer than the saved one. 40 a minute |
| `POST /api/location/watch` | `{ circleId }` | `LiveWatch`: `{ liveUntil, members }`. The Circle's map is open: its sharing members (not the watcher) go live for 60 seconds; the app repeats it every ~30 s and stops after 10 minutes. A phone not yet live gets the realtime event `location.live` (`{ until }`) at once; every live phone sees `liveUntil` in its report answers. 404 for someone not in the Circle. Kept in memory. 10 a minute |
| `POST /api/location/token` | — | `LocationToken`: `{ token, expiresAt }`, a token that can only call `/api/location/report`, for the phone's background task. It lasts as long as the session and ends with it |

| `GET /api/circles/:id/members/:userId/history?from=&to=` | — | `LocationHistory`: `{ entries: HistoryEntry[], keptDays }`, newest first, at most 500. `from` and `to` are times in ms (default: the last 24 hours; 400 `bad_request` for a bad one). An entry is a stop, `{ kind: 'stay', id, lat, lng, arrivedAt, leftAt }`, or a ride, `{ kind: 'trip', id, startedAt, endedAt, from, to, distanceM, maxSpeedMps, path: [lat, lng][] }`; `leftAt` / `endedAt` / `to` are null while it goes on. My own id gives all of mine; another member's gives only what happened since they turned sharing on in this Circle, and `[]` when they do not share there. 404 for someone not in the Circle. 60 a minute |
| `DELETE /api/location/history` | — | `{ deleted: true }`: my own history, in every Circle |

A member (in `GET /api/circles` and in `location.updated`) also carries `hereSince`: since when they have been
where they are (ISO time), or null without a position. In a Circle it is never earlier than the moment they turned
sharing on there.

Location history (`backend/src/circles/history.ts`) is made from the accepted points of each report. A person is
at a stop or on a ride. A ride ends where the person then stayed 10 minutes within 150 m, at the moment they got
there; a stop ends with the first point more than 250 m away. Points rougher than 150 m are skipped, rides under
300 m are dropped, and a ride's way keeps a point about every 40 m (at most 400). Entries are sealed at rest, kept
30 days (`keptDays`), saved only while the person shares in at least one Circle and deleted when they share
nowhere. A still phone sends nothing, so reading applies "still there now" without saving it: the newest entry may
have the id `now`.

Positions are sealed at rest (`seal()`). Codes follow the unit invites' rules (any case, keyed hash, an owner's open
invites end when they stop being an owner). Realtime: `location.updated` (`{ member: MemberPosition }`) goes to
everyone in a Circle where the reporter shares; `circle.updated` (`{ circleId }`) to a Circle's members (and to a
removed one) when members, sharing, the name, invites or places change.

Places (`backend/src/circles/places.ts`) are sealed at rest like positions. When an accepted report takes a member who
shares in the Circle into a place (within `radiusM` of its centre) or out of it (a quarter of the radius past the
edge, at least 50 m, so a phone at the edge does not flap), everyone else in that Circle gets a notification of kind
`circles`: "Mona arrived at School" / "Mona left School", `ref: { type: 'circle', id }`. Once each way. A point too
rough to tell (accuracy worse than 100 m and worse than the radius) is skipped. Turning sharing off or leaving the
Circle forgets where the person was, without an alert. There are no push notifications: the alert reaches an open app
at once (`notification.new`) and waits in the inbox otherwise.

## CUBE gateway access — `routes/gateway.ts`

Residents reach their apartment's CUBE gateway with their account instead of a setup code
(`backend/src/ems/gatewayAccess.ts`, `gateway/cube_gateway/accounts.py`).

| Method & path | Who | Answer |
|---|---|---|
| `GET /api/gateway/key` | anyone | `{ alg: 'Ed25519', key }`: the public key gateways check passes with (they pin it) |
| `POST /api/gateway/pass` | a session (not an assistant token) | `GatewayPass`: `{ gateway: { id, url }, pass, expiresAt, role }`; 404 `no_gateway` when the resident's unit has none. The pass is signed, single use, valid 5 minutes, for that gateway only; the app hands it to `POST <url>/api/v1/auth/account` |
| `GET /api/gateway/members` | the gateway, `Bearer <gateway id>.<secret>` | `{ gatewayId, unitId, members: [{ userId, role, sessions }] }`; `sessions` are the ids of the member's signed-in app sessions. The gateway removes phones of anyone not listed, phones whose session ended, and follows roles |
| `POST /api/gateway/sessions/revoke` | the gateway | `{ sessions: [id] }` → `{ revoked }`: ends the app sessions of phones an owner removed on the gateway (its own residents' only), so a lost phone can't ask for a new pass |

A phone's gateway token lives as long as the app session that asked for its pass: the pass carries the session's id
(`sid`, a one-way fingerprint, never the token).

## Realtime — `GET /api/events` (WebSocket)

1. Connect to `wss://<backend>/api/events`.
2. Within 10 seconds, send `{ "type": "auth", "token": "<session token>" }`. Assistant tokens are refused.
3. The server answers `{ "type": "ready" }` or `{ "type": "error", "code": "unauthorized" }` and closes.
4. Then it pushes `RealtimeEvent`s (`shared/contracts/events.ts`) for the resident's home:

| Event | Payload | When |
|---|---|---|
| `device` | `{ device: Device }` | a device changed (state, name, room, a pending command) |
| `device_removed` | `{ id }` | a device left the home |
| `rooms` | `{ rooms: Room[] }` | rooms changed |
| `hub_status` | `{ status, haVersion }` | the hub went online, offline or lost its token |
| `accounts` | — | linked accounts changed; re-read `GET /api/accounts` |
| `location.updated` | `{ member: MemberPosition }` | someone who shares with the resident in a Family Circle reported a position or battery |
| `location.live` | `{ until }` | someone opened a Family Circle map with the resident on it: send fast updates until `until` (ms) |
| `circle.updated` | `{ circleId }` | a Family Circle's members, sharing, name, invites or places changed; re-read `GET /api/circles` |

The server pings every 25 seconds. Client frames are capped at 4 KB.

## The app's other connections

- **CUBE Gateway**: REST under `/api/v1` plus a WebSocket at `/api/v1/events`, on the LAN (port 8686), over Tailscale, or through the relay at `https://cube-relay.ems-iot.com/relay/v1/g/<id>`. See [gateway/API.md](../gateway/API.md).
- **Parklane Assistant**: `POST /api/v1/chat`, `GET /api/v1/residents`, `GET /api/v1/health`, and a realtime voice WebSocket, at `EXPO_PUBLIC_ASSISTANT_URL`. The app's client is `frontend/src/features/assistant/services`.
- **Devices on their setup hotspots**: Shelly (`192.168.33.1`), SONOFF (`10.10.7.1`) and LG (`192.168.120.254` / `192.168.1.1`, TLS on 5500 and 9000). The addresses are in `frontend/src/config/vendorDevices.ts` and `config/lg.ts`.
