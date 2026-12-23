# Parklane Smart Living: App Store submission (iOS 1.0.0, build 12)

Date: 27 November 2026. App Store Connect app ID 6839955521, bundle ID `com.emsiot.parklane`, Apple team 69R85LZJPY.

This file replaces the iOS parts of `APP_STORE_METADATA.md` and `APPLE_APP_STORE_AUDIT.md` (10–12 November). Those
were written for a build that still had Health Passport and the clinic. **Build 12 does not have them.**

**Status words:** Completed · Ready · Requires configuration · Requires verification · Requires code changes ·
Submission blocker · Optional.

**How this was checked:** the build 12 `.ipa` was downloaded from EAS and opened (Info.plist, signed entitlements,
provisioning profile, privacy manifest, JavaScript bundle). The source code was read. The live servers were called
without signing in. Apple's rules were read from Apple's own pages on 27 November 2026 (App Review Guidelines "Last
Updated: October 16, 2026"). Nothing here promises approval.

---

## Build 14 rejected on 22 December 2026 (Guideline 2.5.4): answer with a recording, no new build

Apple reviewed 1.0.0 (14) on an iPhone 17 Pro Max (submission `2867fb13-aa34-4372-9816-d5b0c5ebf34a`) and wrote that
the app declares `location` in `UIBackgroundModes` but they could not find a feature that needs persistent location.
They offer two ways out: show the feature in a screen recording on a physical device, or remove the mode.

**Decision: keep the mode and show it.** Family Circle needs it: while sharing is on, the Circle sees the person's
position also when their app is closed (`frontend/src/features/circles/services/updateMode.ts`, about every 100 m
and at most once a minute; every ~3 s while someone in the Circle has the map open). Apple's alternatives do not
fit: the significant-change service reports only after about 500 m and at most every 5 minutes, and region monitoring
only reports entering or leaving a place. Removing the mode would also break the app: expo-location's background task
refuses to start without it, so Family Circle would have to be rewritten to share only while the app is open.

Why the reviewer did not see it: nothing shows on the shared phone in normal mode (no blue location pill,
`showsBackgroundLocationIndicator: false`), and the effect is only visible on a second phone in the same Circle.
The recording has to show both.

### The recording (two physical iPhones, one take, 2–4 minutes)

Phone A shares, phone B watches. Use two accounts in the same Circle (B joins with an invite code from A). Either
film both phones side by side with a third camera, or screen-record both (Control Center → Screen Recording) and put
the two clips side by side.

1. **A:** open Parklane → Home → Family Circle → the Circle → turn on "Share my location with this Circle". Show the
   app's explanation, then **Allow While Using App**, then **Change to Always Allow**.
2. **B:** open the same Circle's map. A's dot is there.
3. **A:** swipe up to the Home Screen, then lock the phone. Because B is watching live, A's status bar shows the blue
   location pill: the app is using location in the background. If A was already closed when B opened the map, the
   pill appears with A's next report (within about a minute, or sooner once A moves).
4. **Move phone A** 200–300 m (walk or drive) with its app closed and the screen locked. **B:** the dot follows.
5. **A:** iPhone Settings → Privacy & Security → Location Services → Parklane: **Always**.
6. **A:** open Parklane, turn sharing off. **B:** A's location stops updating. (Optional, shows the user is in control.)

Upload as an unlisted YouTube video or a Google Drive link anyone can open. Attach it in App Store Connect → App
Review Information as well, as Apple asks, so later builds do not hit the same question.

### Reply to Apple (App Review → the 22 December message → Reply)

```
Hello,

Thank you for the review. Parklane uses persistent background location for one feature, Family Circle, and it needs real-time updates.

Screen recording on two physical iPhones: [VIDEO LINK]

What the feature does: a resident makes a Family Circle and turns on "Share my location with this Circle". While sharing is on, the other members see the resident's position on a map, also when the resident's app is closed or the phone is locked. That is the purpose of the feature, for example a parent seeing that a child has arrived home. The phone sends its position about every 100 m and at most once a minute. When a member opens the map, it sends every few seconds so they can follow it live, and iOS shows the blue location indicator on the shared phone.

Why the significant-change and region monitoring services are not enough: significant-change updates come only after about 500 m and at most every 5 minutes, which is too coarse for the live map, and region monitoring only reports entering or leaving a place.

Sharing is off until the user turns it on. The app explains why before iOS asks for location, sharing also works with "While Using" only, and the user can turn it off at any time, which stops background location. The App Store description and the privacy policy describe it.

How to see it in the app: sign in with the demo account, open Home > Family Circle > Make Circle, turn on "Share my location with this Circle" and allow location. The effect is visible on a second phone in the same Circle, which the recording shows.

Best regards,
Parklane team
```

Then App Store Connect → iOS App 1.0.0 → App Review Information → Notes: add the line
`Persistent background location (Guideline 2.5.4): Family Circle, see the recording: [VIDEO LINK]`, and attach the
recording. The build stays 14; press **Update Review** after replying (no new build needed).

---

## Build 14 (7 December 2026): what changed and what to do

Build 13 was rejected on 30 November 2026 (Guideline 2.1, "Information Needed"). Build 14 is version **1.0.0
(14)**, made from branch `release/ios-build-14` (Master with Family Circle, plus the release work of
`release/play-v4`). Sections 1–13 below describe builds 12–13; where they disagree, this section wins.

### What changed in build 14

| Change | Why |
|---|---|
| Family Circle is in the app (location sharing with family, also in the background, map from `maps.ems-iot.com`) | New feature on Master |
| Health Passport and the clinic are still out of the store build. `npm run check:store` checks it, and EAS runs that check by itself before every store build (`eas-build-post-install`) and stops the build if Health code, a health permission text or an unused background mode is found | Before, the "Health out" change lived only on `release/play-v4`. A build from Master would have shipped Health again |
| iOS background modes: only `location` (Family Circle). `audio` (store build) and `fetch` (all builds, added by expo-task-manager, unused) removed | Guideline 2.5.4 |
| Real permission texts for "Always" location; the unused motion and temporary-accuracy permissions removed (they had generic "Allow $(PRODUCT_NAME) to …" texts) | Guideline 5.1.1(ii) |
| Privacy policy and deletion page: Family Circle described (precise location also in the background, latest position, 30-day history, places, who sees it, deletion). The old sentence "the app does not use or store your location" removed. The in-app deletion text names Family Circle | Guideline 5.1.1(i): the live policy did not mention Family Circle |
| Health and clinic parts of the policy can be left out with `LEGAL_HEALTH_SECTIONS=0` | Your request: nothing about Health |

### Step 1. Server (before you press Submit)

The live server already runs the Family Circle backend (places and history answer). Only the pages change; there is
no database change. Copy `~/Downloads/parklane-backend-build14.patch` to the server, then:

```bash
cd /home/ems-server/EMS/repo/Park-Lane_Mobile_app
git switch Master && git pull
git apply ~/parklane-backend-build14.patch
nano backend/.env        # add or change the 4 lines below
./scripts/dev.sh server  # rebuilds and restarts the backend (about a minute)
```

```
LEGAL_CONTACT_PHONE=+20 120 254 2095
LEGAL_ADDRESS=Villa 17, Bayram El-Tunsi St., El Nargis 2, Fifth Settlement, New Cairo, Cairo, Egypt
PRIVACY_POLICY_DATE=2026-12-07
LEGAL_HEALTH_SECTIONS=0
```

`LEGAL_HEALTH_SECTIONS=0` only if no resident uses Health Passport or the clinic in the web app or a test build;
a privacy policy must describe data the service still collects. Then check in a browser:
`https://api-iot-2.ems-iot.com/support` (contact details, no "Draft"), `/privacy` (Family Circle section, no
Health) and `/account/delete`.

(Simpler alternative: merge `release/ios-build-14` into Master on GitHub, then on the server `git pull` and
`./scripts/dev.sh server`; no patch file needed.)

### Step 2. App Store Connect → Parklane → iOS App 1.0.0

1. **Build:** remove build 13, add build **14** (it shows after Apple finishes processing, about 10–30 minutes after
   upload). Encryption: answered by the app (`ITSAppUsesNonExemptEncryption = false`).
2. **Description:** replace with the text below (adds Family Circle).
3. **Keywords:** `home automation,compound,resident,visitor pass,maintenance,amenities,AC,lights,family,assistant,IoT` (99/100 bytes).
4. **Support URL:** `https://api-iot-2.ems-iot.com/support` (after step 1).
5. **App Privacy → Edit:** add **Location → Precise Location** (Linked to the user: Yes; Tracking: No; Purpose: App
   Functionality). Keep **Health & Fitness unticked**. Keep the other types of §5. Family Circle's battery level and
   speed fall under "Other Data Types", already ticked.
6. **App Review Information:** sign-in = the reviewer account; notes = the text below with the brackets filled;
   attach the screen recording (or put its link in the notes).
7. **App Review → the 30 November message → Reply:** paste the same notes, so the answers are on the message Apple
   wrote. Then **Add for Review → Submit**.

### Screen recording Apple asked for (physical iPhone)

Control Center → Screen Recording, on the iPhone, with build 14 from TestFlight. 2–4 minutes, one take:

1. Open the app from the Home Screen (launch).
2. Login → Create account: make a new account.
3. Sign out, then sign in with that account.
4. Home → Family Circle → Make Circle → turn on "Share my location with this Circle": show the app's explanation and
   the iOS prompts ("Allow While Using App", then "Change to Always Allow"), then your dot on the map.
5. Settings → Account & security → Delete account → confirm: you are signed out and the account is gone.

Upload as an unlisted YouTube video or a Google Drive link that anyone can open.

### Description (build 14)

```
Parklane Smart Living is the resident app for the Park Lane compound in the New Capital. It brings your apartment's smart devices, your building's services and your family together in one place.

SMART HOME
• See and control the connected devices in your apartment, such as lights and air conditioning.
• Add new devices through your apartment's CUBE Gateway, or link your account with a supported device maker.
• Share your home with the people who live with you: invite family members with a code or a QR code.

BUILDING SERVICES
• My Unit: your apartment details, bills and meter readings, as recorded by building management.
• Visitor Access: create a pass with a QR code for your guests.
• Deliveries: see the parcels the gate has logged for you.
• Requests: ask for maintenance, housekeeping or help with moving, and follow the status of each request.
• Community: see compound events and polls, reply to events, vote, and send feedback to management.
• Amenities: book the compound's shared facilities.
• Notifications: building updates in your in-app inbox.

FAMILY CIRCLE
• Make a private Circle for your family and invite them with a code.
• Each person chooses to share their location; the others see them on the map with their battery, and where they have been over the last 30 days.
• Save places such as Home or School and see when someone arrives or leaves.
• Sharing works in the background only while you have it on, and you can turn it off at any time. Continued use of location in the background can reduce battery life.

PARKLANE ASSISTANT
• Ask questions and control your devices by chat or by voice.
• Before your first conversation, the app explains what is sent to the assistant service and its AI providers. You can report any answer you find wrong or harmful.

YOUR ACCOUNT
• Sign in with the account building management gives you, or create one in the app.
• Change your password or delete your account from Settings at any time.

Parklane Smart Living is made for Park Lane residents. Smart home and building features need an account linked to an apartment, and adding devices needs compatible devices in your home.
```

### App Review notes (build 14; fill the brackets; 3,182 bytes before filling, limit 4,000)

```
Parklane Smart Living 1.0.0 (build 14). Answers to your questions of 30 November:

1. SCREEN RECORDING
Recorded on a physical iPhone: [VIDEO LINK]. It shows launching the app, creating an account, signing in, Family Circle with the location prompts, and deleting the account.

2. PURPOSE AND AUDIENCE
Parklane is the resident app of the Park Lane residential compound in the New Capital, Egypt. Engineering Management Systems (EMS) installs and runs the compound's smart-home system and this app. Residents use it to control their apartment's smart devices (lights, air conditioning), create visitor passes, send maintenance requests, book amenities, follow community events, share their location with their family (Family Circle) and talk to the Parklane Assistant.

3. HOW TO ACCESS
Demo account in an apartment prepared for App Review. Its devices are simulated, so no hardware is needed.
Username: [REVIEWER EMAIL]
Password: [REVIEWER PASSWORD]
No one-time code, SMS step, or location or network restriction. Anyone can also create an account (Login > Create account); a new account has no apartment until building management or a family member adds it, so please use the demo account for the apartment features.
What to try:
- Home > Smart Home: switch a light; open the air conditioner and change the temperature.
- Home tiles and Services: My Unit, Visitor Access, Maintenance, Community, Amenities, Deliveries.
- Home > Family Circle: tap Make Circle, then turn on "Share my location with this Circle". The app first explains why, then iOS asks for location ("While Using", then "Always"). You see yourself on the map. Background location is used only while sharing is on, so the family can see where you are when the app is closed; turning sharing off stops it. Sharing also works with "While Using" only.
- EMS AI tab: chat or voice with the assistant. A consent screen comes first. Every answer has a Report button.
- Delete account: Settings > Account & security > Delete account. Please delete a new account you create, so the demo account stays available.

4. EXTERNAL SERVICES
- api-iot-2.ems-iot.com: the EMS backend (accounts, building services, smart home).
- attal-voice-2.ems-iot.com: the EMS assistant service; its AI provider is OpenAI.
- maps.ems-iot.com: the EMS map server (OpenStreetMap data) for Family Circle.
- Device makers' clouds (for example Tuya, eWeLink, LG ThinQ), only when a resident links their own account.
No third-party sign-in, ads, analytics, tracking or in-app purchases.

5. REGIONAL DIFFERENCES
None. The app works the same in every country. The building services belong to the Park Lane compound, and the map has street detail for Egypt.

6. REGULATED INDUSTRY AND DOCUMENTS
The app is not in a regulated industry and has no health, medical, financial, gambling or government features, so no licence or third-party document applies.

HARDWARE
Adding new devices (Settings > My Devices) needs physical EMS hardware (the CUBE Gateway or a Wi-Fi device in setup mode). Only that flow also asks for Local Network and Hotspot access.

Support: https://api-iot-2.ems-iot.com/support
Contact during review: [NAME], +20 120 254 2095, [EMAIL]
```

### Still open (only you can do these)

| Item | Why it matters |
|---|---|
| Screen recording on a physical iPhone | Apple asked for it by name on 30 November, and again on 22 December (2.5.4): it must show background location working, see the section above |
| Reviewer apartment has devices that respond (`demo:` line, §0) | The notes promise simulated devices; if Smart Home is empty, Apple rejects under 2.1 |
| Server step 1 | `/support` is 404 and `/privacy` does not mention Family Circle until then |
| Sign in once with the reviewer account on a phone | No forced password change or empty screens |

---

## 0. Decisions and changes (27 November 2026, later)

The owner chose: a `/support` page on the backend (1A); fix and build 13 (2A); copyright
`2026 Engineering Management Systems` (3A); the assistant uses **OpenAI** and the assistant service **stores
nothing** (4).

**Done in code (uncommitted, branch `release/play-v4`):**

| Change | Files | Needs |
|---|---|---|
| iOS store build drops `UIBackgroundModes: audio`; camera and photo texts no longer mention Health Passport. Android and non-store builds unchanged (checked with `expo config --type introspect`) | `frontend/app.config.js` | Build 13 |
| Help & Support shows the support e-mail; assistant consent names OpenAI | `frontend/eas.json` (`store-preview`, `production`) | Build 13 |
| Store build: My Unit section headers no longer show a chevron that does nothing; no "FAQs", no "Simulated data", no Parking in notification settings or the deletion text | `MyUnitScreen.tsx`, `ServicesScreen.data.ts`, `HelpSupportScreen.data.ts`, `NotificationsScreen*.ts(x)`, `DeleteAccountScreen.data.ts` | Build 13 |
| New `/support` page (email, phone, address from `LEGAL_*` settings) | `backend/src/public/support.html`, `serve.ts`, `config.ts`, `.env.example`, test | Backend deploy |
| Privacy policy: names OpenAI for the assistant, says the assistant stores nothing, lists device makers' clouds, fixes the request-photo and visitor-name lines | `backend/src/public/privacy.html` | Backend deploy |

**Backend deploy (owner, on the server).** Production runs code newer than this branch (Family Circle). Do **not**
run `./scripts/dev.sh push` from `release/play-v4`: it would replace the live backend with an older one. Apply
`~/Downloads/parklane-backend-support-page.patch` to the branch production runs (checked: applies cleanly to
`origin/Master`, tests and typecheck pass there), deploy that, and add to the server's `backend/.env`:

```
LEGAL_CONTACT_PHONE=+20 120 254 2095
LEGAL_ADDRESS=Villa 17, Bayram El-Tunsi St., El Nargis 2, Fifth Settlement, New Cairo, Cairo, Egypt
PRIVACY_POLICY_DATE=2026-11-27
```

Then restart the backend and open `https://api-iot-2.ems-iot.com/support`. **Support URL** for App Store Connect:
`https://api-iot-2.ems-iot.com/support`.

**Demo devices for the reviewer's apartment (owner, on the server).** Each apartment's Home Assistant config is
written once and then left alone (`backend/src/ha/provisioner.ts`), so a line added there stays. Home Assistant's
built-in `demo` integration adds pretend lights, climate (AC) units, covers and sensors, and the app shows them like
real devices (`backend/src/ha/mapping.ts` shows every entity with controls or sensors):

1. Admin dashboard → Units → "Demo – App Review": note its unit ID.
2. The container is `parklane-ha-` + the first 12 letters/digits of that ID, lower-case (`docker ps | grep parklane-ha`).
3. `docker exec <container> sh -c 'printf "\ndemo:\n" >> /config/configuration.yaml' && docker restart <container>`
4. Sign in with the reviewer account on a phone: Smart Home should list the demo devices. Switch a light and the AC.

Tell the reviewer the devices are simulated (the review notes in §6 say so).

---

## 1. Readiness report

**Verdict: not ready to send for App Review yet.** Nothing needs new credentials. Build 12 can be used if you accept one
risk (background audio, §8 B4).

### What build 12 is

| Fact | Evidence |
|---|---|
| Version 1.0.0, build 12, from commit `f033541` plus this branch's uncommitted changes | `eas build:view 30ef2513…`. All app source files were last changed before the build started (Nov 27 11:25 Cairo time), so today's code is build 12's code |
| Store mode: no Health Passport, no clinic, no Parking, no BMS, no sample data, no demo tools | `EXPO_PUBLIC_STORE_MODE=1` in the `production` profile; the bundle has no Health or clinic code (2 leftover text strings only) |
| Built with Xcode 27.1, iOS 27.1 SDK; minimum iOS 16.4 | Info.plist (`DTXcode 2710`, `MinimumOSVersion 16.4`). Apple requires Xcode 26+ now, iOS 27 SDK from April 2027 |
| Runs on iPhone **and iPad** | `UIDeviceFamily 1, 2` (`supportsTablet: true`) → 13-inch iPad screenshots are required |
| Signed entitlements: only Hotspot Configuration and Access Wi-Fi Information | `codesign` on the app. No push, no HealthKit, no HomeKit, no iCloud |
| Signed by "Apple Distribution: Ahmed Elzayat (69R85LZJPY)" | The Apple account is an **individual** account. The App Store will show **Ahmed Elzayat** as the seller |
| `ITSAppUsesNonExemptEncryption = false` | Info.plist. App Store Connect will not ask the encryption questions |
| Privacy manifest present; no tracking, no tracking domains | `PrivacyInfo.xcprivacy` (UserDefaults, FileTimestamp, SystemBootTime, DiskSpace reasons) |
| `UIBackgroundModes: audio` | Info.plist. **Nothing in build 12 plays audio in the background** (see §8 B4) |
| No secrets in the app | Bundle scan: no API keys. Only `EXPO_PUBLIC_` values are the two server addresses and two on/off flags. The only EAS variable (`GOOGLE_MAPS_ANDROID_API_KEY`) is not in the app |

### Live services (checked 27 Nov 2026, no sign-in)

| Service | Result |
|---|---|
| `https://api-iot-2.ems-iot.com/api/home` | 401 (up, needs sign-in): correct |
| `https://api-iot-2.ems-iot.com/privacy` | 200, no "Draft" banner, "Last updated 2026-11-10 · Operated by Ahmed elzayat" |
| `https://api-iot-2.ems-iot.com/account/delete` | 200 |
| `POST /api/auth/delete-account` | 401 (route is deployed) |
| `https://attal-voice-2.ems-iot.com` (assistant) | 200 |
| `https://ems-iot.com` | **502 Bad Gateway** (website down) |
| `https://www.ems-iot.com` | does not resolve |
| `https://api-iot-2.ems-iot.com/support` | 404 (no support page) |

### Blockers and the work left, in order

| # | Item | Status |
|---|---|---|
| 1 | Support URL with real contact details | **Submission blocker** (none exists) |
| 2 | Reviewer account in a demo apartment with devices and building data | **Submission blocker** (account exists; apartment has no devices as of 12 Nov) |
| 3 | Hardware video on a physical iPhone | **Submission blocker** in practice (Apple's review page: "must provide a video") |
| 4 | iPhone 6.9" + 6.3" and iPad 13" screenshots | **Submission blocker** (none yet) |
| 5 | Background audio declared but unused (2.5.4) | **Requires code changes**: high rejection risk; fix needs build 13 |
| 6 | Version field "1.0" → "1.0.0", then select build 12 (or 13) | Requires configuration |
| 7 | App Privacy questionnaire | Requires configuration (§5) |
| 8 | Age rating questionnaire | Requires configuration (§8) |
| 9 | Pricing and availability | Requires configuration (§9) |
| 10 | App Review information and notes | Requires configuration (§6) |
| 11 | Privacy policy text matches build 12 | Requires configuration (backend text only) |
| 12 | Assistant's AI company named | Requires verification (EMS must confirm the company) |

---

## 2. Verified functionality inventory

**In build 12** (35 routes; source: `frontend/src/navigation/AppNavigator.tsx`). "Verified" means read in code and
confirmed in the build's bundle. Nothing was tested on a real iPhone in this session.

| Area | What it does | Needs |
|---|---|---|
| Start, sign-in | Create account (full name, email, password ≥ 8). Sign in with email or username. **Continue as Guest**. No OTP, no SMS, no Apple/Google login. Password reset only through building management (temporary password, then forced change) | — |
| Home | "Welcome, <name>" and tiles: My Unit, Smart Home, Visitor Access, Maintenance, Community, Amenities Booking, EMS AI | — |
| Smart Home | Apartment devices, commands, rooms, scenes, automations; device detail and AC control | Account in an apartment with a hub and devices |
| My Devices / add devices | CUBE Gateway setup (LAN scan, setup code, QR), device discovery, Wi-Fi setup of SONOFF / Shelly / Meross devices, LG appliance pairing, linking device-maker accounts (Tuya, eWeLink, SwitchBot, LG ThinQ, Ring, Ecovacs and others) | **Physical hardware** |
| Household | Invite family members or tenants with a code or QR; join with a code | Apartment |
| My Unit, Bills | Apartment details, money, meters, documents (as entered by building management) | Apartment |
| Deliveries | Parcels logged by the gate | Apartment |
| Visitor Access | Visitor pass with QR (name, optional phone, optional plate, guests, arrival); share as PDF/image | Apartment |
| Maintenance, Housekeeping, Moving | Requests with category, title, details, priority, preferred time; status per request; no photo upload | Apartment |
| Community | Events (RSVP), polls (vote), feedback to management | Apartment |
| Amenities | Book shared facilities (date, start time, people) | Apartment |
| Notifications | In-app inbox over the app's live connection. **Not push notifications** | Account |
| EMS AI (Parklane Assistant) | Chat and voice; camera picture only when the assistant asks and the camera is on. Consent screen first; "Report" on every answer. Works for guests too | Assistant service up |
| Settings | Account & security (change password, sign out other phones), **Delete account**, Help & Support, Privacy Policy | — |

**Not in build 12** (present in source, behind store-mode checks): Health Passport, clinic, Parking (7 screens), BMS,
security console, demo controls, Family Circle (not on this branch at all), Google Maps (no maps package).

**Not in the app at all:** push notifications, analytics, crash reporting, ads, tracking/IDFA, in-app purchases,
payments, Sign in with Apple, HealthKit, HomeKit, Matter.

**A reviewer signed in to an account without an apartment** sees "Your account is not linked to an apartment yet" on
most screens, and Smart Home shows only "No gateway connected". That is why item 2 above is a blocker.

**Leftovers a reviewer could notice** (low risk, fix in build 13 if you rebuild):
- My Unit: five section headers show a chevron but do nothing (`MyUnitScreen.tsx:56-58`).
- Smart Home: tapping an automation row does nothing.
- Text: Services mentions "FAQs" (there are none); Help credits mention "Simulated data"; notification settings list
  "Parking"; the delete-account text mentions parking bookings and vehicles.
- Camera permission text mentions "photograph medical documents for your Health Passport" (shown when the reviewer
  scans a QR code).
- Help & Support shows no email or phone (the support e-mail card is hidden because `EXPO_PUBLIC_SUPPORT_EMAIL` is unset).

---

## 3. App Store metadata (copy-ready)

All limits checked by script.

| Field | Value | Status |
|---|---|---|
| App name | `Parklane Smart Living` (21) | Completed (set when the app was created) |
| Subtitle | `Smart home & resident services` (30/30) — alternative: `Your Park Lane home, connected` (30/30) | Ready |
| Primary category | Lifestyle | Ready |
| Secondary category | Utilities | Ready |
| Support URL | `https://api-iot-2.ems-iot.com/support` (live after the backend deploy in §0) | Requires configuration |
| Marketing URL | Leave empty (optional; `ems-iot.com` is down) | Optional |
| Privacy policy URL | `https://api-iot-2.ems-iot.com/privacy` (in App Privacy) | Ready (updated text goes live with the deploy) |
| Copyright | `2026 Engineering Management Systems` (owner's choice) | Ready |
| Version | `1.0.0` (must match the build) | Requires configuration |

**Promotional text** (161/170):

```
Control your apartment's smart devices, invite visitors, request maintenance and book amenities at Park Lane, all from one app with an assistant you can talk to.
```

**Keywords** (100/100 bytes; words already in the app name are indexed anyway, so they are not repeated):

```
home automation,compound,resident,visitor pass,maintenance,amenities,AC,lights,gateway,assistant,IoT
```

**Description** (1,656/4,000):

```
Parklane Smart Living is the resident app for the Park Lane compound in the New Capital. It brings your apartment's smart devices and your building's services together in one place.

SMART HOME
• See and control the connected devices in your apartment, such as lights and air conditioning.
• Add new devices through your apartment's CUBE Gateway, or link your account with a supported device maker.
• Share your home with the people who live with you: invite family members with a code or a QR code.

BUILDING SERVICES
• My Unit: your apartment details, bills and meter readings, as recorded by building management.
• Visitor Access: create a pass with a QR code for your guests.
• Deliveries: see the parcels the gate has logged for you.
• Requests: ask for maintenance, housekeeping or help with moving, and follow the status of each request.
• Community: see compound events and polls, reply to events, vote, and send feedback to management.
• Amenities: book the compound's shared facilities.
• Notifications: building updates in your in-app inbox.

PARKLANE ASSISTANT
• Ask questions and control your devices by chat or by voice.
• Before your first conversation, the app explains what is sent to the assistant service and its AI providers. You can report any answer you find wrong or harmful.

YOUR ACCOUNT
• Sign in with the account building management gives you, or create one in the app.
• Change your password or delete your account from Settings at any time.

Parklane Smart Living is made for Park Lane residents. Smart home and building features need an account linked to an apartment, and adding devices needs compatible devices in your home.
```

Not mentioned on purpose: Health Passport, clinic, parking, payments, push notifications, security claims.

---

## 4. Screenshots and marketing assets

### Apple's sizes (checked 27 Nov 2026)

| Slot | Status | Pixel size we will use | Simulator on this Mac |
|---|---|---|---|
| iPhone 6.9" | Upload (covers the "large display" rule) | 1320 × 2868 | iPhone 17 Pro Max |
| iPhone 6.3" | Upload too (Apple's page also lists it as required) | 1206 × 2622 | iPhone 17 Pro |
| iPad 13" | **Required** (build runs on iPad) | 2064 × 2752 | iPad Pro 13-inch (M5) |

1 to 10 per size, PNG or JPEG, **no transparency**. iPhone Duo sizes become required only from April 2027.

**Header and Search Results** creative assets (new, Oct 2026): **Optional.** Shown only on iOS 27+. Sizes if you
want them later: header 3840 × 1646 (21:9), search result 1920 × 1280 to 3840 × 2560 (3:2), or one universal
5244 × 2950 (16:9). Not a blocker; skip for 1.0.

### Sequence (real screens, signed in to the demo apartment)

| # | Screen | Headline | Supporting text |
|---|---|---|---|
| 1 | Home (welcome + tiles) | Your home, in one app | Smart home and building services together |
| 2 | Smart Home (device list) | Control your devices | Lights, AC and more, from anywhere |
| 3 | AC control | Set the right temperature | Mode, fan and temperature in one place |
| 4 | Visitor Access (QR pass) | Invite visitors in seconds | Share a QR pass with your guests |
| 5 | Maintenance (requests with status) | Ask for help anytime | Follow every request to the end |
| 6 | Amenities booking or Community | Book and join | Facilities, events and polls |
| 7 | EMS AI (a chat answer) | Just ask | Chat or talk to the Parklane Assistant |
| 8 | Household | Share your home | Invite family with a code |

**Layout:** for 1.0, plain full-screen captures are enough and the safest. If you want captions: headline at the top
in Inter Bold, white, on the app's navy (`#071B44`) with the brand gradient (`#4F7BFF` → `#FF5CCB`) at low opacity, then
the screenshot below, no fake device frame. Same text on iPad.

**Rules:** only real screens of the store build; no Health, clinic or parking; no real residents' names (use the
demo apartment's data); status bar clean (9:41, full battery).

### How to capture (no new EAS build needed)

Local Release build for the simulator, store mode, production servers. `frontend/ios` is generated and is in
`.gitignore`; never edit it by hand.

```bash
cd frontend
EXPO_PUBLIC_STORE_MODE=1 EXPO_PUBLIC_DEMO_TOOLS=0 \
EXPO_PUBLIC_DEVICE_BACKEND_URL=https://api-iot-2.ems-iot.com \
EXPO_PUBLIC_ASSISTANT_URL=https://attal-voice-2.ems-iot.com \
npx expo run:ios --configuration Release --device "iPhone 17 Pro Max"

# clean status bar, then one capture per screen
xcrun simctl status_bar booted override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3
xcrun simctl io booted screenshot ~/Desktop/ios-69-01-home.png
```

Repeat with `--device "iPhone 17 Pro"` and `--device "iPad Pro 13-inch (M5)"`. The shell values win over
`frontend/.env.local`, which points to localhost. Alternative: TestFlight on a real iPhone (internal testers need no
beta review); a 6.9" or 6.7" phone gives an accepted 6.9" size.

---

## 5. App Privacy questionnaire

Apple's terms: **collected** = leaves the phone and is kept longer than needed to answer that request in real time.
**Linked** = tied to the account. **Tracking** = combined with other companies' data for ads, or sold to data
brokers. Nothing in Parklane is tracking.

**First question: "Do you or your third-party partners collect data from this app?" → Yes.**

### Data types to select (each: Linked = Yes, Tracking = No, Purpose = App Functionality)

| Apple category → type | What it is in Parklane | Where it goes | Kept | Deleted with the account? |
|---|---|---|---|---|
| Contact Info → **Name** | Account full name; visitor names the resident enters | EMS backend | Until account deletion; visitor names 90 days | Name: yes (copies stay in other owners' "joined" inbox messages up to 180 days). Past visitor passes: unlinked, then purged |
| Contact Info → **Email Address** | Account email (not verified) | EMS backend | Until deletion | Yes |
| Contact Info → **Phone Number** | Visitors' optional phone numbers (the resident's own phone is not collected) | EMS backend (encrypted) | 90 days default | Upcoming passes deleted; past ones unlinked |
| User Content → **Audio Data** ⚑ | Voice in an assistant voice call | Assistant service and its AI provider | **Unknown** | **Unknown** |
| User Content → **Photos or Videos** ⚑ | Camera picture the assistant asks for during a voice call | Assistant service and its AI provider | **Unknown** | **Unknown** |
| User Content → **Other User Content** | Assistant messages; request titles, details, comments; community feedback; AI-answer reports; visitor pass details | EMS backend (most sealed); assistant service | Requests and feedback kept as building records | AI reports deleted; requests and feedback unlinked and kept |
| Identifiers → **User ID** | Account ID | EMS backend, gateway, assistant service | Until deletion | Yes |
| Usage Data → **Product Interaction** | Log of unlock, alarm and assistant device commands; bookings, RSVPs, votes | EMS backend | Log kept, unlinked on deletion | RSVPs, votes deleted; log and past bookings unlinked |
| Other Data → **Other Data Types** | Smart-home device names and states (apartment hub); device-maker account logins the resident links; home Wi-Fi name and password sent to the gateway during setup ⚑ | Apartment hub on the EMS server; device makers' clouds (only when the resident links an account); CUBE gateway | Belongs to the apartment | No (stays with the apartment) |

⚑ **Audio and Photos:** EMS confirmed the assistant service stores nothing. But they go on to OpenAI, and OpenAI's
standard API terms let it keep requests for a limited time (up to 30 days, to detect abuse) unless EMS has a
zero-retention agreement. Apple counts what third-party partners keep. So **keep Audio Data and Photos ticked**.
Disclosing more is allowed; disclosing less is not.

### Do not select (verified not collected by build 12)

Health & Fitness · Financial Info (bills are entered by building management and only shown; nothing financial is sent
from the phone) · Location (iOS asks for location only so the app can read the Wi-Fi name during device setup; no
coordinates are read) · Sensitive Info · Contacts · Browsing History · Search History · Identifiers → Device ID (no
push token, no device ID) · Purchases · Diagnostics (no crash or performance SDK; server logs hold no IP or user agent).

### Third parties that receive data

| Who | What | Status |
|---|---|---|
| Parklane Assistant service (`attal-voice-2.ems-iot.com`, run by the same operator) | Messages, voice, camera picture, account ID, home token | Operated by EMS |
| OpenAI (the assistant's AI provider, confirmed by EMS) | Same as above | Named in the privacy policy and, from build 13, in the consent screen |
| Device makers' clouds (Tuya, eWeLink/CoolKit, SwitchBot, LG ThinQ, Ring, others), through the apartment's Home Assistant hub | Account login or OAuth token the resident enters; device commands | Only when the resident links an account |
| MET Norway (weather) | Compound coordinates only; nothing about the person | Off unless `WEATHER_CONTACT` is set |

### Missing information EMS must confirm

1. The assistant service: which AI company, what it stores (messages, audio, pictures), for how long, deletion.
2. Server backups: how long they keep deleted accounts. The backup recipe includes `.env`, so the encryption key is in
   the backup too.
3. Whether a proxy or Cloudflare in front of `api-iot-2` logs IP addresses, and Docker log retention.
4. Whether the CUBE gateway or relay stores the home Wi-Fi password after setup.
5. Data processing terms with the AI provider.

### Privacy policy updates (backend text only, no app rebuild)

`backend/src/public/privacy.html` is live, but: it does not list device makers' clouds as recipients; it does not name
the assistant's AI company; it says request photos can be added (the app can't); it says visitor names are encrypted
(plain-text copies exist in inbox messages). It also describes Health, clinic and parking; that is allowed (the policy
may cover more than this build) but a short line "some features are not in every version of the app" helps the
reviewer. **Requires configuration.**

---

## 6. App Review notes (copy, then fill the brackets)

Fill only with real values. **Do not use the shared `ems` account.** Under 4,000 bytes.

```
Parklane Smart Living is the resident app of the Park Lane residential compound in the New Capital, Egypt. Engineering Management Systems (EMS) installs and runs the compound's smart-home system and this app.

SIGN-IN
Please use this demo account. It belongs to a demo apartment prepared for App Review. Its smart-home devices are simulated by the apartment's home hub, so you can control them without hardware.
Username: [REVIEWER EMAIL]
Password: [REVIEWER PASSWORD]
There is no one-time code, SMS step, or location or network restriction. Without signing in, "Continue as Guest" opens only the assistant and help pages.

WHAT TO TRY
1. Home > Smart Home: the apartment's devices. Tap a light to switch it. Open the air conditioner to change mode and temperature.
2. Home tiles and the Services tab: My Unit (details, bills, meters), Visitor Access (create a visitor pass with a QR code), Maintenance / Housekeeping / Moving requests, Community (events, polls, feedback), Amenities booking, Deliveries.
3. Settings > Household: invite a family member with a code or QR code.
4. "EMS AI" tab: the Parklane Assistant (chat and voice). Before the first message, a consent screen explains what is sent to the assistant service and its AI provider, OpenAI, and asks for permission. Every answer has a Report button.
5. Account deletion: Settings > Account & security > Delete account. Please test it with a new account (Login > Create account), not with the demo account, so the demo account stays available for review.
6. Privacy policy: Settings > Privacy Policy.

HARDWARE
Adding new devices (Settings > My Devices > Connect gateway / Add device) needs physical hardware in the apartment: the EMS CUBE Gateway, or a Wi-Fi device in setup mode (SONOFF, Shelly, Meross, LG appliances). Only this flow asks for Location (iOS requires it to read the Wi-Fi network name; the app never reads the location), Local Network and Hotspot access. The video [LINK, or "attached"] shows this flow on a physical iPhone: pairing a device and controlling it.

The app has no push notifications, tracking, ads or in-app purchases.

Support: https://api-iot-2.ems-iot.com/support
Contact during review: [NAME], +20 120 254 2095, [EMAIL]
```

Remove the HARDWARE video sentence only if no video exists (not recommended).

---

## 7. Reviewer demo account requirements

| Requirement | Status |
|---|---|
| Dedicated account, not `ems`/`5002` (shared, no apartment) | Completed (made 12 Nov in admin apartment "Demo – App Review", owner role; password kept by you) |
| No forced password change at first sign-in | Requires verification: sign in once on a phone with it |
| Apartment has **devices that respond** (lights, AC) | **Submission blocker** until the `demo` line is added on the server (steps in §0) |
| Apartment has building data: unit details, a bill, a delivery, an open request, an event, a poll, a bookable amenity | Requires verification (check in the admin dashboard) |
| Account is protected from deletion and password change | **Not protected.** Only `ems` is. The notes ask the reviewer to delete a new account instead. Optional backend change: protect a list of accounts |
| Reachable from outside Egypt | Code has no country block. Requires verification: no Cloudflare/WAF geo rule on `api-iot-2` and `attal-voice-2` |
| Servers up during review (often 24–48 h, sometimes longer) | Both answered on 27 Nov. Keep them up; don't deploy breaking changes during review |
| Hardware video | **Submission blocker** in practice. Film a physical iPhone with another camera (not a screen recording). Shot list below. Unlisted YouTube or Google Drive link in the notes, or the App Review attachment field |

**Hardware video shot list (1–3 minutes, one take is fine, no editing needed):**

1. The iPhone with Parklane open on Home, and the real device beside it (a SONOFF or Shelly plug with a lamp, or the
   CUBE Gateway), both in the frame.
2. Settings → My Devices → Connect gateway (or Add device). Show the iOS permission prompts (Local Network, Location
   for the Wi-Fi name) and tap Allow.
3. Pair: scan the gateway's QR code, or put the plug in setup mode and let the app join its setup network.
4. The new device appears in Smart Home.
5. Tap it on and off: the lamp switches each time. If you have an AC on the system, change its temperature.
6. End on the device list.

Use the store build (TestFlight build 13, or the ad-hoc `store-preview` build), signed in to an account in a real
apartment with hardware, not the reviewer account.

---

## 8. Compliance audit

### Blockers

| # | Problem | Apple requirement | Fix | Rebuild? |
|---|---|---|---|---|
| B1 | No valid Support URL: `ems-iot.com` 502, no support page on the backend | Support URL "must lead to actual contact information"; 1.5 "an easy way to contact you" | **Built** (`/support`, §0); live after the backend deploy | No |
| B2 | Reviewer's apartment has no devices | 2.1(a): demo account with full access | §7 | No |
| B3 | No hardware video | Apple's "complete review" page: apps with required hardware "must provide a video (not a screen recording)" | §7 | No |
| B4 | `UIBackgroundModes: audio`, but nothing plays in the background (only Health's summary player did; it is excluded; the assistant call ends when the app goes to the background) | 2.5.4: background services only for their intended purpose. A very common rejection | **Fixed in code** (`frontend/app.config.js`, §0): the iOS store build has no `UIBackgroundModes`. Android unchanged | **Yes, build 13** |
| B5 | No screenshots | Required per device size | §4 | No |

### Warnings

| # | Item | Status |
|---|---|---|
| W1 | Individual Apple account: seller shows "Ahmed Elzayat"; privacy policy says "Operated by Ahmed elzayat"; the app and copyright say EMS / Park Lane. Keep written permission to use the "Park Lane" name ready (5.2.1). 5.1.1(ix) (regulated fields) no longer applies because Health and clinic are out | Requires verification |
| W2 | Assistant consent says "AI from outside companies" without naming them. 5.1.2(i) needs clear disclosure and explicit permission: the consent exists, so this is a medium risk. Name the company in the privacy policy now, and in the app (`EXPO_PUBLIC_ASSISTANT_AI_PROVIDERS`) in build 13 | Requires verification |
| W3 | Camera text mentions Health Passport; photo-library text is about Health Passport (never asked in build 12) | Requires code changes (build 13, store builds only) |
| W4 | Help & Support shows no contact email (`EXPO_PUBLIC_SUPPORT_EMAIL` unset) | Requires code changes (build 13: set it in `eas.json`) |
| W5 | Export compliance: build says "no non-exempt encryption", but the Meross setup uses AES/ECDH (`merossCrypto.ts`). Not France → no French declaration. Whether a US self-classification report is needed is a legal question | Requires verification (legal) |
| W6 | Assistant service `GET /api/v1/residents` answers 200 without sign-in (123 bytes). Flagged as blocking on 10 Nov; still open. Check what it returns | Requires verification |
| W7 | App ID has extra capabilities (HealthKit, HomeKit, iCloud, Sign in with Apple, Push, Associated Domains…) that the app doesn't use. They are **not** in the signed app, so no effect. Leave them now; editing the App ID would invalidate the profile | Optional (later) |
| W8 | Expo push key with Key ID "Key ID from Apple": build 12 has no push at all, so this does not affect review | Optional (fix before adding push) |
| W9 | iOS Google Maps: not in build 12. When Family Circle ships on iOS, it needs its own iOS setup and an age-rating "Shared Location: Yes" | Not applicable now |
| W10 | iPad layout never tested on an iPad | Requires verification (during the iPad screenshots) |
| W11 | Leftovers in §2 (dead chevrons, stale text) | Requires code changes (low risk) |

### Other checks

| Check | Result |
|---|---|
| App Tracking Transparency | Not needed: no tracking, no IDFA. **Ready** |
| Privacy manifest / required-reason APIs | Present in the build. **Completed** (watch for an ITMS-91053 e-mail) |
| Account deletion in the app (5.1.1(v)) | Settings → Account & security → Delete account; backend deployed. **Completed** |
| Third-party login (4.8) | Not applicable: own accounts only |
| Purpose strings | Camera, microphone, location (Wi-Fi name), local network, photo library present. Texts accurate except W3. **Ready** with W3 |
| Content rights | Answer: **Yes, it contains, shows or accesses third-party content, and I have the necessary rights** (device makers' services through the user's own accounts; weather data under CC BY when on) |
| Age rating | Every content question **None / No**; In-App Controls No; Capabilities: unrestricted web No, user-generated content No (feedback goes only to management), social media No, messaging & chat No (assistant is not person-to-person), **Shared Location No**, advertising No; Medical/Wellness None; **Dating No**. Expected result **4+** |
| Accessibility Nutrition Labels | Voluntary. **Optional**; skip for 1.0 |
| Digital goods questionnaire (if shown) | "Can customers consume digital goods and services in this app?" → **No** |
| EU DSA trader status | Declare once: **not a trader** (Egypt only). Business → Agreements → Compliance |
| China mainland notices | Not relevant: China mainland not selected. Ignore |

---

## 9. Pricing and availability

| Setting | Value |
|---|---|
| Price | Free (USD 0) |
| Availability | **Egypt only** (deselect all, select Egypt). Add Gulf countries later if needed |
| iPhone and iPad apps on Apple silicon Macs | **Untick** (Wi-Fi setup and hotspot features don't work there; untested) |
| Apple Vision Pro | **Untick** |
| Distribution | Public App Store. Alternative: **Unlisted** (link only, same review): submit, write "Requesting unlisted distribution" in the notes, then file https://developer.apple.com/contact/request/unlisted-app/ . Good fallback if Apple says the app serves one organization |
| Release | **Manually release this version** (on the version page, "App Store Version Release") |
| Pre-orders | No |

---

## 10. TestFlight guide

- **Beta review status:** TestFlight tab → iOS builds → 1.0.0 (12). Waiting for Review → In Beta Review → Ready to Test
  (or Rejected; details under App Review). Don't withdraw it.
- **Internal testing (no review, works now):** TestFlight → Internal Testing → + → group "EMS team" → add App Store
  Connect users (roles Admin, App Manager, Developer, Marketing; up to 100). To add someone: Users and Access → + →
  their Apple ID email → role App Manager → tick "Access to TestFlight".
- **External testing:** TestFlight → External Testing → + → group "Clients" → add build 12 → add testers by email (up to
  10,000). Only the first build needs full beta review.
- **Public link:** External group → Testers → Create Public Link → "Open to Anyone" → optional tester limit. Works after
  the build is approved for that group.
- **Feedback:** testers take a screenshot in the app and send it from TestFlight; it shows under TestFlight → Feedback.
  Crashes appear there too.
- **Install without UDIDs:** tester installs the TestFlight app from the App Store, opens the email or public link,
  taps Install. Builds expire after 90 days.

---

## 11. Ad-hoc distribution guide

**Current EAS profiles (verified in `frontend/eas.json`):** `development`, `preview` (internal, full app with sample
data), **`store-preview`** (internal + store mode = what you want), `production` (store). An internal-distribution iOS
build **is** an ad-hoc build. So `store-preview` already does this; no new profile is needed. (If you still want a
profile named `adhoc`, add only that block; with `"extends": "production"` it inherits `autoIncrement`, which bumps
the shared build number.)

**Credentials:** EAS keeps one set per bundle ID **and** per distribution type (App Store vs Ad Hoc), not per profile.
The Ad Hoc set could not be read from the command line without an Apple login, so **Requires verification** on
expo.dev → project → Credentials → iOS → `com.emsiot.parklane`.

Steps (no Apple login in EAS, nothing deleted):

1. **UDIDs.** On each iPhone, open the link from `npx eas-cli@latest device:create` (choose the website/QR option and
   enter team 69R85LZJPY when asked; say no to Apple login). Or connect the iPhone to the Mac → Finder → click the
   serial number until the UDID shows. `npx eas-cli@latest device:list` shows what EAS has.
2. **Apple portal** (developer.apple.com → Certificates, IDs & Profiles): Devices → + → add each UDID (EAS cannot do it
   without the Apple login).
3. Profiles → + → **Ad Hoc** → App ID `com.emsiot.parklane` → certificate: the existing **Apple Distribution: Ahmed
   Elzayat** → select the devices → name `Parklane Ad Hoc` → Generate → Download. The App ID already has Hotspot and
   Access Wi-Fi Information, so the profile includes them.
4. **expo.dev** → Credentials → iOS → `com.emsiot.parklane` → the **Ad Hoc** configuration: upload `Parklane Ad Hoc`
   (the same way you uploaded the App Store profile), keep the same distribution certificate. **Do not touch the App
   Store configuration.**
5. Build: `cd frontend && npx eas-cli@latest build -p ios --profile store-preview`.
6. Install: open the EAS build page on the iPhone → Install. iOS 16+ needs **Settings → Privacy & Security → Developer
   Mode → On** for ad-hoc apps.
7. A new iPhone later: add its UDID in the portal, edit the profile (tick the device), download, upload again,
   rebuild. Limit: 100 iPhones per year.

---

## 12. Final App Store submission checklist

| # | Step | Where | Status |
|---|---|---|---|
| 1 | Version field `1.0.0` | Version page → General | Requires configuration |
| 2 | Promotional text, description, keywords, support URL, copyright | Version page | Ready except support URL (blocker) |
| 3 | Subtitle, categories, content rights | App Information | Ready |
| 4 | Age rating (incl. Shared Location, Dating) | App Information → Age Rating | Ready to enter (§8) |
| 5 | Privacy policy URL + App Privacy answers | App Privacy | Ready to enter (§5), after confirming ⚑ items |
| 6 | Price, Egypt, untick Mac and Vision Pro | Pricing and Availability | Ready to enter (§9) |
| 7 | Screenshots 6.9", 6.3", iPad 13" | Version page → Previews and Screenshots | Submission blocker |
| 8 | Select build (12, or 13 after the fix) | Version page → Build | Requires configuration |
| 9 | App Review information: sign-in, contact, notes, video | Version page → App Review Information | Submission blocker until reviewer apartment and video are ready |
| 10 | Manual release | Version page → App Store Version Release | Requires configuration |
| 11 | DSA trader status "not a trader" | Business → Agreements | Requires configuration (once) |
| 12 | Privacy policy text updated | Backend | Requires configuration |
| 13 | Final check, then **Add for Review → Submit** | Version page | **Only with your explicit go** |

---

## 13. Commands (only where needed)

```bash
# Build 13 after the approved fixes (stored credentials, no Apple login; build number goes to 13)
cd frontend && npx eas-cli@latest build -p ios --profile production --non-interactive

# Upload it to App Store Connect (ASC API key already on Expo)
npx eas-cli@latest submit -p ios --profile production --latest --non-interactive

# Ad-hoc build for registered iPhones
npx eas-cli@latest build -p ios --profile store-preview
```
