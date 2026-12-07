import { StyleSheet } from 'react-native';

import { NAV_BAR_CLEARANCE } from '../../components/layout/BottomBar';
import { layout } from '../../theme';
import type { AppTheme } from '../../types/theme.types';
import { MAX_CONTENT_WIDTH } from '../../utils/responsive';

/** No Figma reference: the inner screens' frame (16dp gutter, 44/30/18 rhythm, NeonPanels), as on Household. */
const GUTTER = layout.innerScreen.gutter;
const HEADER_GUTTER = layout.innerScreen.headerGutter;
const HEADER_TO_CONTENT = layout.innerScreen.headerToContent;
const CARD_GAP = layout.innerScreen.cardGap;
const PANEL_INSET = layout.innerScreen.panelInset;
const ROW_GAP = 12;
const ITEM_PADDING = 12;
/** Tall enough to see a neighbourhood with a few pins, short enough to leave the list in view. */
const MAP_HEIGHT = 300;
/** The code field: tall enough to read and tap easily. */
export const FIELD_HEIGHT = 56;
export const BUTTON_HEIGHT = layout.innerScreen.buttonHeight;
/** Secondary actions in a row still meet the 44dp touch target. */
export const SMALL_BUTTON_HEIGHT = 44;

/*
 * The map layout (phones with the map in the build): the map fills the screen, a bar with the back ring floats at
 * the top, and everything else is in a sheet drawn up from the bottom. No Figma reference either.
 */
/** The floating bar: a 44dp row, 8dp under the status bar. */
export const TOP_BAR_HEIGHT = 44;
export const TOP_BAR_GAP = 8;
/** The sheet's header under its grab handle: a name and one line, tall enough to drag by. */
export const SHEET_HEADER_HEIGHT = 56;
/** With the handle's 24dp band, what shows of the sheet when it is drawn down. */
export const SHEET_PEEK = 24 + SHEET_HEADER_HEIGHT + 12;
/** The share of the screen the sheet takes when it is half open: the map keeps the larger part. */
export const SHEET_HALF = 0.46;
/** Room left between the top bar and the sheet when it is all the way up. */
export const SHEET_TOP_GAP = 8;
/** History: the icon beside a stop or a ride, and the day picker's arrows (a 44dp touch target with `hitSlop`). */
export const ENTRY_ICON = 22;
export const DAY_BUTTON = 36;

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    content: {
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
      paddingTop: theme.spacing.headerTop,
      paddingHorizontal: GUTTER,
      paddingBottom: NAV_BAR_CLEARANCE + 2 * CARD_GAP,
      gap: CARD_GAP,
    },
    header: {
      marginHorizontal: HEADER_GUTTER - GUTTER,
      marginBottom: HEADER_TO_CONTENT - CARD_GAP,
    },
    panel: {
      padding: PANEL_INSET,
      gap: ROW_GAP,
    },
    mapPanel: {
      padding: 0,
      overflow: 'hidden',
      borderRadius: theme.borderRadius.md,
    },
    map: {
      height: MAP_HEIGHT,
      width: '100%',
    },
    item: {
      padding: ITEM_PADDING,
      gap: theme.spacing.sm,
    },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    text: {
      flex: 1,
      gap: 2,
    },
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.sm,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.sm,
    },
    action: {
      flexGrow: 1,
      paddingHorizontal: theme.spacing.md,
    },
    code: {
      alignSelf: 'center',
      letterSpacing: 2,
    },
    pressed: {
      opacity: 0.7,
    },
    dimmed: {
      opacity: 0.35,
    },

    // The map layout
    screen: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    mapFill: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    topBar: {
      position: 'absolute',
      top: 0,
      left: GUTTER,
      right: GUTTER,
      height: TOP_BAR_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    /** The back ring and the title sit on the sheet's navy, so they read over any part of the map. */
    topDisc: {
      borderColor: theme.colors.bubbleStroke,
      backgroundColor: theme.colors.sheetFill,
    },
    topChip: {
      height: TOP_BAR_HEIGHT,
      flexShrink: 1,
      borderRadius: TOP_BAR_HEIGHT / 2,
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.md,
      borderWidth: 1,
      borderColor: theme.colors.bubbleStroke,
      backgroundColor: theme.colors.sheetFill,
    },
    sheetHeader: {
      height: SHEET_HEADER_HEIGHT,
      paddingHorizontal: GUTTER,
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    sheetContent: {
      paddingHorizontal: GUTTER,
      paddingTop: theme.spacing.sm,
      gap: CARD_GAP,
    },
    dayRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    dayButton: {
      width: DAY_BUTTON,
      height: DAY_BUTTON,
      borderRadius: DAY_BUTTON / 2,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.bubbleStroke,
    },
  });
}
