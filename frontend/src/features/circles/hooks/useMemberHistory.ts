import { useCallback, useEffect, useState } from 'react';

import { EmsError, emsErrorText } from '../../ems/services/emsHttp';
import * as api from '../services/circlesApi';
import { historyDay } from '../services/historyRules';
import type { HistoryEntry } from '../types';

export type MemberHistoryState =
  /** Nobody chosen. */
  | { status: 'idle' }
  | { status: 'loading' }
  /** A backend from before location history (it answers the route with a bare 404). */
  | { status: 'unavailable' }
  | { status: 'error'; message: string }
  | { status: 'ready'; entries: HistoryEntry[]; keptDays: number };

type Outcome = Exclude<MemberHistoryState, { status: 'idle' } | { status: 'loading' }>;

/** While looking at today, the history is read again this often: a stop grows longer, a ride goes on. */
const TODAY_REFRESH_MS = 60_000;

/**
 * Where one member of a Circle has been on one day (`daysAgo`: 0 is today), newest first: their stops and the rides
 * between. Pass a null `userId` while nobody is chosen.
 */
export function useMemberHistory(circleId: string | null, userId: string | null, daysAgo: number) {
  const key = circleId && userId ? `${circleId}/${userId}/${daysAgo}` : null;
  const [loaded, setLoaded] = useState<{ key: string; outcome: Outcome } | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!key || !circleId || !userId) return;
    let cancelled = false;
    const day = historyDay(daysAgo);
    api.memberHistory(circleId, userId, day.from, day.to).then(
      (history) => {
        if (!cancelled) setLoaded({ key, outcome: { status: 'ready', entries: history.entries, keptDays: history.keptDays } });
      },
      (error: unknown) => {
        if (cancelled) return;
        const missing = error instanceof EmsError && error.code === 'not_found';
        setLoaded({ key, outcome: missing ? { status: 'unavailable' } : { status: 'error', message: emsErrorText(error) } });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, circleId, userId, daysAgo, version]);

  useEffect(() => {
    if (!key || daysAgo !== 0) return;
    const timer = setInterval(() => setVersion((current) => current + 1), TODAY_REFRESH_MS);
    return () => clearInterval(timer);
  }, [key, daysAgo]);

  const reload = useCallback(() => {
    // A retry after a failure shows it loading again; a refresh keeps the list on screen meanwhile.
    setLoaded((current) => (current?.outcome.status === 'error' ? null : current));
    setVersion((current) => current + 1);
  }, []);

  /** Forgets the signed-in person's own history, then reads it again (empty). */
  const forget = useCallback(async () => {
    await api.forgetHistory();
    setLoaded(null);
    setVersion((current) => current + 1);
  }, []);

  const state: MemberHistoryState = !key ? { status: 'idle' } : loaded?.key === key ? loaded.outcome : { status: 'loading' };
  return { state, reload, forget };
}
