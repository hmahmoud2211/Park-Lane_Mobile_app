import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '../../../components/common/AppText';
import { useAppTheme } from '../../../hooks/useAppTheme';
import type { AppTheme } from '../../../types/theme.types';

/** No Figma reference for the Circle map: a small label, narrower than a member's pin so it never hides one. */
const TAG_MAX_WIDTH = 120;
const TAG_PADDING_X = 6;
const TAG_PADDING_Y = 2;
const TAG_STROKE = 1;
const ICON_SIZE = 11;
const ICON_GAP = 3;

export interface PlaceTagProps {
  name: string;
  /** A place being made, not saved yet: drawn in the draft colour. */
  draft?: boolean;
}

/** The name of a saved place on the Circle map, such as Home, in the colour of the place's round area. */
export function PlaceTag({ name, draft = false }: PlaceTagProps) {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const edge = draft ? theme.colors.circleDraftStroke : theme.colors.circlePlaceStroke;

  return (
    <View style={[styles.tag, { borderColor: edge }]} accessible accessibilityRole="text" accessibilityLabel={name}>
      <Ionicons name={draft ? 'add-circle-outline' : 'location'} size={ICON_SIZE} color={edge} />
      <AppText variant="tileCaption" numberOfLines={1} style={styles.name}>
        {name}
      </AppText>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    tag: {
      maxWidth: TAG_MAX_WIDTH,
      flexDirection: 'row',
      alignItems: 'center',
      gap: ICON_GAP,
      paddingHorizontal: TAG_PADDING_X,
      paddingVertical: TAG_PADDING_Y,
      borderRadius: theme.borderRadius.sm,
      borderWidth: TAG_STROKE,
      backgroundColor: theme.colors.circlePinTag,
    },
    name: {
      flexShrink: 1,
    },
  });
}
