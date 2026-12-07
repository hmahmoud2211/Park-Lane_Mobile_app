import { randomUUID } from 'node:crypto';

import type { HistoryEntry, LatLng, LocationHistory, LocationPoint } from '../../../shared/contracts/circles.ts';
import type { User } from '../ems/auth.ts';
import { transaction } from '../ems/db.ts';
import { seal, unseal } from '../ems/secrets.ts';
import { ApiError } from '../errors.ts';
import { findMember } from '../repositories/circles.ts';
import * as history from '../repositories/locationHistory.ts';
import { deleteTrack, findTrack, findTracks, upsertTrack } from '../repositories/locationTracks.ts';
import { distanceM } from './places.ts';

/**
 * Family Circle location history: where a person stopped, and the rides between, made from the positions their
 * phone reports (location.ts). Nothing is asked of the phone beyond what it already sends.
 *
 * A person is either staying somewhere or on the way. Setting off (the first position more than 250 m from where
 * they were staying) starts a ride. The ride ends where they then stay for 10 minutes: every position on the way
 * is a possible stop (the "anchor"), given up as soon as they move 150 m on, and once they have been at one for 10
 * minutes the ride is saved as ending there, at the time they got there. A phone standing still sends nothing, so
 * the 10 minutes may pass in silence: the saved rows catch up with the next position, and until then the answer to
 * a question is worked out as if they were still standing at the anchor (`upToDate`).
 *
 * Kept 30 days, sealed like positions, and only while the person shares somewhere (database triggers). A Circle sees
 * a member's history from the moment they turned sharing on in it.
 */

export const KEPT_DAYS = 30;
const KEPT_MS = KEPT_DAYS * 24 * 3600_000;
/** Staying this long in one spot ends a ride there. */
const STAY_MIN_MS = 10 * 60_000;
/** Within this of a spot counts as still at it, while deciding whether a ride has ended. */
const STAY_RADIUS_M = 150;
/** Leaving a stop takes going this far from it: wider than arriving, so a phone on the edge does not come and go. */
const LEAVE_RADIUS_M = 250;
/** A position rougher than this cannot say whether someone has moved. */
const ROUGH_POINT_M = 150;
/** A "ride" shorter than this is walking around the same place: not kept. */
const MIN_TRIP_M = 300;
/** A short "ride" that ends back where it began is the position wobbling indoors: the stop simply goes on. */
const WOBBLE_TRIP_M = 1000;
/** The way taken is kept about this often, and thinned to half each time it grows past PATH_MAX points. */
const PATH_STEP_M = 40;
const PATH_MAX = 400;
/** After a silence, this far at this speed or more is a ride through a place without signal, not a stop. */
const SILENT_RIDE_M = 1000;
const SILENT_RIDE_MPS = 2;
/** The most entries one answer carries: a month of a busy person's days. */
const MAX_ENTRIES = 500;
/** The stop a question's answer adds for a ride that has ended but is not saved as ended yet. */
const PENDING_STAY_ID = 'now';

type PathPoint = [lat: number, lng: number];

interface TripDetail {
  from: LatLng;
  to: LatLng | null;
  distanceM: number;
  maxSpeedMps: number | null;
  path: PathPoint[];
}

/** Where a ride may be ending (or, while staying, the stop itself): the spot, since when, and when last seen at it. */
interface Anchor extends LatLng {
  since: number;
  lastAt: number;
}

interface OpenTrip {
  from: LatLng;
  distanceM: number;
  maxSpeedMps: number | null;
  path: PathPoint[];
  pathStepM: number;
  /** The last position taken in. */
  last: LatLng;
  /** The distance and the path's length when the anchor was set: what the ride comes to if it ends there. */
  anchorDistanceM: number;
  anchorPathLen: number;
  /** The stop they set off from, to go back to if this "ride" turns out to be the position wobbling. */
  left: (LatLng & { id: string; arrivedAt: number }) | null;
}

/** Where a person's history stands. Saved whole, sealed, in location_tracks. */
interface Track {
  /** The time of the last position taken in, ms: older ones are skipped. */
  lastAt: number;
  mode: 'stay' | 'trip';
  /** The open row in location_history: the stop they are at, or the ride they are on. */
  entryId: string;
  anchor: Anchor;
  trip: OpenTrip | null;
}

interface TrackPoint extends LatLng {
  atMs: number;
  speedMps: number | null;
}

/** What one position does to the saved rows. Kept as a list so a question can apply it without saving. */
type Change =
  | { op: 'open'; id: string; kind: history.HistoryKind; startedAt: number; detail: LatLng | TripDetail }
  | { op: 'end'; id: string; endedAt: number; detail?: TripDetail }
  | { op: 'reopen'; id: string }
  | { op: 'drop'; id: string };

const spot = ({ lat, lng }: LatLng): LatLng => ({ lat, lng });
/** Five decimals is about a metre: enough for a line on a map, and a third of the size. */
const pathPoint = ({ lat, lng }: LatLng): PathPoint => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5];

/** The ride as it is saved: still going (`end` null), or cut back to where the person then stayed. */
function tripDetail(trip: OpenTrip, end: LatLng | null): TripDetail {
  if (!end) {
    return { from: trip.from, to: null, distanceM: Math.round(trip.distanceM), maxSpeedMps: trip.maxSpeedMps, path: trip.path };
  }
  const path = trip.path.slice(0, trip.anchorPathLen);
  const last = pathPoint(end);
  const tail = path[path.length - 1];
  if (!tail || tail[0] !== last[0] || tail[1] !== last[1]) {
    path.push(last);
  }
  return { from: trip.from, to: end, distanceM: Math.round(trip.anchorDistanceM), maxSpeedMps: trip.maxSpeedMps, path };
}

function startTrip(from: LatLng, left: OpenTrip['left'], point: TrackPoint, newId: () => string, changes: Change[]): Track {
  const first = distanceM(from, point);
  const path = first > 0 ? [pathPoint(from), pathPoint(point)] : [pathPoint(point)];
  const trip: OpenTrip = {
    from: spot(from),
    distanceM: first,
    maxSpeedMps: point.speedMps,
    path,
    pathStepM: PATH_STEP_M,
    last: spot(point),
    anchorDistanceM: first,
    anchorPathLen: path.length,
    left,
  };
  const id = newId();
  changes.push({ op: 'open', id, kind: 'trip', startedAt: point.atMs, detail: tripDetail(trip, null) });
  return { lastAt: point.atMs, mode: 'trip', entryId: id, anchor: { ...spot(point), since: point.atMs, lastAt: point.atMs }, trip };
}

/** Adds a position to the ride: the distance, the top speed, and the path when it is a step further. */
function extend(trip: OpenTrip, point: TrackPoint): void {
  trip.distanceM += distanceM(trip.last, point);
  trip.last = spot(point);
  if (point.speedMps !== null) {
    trip.maxSpeedMps = Math.max(trip.maxSpeedMps ?? 0, point.speedMps);
  }
  const tail = trip.path[trip.path.length - 1];
  if (tail && distanceM({ lat: tail[0], lng: tail[1] }, point) < trip.pathStepM) {
    return;
  }
  trip.path.push(pathPoint(point));
  if (trip.path.length > PATH_MAX) {
    const end = trip.path.length - 1;
    trip.path = trip.path.filter((_, index) => index % 2 === 0 || index === end);
    trip.pathStepM *= 2;
    trip.anchorPathLen = Math.ceil(trip.anchorPathLen / 2);
  }
}

/** The ride ends at its anchor: saved, or thrown away when it was no ride, and the person is staying from then on. */
function endTrip(track: Track, trip: OpenTrip, newId: () => string, changes: Change[]): Track {
  const { anchor } = track;
  const end = spot(anchor);
  const { left } = trip;
  if (left && trip.anchorDistanceM < WOBBLE_TRIP_M && distanceM(end, left) <= LEAVE_RADIUS_M) {
    // Back where they were without having gone anywhere: they never left.
    changes.push({ op: 'drop', id: track.entryId }, { op: 'reopen', id: left.id });
    return { lastAt: track.lastAt, mode: 'stay', entryId: left.id, anchor: { ...spot(left), since: left.arrivedAt, lastAt: anchor.lastAt }, trip: null };
  }
  if (trip.anchorDistanceM < MIN_TRIP_M) {
    changes.push({ op: 'drop', id: track.entryId });
  } else {
    changes.push({ op: 'end', id: track.entryId, endedAt: anchor.since, detail: tripDetail(trip, end) });
  }
  const id = newId();
  changes.push({ op: 'open', id, kind: 'stay', startedAt: anchor.since, detail: end });
  return { lastAt: track.lastAt, mode: 'stay', entryId: id, anchor: { ...anchor }, trip: null };
}

/**
 * Takes one position in: where the history stands afterwards, and what changes in the saved rows. Touches nothing
 * itself, so a question can ask "and if they are still standing there now?" without saving the answer.
 */
function advance(before: Track | null, point: TrackPoint, newId: () => string): { track: Track; changes: Change[] } {
  const changes: Change[] = [];
  if (!before) {
    // The first position ever: a "ride" from here that is thrown away if they turn out to be staying.
    return { track: startTrip(point, null, point, newId, changes), changes };
  }
  if (point.atMs <= before.lastAt) {
    return { track: before, changes };
  }
  let track = structuredClone(before);
  if (track.mode === 'trip' && track.trip) {
    const { trip, anchor } = track;
    const fromAnchor = distanceM(point, anchor);
    const stoppedFor = point.atMs - anchor.since;
    if (fromAnchor <= STAY_RADIUS_M) {
      extend(trip, point);
      anchor.lastAt = point.atMs;
      track.lastAt = point.atMs;
      return { track: stoppedFor >= STAY_MIN_MS ? endTrip(track, trip, newId, changes) : track, changes };
    }
    const silentFor = (point.atMs - anchor.lastAt) / 1000;
    const rodeOn = fromAnchor > SILENT_RIDE_M && fromAnchor / Math.max(1, silentFor) >= SILENT_RIDE_MPS;
    if (stoppedFor < STAY_MIN_MS || rodeOn) {
      // Still on the way: this position is the next possible stop.
      extend(trip, point);
      track.anchor = { ...spot(point), since: point.atMs, lastAt: point.atMs };
      trip.anchorDistanceM = trip.distanceM;
      trip.anchorPathLen = trip.path.length;
      track.lastAt = point.atMs;
      return { track, changes };
    }
    // They stayed at the anchor long enough, in silence, and have moved since: the ride ended there, and this
    // position is looked at again as one from someone who was staying.
    track = endTrip(track, trip, newId, changes);
  }
  if (distanceM(point, track.anchor) <= LEAVE_RADIUS_M) {
    track.anchor.lastAt = point.atMs;
    track.lastAt = point.atMs;
    return { track, changes };
  }
  // Setting off. A still phone sends nothing, so this first position away is the best word on when they left.
  changes.push({ op: 'end', id: track.entryId, endedAt: point.atMs });
  const left = { ...spot(track.anchor), id: track.entryId, arrivedAt: track.anchor.since };
  return { track: startTrip(track.anchor, left, point, newId, changes), changes };
}

function readTrack(sealed: string | null | undefined): Track | null {
  if (!sealed) {
    return null;
  }
  try {
    const track = JSON.parse(unseal(sealed)) as Track;
    return typeof track.lastAt === 'number' && typeof track.anchor?.since === 'number' ? track : null;
  } catch {
    // Sealed with another key (a restored database): history starts again from the next position.
    return null;
  }
}

/**
 * Works a report's positions into the person's history, oldest first. Called for someone who shares somewhere, with
 * positions the report has already checked.
 */
export function recordPoints(userId: string, points: readonly LocationPoint[], now = Date.now()): void {
  const usable = points
    .filter((point) => point.accuracyM <= ROUGH_POINT_M)
    .map((point): TrackPoint => ({ lat: point.lat, lng: point.lng, atMs: Date.parse(point.at), speedMps: point.speedMps ?? null }))
    .sort((a, b) => a.atMs - b.atMs);
  if (usable.length === 0) {
    return;
  }
  transaction(() => {
    const before = readTrack(findTrack(userId));
    let track = before;
    const changes: Change[] = [];
    for (const point of usable) {
      const step = advance(track, point, randomUUID);
      track = step.track;
      changes.push(...step.changes);
    }
    if (!track || track === before) {
      return;
    }
    for (const change of changes) {
      switch (change.op) {
        case 'open':
          history.insertHistory({ id: change.id, userId, kind: change.kind, startedAt: change.startedAt, endedAt: null, detail: seal(JSON.stringify(change.detail)) });
          break;
        case 'end':
          history.endHistory(change.id, change.endedAt, change.detail ? seal(JSON.stringify(change.detail)) : undefined);
          break;
        case 'reopen':
          history.endHistory(change.id, null);
          break;
        case 'drop':
          history.deleteHistoryEntry(change.id);
          break;
      }
    }
    upsertTrack(userId, seal(JSON.stringify(track)), now);
    history.deleteHistoryBefore(userId, now - KEPT_MS);
  });
}

/** Since when (ms) each of these people has been around where they are now; nobody without a history yet. */
export function hereSinceOf(userIds: readonly string[]): Map<string, number> {
  const since = new Map<string, number>();
  for (const [userId, sealed] of findTracks(userIds)) {
    const track = readTrack(sealed);
    if (track) {
      since.set(userId, track.anchor.since);
    }
  }
  return since;
}

interface Entry {
  id: string;
  kind: history.HistoryKind;
  startedAt: number;
  endedAt: number | null;
  detail: LatLng | TripDetail;
}

/** The saved rows as they would be if the person were still standing where they were last seen, at `now`. */
function upToDate(rows: readonly history.HistoryRow[], track: Track | null, now: number): Entry[] {
  const entries = new Map<string, Entry>();
  for (const row of rows) {
    try {
      entries.set(row.id, { id: row.id, kind: row.kind, startedAt: row.startedAt, endedAt: row.endedAt, detail: JSON.parse(unseal(row.detail)) as Entry['detail'] });
    } catch {
      // Sealed with another key: left out.
    }
  }
  if (!track?.trip || track.mode !== 'trip') {
    return [...entries.values()];
  }
  // The ride in progress is saved only when it starts and ends: its figures so far are in the track.
  const open = entries.get(track.entryId);
  if (open) {
    open.detail = tripDetail(track.trip, null);
  }
  if (now - track.anchor.since < STAY_MIN_MS) {
    return [...entries.values()];
  }
  const still: TrackPoint = { ...spot(track.anchor), atMs: Math.max(now, track.lastAt + 1), speedMps: null };
  for (const change of advance(track, still, () => PENDING_STAY_ID).changes) {
    const entry = entries.get(change.id);
    if (change.op === 'open') {
      entries.set(change.id, { id: change.id, kind: change.kind, startedAt: change.startedAt, endedAt: null, detail: change.detail });
    } else if (change.op === 'drop') {
      entries.delete(change.id);
    } else if (entry && change.op === 'reopen') {
      entry.endedAt = null;
    } else if (entry && change.op === 'end') {
      entry.endedAt = change.endedAt;
      entry.detail = change.detail ?? entry.detail;
    }
  }
  return [...entries.values()];
}

const iso = (ms: number) => new Date(ms).toISOString();

function present(entry: Entry): HistoryEntry {
  if (entry.kind === 'stay') {
    const { lat, lng } = entry.detail as LatLng;
    return { kind: 'stay', id: entry.id, lat, lng, arrivedAt: iso(entry.startedAt), leftAt: entry.endedAt === null ? null : iso(entry.endedAt) };
  }
  const { from, to, distanceM: distance, maxSpeedMps, path } = entry.detail as TripDetail;
  return {
    kind: 'trip',
    id: entry.id,
    startedAt: iso(entry.startedAt),
    endedAt: entry.endedAt === null ? null : iso(entry.endedAt),
    from,
    to,
    distanceM: distance,
    maxSpeedMps,
    path,
  };
}

function timeOf(value: string | null, fallback: number, name: string): number {
  if (value === null || value === '') {
    return fallback;
  }
  const ms = Number(value);
  if (!Number.isFinite(ms) || ms < 0) {
    throw new ApiError('bad_request', `"${name}" must be a time in milliseconds.`);
  }
  return ms;
}

/**
 * GET /api/circles/:id/members/:userId/history?from=&to=. Anyone in the Circle asks about a member who shares in
 * it, and sees what began since that member turned sharing on there (and the stop they are at now, from that
 * moment). A person sees all of their own. Without `from` and `to`, the last 24 hours.
 */
export function memberHistory(user: User, circleId: string, memberId: string, query: URLSearchParams, now = Date.now()): LocationHistory {
  const me = findMember(circleId, user.id);
  if (!me) {
    throw new ApiError('not_found', 'That Circle doesn\'t exist, or you\'re not in it.');
  }
  const own = memberId === user.id;
  const them = own ? me : findMember(circleId, memberId);
  if (!them) {
    throw new ApiError('not_found', 'That person isn\'t in this Circle.');
  }
  const to = timeOf(query.get('to'), now, 'to');
  const asked = timeOf(query.get('from'), to - 24 * 3600_000, 'from');
  if (!own && !them.sharing) {
    return { entries: [], keptDays: KEPT_DAYS };
  }
  const visibleFrom = own ? 0 : (them.sharingSince ?? now);
  const from = Math.max(asked, now - KEPT_MS);
  if (from > to) {
    return { entries: [], keptDays: KEPT_DAYS };
  }

  const track = readTrack(findTrack(memberId));
  const also = track ? [track.entryId, ...(track.trip?.left ? [track.trip.left.id] : [])] : [];
  const entries = upToDate(history.listHistory(memberId, from, to, MAX_ENTRIES, also), track, now)
    .filter((entry) => entry.startedAt <= to && (entry.endedAt === null || entry.endedAt >= from))
    // A ride still going that has not gone anywhere yet is not shown: it may turn out to be no ride at all.
    .filter((entry) => !(entry.kind === 'trip' && entry.endedAt === null && (entry.detail as TripDetail).distanceM < MIN_TRIP_M))
    .flatMap((entry): Entry[] => {
      if (entry.startedAt >= visibleFrom) {
        return [entry];
      }
      // From before they shared here. Where they are now is seen anyway, so that stop shows, from when sharing began.
      return entry.kind === 'stay' && entry.endedAt === null ? [{ ...entry, startedAt: visibleFrom }] : [];
    })
    // Newest first; of two that began at the same moment, the one that ended later (or is still going on).
    .sort((a, b) => b.startedAt - a.startedAt || (b.endedAt ?? Number.MAX_SAFE_INTEGER) - (a.endedAt ?? Number.MAX_SAFE_INTEGER));
  return { entries: entries.map(present), keptDays: KEPT_DAYS };
}

/** DELETE /api/location/history: forgets the signed-in person's own history. It starts again with their next position. */
export function forgetHistory(user: User): { deleted: true } {
  transaction(() => {
    history.deleteHistoryOf(user.id);
    deleteTrack(user.id);
  });
  return { deleted: true };
}
