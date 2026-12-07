import { env } from './env';

/**
 * Our own map server (docs/production.md, "The map server"), which Family Circle's map is drawn from with MapLibre:
 * tiles, fonts and icons for Egypt, public and without a key. The addresses under it are spelled out in
 * features/circles/services/mapStyle.ts.
 */
const DEFAULT_MAPS_URL = 'https://maps.ems-iot.com';

export const mapsConfig = {
  /** EXPO_PUBLIC_MAPS_URL without a trailing slash. */
  baseUrl: ((env.mapsUrl ?? '').trim() || DEFAULT_MAPS_URL).replace(/\/+$/, ''),
  /** The server's tiles stop at zoom 15. MapLibre stretches them further in, and streets stay sharp to about here. */
  maxZoom: 18,
  /**
   * The language of the map's labels, `en` or `ar`. The Circle screen is in English, so English names come first;
   * a place with only an Arabic name still shows it.
   */
  language: 'en',
  /**
   * How far the map leans back when it opens, in degrees, so buildings stand up in 3D. `0` gives a flat map seen
   * from straight above, with flat buildings. People can still tilt it with two fingers.
   */
  pitch: 45,
} as const;
