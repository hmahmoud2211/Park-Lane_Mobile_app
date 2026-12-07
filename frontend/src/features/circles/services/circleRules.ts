import { brand } from '../../../config/brand';
import type { BatteryInfo, Circle, CircleMember, CirclePlace, LocationPoint, MemberPosition } from '../types';

/** Rules for showing a Family Circle, with no React or network (circleRules.checks.ts checks them). */

/** "Just now", "5 min ago", "3 h ago", "Yesterday", or the date, for when a position was taken. */
export function lastSeenLabel(at: string, nowMs: number = Date.now()): string {
  const ms = nowMs - Date.parse(at);
  if (!Number.isFinite(ms) || ms < 60_000) return 'Just now';
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  if (hours < 48) return 'Yesterday';
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export const batteryLabel = (battery: BatteryInfo) => `${Math.round(battery.level * 100)}%${battery.charging ? ' · charging' : ''}`;

/** The chip colour for a battery level: red at 15% and under, amber at 30% and under. */
export function batteryTone(battery: BatteryInfo): 'red' | 'amber' | 'teal' {
  if (battery.charging) return 'teal';
  if (battery.level <= 0.15) return 'red';
  if (battery.level <= 0.3) return 'amber';
  return 'teal';
}

export type MemberState =
  /** Shares and has a position. */
  | 'located'
  /** Shares, but no position has arrived yet (or sharing just started). */
  | 'waiting'
  | 'notSharing';

export function memberState(member: CircleMember): MemberState {
  if (!member.sharing) return 'notSharing';
  return member.location ? 'located' : 'waiting';
}

/** Members with a position, for the map. */
export const locatedMembers = (circle: Circle) => circle.members.filter((member) => member.location !== null);

export interface MapCamera {
  latitude: number;
  longitude: number;
  zoom: number;
}

/** Where the map opens: centred on everyone it shows, zoomed so they all fit (roughly), or null with nobody. */
export function cameraFor(members: readonly CircleMember[]): MapCamera | null {
  const points = members.flatMap((member) => (member.location ? [member.location] : []));
  if (points.length === 0) return null;
  const lats = points.map((point) => point.lat);
  const lngs = points.map((point) => point.lng);
  const span = Math.max(Math.max(...lats) - Math.min(...lats), Math.max(...lngs) - Math.min(...lngs));
  // A span of 360° is zoom 0; each zoom level halves it. One more level out leaves a margin around the dots.
  const zoom = span < SAME_SPOT_DEGREES ? 15 : Math.min(15, Math.max(3, Math.floor(Math.log2(360 / span)) - 1));
  return {
    latitude: (Math.max(...lats) + Math.min(...lats)) / 2,
    longitude: (Math.max(...lngs) + Math.min(...lngs)) / 2,
    zoom,
  };
}

/** Closer together than this (about 200 m), people count as in one spot: the map opens at street level on them. */
const SAME_SPOT_DEGREES = 0.002;

/** The corners of a box on the map, in the order MapLibre takes them. */
export type MapBounds = [west: number, south: number, east: number, north: number];

/**
 * The box around everyone the map shows, for the map to fit exactly whatever its shape. Null with nobody, or when
 * they are all in one spot: a box that small has no size to fit, so the map opens on `cameraFor` instead.
 */
export function boundsFor(members: readonly CircleMember[]): MapBounds | null {
  const points = members.flatMap((member) => (member.location ? [member.location] : []));
  if (points.length === 0) return null;
  const lats = points.map((point) => point.lat);
  const lngs = points.map((point) => point.lng);
  const bounds: MapBounds = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
  return Math.max(bounds[2] - bounds[0], bounds[3] - bounds[1]) < SAME_SPOT_DEGREES ? null : bounds;
}

/** The letters on a member's pin: first and last name's first letters ("Kareem Khaled" is KK), or one for a single name. */
export function memberInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = Array.from(words[0])[0];
  // Two Arabic letters side by side would join into something that is not a word, so an Arabic name gives one.
  if (words.length === 1 || /[؀-ۿ]/.test(first)) return first.toUpperCase();
  return (first + Array.from(words[words.length - 1])[0]).toUpperCase();
}

const METRES_PER_DEGREE = 111_320;
/** Corners of a round area's outline: enough to look round at any zoom. */
const AREA_CORNERS = 48;

/** Round areas on the map as GeoJSON, which MapLibre draws; `id` says whose halo or which place each is. */
export interface MapAreas {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    properties: { id: string };
    geometry: { type: 'Polygon'; coordinates: number[][][] };
  }[];
}

/** A point on the map with a reach in metres: a position with its accuracy, or a place. */
export interface RoundArea {
  lat: number;
  lng: number;
  radiusM: number;
}

/**
 * A circle `radiusM` metres around a point, as one GeoJSON feature. Built as an outline in degrees because MapLibre
 * sizes its own circles in screen pixels, not metres; a degree of longitude is shorter away from the equator, so
 * the outline is widened to stay round on the ground.
 */
function areaFeature(id: string, { lat, lng, radiusM }: RoundArea): MapAreas['features'][number] {
  const latRadius = radiusM / METRES_PER_DEGREE;
  const lngRadius = latRadius / Math.max(0.01, Math.cos((lat * Math.PI) / 180));
  // The outline ends on the corner it started from, as GeoJSON asks.
  const outline = Array.from({ length: AREA_CORNERS + 1 }, (_, corner) => {
    const angle = ((corner % AREA_CORNERS) / AREA_CORNERS) * 2 * Math.PI;
    return [lng + lngRadius * Math.cos(angle), lat + latRadius * Math.sin(angle)];
  });
  return { type: 'Feature', properties: { id }, geometry: { type: 'Polygon', coordinates: [outline] } };
}

/** A circle `accuracyM` metres around each member's position: how far off the phone says it may be. */
export function accuracyHalos(members: readonly CircleMember[]): MapAreas {
  return {
    type: 'FeatureCollection',
    features: members.flatMap((member) => {
      const { location } = member;
      if (!location || !(location.accuracyM > 0)) return [];
      return [areaFeature(member.userId, { lat: location.lat, lng: location.lng, radiusM: location.accuracyM })];
    }),
  };
}

/** The Circle's saved places (or a spot being chosen for a new one) as round areas for the map. */
export function placeAreas(places: readonly (RoundArea & { id: string })[]): MapAreas {
  return { type: 'FeatureCollection', features: places.map((place) => areaFeature(place.id, place)) };
}

/** A Circle holds this many places (the backend refuses the next one). */
export const MAX_CIRCLE_PLACES = 10;
/** The sizes offered for a new place, in metres from its centre: a house, a school or mall, a neighbourhood. */
export const PLACE_SIZES_M = [100, 250, 500] as const;
export const DEFAULT_PLACE_SIZE_M = PLACE_SIZES_M[0];

/** The names of the people who are in a place right now, for its row in the list. */
export function membersAt(place: CirclePlace, members: readonly CircleMember[], places: readonly CirclePlace[]): string[] {
  return members.flatMap((member) => (member.location && placeAt(member.location, places)?.id === place.id ? [member.name] : []));
}

/** Metres between two points. Flat-earth arithmetic: exact enough across a town, and a place is 2 km at most. */
export function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const north = (b.lat - a.lat) * METRES_PER_DEGREE;
  const east = (b.lng - a.lng) * METRES_PER_DEGREE * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot(north, east);
}

/** The saved place a position is in, or null. Inside two at once (School inside a wider Town), the nearer centre wins. */
export function placeAt(location: { lat: number; lng: number }, places: readonly CirclePlace[]): CirclePlace | null {
  let found: { place: CirclePlace; distance: number } | null = null;
  for (const place of places) {
    const distance = metresBetween(location, place);
    if (distance <= place.radiusM && (!found || distance < found.distance)) {
      found = { place, distance };
    }
  }
  return found?.place ?? null;
}

/** Slower than this (a slow walk, about 3 km/h) is standing still, or the phone's position wobbling. */
const MOVING_MPS = 0.8;
/** A speed older than this says nothing about now. */
const SPEED_FRESH_MS = 2 * 60_000;

/** "42 km/h" while someone is on the move, or null: standing still, an old position, or a phone that sent no speed. */
export function speedLabel(location: LocationPoint, nowMs: number = Date.now()): string | null {
  const speed = location.speedMps;
  if (typeof speed !== 'number' || !(speed >= MOVING_MPS)) return null;
  if (nowMs - Date.parse(location.at) > SPEED_FRESH_MS) return null;
  return `${Math.round(speed * 3.6)} km/h`;
}

/** Someone counts as stopped once they have been around one spot this long (the backend ends a ride by the same rule). */
export const STOPPED_AFTER_MS = 10 * 60_000;

/** "25 min", "2 h 51 min", "3 h", "2 d 4 h": how long something took or has lasted. */
export function durationLabel(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
  const days = Math.floor(hours / 24);
  return hours % 24 === 0 ? `${days} d` : `${days} d ${hours % 24} h`;
}

/**
 * How long someone has been where they are, "2 h 51 min", or null while they are on the move, have only just got
 * there, or the backend does not say (`hereSince`).
 */
export function hereForLabel(hereSince: string | null | undefined, nowMs: number = Date.now()): string | null {
  const ms = hereSince ? nowMs - Date.parse(hereSince) : Number.NaN;
  return Number.isFinite(ms) && ms >= STOPPED_AFTER_MS ? durationLabel(ms) : null;
}

/**
 * The line under a name on the map. Stopped somewhere: "At School for 2 h 51 min", or "Here for 2 h 51 min".
 * Otherwise where they are if it is a saved place, how fast they are going if they are moving, and when they were
 * last seen: "At School · Just now", "42 km/h · Just now", "5 min ago".
 */
export function memberStatusLine(
  location: LocationPoint,
  places: readonly CirclePlace[],
  nowMs: number = Date.now(),
  hereSince?: string | null,
): string {
  const place = placeAt(location, places);
  const speed = speedLabel(location, nowMs);
  const hereFor = speed ? null : hereForLabel(hereSince, nowMs);
  if (hereFor) return place ? `At ${place.name} for ${hereFor}` : `Here for ${hereFor}`;
  return [place ? `At ${place.name}` : null, speed, lastSeenLabel(location.at, nowMs)].filter(Boolean).join(' · ');
}

/** Further than this (about 2 km) a pin jumps instead of sliding: it was off for a while, not moving. */
const GLIDE_MAX_DEGREES = 0.02;

/**
 * Where a sliding pin is drawn, `progress` (0..1) of the way from `from` to `to`, easing out so it settles gently.
 * A far jump lands at once.
 */
export function glideStep(from: { lat: number; lng: number }, to: { lat: number; lng: number }, progress: number): { lat: number; lng: number } {
  const far = Math.abs(to.lat - from.lat) > GLIDE_MAX_DEGREES || Math.abs(to.lng - from.lng) > GLIDE_MAX_DEGREES;
  if (far || progress >= 1) return { lat: to.lat, lng: to.lng };
  const eased = 1 - (1 - Math.max(0, progress)) ** 2;
  return { lat: from.lat + (to.lat - from.lat) * eased, lng: from.lng + (to.lng - from.lng) * eased };
}

/** The Circles with one person's new position put in, wherever they share (a `location.updated` event). */
export function withPosition(circles: readonly Circle[], position: MemberPosition): Circle[] {
  return circles.map((circle) => ({
    ...circle,
    members: circle.members.map((member) =>
      member.userId === position.userId && member.sharing
        ? { ...member, location: position.location, battery: position.battery, hereSince: position.hereSince ?? null }
        : member,
    ),
  }));
}

/** The message an owner shares with the invite code. */
export function circleInviteMessage(circleName: string, code: string, appName: string = brand.appName): string {
  return `Join my Family Circle "${circleName}" in the ${appName} app: open Family Circle, tap "Join with a code" and enter ${code}. The code works once, for 24 hours.`;
}
