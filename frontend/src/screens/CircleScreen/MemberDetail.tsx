import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppButton } from '../../components/common/AppButton';
import { AppText } from '../../components/common/AppText';
import { ErrorNotice } from '../../components/feedback/ErrorNotice';
import { LoadingState } from '../../components/feedback/LoadingState';
import { Notice } from '../../components/feedback/Notice';
import { NeonPanel } from '../../components/ui/NeonPanel';
import { PanelHeading } from '../../components/ui/PanelHeading';
import { SelectableCard } from '../../components/ui/SelectableCard';
import { StatusChip } from '../../components/ui/StatusChip';
import type { MemberHistoryState } from '../../features/circles/hooks/useMemberHistory';
import { batteryLabel, batteryTone, hereForLabel, placeAt, speedLabel } from '../../features/circles/services/circleRules';
import { daysBack, entryTimes, historyDay, stayPlace, tripFigures, tripKind } from '../../features/circles/services/historyRules';
import type { CircleMember, CirclePlace, HistoryEntry } from '../../features/circles/types';
import { EmsError } from '../../features/ems/services/emsHttp';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useNow } from '../../hooks/useNow';
import { circleCopy as copy } from './CircleScreen.data';
import { DAY_BUTTON, ENTRY_ICON, SMALL_BUTTON_HEIGHT, type createStyles } from './CircleScreen.styles';

interface MemberDetailProps {
  member: CircleMember;
  places: readonly CirclePlace[];
  history: MemberHistoryState;
  /** The day being looked at: 0 is today, 1 yesterday. */
  daysAgo: number;
  onDayChange: (daysAgo: number) => void;
  /** The stop or ride shown on the map, if any. */
  shownId: string | null;
  /** A stop or ride was tapped: show it on the map, or take it off again. */
  onShow: (entry: HistoryEntry) => void;
  reload: () => void;
  /** Deletes the signed-in person's own history. */
  forget: () => Promise<void>;
  styles: ReturnType<typeof createStyles>;
}

/** How often "Since 9:43 · 2 h 51 min" is worked out again. */
const WORDING_REFRESH_MS = 30_000;
/** Until the backend says how long it keeps history, the day picker goes back this far. */
const DEFAULT_KEPT_DAYS = 30;

/** What a stop or a ride is called, and its icon. */
function titleOf(entry: HistoryEntry, places: readonly CirclePlace[], now: number): { title: string; icon: keyof typeof Ionicons.glyphMap } {
  if (entry.kind === 'stay') {
    const place = stayPlace(entry, places);
    return { title: place ? copy.atPlace(place.name) : copy.historyStop, icon: place ? 'location' : 'pause-circle-outline' };
  }
  if (entry.endedAt === null) return { title: copy.historyOnTheWay, icon: 'navigate-outline' };
  return tripKind(entry, now) === 'drive' ? { title: copy.historyDrive, icon: 'car-outline' } : { title: copy.historyWalk, icon: 'walk-outline' };
}

/**
 * One person in the Circle, in the sheet over the map: how they are now (place, speed, how long they have been
 * there, battery) and where they have been on a chosen day, as stops and the rides between them. Tapping one shows
 * it on the map. A ride ends where the person then stayed for 10 minutes; the backend works that out.
 */
export function MemberDetail({ member, places, history, daysAgo, onDayChange, shownId, onShow, reload, forget, styles }: MemberDetailProps) {
  const theme = useAppTheme();
  const now = useNow(WORDING_REFRESH_MS);
  const [confirming, setConfirming] = useState(false);
  const [forgetting, setForgetting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const day = historyDay(daysAgo, now);
  const furthest = daysBack(history.status === 'ready' ? history.keptDays : DEFAULT_KEPT_DAYS);
  const place = member.location ? placeAt(member.location, places) : null;
  const speed = member.location ? speedLabel(member.location, now) : null;
  const hereFor = speed ? null : hereForLabel(member.hereSince, now);

  const remove = async () => {
    setForgetting(true);
    setFailure(null);
    try {
      await forget();
      setConfirming(false);
    } catch (error) {
      setFailure(error instanceof EmsError ? error.message : copy.historyForgetFailed);
    } finally {
      setForgetting(false);
    }
  };

  const renderEntry = (entry: HistoryEntry) => {
    const { title, icon } = titleOf(entry, places, now);
    const times = entryTimes(entry, now);
    const shown = entry.id === shownId;
    return (
      <SelectableCard
        key={entry.id}
        onPress={() => onShow(entry)}
        selected={shown}
        accessibilityLabel={copy.historyEntryLabel(title, times)}
        accessibilityState={{ selected: shown }}
        pressedStyle={styles.pressed}
        style={styles.item}
      >
        <View style={styles.itemRow}>
          <Ionicons name={icon} size={ENTRY_ICON} color={entry.kind === 'stay' ? theme.colors.textAccentSoft : theme.colors.circleTrail} />
          <View style={styles.text}>
            <AppText variant="statValue">{title}</AppText>
            <AppText variant="tileCaption" color={theme.colors.textSupport}>
              {times}
            </AppText>
            {entry.kind === 'trip' ? (
              <AppText variant="tileCaption" color={theme.colors.textSupport}>
                {tripFigures(entry)}
              </AppText>
            ) : null}
          </View>
          {shown ? <StatusChip label={copy.historyOnMap} tone="teal" icon="map-outline" /> : null}
        </View>
      </SelectableCard>
    );
  };

  const renderHistory = () => {
    switch (history.status) {
      case 'idle':
      case 'loading':
        return <LoadingState label={copy.historyLoading} />;
      case 'unavailable':
        return <Notice tone="info">{copy.historyUnavailable}</Notice>;
      case 'error':
        return (
          <ErrorNotice title={copy.historyFailed} retryLabel={copy.retry} onRetry={reload} buttonHeight={SMALL_BUTTON_HEIGHT} tone="warning">
            {history.message}
          </ErrorNotice>
        );
      case 'ready':
        return history.entries.length > 0 ? (
          history.entries.map(renderEntry)
        ) : (
          <Notice tone="info" title={copy.historyEmpty(day.label)}>
            {copy.historyEmptyHint}
          </Notice>
        );
    }
  };

  return (
    <>
      {member.battery || place || speed || hereFor ? (
        <View style={styles.row}>
          {place ? <StatusChip label={copy.atPlace(place.name)} tone="violet" icon="location-outline" /> : null}
          {speed ? <StatusChip label={speed} tone="indigo" icon="speedometer-outline" /> : null}
          {hereFor ? <StatusChip label={copy.hereFor(hereFor)} tone="slate" icon="time-outline" /> : null}
          {member.battery ? (
            <StatusChip
              label={batteryLabel(member.battery)}
              tone={batteryTone(member.battery)}
              icon={member.battery.charging ? 'battery-charging-outline' : 'battery-half-outline'}
            />
          ) : null}
        </View>
      ) : null}
      {!member.sharing && !member.you ? <Notice tone="info">{copy.notSharingLong}</Notice> : null}

      <NeonPanel style={styles.panel}>
        <PanelHeading title={member.you ? copy.historyMine : copy.historyTitle} iconSet="ionicons" iconName="footsteps-outline" divider />
        <View style={styles.dayRow}>
          <Pressable
            onPress={() => onDayChange(daysAgo + 1)}
            disabled={daysAgo >= furthest}
            accessibilityRole="button"
            accessibilityLabel={copy.historyEarlier}
            accessibilityState={{ disabled: daysAgo >= furthest }}
            hitSlop={theme.spacing.sm}
            style={({ pressed }) => [styles.dayButton, pressed && styles.pressed, daysAgo >= furthest && styles.dimmed]}
          >
            <Ionicons name="chevron-back" size={DAY_BUTTON / 2} color={theme.colors.textPrimary} />
          </Pressable>
          <AppText variant="bodyStrong" align="center" style={styles.text} accessibilityLiveRegion="polite">
            {day.label}
          </AppText>
          <Pressable
            onPress={() => onDayChange(daysAgo - 1)}
            disabled={daysAgo === 0}
            accessibilityRole="button"
            accessibilityLabel={copy.historyLater}
            accessibilityState={{ disabled: daysAgo === 0 }}
            hitSlop={theme.spacing.sm}
            style={({ pressed }) => [styles.dayButton, pressed && styles.pressed, daysAgo === 0 && styles.dimmed]}
          >
            <Ionicons name="chevron-forward" size={DAY_BUTTON / 2} color={theme.colors.textPrimary} />
          </Pressable>
        </View>
        {renderHistory()}
        {history.status === 'ready' ? (
          <AppText variant="tileCaption" color={theme.colors.textSupport}>
            {copy.historyKept(history.keptDays)}
          </AppText>
        ) : null}
        {member.you && history.status === 'ready' ? (
          confirming ? (
            <Notice
              tone="warning"
              actions={
                <>
                  <AppButton title={copy.historyForgetConfirm} variant="secondary" height={SMALL_BUTTON_HEIGHT} loading={forgetting} onPress={() => void remove()} />
                  <AppButton title={copy.cancel} variant="secondary" height={SMALL_BUTTON_HEIGHT} disabled={forgetting} onPress={() => setConfirming(false)} />
                </>
              }
            >
              {copy.historyForgetWarning}
            </Notice>
          ) : (
            <AppButton title={copy.historyForget} variant="secondary" height={SMALL_BUTTON_HEIGHT} onPress={() => setConfirming(true)} />
          )
        ) : null}
        {failure ? <Notice tone="error">{failure}</Notice> : null}
      </NeonPanel>
    </>
  );
}
