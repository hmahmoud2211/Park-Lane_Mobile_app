import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '../../../components/common/AppText';
import { useAppTheme } from '../../../hooks/useAppTheme';
import type { AppTheme } from '../../../types/theme.types';
import { batteryLabel, batteryTone, memberInitials, memberStatusLine } from '../services/circleRules';
import type { BatteryInfo, CircleMember, CirclePlace } from '../types';

/** No Figma reference for the Circle map: a 44dp disc (the touch target) in a 3dp gradient ring. */
export const MEMBER_PIN_DISC = 44;
const RING_WIDTH = 3;
const BADGE = 16;
const BADGE_ICON = 10;
const BADGE_STROKE = 1;
/** A fixed width, so the disc stays centred on the position whatever the name's length: room for "First Last (you)". */
const PIN_WIDTH = 132;
const TAG_GAP = 3;
const TAG_PADDING_X = 6;
const TAG_PADDING_Y = 2;
const TAG_STROKE = 1;

export interface MemberPinProps {
  /** A member with a position. */
  member: CircleMember;
  /** The Circle's saved places: a member inside one reads "At Home". */
  places?: readonly CirclePlace[];
  /** The time the wording is worked out for; the map passes a clock so "Just now" and a speed don't go stale. */
  nowMs?: number;
}

const NO_PLACES: readonly CirclePlace[] = [];

/**
 * A family member on the Circle map: their initials in a ring (the Glass frame's gradient; your own is the cards'
 * cyan), a battery mark, and under it their name and a line saying where they are if it is a saved place, how fast
 * they are going if they are moving, and when they were last seen. The disc's centre is the position.
 */
export function MemberPin({ member, places = NO_PLACES, nowMs }: MemberPinProps) {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const ring = member.you
    ? ([theme.colors.cardStrokeFrom, theme.colors.cardStrokeTo] as const)
    : ([theme.colors.frameGradientStart, theme.colors.frameGradientEnd] as const);
  const name = member.you ? `${member.name} (you)` : member.name;
  const seen = member.location ? memberStatusLine(member.location, places, nowMs, member.hereSince) : '';
  const battery = member.battery ? batteryMark(theme, member.battery) : null;

  return (
    <View
      style={styles.pin}
      accessible
      accessibilityRole="text"
      accessibilityLabel={[name, seen, member.battery ? batteryLabel(member.battery) : ''].filter(Boolean).join(', ')}
    >
      <View style={styles.disc}>
        <LinearGradient colors={ring} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.ring}>
          <View style={styles.face}>
            <AppText variant="cardTitle" numberOfLines={1}>
              {memberInitials(member.name)}
            </AppText>
          </View>
        </LinearGradient>
        {battery ? (
          <View style={[styles.badge, { backgroundColor: battery.fill, borderColor: battery.stroke }]}>
            <Ionicons name={battery.icon} size={BADGE_ICON} color={battery.text} />
          </View>
        ) : null}
      </View>
      <View style={styles.tag}>
        <AppText variant="tileTitle" align="center" numberOfLines={1}>
          {name}
        </AppText>
        {/* Two lines: "At School · 42 km/h · Just now" is wider than the pin. */}
        <AppText variant="tileCaption" align="center" color={theme.colors.textSupport} numberOfLines={2}>
          {seen}
        </AppText>
      </View>
    </View>
  );
}

/** The battery mark in the members list's chip colours: teal, amber when getting low, red when nearly empty. */
function batteryMark(theme: AppTheme, battery: BatteryInfo): { icon: keyof typeof Ionicons.glyphMap; text: string; fill: string; stroke: string } {
  const { colors } = theme;
  const icon = battery.charging ? 'battery-charging' : battery.level <= 0.15 ? 'battery-dead' : battery.level <= 0.6 ? 'battery-half' : 'battery-full';
  switch (batteryTone(battery)) {
    case 'red':
      return { icon, text: colors.chipRedText, fill: colors.chipRedFill, stroke: colors.chipRedStroke };
    case 'amber':
      return { icon, text: colors.chipAmberText, fill: colors.chipAmberFill, stroke: colors.chipAmberStroke };
    case 'teal':
      return { icon, text: colors.chipTealText, fill: colors.chipTealFill, stroke: colors.chipTealStroke };
  }
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    pin: {
      width: PIN_WIDTH,
      alignItems: 'center',
      gap: TAG_GAP,
    },
    disc: {
      width: MEMBER_PIN_DISC,
      height: MEMBER_PIN_DISC,
    },
    ring: {
      flex: 1,
      borderRadius: MEMBER_PIN_DISC / 2,
      padding: RING_WIDTH,
    },
    face: {
      flex: 1,
      borderRadius: MEMBER_PIN_DISC / 2 - RING_WIDTH,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.deepNavy,
    },
    badge: {
      position: 'absolute',
      right: -BADGE / 4,
      bottom: -BADGE / 4,
      width: BADGE,
      height: BADGE,
      borderRadius: BADGE / 2,
      borderWidth: BADGE_STROKE,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tag: {
      maxWidth: PIN_WIDTH,
      paddingHorizontal: TAG_PADDING_X,
      paddingVertical: TAG_PADDING_Y,
      borderRadius: theme.borderRadius.sm,
      borderWidth: TAG_STROKE,
      borderColor: theme.colors.bubbleStroke,
      backgroundColor: theme.colors.circlePinTag,
    },
  });
}
