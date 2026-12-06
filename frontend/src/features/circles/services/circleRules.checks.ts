/**
 * Behaviour checks for showing a Family Circle: "last seen" wording, battery chips, the map's opening camera, live
 * position updates reaching only Circles where the person shares, and the map itself: pins' initials, accuracy
 * halos and the MapLibre style built for our map server.
 *
 *   npm run check:circles
 */

import type { Circle, CircleMember } from '../types';
import { colors } from '../../../theme/colors';
import {
  accuracyHalos,
  batteryLabel,
  batteryTone,
  boundsFor,
  cameraFor,
  circleInviteMessage,
  glideStep,
  lastSeenLabel,
  memberInitials,
  memberState,
  withPosition,
} from './circleRules';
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
      equal(halos.features[0].properties.userId, 'a', 'whose');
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
