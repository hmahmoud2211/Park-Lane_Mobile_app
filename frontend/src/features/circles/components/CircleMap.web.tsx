import type { CircleMapProps } from './CircleMap.types';

export type { CircleMapProps, MapFocus, MapHighlight } from './CircleMap.types';

/** The web app shows the Circle as a list only (docs/plans/FAMILY_CIRCLE_PLAN.md, D10). */
export const circleMapAvailable = false;

/**
 * MapLibre's React Native package has no web version. A web map would be MapLibre GL JS with the same style, once
 * the map server allows the web app's address (docs/FAMILY_CIRCLE.md).
 */
export function CircleMap(_props: CircleMapProps) {
  return null;
}
