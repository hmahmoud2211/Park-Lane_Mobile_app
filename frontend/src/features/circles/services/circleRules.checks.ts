/**
 * Behaviour checks for showing a Family Circle: "last seen" wording, battery chips, speed, saved places, the map's
 * opening camera, live position updates reaching only Circles where the person shares, and the map itself: pins'
 * initials, accuracy halos, place areas and the MapLibre style built for our map server, flat and in 3D. Also how
 * long someone has been where they are, and their history (historyRules.ts): the day looked at, a ride's wording,
 * and its line on the map.
 *
 *   npm run check:circles
 */

import type { Circle, CircleMember, CirclePlace, HistoryTrip } from '../types';
import { colors } from '../../../theme/colors';
import {
  accuracyHalos,
  batteryLabel,
  batteryTone,
  boundsFor,
  cameraFor,
  circleInviteMessage,
  durationLabel,
  glideStep,
  hereForLabel,
  lastSeenLabel,
  memberInitials,
  memberState,
  memberStatusLine,
  membersAt,
  metresBetween,
  placeAreas,
  placeAt,
  speedLabel,
  withPosition,
} from './circleRules';
import { daysBack, distanceLabel, dotsOf, entrySpan, historyDay, stayPlace, trailBounds, trailOf, tripFigures, tripKind } from './historyRules';
import { circleMapStyle, parkLaneFlavor } from './mapStyle';

const NOW = Date.parse('2026-11-18T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();

function equal(actual: unknown, expected: unknown, what = 'value') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new Error(`${what}: expected ${e}\n        got ${a}`);
  }
}

const member = (userId: string, fields: Partial<CircleMember> = {}): CircleMember => ({
  userId,
  name: userId,
  role: 'member',
  you: false,
  since: '2026-11-01T10:00:00.000Z',
  sharing: false,
  location: null,
  battery: null,
  ...fields,
});

const circle = (id: string, members: CircleMember[]): Circle => ({ id, name: id, role: 'owner', sharing: false, members });

const place = (id: string, name: string, lat: number, lng: number, radiusM: number): CirclePlace => ({
  id,
  name,
  lat,
  lng,
  radiusM,
  addedBy: 'Mona',
  createdAt: '2026-11-01T10:00:00.000Z',
  removable: true,
});

/** A ride from someone's history that began half an hour ago and took `minutes`, along a short bent way. */
const trip = (fields: { distanceM: number; maxSpeedMps: number | null; minutes: number }): HistoryTrip => ({
  kind: 'trip',
  id: 't1',
  startedAt: ago(30 * 60_000),
  endedAt: ago((30 - fields.minutes) * 60_000),
  from: { lat: 30.0, lng: 31.2 },
  to: { lat: 30.0, lng: 31.22 },
  distanceM: fields.distanceM,
  maxSpeedMps: fields.maxSpeedMps,
  path: [
    [30.0, 31.2],
    [30.01, 31.21],
    [30.0, 31.22],
  ],
});

const checks: [string, () => void][] = [
  [
    'last seen reads like a person would say it',
    () => {
      equal(lastSeenLabel(ago(20_000), NOW), 'Just now', 'seconds');
      equal(lastSeenLabel(ago(5 * 60_000), NOW), '5 min ago', 'minutes');
      equal(lastSeenLabel(ago(3 * 3_600_000), NOW), '3 h ago', 'hours');
      equal(lastSeenLabel(ago(30 * 3_600_000), NOW), 'Yesterday', 'yesterday');
      equal(lastSeenLabel(new Date(NOW + 30_000).toISOString(), NOW), 'Just now', 'a phone clock slightly ahead');
    },
  ],
  [
    'the battery chip warns when it runs low, unless charging',
    () => {
      equal(batteryLabel({ level: 0.734, charging: true }), '73% · charging', 'label');
      equal(batteryTone({ level: 0.1, charging: false }), 'red', 'low');
      equal(batteryTone({ level: 0.25, charging: false }), 'amber', 'getting low');
      equal(batteryTone({ level: 0.1, charging: true }), 'teal', 'charging');
    },
  ],
  [
    'a member who shares without a position yet is waiting, not missing',
    () => {
      equal(memberState(member('a')), 'notSharing', 'off');
      equal(memberState(member('a', { sharing: true })), 'waiting', 'no fix yet');
      equal(memberState(member('a', { sharing: true, location: { lat: 30, lng: 31, accuracyM: 10, at: ago(0) } })), 'located', 'located');
    },
  ],
  [
    'the map opens on everyone, close in for one person',
    () => {
      equal(cameraFor([member('a')]), null, 'nobody located');
      const one = cameraFor([member('a', { sharing: true, location: { lat: 30.0, lng: 31.2, accuracyM: 10, at: ago(0) } })]);
      equal(one, { latitude: 30, longitude: 31.2, zoom: 15 }, 'one');
      const two = cameraFor([
        member('a', { sharing: true, location: { lat: 30.0, lng: 31.2, accuracyM: 10, at: ago(0) } }),
        member('b', { sharing: true, location: { lat: 30.2, lng: 31.4, accuracyM: 10, at: ago(0) } }),
      ]);
      equal(two?.latitude.toFixed(2), '30.10', 'centred');
      equal((two?.zoom ?? 0) < 15 && (two?.zoom ?? 0) >= 3, true, 'zoomed out to fit');
    },
  ],
  [
    'a live position reaches only Circles where the person shares',
    () => {
      const shared = circle('family', [member('son', { sharing: true })]);
      const notShared = circle('friends', [member('son', { sharing: false })]);
      const location = { lat: 30.05, lng: 31.23, accuracyM: 12, at: ago(0) };
      const [family, friends] = withPosition([shared, notShared], { userId: 'son', location, battery: { level: 0.5, charging: false } });
      equal(family.members[0].location, location, 'shared');
      equal(friends.members[0].location, null, 'not shared');
    },
  ],
  [
    'a pin slides to its new position, but jumps when it was far away',
    () => {
      const from = { lat: 30.0, lng: 31.0 };
      const to = { lat: 30.001, lng: 31.001 };
      equal(glideStep(from, to, 0), from, 'start');
      equal(glideStep(from, to, 1), to, 'end');
      const half = glideStep(from, to, 0.5);
      equal(half.lat > from.lat && half.lat < to.lat, true, 'in between');
      equal(half.lat - from.lat > (to.lat - from.lat) / 2, true, 'eases out: past halfway at half time');
      equal(glideStep(from, { lat: 30.5, lng: 31.5 }, 0.1), { lat: 30.5, lng: 31.5 }, 'far: lands at once');
    },
  ],
  [
    'the map fits several people as a box, and one spot has no box',
    () => {
      const at = (lat: number, lng: number) => ({ sharing: true, location: { lat, lng, accuracyM: 10, at: ago(0) } });
      equal(boundsFor([member('a')]), null, 'nobody located');
      equal(boundsFor([member('a', at(30.0, 31.2))]), null, 'one person');
      equal(boundsFor([member('a', at(30.0, 31.2)), member('b', at(30.0005, 31.2005))]), null, 'together at home');
      equal(boundsFor([member('a', at(30.0, 31.4)), member('b', at(30.2, 31.2))]), [31.2, 30, 31.4, 30.2], 'west, south, east, north');
    },
  ],
  [
    'a pin carries the initials of the first and last name',
    () => {
      equal(memberInitials('Kareem Khaled'), 'KK', 'two names');
      equal(memberInitials('mona ahmed el sayed'), 'MS', 'first and last, capitals');
      equal(memberInitials('  Omar '), 'O', 'one name');
      equal(memberInitials('محمد علي'), 'م', 'Arabic: one letter, so two do not join');
      equal(memberInitials(''), '?', 'no name');
    },
  ],
  [
    'the halo is a closed circle as wide as the position may be off, in metres',
    () => {
      const halos = accuracyHalos([
        member('a', { sharing: true, location: { lat: 30.0, lng: 31.2, accuracyM: 100, at: ago(0) } }),
        member('b', { sharing: true }),
      ]);
      equal(halos.features.length, 1, 'only members with a position');
      equal(halos.features[0].properties.id, 'a', 'whose');
      const outline = halos.features[0].geometry.coordinates[0];
      equal(outline[0], outline[outline.length - 1], 'closed');
      const metres = ([lng, lat]: number[]) => Math.hypot((lat - 30.0) * 111_320, (lng - 31.2) * 111_320 * Math.cos((30.0 * Math.PI) / 180));
      equal(
        outline.every((corner) => Math.abs(metres(corner) - 100) < 0.5),
        true,
        'every corner 100 m away, east-west as well as north-south',
      );
    },
  ],
  [
    'the map style points at our server, in theme colours, with nothing the server lacks',
    () => {
      const style = circleMapStyle('https://maps.example', colors, 'ar');
      equal(style.sources, { protomaps: { type: 'vector', url: 'https://maps.example/tiles/parklane.json' } }, 'tiles through the map index');
      equal(style.glyphs, 'https://maps.example/assets/fonts/{fontstack}/{range}.pbf', 'fonts');
      equal(style.sprite, 'https://maps.example/assets/sprites/v4/dark', 'icons');
      const ids = style.layers.map((layer) => layer.id);
      equal(ids.includes('roads_major') && ids.includes('places_locality'), true, 'streets and place names are drawn');
      equal(
        ['pois', 'roads_shields', 'roads_oneway', 'address_label'].filter((id) => ids.includes(id)),
        [],
        'shop icons and road clutter are left out',
      );
      equal(
        style.layers.every((layer) => layer.type === 'background' || ('source' in layer && layer.source === 'protomaps')),
        true,
        'every layer reads our tiles',
      );
      // The map server has these three fonts (and Arabic inside them); Devanagari is asked for only by Indian names.
      const served = ['Noto Sans Regular', 'Noto Sans Medium', 'Noto Sans Italic', 'Noto Sans Devanagari Regular v1'];
      const fonts = [...new Set(JSON.stringify(style.layers).match(/Noto Sans[^"]*/g) ?? [])];
      equal(
        fonts.filter((font) => !served.includes(font)),
        [],
        'fonts',
      );
      equal(JSON.stringify(style.layers).includes('name:ar'), true, 'Arabic labels when asked');

      const { pois: _pois, landcover, ...flat } = parkLaneFlavor(colors);
      const theme = new Set<string>(Object.values(colors));
      equal(
        Object.entries({ ...flat, ...landcover }).filter(([, colour]) => typeof colour === 'string' && !theme.has(colour)),
        [],
        'no Protomaps grey left: every part of the map is a theme colour',
      );
    },
  ],
  [
    'tilted, the buildings stand up under the labels; flat, they stay flat',
    () => {
      const flat = circleMapStyle('https://maps.example', colors, 'en').layers;
      equal(flat.some((layer) => layer.id === 'buildings' && layer.type === 'fill'), true, 'flat by default');
      equal(flat.some((layer) => layer.type === 'fill-extrusion'), false, 'nothing stands up on a flat map');

      const tilted = circleMapStyle('https://maps.example', colors, 'en', true).layers;
      const ids = tilted.map((layer) => layer.id);
      equal(ids.includes('buildings'), false, 'the flat buildings are replaced');
      equal(tilted.length, flat.length, 'one layer swapped for one');
      const standing = tilted.find((layer) => layer.id === 'buildings_3d');
      equal(standing?.type, 'fill-extrusion', 'buildings stand up');
      equal(standing && 'source-layer' in standing ? standing['source-layer'] : null, 'buildings', 'from the tiles’ buildings');
      const at = ids.indexOf('buildings_3d');
      const firstLabel = tilted.findIndex((layer) => layer.type === 'symbol');
      equal(at === firstLabel - 1, true, 'above every road, under the first label');
      equal(ids.indexOf('roads_major') < at, true, 'roads are not painted over walls');
      equal(JSON.stringify(standing).includes('"height"') && JSON.stringify(standing).includes('"min_height"'), true, 'heights come from the map');
    },
  ],
  [
    'a speed shows only while someone is on the move, and only while it is fresh',
    () => {
      const going = (speedMps: number | null | undefined, age = 10_000) => ({ lat: 30, lng: 31, accuracyM: 10, at: ago(age), speedMps });
      equal(speedLabel(going(11.7), NOW), '42 km/h', 'driving');
      equal(speedLabel(going(1.4), NOW), '5 km/h', 'walking');
      equal(speedLabel(going(0.3), NOW), null, 'standing still: the position only wobbles');
      equal(speedLabel(going(null), NOW), null, 'the phone gave no speed');
      equal(speedLabel(going(undefined), NOW), null, 'an older app or backend');
      equal(speedLabel(going(25, 5 * 60_000), NOW), null, 'five minutes old says nothing about now');
    },
  ],
  [
    'someone inside a saved place is "at" it; in two at once, the nearer centre wins',
    () => {
      const school = place('school', 'School', 30.0, 31.2, 150);
      const town = place('town', 'Town', 30.001, 31.2, 2000);
      // 0.001° of latitude is about 111 m.
      equal(placeAt({ lat: 30.001, lng: 31.2 }, [school])?.id, 'school', '111 m from the centre of a 150 m place');
      equal(placeAt({ lat: 30.002, lng: 31.2 }, [school]), null, '222 m away: outside');
      equal(placeAt({ lat: 30.0002, lng: 31.2 }, [town, school])?.id, 'school', 'in both: the school is nearer');
      equal(placeAt({ lat: 30.0, lng: 31.2 }, []), null, 'no places saved');
      equal(Math.round(metresBetween({ lat: 30.0, lng: 31.2 }, { lat: 30.0, lng: 31.21 })), 964, 'east-west metres shrink away from the equator');

      const members = [
        member('Mona', { sharing: true, location: { lat: 30.0003, lng: 31.2, accuracyM: 10, at: ago(0) } }),
        member('Omar', { sharing: true, location: { lat: 30.01, lng: 31.2, accuracyM: 10, at: ago(0) } }),
        member('Sara', { sharing: true }),
      ];
      equal(membersAt(school, members, [school, town]), ['Mona'], 'who is at school');
      equal(membersAt(town, members, [school, town]), ['Omar'], 'Mona counts for the school, not the town around it');
    },
  ],
  [
    'the line under a pin says the place, the speed and when, leaving out what is not known',
    () => {
      const school = place('school', 'School', 30.0, 31.2, 150);
      const here = { lat: 30.0, lng: 31.2, accuracyM: 10 };
      equal(memberStatusLine({ ...here, at: ago(10_000), speedMps: 11.7 }, [school], NOW), 'At School · 42 km/h · Just now', 'everything');
      equal(memberStatusLine({ ...here, at: ago(5 * 60_000), speedMps: 11.7 }, [school], NOW), 'At School · 5 min ago', 'an old speed is dropped');
      equal(memberStatusLine({ ...here, lat: 30.1, at: ago(10_000), speedMps: 0 }, [school], NOW), 'Just now', 'elsewhere, standing still');
    },
  ],
  [
    'a saved place is drawn as a closed circle of its own size, named by its id',
    () => {
      const areas = placeAreas([place('home', 'Home', 30.0, 31.2, 250)]);
      equal(areas.features.length, 1, 'one area per place');
      equal(areas.features[0].properties.id, 'home', 'which place');
      const outline = areas.features[0].geometry.coordinates[0];
      equal(outline[0], outline[outline.length - 1], 'closed');
      equal(
        outline.every((corner) => Math.abs(metresBetween({ lat: 30.0, lng: 31.2 }, { lat: corner[1], lng: corner[0] }) - 250) < 1),
        true,
        'every corner 250 m from the centre',
      );
      equal(placeAreas([]).features, [], 'no places, nothing drawn');
    },
  ],
  [
    'how long someone has been somewhere is said in minutes, hours and days, and only once they have stopped',
    () => {
      equal(durationLabel(25 * 60_000), '25 min', 'minutes');
      equal(durationLabel(171 * 60_000), '2 h 51 min', 'hours and minutes');
      equal(durationLabel(180 * 60_000), '3 h', 'whole hours');
      equal(durationLabel(52 * 3_600_000), '2 d 4 h', 'days');
      equal(durationLabel(10_000), '1 min', 'never less than a minute');
      equal(hereForLabel(ago(171 * 60_000), NOW), '2 h 51 min', 'stopped');
      equal(hereForLabel(ago(4 * 60_000), NOW), null, 'only just got there');
      equal(hereForLabel(null, NOW), null, 'the backend does not say');
      equal(hereForLabel(undefined, NOW), null, 'an older backend');
    },
  ],
  [
    'the line under a pin says how long someone has been there once they have stopped, but never while they move',
    () => {
      const school = place('school', 'School', 30.0, 31.2, 150);
      const here = { lat: 30.0, lng: 31.2, accuracyM: 10 };
      const since = ago(171 * 60_000);
      equal(memberStatusLine({ ...here, at: ago(10_000), speedMps: 0 }, [school], NOW, since), 'At School for 2 h 51 min', 'at a saved place');
      equal(memberStatusLine({ ...here, lat: 30.1, at: ago(10_000) }, [school], NOW, since), 'Here for 2 h 51 min', 'anywhere else');
      equal(memberStatusLine({ ...here, at: ago(10_000), speedMps: 11.7 }, [school], NOW, since), 'At School · 42 km/h · Just now', 'moving');
      equal(memberStatusLine({ ...here, at: ago(10_000) }, [school], NOW, ago(60_000)), 'At School · Just now', 'only just arrived');
    },
  ],
  [
    'a live position carries how long the person has been there',
    () => {
      const family = circle('family', [member('son', { sharing: true })]);
      const location = { lat: 30.05, lng: 31.23, accuracyM: 12, at: ago(0) };
      const since = ago(20 * 60_000);
      const [withSince] = withPosition([family], { userId: 'son', location, battery: null, hereSince: since });
      equal(withSince.members[0].hereSince, since, 'kept');
      const [without] = withPosition([withSince], { userId: 'son', location, battery: null });
      equal(without.members[0].hereSince, null, 'an older backend says nothing: the old time is not kept');
    },
  ],
  [
    'the history day is this phone’s own day: today stops at now, earlier days are whole',
    () => {
      const today = historyDay(0, NOW);
      equal(today.label, 'Today', 'today');
      equal(today.to, NOW, 'today ends now');
      equal(today.from <= NOW && NOW - today.from < 24 * 3_600_000, true, 'today began less than a day ago');
      const yesterday = historyDay(1, NOW);
      equal(yesterday.label, 'Yesterday', 'yesterday');
      equal(yesterday.to, today.from - 1, 'yesterday ends where today begins');
      equal(historyDay(3, NOW).label === 'Today' || historyDay(3, NOW).label === 'Yesterday', false, 'earlier days are named by their date');
      equal(daysBack(30), 29, 'thirty days kept: today and twenty-nine before it');
      equal(daysBack(0), 0, 'never before today');
    },
  ],
  [
    'a ride reads as a ride or a walk by its speed, with how far it went and how fast at most',
    () => {
      const drive = trip({ distanceM: 12_400, maxSpeedMps: 22.2, minutes: 25 });
      const walk = trip({ distanceM: 850, maxSpeedMps: 1.6, minutes: 12 });
      const noSpeed = trip({ distanceM: 6_000, maxSpeedMps: null, minutes: 15 });
      equal(tripKind(drive, NOW), 'drive', 'fast at its fastest');
      equal(tripKind(walk, NOW), 'walk', 'slow throughout');
      equal(tripKind(noSpeed, NOW), 'drive', 'no speed from the phone: the average tells');
      equal(tripFigures(drive), '12 km · up to 80 km/h', 'far and fast');
      equal(tripFigures(walk), '850 m · up to 6 km/h', 'short');
      equal(tripFigures(noSpeed), '6.0 km', 'no speed is left out');
      equal(distanceLabel(20), '50 m', 'never less than 50 m');
      equal(distanceLabel(3_449), '3.4 km', 'one decimal under ten kilometres');
    },
  ],
  [
    'a ride still going on lasts until now, a finished one until its end; a stop is named by the saved place it was at',
    () => {
      const school = place('school', 'School', 30.0, 31.2, 150);
      const going = { ...trip({ distanceM: 2_000, maxSpeedMps: 10, minutes: 5 }), endedAt: null, to: null };
      equal(entrySpan(going, NOW), { from: NOW - 30 * 60_000, to: NOW, ongoing: true }, 'still going');
      const atSchool = { kind: 'stay' as const, id: 's1', lat: 30.0, lng: 31.2, arrivedAt: ago(3 * 3_600_000), leftAt: ago(3_600_000) };
      equal(entrySpan(atSchool, NOW), { from: NOW - 3 * 3_600_000, to: NOW - 3_600_000, ongoing: false }, 'finished');
      equal(stayPlace(atSchool, [school])?.name, 'School', 'at a saved place');
      equal(stayPlace({ ...atSchool, lat: 30.1 }, [school]), null, 'somewhere without a name');
    },
  ],
  [
    'a ride is drawn as a line with a dot at each end, and the map is fitted to its box',
    () => {
      const ride = trip({ distanceM: 2_000, maxSpeedMps: 10, minutes: 5 });
      const line = trailOf(ride);
      equal(line.features.length, 1, 'one line');
      equal(line.features[0].geometry.coordinates, [[31.2, 30.0], [31.21, 30.01], [31.22, 30.0]], 'longitude first');
      equal(trailOf({ id: 'short', path: [[30.0, 31.2]] }).features, [], 'one point is not a line');
      equal(trailOf(null).features, [], 'nothing chosen, nothing drawn');
      equal(dotsOf([{ id: 'from', lat: 30.0, lng: 31.2 }]).features[0].geometry.coordinates, [31.2, 30.0], 'a dot, longitude first');
      equal(trailBounds(ride.path), [31.2, 30.0, 31.22, 30.01], 'west, south, east, north');
      equal(trailBounds([[30.0, 31.2]]), null, 'one point has no box');
      equal(trailBounds([]), null, 'no way, no box');
    },
  ],
  ['the invite message carries the code and the app name', () => equal(circleInviteMessage('Family', 'K7Q4-9MXD', 'Parklane').includes('Parklane app') && circleInviteMessage('Family', 'K7Q4-9MXD').includes('K7Q4-9MXD'), true)],
];

let failed = 0;
checks.forEach(([name, check], index) => {
  try {
    check();
    console.log(`PASS  ${index + 1}. ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${index + 1}. ${name}\n        ${(error as Error).message}`);
  }
});
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
process.exitCode = failed ? 1 : 0;
