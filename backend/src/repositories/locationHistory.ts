import { db } from '../ems/db.ts';

/**
 * The location_history table: each person's stops ('stay') and the rides between them ('trip'), made from their
 * reported positions (circles/history.ts). `detail` is sealed by the caller. Kept only while the person shares in a
 * Family Circle: database triggers delete it when they share nowhere, and the account's deletion takes it along.
 */

export type HistoryKind = 'stay' | 'trip';

export interface HistoryRow {
  id: string;
  userId: string;
  kind: HistoryKind;
  /** ms */
  startedAt: number;
  /** ms; null while it is still going on. */
  endedAt: number | null;
  /** Sealed JSON: a stay's spot, or a trip's ends, distance, top speed and path. */
  detail: string;
}

interface RawHistory {
  id: string;
  user_id: string;
  kind: string;
  started_at: number;
  ended_at: number | null;
  detail: string;
}

const COLUMNS = 'id, user_id, kind, started_at, ended_at, detail';

const toRow = (row: RawHistory): HistoryRow => ({
  id: row.id,
  userId: row.user_id,
  kind: row.kind === 'trip' ? 'trip' : 'stay',
  startedAt: Number(row.started_at),
  endedAt: row.ended_at === null ? null : Number(row.ended_at),
  detail: row.detail,
});

export function insertHistory(row: HistoryRow): void {
  db()
    .prepare(`INSERT INTO location_history (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(row.id, row.userId, row.kind, row.startedAt, row.endedAt, row.detail);
}

/** Ends an entry, or with `endedAt` null opens it again; `detail` replaces the saved one when given. */
export function endHistory(id: string, endedAt: number | null, detail?: string): void {
  if (detail === undefined) {
    db().prepare('UPDATE location_history SET ended_at = ? WHERE id = ?').run(endedAt, id);
  } else {
    db().prepare('UPDATE location_history SET ended_at = ?, detail = ? WHERE id = ?').run(endedAt, detail, id);
  }
}

export function deleteHistoryEntry(id: string): void {
  db().prepare('DELETE FROM location_history WHERE id = ?').run(id);
}

/**
 * A person's entries that touch the time between `from` and `to` (ms), newest first, at most `limit`; also the
 * entries named in `alsoIds` whenever they are, which the caller needs to bring a half-finished ride up to date.
 */
export function listHistory(userId: string, from: number, to: number, limit: number, alsoIds: readonly string[] = []): HistoryRow[] {
  const also = alsoIds.length > 0 ? ` OR id IN (${alsoIds.map(() => '?').join(', ')})` : '';
  const rows = db()
    .prepare(
      `SELECT ${COLUMNS} FROM location_history
       WHERE user_id = ? AND ((started_at <= ? AND (ended_at IS NULL OR ended_at >= ?))${also})
       ORDER BY started_at DESC, id LIMIT ?`,
    )
    .all(userId, to, from, ...alsoIds, limit) as unknown as RawHistory[];
  return rows.map(toRow);
}

/** Forgets what ended before `before` (ms). */
export function deleteHistoryBefore(userId: string, before: number): void {
  db().prepare('DELETE FROM location_history WHERE user_id = ? AND ended_at IS NOT NULL AND ended_at < ?').run(userId, before);
}

export function deleteHistoryOf(userId: string): void {
  db().prepare('DELETE FROM location_history WHERE user_id = ?').run(userId);
}
