import { useState } from 'react';
import { View } from 'react-native';

import { AppButton } from '../../components/common/AppButton';
import { AppText } from '../../components/common/AppText';
import { GlassSurface } from '../../components/common/GlassSurface';
import { Notice } from '../../components/feedback/Notice';
import { NeonPanel } from '../../components/ui/NeonPanel';
import { PanelHeading } from '../../components/ui/PanelHeading';
import { StatusChip } from '../../components/ui/StatusChip';
import { batteryLabel, batteryTone, hereForLabel, lastSeenLabel, memberState, placeAt, speedLabel } from '../../features/circles/services/circleRules';
import type { Circle, CircleMember } from '../../features/circles/types';
import { EmsError } from '../../features/ems/services/emsHttp';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useNow } from '../../hooks/useNow';
import { circleCopy as copy } from './CircleScreen.data';
import { SMALL_BUTTON_HEIGHT, type createStyles } from './CircleScreen.styles';

interface MembersPanelProps {
  circle: Circle;
  /** Owners remove someone; with the person's own id, they leave. */
  removeMember: (circleId: string, userId: string) => Promise<unknown>;
  /** Opens one person: where they are now and where they have been. Left out where there is no map to show it on. */
  onOpen?: (member: CircleMember) => void;
  styles: ReturnType<typeof createStyles>;
}

/** How often "Seen just now" and a speed are worked out again while the screen stays open. */
const WORDING_REFRESH_MS = 30_000;

/**
 * Who is in the Circle: when each sharing member was last seen, their battery, the saved place they are in and how
 * fast they are going while they move. Owners remove people; anyone leaves.
 */
export function MembersPanel({ circle, removeMember, onOpen, styles }: MembersPanelProps) {
  const theme = useAppTheme();
  const now = useNow(WORDING_REFRESH_MS);
  const places = circle.places ?? [];
  const [confirming, setConfirming] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ id: string; message: string } | null>(null);
  const me = circle.members.find((member) => member.you);

  const remove = async (userId: string, fallback: string) => {
    setWorking(userId);
    setFailure(null);
    try {
      await removeMember(circle.id, userId);
      setConfirming(null);
    } catch (error) {
      setFailure({ id: userId, message: error instanceof EmsError ? error.message : fallback });
    } finally {
      setWorking(null);
    }
  };

  const status = (member: CircleMember) => {
    switch (memberState(member)) {
      case 'located':
        return copy.seen(lastSeenLabel(member.location!.at, now));
      case 'waiting':
        return copy.waiting;
      case 'notSharing':
        return copy.notSharing;
    }
  };

  const renderRow = (member: CircleMember) => {
    const removable = circle.role === 'owner' && !member.you;
    const place = member.location ? placeAt(member.location, places) : null;
    const speed = member.location ? speedLabel(member.location, now) : null;
    const hereFor = speed ? null : hereForLabel(member.hereSince, now);
    // Their history is there to see while they share (their own always is).
    const openable = onOpen && (member.sharing || member.you);
    return (
      <GlassSurface
        key={member.userId}
        radius={theme.borderRadius.sm}
        blurred={false}
        strokeColors={[theme.colors.cardStrokeFrom, theme.colors.featureStrokeTo]}
        fillOpacity={theme.glass.subtleFillOpacity}
        style={styles.item}
      >
        <View style={styles.itemRow}>
          <View style={styles.text}>
            <AppText variant="statValue">{member.name}</AppText>
            <AppText variant="tileCaption" color={theme.colors.textSupport}>
              {status(member)}
            </AppText>
          </View>
          {member.you ? <StatusChip label={copy.you} tone="teal" icon="person-outline" /> : null}
          {member.role === 'owner' ? <StatusChip label={copy.owner} tone="slate" icon="key-outline" /> : null}
        </View>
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
        {openable ? (
          <View style={styles.row}>
            <AppButton
              title={member.you ? copy.openMe : copy.openMember}
              variant="secondary"
              height={SMALL_BUTTON_HEIGHT}
              onPress={() => onOpen(member)}
              accessibilityLabel={member.you ? copy.openMe : copy.openMemberLabel(member.name)}
              style={styles.action}
            />
          </View>
        ) : null}
        {removable && confirming === member.userId ? (
          <Notice
            tone="warning"
            actions={
              <>
                <AppButton
                  title={copy.removeConfirm}
                  variant="secondary"
                  height={SMALL_BUTTON_HEIGHT}
                  loading={working === member.userId}
                  onPress={() => void remove(member.userId, copy.removeFailed)}
                />
                <AppButton title={copy.cancel} variant="secondary" height={SMALL_BUTTON_HEIGHT} disabled={working === member.userId} onPress={() => setConfirming(null)} />
              </>
            }
          >
            {copy.removeWarning(member.name)}
          </Notice>
        ) : removable ? (
          <View style={styles.row}>
            <AppButton
              title={copy.remove}
              variant="secondary"
              height={SMALL_BUTTON_HEIGHT}
              onPress={() => {
                setConfirming(member.userId);
                setFailure(null);
              }}
              accessibilityLabel={`${copy.remove} ${member.name}`}
              style={styles.action}
            />
          </View>
        ) : null}
        {failure?.id === member.userId ? <Notice tone="error">{failure.message}</Notice> : null}
      </GlassSurface>
    );
  };

  return (
    <NeonPanel style={styles.panel}>
      <PanelHeading title={copy.membersTitle} subtitle={circle.name} iconSet="ionicons" iconName="people-outline" divider />
      {circle.members.map(renderRow)}
      {me && confirming === me.userId ? (
        <Notice
          tone="warning"
          actions={
            <>
              <AppButton title={copy.leaveConfirm} variant="secondary" height={SMALL_BUTTON_HEIGHT} loading={working === me.userId} onPress={() => void remove(me.userId, copy.leaveFailed)} />
              <AppButton title={copy.cancel} variant="secondary" height={SMALL_BUTTON_HEIGHT} disabled={working === me.userId} onPress={() => setConfirming(null)} />
            </>
          }
        >
          {copy.leaveWarning}
        </Notice>
      ) : me ? (
        <AppButton
          title={copy.leave}
          variant="secondary"
          height={SMALL_BUTTON_HEIGHT}
          onPress={() => {
            setConfirming(me.userId);
            setFailure(null);
          }}
        />
      ) : null}
      {me && failure?.id === me.userId ? <Notice tone="error">{failure.message}</Notice> : null}
    </NeonPanel>
  );
}
