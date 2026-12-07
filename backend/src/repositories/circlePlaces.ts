import { db } from '../ems/db.ts';

/**
 * The circle_places table (a Family Circle's saved places; `area` is sealed by the caller) and
 * circle_place_presence (who is inside which place now). Database triggers clear a person's presence when they
 * leave the Circle or stop sharing in it; deleting a place or a Circle clears the rest (ON DELETE CASCADE).
 */

export interface CirclePlaceRow {
  id: string;
  circleId: string;
  name: string;
  /** Sealed JSON { lat, lng, radiusM }. */
  area: string;
  createdBy: string | null;
  /** '' when whoever saved it has deleted their account. */
  createdByName: string;
  createdAt: string;
}

interface RawPlace {
  id: string;
  circle_id: string;
  name: string;
  area: string;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
}

const toRow = (row: RawPlace): CirclePlaceRow => ({
  id: row.id,
  circleId: row.circle_id,
  name: row.name,
  area: row.area,
  createdBy: row.created_by,
  createdByName: row.created_by_name ?? '',
  createdAt: row.created_at,
});

const PLACE_COLUMNS = 'p.id, p.circle_id, p.name, p.area, p.created_by, users.name AS created_by_name, p.created_at';

export function insertCirclePlace(place: Omit<CirclePlaceRow, 'createdByName'>): void {
  db()
    .prepare('INSERT INTO circle_places (id, circle_id, name, area, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(place.id, place.circleId, place.name, place.area, place.createdBy, place.createdAt);
}

/** A Circle's places, oldest first. */
export function listCirclePlaces(circleId: string): CirclePlaceRow[] {
  const rows = db()
    .prepare(`SELECT ${PLACE_COLUMNS} FROM circle_places p LEFT JOIN users ON users.id = p.created_by WHERE p.circle_id = ? ORDER BY p.created_at, p.id`)
    .all(circleId) as unknown as RawPlace[];
  return rows.map(toRow);
}

export function findCirclePlace(circleId: string, placeId: string): CirclePlaceRow | null {
  const row = db()
    .prepare(`SELECT ${PLACE_COLUMNS} FROM circle_places p LEFT JOIN users ON users.id = p.created_by WHERE p.circle_id = ? AND p.id = ?`)
    .get(circleId, placeId) as RawPlace | undefined;
  return row ? toRow(row) : null;
}

export function countCirclePlaces(circleId: string): number {
  const row = db().prepare('SELECT COUNT(*) AS n FROM circle_places WHERE circle_id = ?').get(circleId) as { n: number };
  return Number(row.n);
}

export function deleteCirclePlace(circleId: string, placeId: string): boolean {
  const result = db().prepare('DELETE FROM circle_places WHERE circle_id = ? AND id = ?').run(circleId, placeId);
  return Number(result.changes) > 0;
}

/** The places of every Circle where the person shares: the ones their movements are checked against. */
export function listPlacesWatching(userId: string): CirclePlaceRow[] {
  const rows = db()
    .prepare(
      `SELECT ${PLACE_COLUMNS} FROM circle_places p JOIN circle_members m ON m.circle_id = p.circle_id
       LEFT JOIN users ON users.id = p.created_by WHERE m.user_id = ? AND m.sharing = 1 ORDER BY p.created_at, p.id`,
    )
    .all(userId) as unknown as RawPlace[];
  return rows.map(toRow);
}

/** The ids of the places the person is inside now. */
export function placeIdsHolding(userId: string): Set<string> {
  const rows = db().prepare('SELECT place_id FROM circle_place_presence WHERE user_id = ?').all(userId) as unknown as { place_id: string }[];
  return new Set(rows.map((row) => row.place_id));
}

export function insertPlacePresence(placeId: string, userId: string, since: number): void {
  db().prepare('INSERT OR IGNORE INTO circle_place_presence (place_id, user_id, since) VALUES (?, ?, ?)').run(placeId, userId, since);
}

export function deletePlacePresence(placeId: string, userId: string): void {
  db().prepare('DELETE FROM circle_place_presence WHERE place_id = ? AND user_id = ?').run(placeId, userId);
}
