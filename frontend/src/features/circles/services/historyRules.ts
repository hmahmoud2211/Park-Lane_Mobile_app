import type { CirclePlace, HistoryEntry, HistoryStay, HistoryTrip } from '../types';
import { durationLabel, placeAt, type MapBounds } from './circleRules';

/**
 * Rules for showing someone's location history: the day being looked at, and the words for a stop and for a ride.
 * No React or network (circleRules.checks.ts checks them). The backend makes the history (stops of 10 minutes or
 * more, and the rides between them); here it is only put into words and onto the map.
 */

export interface HistoryDay {
  /** The day's first and last millisecond on this phone's clock; `to` stops at now for today. */
  from: number;
  to: number;
  /** "Today", "Yesterday", or "Mon 30 Nov". */
  label: string;
}

/** The day `daysAgo` days before today (0 is today), as this phone's clock has it. */
export function historyDay(daysAgo: number, nowMs: number = Date.now()): HistoryDay {
  const start = new Date(nowMs);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - daysAgo);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const label =
    daysAgo === 0 ? 'Today' : daysAgo === 1 ? 'Yesterday' : start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return { from: start.getTime(), to: Math.min(end.getTime() - 1, nowMs), label };
}

/** How many days back the day picker goes: what the backend keeps, counting today. */
export const daysBack = (keptDays: number) => Math.max(0, Math.floor(keptDays) - 1);

/** "9:43 AM" (or "09:43", as the phone is set). */
export const clockLabel = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** "850 m" under a kilometre (to the nearest 50), "3.4 km" under ten, "12 km" above. */
export function distanceLabel(metres: number): string {
  if (metres < 1000) return `${Math.max(50, Math.round(metres / 50) * 50)} m`;
  const km = metres / 1000;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

/** When an entry began and ended, in ms; one still going on ends now. */
export function entrySpan(entry: HistoryEntry, nowMs: number = Date.now()): { from: number; to: number; ongoing: boolean } {
  const from = Date.parse(entry.kind === 'stay' ? entry.arrivedAt : entry.startedAt);
  const end = entry.kind === 'stay' ? entry.leftAt : entry.endedAt;
  return { from, to: end ? Date.parse(end) : nowMs, ongoing: end === null };
}

/** A ride faster than this at its fastest, or on average, was not on foot. */
const DRIVE_TOP_MPS = 7;
const DRIVE_AVERAGE_MPS = 2.5;

/** Whether a ride was a drive or a walk, as far as its speed tells. */
export function tripKind(trip: HistoryTrip, nowMs: number = Date.now()): 'drive' | 'walk' {
  const { from, to } = entrySpan(trip, nowMs);
  const seconds = Math.max(1, (to - from) / 1000);
  return (trip.maxSpeedMps ?? 0) >= DRIVE_TOP_MPS || trip.distanceM / seconds >= DRIVE_AVERAGE_MPS ? 'drive' : 'walk';
}

/** The saved place a stop was at, or null: then it is just a stop. */
export const stayPlace = (stay: HistoryStay, places: readonly CirclePlace[]) => placeAt(stay, places);

/** "9:43 AM – 12:34 PM · 2 h 51 min"; a stop or ride still going on reads "Since 9:43 AM · 2 h 51 min". */
export function entryTimes(entry: HistoryEntry, nowMs: number = Date.now()): string {
  const { from, to, ongoing } = entrySpan(entry, nowMs);
  const start = clockLabel(new Date(from).toISOString());
  const lasted = durationLabel(to - from);
  return ongoing ? `Since ${start} · ${lasted}` : `${start} – ${clockLabel(new Date(to).toISOString())} · ${lasted}`;
}

/** "12 km · up to 80 km/h": how far a ride went and how fast at most (when the phone said). */
export function tripFigures(trip: HistoryTrip): string {
  const top = trip.maxSpeedMps !== null && trip.maxSpeedMps >= 1 ? `up to ${Math.round(trip.maxSpeedMps * 3.6)} km/h` : null;
  return [distanceLabel(trip.distanceM), top].filter(Boolean).join(' · ');
}

/** A ride's way as GeoJSON, which MapLibre draws as a line. Longitude first. */
export interface MapTrail {
  type: 'FeatureCollection';
  features: { type: 'Feature'; properties: { id: string }; geometry: { type: 'LineString'; coordinates: number[][] } }[];
}

export function trailOf(trip: Pick<HistoryTrip, 'id' | 'path'> | null): MapTrail {
  // A line needs two points; a ride that has only just begun has one.
  if (!trip || trip.path.length < 2) return { type: 'FeatureCollection', features: [] };
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: { id: trip.id }, geometry: { type: 'LineString', coordinates: trip.path.map(([lat, lng]) => [lng, lat]) } }],
  };
}

/** Spots as GeoJSON points, which MapLibre draws as dots: a ride's two ends, or a stop. */
export interface MapDots {
  type: 'FeatureCollection';
  features: { type: 'Feature'; properties: { id: string }; geometry: { type: 'Point'; coordinates: number[] } }[];
}

export function dotsOf(spots: readonly { id: string; lat: number; lng: number }[]): MapDots {
  return {
    type: 'FeatureCollection',
    features: spots.map((spot) => ({ type: 'Feature', properties: { id: spot.id }, geometry: { type: 'Point', coordinates: [spot.lng, spot.lat] } })),
  };
}

/** The box around a ride's way, for the map to fit; null for a way with no size (one point). */
export function trailBounds(path: readonly (readonly [number, number])[]): MapBounds | null {
  if (path.length === 0) return null;
  const lats = path.map(([lat]) => lat);
  const lngs = path.map(([, lng]) => lng);
  const bounds: MapBounds = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
  return bounds[0] === bounds[2] && bounds[1] === bounds[3] ? null : bounds;
}
