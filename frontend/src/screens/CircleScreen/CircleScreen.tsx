import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { BackHandler, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton } from '../../components/common/AppButton';
import { AppText } from '../../components/common/AppText';
import { BackButton } from '../../components/common/BackButton';
import { ErrorNotice } from '../../components/feedback/ErrorNotice';
import { LoadingState } from '../../components/feedback/LoadingState';
import { Notice } from '../../components/feedback/Notice';
import { BottomSheet } from '../../components/layout/BottomSheet';
import { InnerScreenFrame } from '../../components/layout/InnerScreenFrame';
import { PageHeader } from '../../components/layout/PageHeader';
import { FilterChip } from '../../components/ui/FilterChip';
import { NeonPanel } from '../../components/ui/NeonPanel';
import { PanelHeading } from '../../components/ui/PanelHeading';
import { StatusChip } from '../../components/ui/StatusChip';
import { CircleMap, circleMapAvailable, type MapFocus, type MapHighlight } from '../../features/circles/components/CircleMap';
import { useCircleInvites } from '../../features/circles/hooks/useCircleInvites';
import { useCircles } from '../../features/circles/hooks/useCircles';
import { useLiveWatch } from '../../features/circles/hooks/useLiveWatch';
import { useLocationSharing } from '../../features/circles/hooks/useLocationSharing';
import { useMemberHistory } from '../../features/circles/hooks/useMemberHistory';
import {
  MAX_CIRCLE_PLACES,
  boundsFor,
  locatedMembers,
  memberState,
  memberStatusLine,
  type MapBounds,
} from '../../features/circles/services/circleRules';
import { stayPlace, trailBounds } from '../../features/circles/services/historyRules';
import type { Circle, CircleMember, CirclePlace, HistoryEntry, LatLng } from '../../features/circles/types';
import { useEms } from '../../features/ems/hooks/useEms';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useLayoutSize } from '../../hooks/useLayoutSize';
import { useNow } from '../../hooks/useNow';
import { useScreenLayout } from '../../hooks/useScreenLayout';
import type { RootStackScreenProps } from '../../types/navigation.types';
import { circleCopy as copy } from './CircleScreen.data';
import {
  BUTTON_HEIGHT,
  DAY_BUTTON,
  SHEET_HALF,
  SHEET_PEEK,
  SHEET_TOP_GAP,
  SMALL_BUTTON_HEIGHT,
  TOP_BAR_GAP,
  TOP_BAR_HEIGHT,
  createStyles,
} from './CircleScreen.styles';
import { InvitePanel } from './InvitePanel';
import { MemberDetail } from './MemberDetail';
import { MembersPanel } from './MembersPanel';
import { PlacesPanel, emptyPlaceDraft, type PlaceDraft } from './PlacesPanel';
import { SharingPanel } from './SharingPanel';
import { StartPanel } from './StartPanel';

const NO_PLACES: readonly CirclePlace[] = [];
/** The sheet's resting heights, by their place in its list: drawn down, half open, all the way up. */
const SHEET_AT_HALF = 1;
/** How often the line under an opened person's name ("Here for 2 h 51 min") is worked out again. */
const WORDING_REFRESH_MS = 30_000;

type PanelName = 'places' | 'sharing' | 'people';

/**
 * Family Circle (docs/plans/FAMILY_CIRCLE_PLAN.md): the people in your Circles on a map, when each was last seen,
 * how fast they are moving and their battery, the Circle's saved places (Home, School), where each person has been
 * (stops and the rides between them), and your own sharing switch. Without a Circle, make one or join with a code.
 * Owners invite anyone with the app, also people outside the compound. Positions arrive live.
 *
 * On a phone with the map in the build (MapLibre, every iPhone and Android build) the map fills the screen and
 * everything else is in a sheet drawn up over it. Wider screens keep the scrolling page with the map in a panel;
 * the web app and Expo Go show that page without a map.
 */
export function CircleScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const navigation = useNavigation<RootStackScreenProps<'Circle'>['navigation']>();
  const screenLayout = useScreenLayout();
  const safe = useSafeAreaInsets();
  const { ref: frameRef, size: frameSize, onLayout: onFrameLayout } = useLayoutSize();
  const now = useNow(WORDING_REFRESH_MS);
  const inFront = useIsFocused();
  const ems = useEms();
  const circles = useCircles();
  const signedIn = ems.status === 'signedIn' && !ems.passwordChangeRequired;
  const list = circles.state.status === 'ready' ? circles.state.circles : null;
  const sharing = useLocationSharing(list, circles.setSharing);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // A place being added to the Circle on screen: the Places panel fills it in and the map shows it.
  const [placeDraft, setPlaceDraft] = useState<PlaceDraft | null>(null);
  // A finger is on the map: the page holds still, so dragging the map does not scroll it too.
  const [mapTouched, setMapTouched] = useState(false);
  // The person opened from the list or by their pin, the day of their history on screen, and the stop or ride of
  // it shown on the map.
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [daysAgo, setDaysAgo] = useState(0);
  const [entryId, setEntryId] = useState<string | null>(null);
  // Where the map was last told to look. Each telling gets a new key, so asking for the same spot twice moves it twice.
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const tellings = useRef(0);
  const [sheetIndex, setSheetIndex] = useState(SHEET_AT_HALF);

  const selected: Circle | null = list?.find((circle) => circle.id === selectedId) ?? list?.[0] ?? null;
  const places = selected?.places ?? NO_PLACES;
  const draftArea = useMemo(
    () => (placeDraft?.spot ? { ...placeDraft.spot, radiusM: placeDraft.radiusM, label: copy.placeDraftTag } : null),
    [placeDraft],
  );
  const invites = useCircleInvites(selected?.role === 'owner' ? selected.id : null);
  // The same list while nothing changed, so the map's pins don't restart their slide on every render.
  const located = useMemo(() => (selected ? locatedMembers(selected) : []), [selected]);
  // Live view: while this screen is in front, the people who share here send fast updates.
  const someoneShares = selected?.members.some((member) => member.sharing && !member.you) ?? false;
  const live = useLiveWatch(someoneShares && selected ? selected.id : null, inFront);

  const mapShown = signedIn && circleMapAvailable && located.length > 0;
  /** Phones: the map fills the screen, under a sheet. Wider screens keep the page, with the map in a panel. */
  const mapLayout = mapShown && !screenLayout.isWide;
  // One person's history needs the map to be shown on.
  const opened = (mapShown ? selected?.members.find((member) => member.userId === openedId) : null) ?? null;
  const history = useMemberHistory(opened && selected ? selected.id : null, opened?.userId ?? null, daysAgo);
  const shownEntry = history.state.status === 'ready' ? (history.state.entries.find((entry) => entry.id === entryId) ?? null) : null;
  const highlight = useMemo<MapHighlight | null>(() => {
    if (!shownEntry) return null;
    if (shownEntry.kind === 'trip') return { kind: 'trip', id: shownEntry.id, path: shownEntry.path, from: shownEntry.from, to: shownEntry.to };
    const label = stayPlace(shownEntry, places)?.name ?? copy.historyStop;
    return { kind: 'stay', id: shownEntry.id, lat: shownEntry.lat, lng: shownEntry.lng, label };
  }, [shownEntry, places]);

  // The sheet's three heights, from the screen's own height: a peek, under half, and up to the bar at the top.
  const tall = frameSize.height;
  const barBottom = safe.top + TOP_BAR_GAP + TOP_BAR_HEIGHT;
  const snapPoints = useMemo(
    () => (tall > 0 ? [SHEET_PEEK + safe.bottom, Math.round(tall * SHEET_HALF), tall - barBottom - SHEET_TOP_GAP] : null),
    [tall, safe.bottom, barBottom],
  );
  // What lies over the map. The sheet all the way up covers nearly all of it, so people are fitted above the half.
  const covered = snapPoints ? snapPoints[Math.min(sheetIndex, SHEET_AT_HALF)] : 0;
  const mapInsets = useMemo(() => ({ top: barBottom, bottom: covered }), [barBottom, covered]);

  // Android's back button closes an opened person first, then leaves the screen.
  const someoneOpen = opened !== null;
  useEffect(() => {
    if (!someoneOpen || !inFront) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpenedId(null);
      setEntryId(null);
      return true;
    });
    return () => subscription.remove();
  }, [someoneOpen, inFront]);

  const lookAt = (target: LatLng | { bounds: MapBounds }) => {
    tellings.current += 1;
    const key = String(tellings.current);
    setFocus('bounds' in target ? { key, bounds: target.bounds } : { key, lat: target.lat, lng: target.lng });
  };

  const select = (circleId: string) => {
    setSelectedId(circleId);
    // A half-made place and an opened person belong to the Circle they were started in.
    setPlaceDraft(null);
    setOpenedId(null);
    setEntryId(null);
    setFocus(null);
  };

  const onStarted = (circle: Circle, note: string | null) => {
    select(circle.id);
    setMessage(note);
    setAdding(false);
  };

  /** Pressing and holding the map chooses where a new place goes, and opens the form if it was closed. */
  const pickSpot = (spot: LatLng) => {
    if (places.length >= MAX_CIRCLE_PLACES) return;
    setPlaceDraft((current) => ({ ...(current ?? emptyPlaceDraft), spot }));
    // The form is in the sheet: bring it into view.
    setSheetIndex((current) => Math.max(current, SHEET_AT_HALF));
  };

  /** Opens one person: the map goes to them, and the sheet shows where they have been today. */
  const openMember = (member: CircleMember) => {
    setOpenedId(member.userId);
    setDaysAgo(0);
    setEntryId(null);
    setPlaceDraft(null);
    if (member.location) lookAt(member.location);
    setSheetIndex(SHEET_AT_HALF);
  };

  /** Back to everyone: the map shows the whole Circle again. */
  const closeMember = () => {
    setOpenedId(null);
    setEntryId(null);
    const bounds = boundsFor(located);
    const only = located[0]?.location;
    if (bounds) lookAt({ bounds });
    else if (only) lookAt(only);
  };

  /** A stop or ride was tapped: the map shows it, or takes it off again on a second tap. */
  const showEntry = (entry: HistoryEntry) => {
    if (entry.id === entryId) {
      setEntryId(null);
      return;
    }
    setEntryId(entry.id);
    if (entry.kind === 'stay') {
      lookAt(entry);
    } else {
      const bounds = trailBounds(entry.path);
      lookAt(bounds ? { bounds } : entry.from);
    }
    // The sheet all the way up hides the map: draw it down to half.
    setSheetIndex((current) => Math.min(current, SHEET_AT_HALF));
  };

  const changeDay = (next: number) => {
    setDaysAgo(next);
    setEntryId(null);
  };

  const statusOf = (member: CircleMember) => {
    switch (memberState(member)) {
      case 'located':
        return memberStatusLine(member.location!, places, now, member.hereSince);
      case 'waiting':
        return copy.waiting;
      case 'notSharing':
        return copy.notSharing;
    }
  };

  const renderSignedOut = () => (
    <NeonPanel style={styles.panel}>
      <PanelHeading title={copy.signInTitle} iconSet="ionicons" iconName="log-in-outline" divider />
      <AppText variant="bodySmall" color={theme.colors.textSupport}>
        {copy.signInBody}
      </AppText>
      <AppButton title={copy.signIn} variant="gradient" height={BUTTON_HEIGHT} onPress={() => navigation.reset({ index: 0, routes: [{ name: 'Login' }] })} />
    </NeonPanel>
  );

  /** The opened person's name and how they are now, with the way back to everyone. */
  const renderMemberHeading = (member: CircleMember) => (
    <>
      <Pressable
        onPress={closeMember}
        accessibilityRole="button"
        accessibilityLabel={copy.backToEveryone}
        hitSlop={theme.spacing.sm}
        style={({ pressed }) => [styles.dayButton, pressed && styles.pressed]}
      >
        <Ionicons name="chevron-back" size={DAY_BUTTON / 2} color={theme.colors.textPrimary} />
      </Pressable>
      <View style={styles.text}>
        <AppText variant="statValue" numberOfLines={1} accessibilityRole="header">
          {member.name}
        </AppText>
        <AppText variant="tileCaption" color={theme.colors.textSupport} numberOfLines={1}>
          {statusOf(member)}
        </AppText>
      </View>
      {member.you ? <StatusChip label={copy.you} tone="teal" icon="person-outline" /> : null}
    </>
  );

  const renderMember = (member: CircleMember) => (
    <MemberDetail
      key={member.userId}
      member={member}
      places={places}
      history={history.state}
      daysAgo={daysAgo}
      onDayChange={changeDay}
      shownId={entryId}
      onShow={showEntry}
      reload={history.reload}
      forget={history.forget}
      styles={styles}
    />
  );

  const renderLive = () =>
    live.state === 'live' ? (
      <View style={styles.itemRow}>
        {/* In the sheet the chip is in its header, always in view. */}
        {mapLayout ? null : <StatusChip label={copy.liveChip} tone="red" icon="radio-outline" glow />}
        <AppText variant="tileCaption" color={theme.colors.textSupport} style={styles.text}>
          {copy.liveNote}
        </AppText>
      </View>
    ) : live.state === 'paused' ? (
      <Notice tone="info" actions={<AppButton title={copy.liveResume} variant="secondary" height={SMALL_BUTTON_HEIGHT} onPress={live.resume} />}>
        {copy.livePaused}
      </Notice>
    ) : located.length > 0 ? (
      <AppText variant="tileCaption" color={theme.colors.textSupport}>
        {copy.mapNote}
      </AppText>
    ) : null;

  /** Everything about the Circle but the map: the same panels on the page and in the sheet, in each one's order. */
  const renderPanels = (circle: Circle, all: readonly Circle[]) => {
    const mine = circle.members.find((member) => member.you);
    const panels: Record<PanelName, ReactElement> = {
      places: (
        <PlacesPanel
          key={`places-${circle.id}`}
          circle={circle}
          draft={placeDraft}
          onDraftChange={setPlaceDraft}
          mapShown={mapShown}
          addPlace={circles.addPlace}
          removePlace={circles.removePlace}
          styles={styles}
        />
      ),
      sharing: (
        <SharingPanel
          key="sharing"
          circle={circle}
          access={sharing.access}
          busy={sharing.busy}
          turnOn={sharing.turnOn}
          turnOff={sharing.turnOff}
          askAlways={sharing.askAlways}
          openSettings={sharing.openSettings}
          styles={styles}
        />
      ),
      people: <MembersPanel key="people" circle={circle} removeMember={circles.removeMember} onOpen={mapShown ? openMember : undefined} styles={styles} />,
    };
    // In the sheet: people first, as that is what the map shows; a place being made comes to the top, where its
    // form is in view; and the sharing switch comes first for someone who has not turned it on yet.
    // On the page: places belong with the map, right under it when there is one, after the people when there is not.
    const order: (PanelName | null)[] = mapLayout
      ? [placeDraft ? 'places' : null, mine?.sharing ? null : 'sharing', 'people', placeDraft ? null : 'places', mine?.sharing ? 'sharing' : null]
      : [mapShown ? 'places' : null, 'sharing', 'people', mapShown ? null : 'places'];
    return (
      <>
        {all.length > 1 ? (
          <View style={styles.chips} accessibilityLabel={copy.circlesLabel}>
            {all.map((item) => (
              <FilterChip
                key={item.id}
                label={item.name}
                iconSet="ionicons"
                iconName="people-outline"
                selected={item.id === circle.id}
                onPress={() => select(item.id)}
                role="tab"
              />
            ))}
          </View>
        ) : null}
        {renderLive()}
        {order.map((name) => (name ? panels[name] : null))}
        {circle.role === 'owner' ? (
          <InvitePanel circleName={circle.name} open={invites.open} create={invites.create} cancel={invites.cancel} styles={styles} />
        ) : (
          <Notice tone="info">{copy.memberOnly}</Notice>
        )}

        {adding ? (
          <>
            <StartPanel create={circles.create} check={circles.check} join={circles.join} onDone={onStarted} styles={styles} />
            <AppButton title={copy.less} variant="secondary" height={SMALL_BUTTON_HEIGHT} onPress={() => setAdding(false)} />
          </>
        ) : (
          <AppButton title={copy.more} variant="secondary" height={SMALL_BUTTON_HEIGHT} onPress={() => setAdding(true)} />
        )}
      </>
    );
  };

  /** The page: the map in a panel (when there is one), then the opened person or the Circle's panels. */
  const renderCircle = (circle: Circle, all: readonly Circle[]) => (
    <>
      {mapShown ? (
        <NeonPanel style={styles.mapPanel}>
          {/* A new key per Circle opens the map on that Circle's people. */}
          <CircleMap
            key={circle.id}
            members={located}
            places={places}
            draft={draftArea}
            highlight={highlight}
            focus={focus}
            onPickSpot={opened ? undefined : pickSpot}
            onMemberPress={(userId) => {
              const member = circle.members.find((item) => item.userId === userId);
              if (member) openMember(member);
            }}
            onTouchingChange={setMapTouched}
            style={styles.map}
          />
        </NeonPanel>
      ) : null}
      {located.length === 0 ? <Notice tone="info">{copy.mapEmpty}</Notice> : null}
      {opened ? (
        <>
          <View style={styles.itemRow}>{renderMemberHeading(opened)}</View>
          {renderMember(opened)}
        </>
      ) : (
        renderPanels(circle, all)
      )}
    </>
  );

  const renderBody = () => {
    if (!signedIn) {
      return ems.status === 'loading' ? <LoadingState label={copy.loading} /> : renderSignedOut();
    }
    const { state } = circles;
    switch (state.status) {
      case 'loading':
        return <LoadingState label={copy.loading} />;
      case 'error':
        return (
          <ErrorNotice title={copy.loadFailed} retryLabel={copy.retry} onRetry={circles.reload} buttonHeight={SMALL_BUTTON_HEIGHT} tone="warning">
            {state.message}
          </ErrorNotice>
        );
      case 'hidden':
        return (
          <Notice tone="info" title={copy.unavailableTitle}>
            {copy.unavailableBody}
          </Notice>
        );
      case 'ready':
        return selected ? (
          renderCircle(selected, state.circles)
        ) : (
          <StartPanel create={circles.create} check={circles.check} join={circles.join} onDone={onStarted} styles={styles} />
        );
    }
  };

  if (mapLayout && selected && list) {
    const sharingCount = selected.members.filter((member) => member.sharing).length;
    return (
      <View ref={frameRef} onLayout={onFrameLayout} style={styles.screen}>
        <StatusBar style="light" />
        {/* Once the screen's height is known: the map opens fitted into the part the sheet leaves free. */}
        {snapPoints ? (
          <>
            <CircleMap
              key={selected.id}
              members={located}
              places={places}
              draft={draftArea}
              highlight={highlight}
              focus={focus}
              insets={mapInsets}
              onPickSpot={opened ? undefined : pickSpot}
              onMemberPress={(userId) => {
                const member = selected.members.find((item) => item.userId === userId);
                if (member) openMember(member);
              }}
              style={styles.mapFill}
            />
            <View style={[styles.topBar, { top: safe.top + TOP_BAR_GAP }]} pointerEvents="box-none">
              <BackButton size={TOP_BAR_HEIGHT} style={styles.topDisc} />
              <View style={styles.topChip}>
                <AppText variant="statValue" numberOfLines={1} accessibilityRole="header">
                  {copy.title}
                </AppText>
              </View>
            </View>
            <BottomSheet
              snapPoints={snapPoints}
              index={sheetIndex}
              onIndexChange={setSheetIndex}
              handleLabel={copy.sheetHandle}
              contentStyle={styles.sheetContent}
              resetKey={`${selected.id}/${opened?.userId ?? ''}/${placeDraft ? 'place' : ''}`}
              header={
                <View style={styles.sheetHeader}>
                  {opened ? (
                    renderMemberHeading(opened)
                  ) : (
                    <>
                      <View style={styles.text}>
                        <AppText variant="statValue" numberOfLines={1}>
                          {selected.name}
                        </AppText>
                        <AppText variant="tileCaption" color={theme.colors.textSupport} numberOfLines={1}>
                          {copy.peopleCount(selected.members.length, sharingCount)}
                        </AppText>
                      </View>
                      {live.state === 'live' ? <StatusChip label={copy.liveChip} tone="red" icon="radio-outline" glow /> : null}
                    </>
                  )}
                </View>
              }
            >
              {message ? <Notice tone="success">{message}</Notice> : null}
              {opened ? renderMember(opened) : renderPanels(selected, list)}
            </BottomSheet>
          </>
        ) : null}
      </View>
    );
  }

  return (
    <InnerScreenFrame contentStyle={styles.content} scrollEnabled={!mapTouched}>
      <PageHeader title={copy.title} subtitle={copy.subtitle} style={styles.header} />
      {message ? <Notice tone="success">{message}</Notice> : null}
      {renderBody()}
    </InnerScreenFrame>
  );
}
