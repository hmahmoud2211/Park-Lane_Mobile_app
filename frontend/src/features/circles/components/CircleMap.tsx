import type { StyleProp, ViewStyle } from 'react-native';

import { isMapEngineAvailable } from '../services/mapEngine';
import type { RoundArea } from '../services/circleRules';
import type { CircleMember, CirclePlace } from '../types';

export interface CircleMapProps {
  /** Members with a position; others are left off. */
  members: readonly CircleMember[];
  /** The Circle's saved places, drawn as round areas with their names. */
  places?: readonly CirclePlace[];
  /** A place being made: where it would be and how big, with the words for its tag. Drawn apart from saved places. */
  draft?: (RoundArea & { label: string }) | null;
  /** Someone pressed and held the map: the spot under their finger. */
  onPickSpot?: (spot: { lat: number; lng: number }) => void;
  /** A finger went down on the map, or the last one came off: the page behind holds still meanwhile. */
  onTouchingChange?: (touching: boolean) => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Whether this app can draw the Circle map: every iPhone and Android build, since MapLibre needs no key. Not Expo
 * Go, which lacks MapLibre's native code, and not the web app (CircleMap.web.tsx). Without it the Circle is a list.
 */
export const circleMapAvailable = isMapEngineAvailable();

/**
 * A Circle's members as pins on our own map of Egypt (docs/FAMILY_CIRCLE.md), the same on iPhone and Android. The
 * map opens on everyone, leaning back so buildings stand up; pins slide as positions arrive, each with a faint disc
 * showing how exact its position is. Saved places are round areas under the pins.
 */
export function CircleMap(props: CircleMapProps) {
  if (!circleMapAvailable) return null;
  // MapLibre's package throws on import where its native code is missing, so it is loaded only once that is known.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { CircleMapView } = require('./CircleMapView') as typeof import('./CircleMapView');
  return <CircleMapView {...props} />;
}
