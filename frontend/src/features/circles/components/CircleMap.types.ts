import type { StyleProp, ViewStyle } from 'react-native';

import type { MapBounds, RoundArea } from '../services/circleRules';
import type { CircleMember, CirclePlace, LatLng } from '../types';

/** Something from a member's history, drawn over the map: a ride's way with its two ends, or a stop. */
export type MapHighlight =
  | { kind: 'trip'; id: string; path: [lat: number, lng: number][]; from: LatLng; to: LatLng | null }
  | { kind: 'stay'; id: string; lat: number; lng: number; label: string };

/** Where the map should look. It moves there whenever `key` changes: a spot at street level, or a box fitted whole. */
export type MapFocus = { key: string; lat: number; lng: number } | { key: string; bounds: MapBounds };

/** The props of the Circle map, the same for the phone's map (CircleMap.tsx) and the web's stand-in (CircleMap.web.tsx). */
export interface CircleMapProps {
  /** Members with a position; others are left off. */
  members: readonly CircleMember[];
  /** The Circle's saved places, drawn as round areas with their names. */
  places?: readonly CirclePlace[];
  /** A place being made: where it would be and how big, with the words for its tag. Drawn apart from saved places. */
  draft?: (RoundArea & { label: string }) | null;
  /** A ride or stop from someone's history. */
  highlight?: MapHighlight | null;
  focus?: MapFocus | null;
  /**
   * How much of the map, in dp, lies under other things: a header at the top, a sheet at the bottom. People and
   * rides are fitted into what is left, and the map's own buttons keep clear of the top part.
   */
  insets?: { top: number; bottom: number };
  /** Someone pressed and held the map: the spot under their finger. */
  onPickSpot?: (spot: LatLng) => void;
  /** Someone tapped a member's pin. */
  onMemberPress?: (userId: string) => void;
  /** A finger went down on the map, or the last one came off: a page the map scrolls with holds still meanwhile. */
  onTouchingChange?: (touching: boolean) => void;
  style?: StyleProp<ViewStyle>;
}
