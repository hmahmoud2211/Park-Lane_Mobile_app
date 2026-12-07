import { db } from '../ems/db.ts';

/**
 * The location_tracks table: where each person's history stands (staying somewhere, or on the way and since when),
 * as sealed JSON the caller reads and writes whole (circles/history.ts). One row per person, deleted with their
 * history.
 */

export function findTrack(userId: string): string | null {
  const row = db().prepare('SELECT state FROM location_tracks WHERE user_id = ?').get(userId) as { state: string } | undefined;
  return row?.state ?? null;
}

/** The sealed states of these people, by user id. */
export function findTracks(userIds: readonly string[]): Map<string, string> {
  if (userIds.length === 0) {
    return new Map();
  }
  const placeholders = userIds.map(() => '?').join(', ');
  const rows = db().prepare(`SELECT user_id, state FROM location_tracks WHERE user_id IN (${placeholders})`).all(...userIds) as unknown as {
    user_id: string;
    state: string;
  }[];
  return new Map(rows.map((row) => [row.user_id, row.state]));
}

export function upsertTrack(userId: string, state: string, updatedAt: number): void {
  db()
    .prepare(
      `INSERT INTO location_tracks (user_id, state, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`,
    )
    .run(userId, state, updatedAt);
}

export function deleteTrack(userId: string): void {
  db().prepare('DELETE FROM location_tracks WHERE user_id = ?').run(userId);
}
