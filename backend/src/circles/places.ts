import { randomUUID } from 'node:crypto';

import type { CirclePlace, LocationPoint } from '../../../shared/contracts/circles.ts';
import type { User } from '../ems/auth.ts';
import { notify } from '../ems/notifications.ts';
import { seal, unseal } from '../ems/secrets.ts';
import { ApiError } from '../errors.ts';
import { trimmedText } from '../lib/text.ts';
import * as places from '../repositories/circlePlaces.ts';
import { type CircleMemberRow, findCircle, memberIdsOfCircle } from '../repositories/circles.ts';

/**
 * A Family Circle's saved places (Home, School): round areas everyone in the Circle sees on the map. Anyone in the
 * Circle saves one; whoever saved it, or an owner, removes it. The centre and size are sealed at rest, like positions.
 *
 * When a member who shares in the Circle reports a position that takes them into a place, or out of one, the others
 * in that Circle get a notification (kind `circles`), once each way. There are no push notifications: the alert
 * shows at once in an open app and waits in the inbox otherwise.
 */

export const MAX_PLACES = 10;
const NAME_MAX = 40;
export const MIN_RADIUS_M = 50;
export const MAX_RADIUS_M = 2000;
/** A point rougher than this, and rougher than the place is wide, cannot say which side of the edge it is on. */
const ROUGH_POINT_M = 100;

interface Area {
  lat: number;
  lng: number;
  radiusM: number;
}

const bad = (message: string) => new ApiError('bad_request', message);

/**
 * Leaving counts only this far from the centre: a quarter of the radius past the edge, at least 50 m. A phone standing
 * at the edge wobbles a few metres either way, and would otherwise arrive and leave again and again.
 */
const leavingDistance = (area: Area) => area.radiusM + Math.max(50, area.radiusM / 4);

/** Metres between two points on the ground (great circle). */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** A row's area, or null for one sealed with another key (a restored database): the place is then left out. */
function areaOf(row: places.CirclePlaceRow): Area | null {
  try {
    const { lat, lng, radiusM } = JSON.parse(unseal(row.area)) as Area;
    return typeof lat === 'number' && typeof lng === 'number' && typeof radiusM === 'number' ? { lat, lng, radiusM } : null;
  } catch {
    return null;
  }
}

/** The Circle's places as one of its members sees them. */
export function presentPlaces(circleId: string, viewer: Pick<CircleMemberRow, 'userId' | 'role'> | undefined): CirclePlace[] {
  return places.listCirclePlaces(circleId).flatMap((row) => {
    const area = areaOf(row);
    if (!area) return [];
    return [
      {
        id: row.id,
        name: row.name,
        ...area,
        addedBy: row.createdByName,
        createdAt: row.createdAt,
        removable: viewer !== undefined && (viewer.role === 'owner' || row.createdBy === viewer.userId),
      },
    ];
  });
}

/** Saves a place from POST /api/circles/:id/places. The caller has checked that `userId` is in the Circle. */
export function createPlace(circleId: string, userId: string, body: Record<string, unknown>, now = Date.now()): { id: string; area: Area } {
  const name = trimmedText(body.name, NAME_MAX);
  if (!name) throw bad('Give the place a name, for example "Home".');
  const { lat, lng, radiusM } = body;
  if (typeof lat !== 'number' || !Number.isFinite(lat) || lat < -90 || lat > 90) throw bad('The place needs a latitude from -90 to 90.');
  if (typeof lng !== 'number' || !Number.isFinite(lng) || lng < -180 || lng > 180) throw bad('The place needs a longitude from -180 to 180.');
  if (typeof radiusM !== 'number' || !Number.isFinite(radiusM) || radiusM < MIN_RADIUS_M || radiusM > MAX_RADIUS_M) {
    throw bad(`Choose a size from ${MIN_RADIUS_M} to ${MAX_RADIUS_M} metres.`);
  }
  if (places.countCirclePlaces(circleId) >= MAX_PLACES) {
    throw new ApiError('conflict', `This Circle has ${MAX_PLACES} places, the most it can have. Remove one first.`);
  }
  const id = randomUUID();
  const area: Area = { lat, lng, radiusM: Math.round(radiusM) };
  places.insertCirclePlace({ id, circleId, name, area: seal(JSON.stringify(area)), createdBy: userId, createdAt: new Date(now).toISOString() });
  return { id, area };
}

/**
 * Notes who is inside a new place already, without telling anyone: they were there before it had a name, so the
 * first alert about them is when they leave.
 */
export function markInside(placeId: string, area: Area, positions: Iterable<{ userId: string; lat: number; lng: number }>, now = Date.now()): void {
  for (const position of positions) {
    if (distanceM(position, area) <= area.radiusM) {
      places.insertPlacePresence(placeId, position.userId, now);
    }
  }
}

/** Removes a place: whoever saved it, or an owner. `member` is the signed-in person's membership of the Circle. */
export function removePlace(circleId: string, placeId: string, member: CircleMemberRow): void {
  const place = places.findCirclePlace(circleId, placeId);
  if (!place) {
    throw new ApiError('not_found', 'That place was already removed.');
  }
  if (member.role !== 'owner' && place.createdBy !== member.userId) {
    throw new ApiError('forbidden', 'Only whoever saved this place, or an owner of the Circle, can remove it.');
  }
  places.deleteCirclePlace(circleId, placeId);
}

/**
 * A member's new position: tells the others in each Circle where they share when it takes them into one of its
 * places, or out of one.
 */
export function noteMovement(user: User, point: LocationPoint, now = Date.now()): void {
  const watching = places.listPlacesWatching(user.id);
  if (watching.length === 0) return;
  const inside = places.placeIdsHolding(user.id);
  const at = new Date(now).toISOString();
  for (const place of watching) {
    const area = areaOf(place);
    if (!area || point.accuracyM > Math.max(ROUGH_POINT_M, area.radiusM)) continue;
    const distance = distanceM(point, area);
    const wasInside = inside.has(place.id);
    let moved: 'arrived at' | 'left' | null = null;
    if (!wasInside && distance <= area.radiusM) {
      places.insertPlacePresence(place.id, user.id, now);
      moved = 'arrived at';
    } else if (wasInside && distance > leavingDistance(area)) {
      places.deletePlacePresence(place.id, user.id);
      moved = 'left';
    }
    if (!moved) continue;
    const others = memberIdsOfCircle(place.circleId).filter((id) => id !== user.id);
    const circleName = findCircle(place.circleId)?.name ?? '';
    notify(
      others,
      {
        kind: 'circles',
        title: `${user.name || 'Someone'} ${moved} ${place.name}`,
        body: circleName ? `Family Circle “${circleName}”` : null,
        ref: { type: 'circle', id: place.circleId },
      },
      at,
    );
  }
}
