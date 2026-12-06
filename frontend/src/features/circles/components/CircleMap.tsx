import type { StyleProp, ViewStyle } from 'react-native';

import { isMapEngineAvailable } from '../services/mapEngine';
import type { CircleMember } from '../types';

export interface CircleMapProps {
  /** Members with a position; others are left off. */
  members: readonly CircleMember[];
  style?: StyleProp<ViewStyle>;
}

/**
 * Whether this app can draw the Circle map: every iPhone and Android build, since MapLibre needs no key. Not Expo
 * Go, which lacks MapLibre's native code, and not the web app (CircleMap.web.tsx). Without it the Circle is a list.
 */
export const circleMapAvailable = isMapEngineAvailable();

/**
 * A Circle's members as pins on our own map of Egypt (docs/FAMILY_CIRCLE.md), the same on iPhone and Android. The
 * map opens on everyone; pins slide as positions arrive, each with a faint disc showing how exact its position is.
 */
export function CircleMap(props: CircleMapProps) {
  if (!circleMapAvailable) return null;
  // MapLibre's package throws on import where its native code is missing, so it is loaded only once that is known.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { CircleMapView } = require('./CircleMapView') as typeof import('./CircleMapView');
  return <CircleMapView {...props} />;
}
