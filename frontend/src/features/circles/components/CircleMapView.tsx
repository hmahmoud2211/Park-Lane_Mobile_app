import { Camera, GeoJSONSource, Layer, Map as MapLibreMap, Marker, type InitialViewState } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';

import { mapsConfig } from '../../../config/maps';
import { useAppTheme } from '../../../hooks/useAppTheme';
import { useGlidingMembers } from '../hooks/useGlidingMembers';
import { accuracyHalos, boundsFor, cameraFor } from '../services/circleRules';
import { circleMapStyle } from '../services/mapStyle';
import type { CircleMapProps } from './CircleMap';
import { MEMBER_PIN_DISC, MemberPin } from './MemberPin';

/**
 * Room between the outermost people and the map's edge when it opens on several: half a pin's disc above, half a
 * pin's width at the sides, and the name tag below.
 */
const FIT_PADDING = { top: 36, right: 70, bottom: 56, left: 70 };
/** Where the credit button sits: clear of the panel's rounded corner. */
const ATTRIBUTION_INSET = 8;
const HALO_STROKE = 1;

/**
 * The Circle map itself, drawn by MapLibre from our own map server (config/maps.ts) in the app's colours
 * (services/mapStyle.ts). Loaded only through CircleMap, which first checks that MapLibre is in the build.
 *
 * The map's credit button stays on: it shows "© OpenStreetMap" from the map index, which the licence requires.
 */
export function CircleMapView({ members, style }: CircleMapProps) {
  const theme = useAppTheme();
  const located = useMemo(() => members.filter((member) => member.location !== null), [members]);
  // Where the map opens: worked out once from who was there when it appeared, so pins moving later don't yank it.
  // Several people are fitted as a box; one spot has no size to fit, so it opens at street level on its centre.
  const initialView = useMemo<InitialViewState | undefined>(() => {
    const bounds = boundsFor(located);
    if (bounds) return { bounds, padding: FIT_PADDING };
    const camera = cameraFor(located);
    return camera ? { center: [camera.longitude, camera.latitude], zoom: camera.zoom } : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [located.length]);
  // Pins slide to each new position instead of jumping (live view sends one every few seconds).
  const shown = useGlidingMembers(located);
  // Built once: a new style object makes MapLibre load the whole map again.
  const mapStyle = useMemo(() => circleMapStyle(mapsConfig.baseUrl, theme.colors, mapsConfig.language), [theme]);
  const halos = useMemo(() => accuracyHalos(shown), [shown]);

  return (
    <MapLibreMap
      style={style}
      mapStyle={mapStyle}
      // The map sits in a rounded panel inside a scrolling page: a texture view is clipped and scrolls like any view.
      androidView="texture"
      // North stays up and the map stays flat, so two fingers only zoom.
      touchRotate={false}
      touchPitch={false}
      compass={false}
      logo={false}
      tintColor={theme.colors.textAccentSoft}
      attributionPosition={{ bottom: ATTRIBUTION_INSET, right: ATTRIBUTION_INSET }}
    >
      <Camera initialViewState={initialView} maxZoom={mapsConfig.maxZoom} />
      <GeoJSONSource id="circle-halos" data={halos}>
        <Layer id="circle-halo-fill" type="fill" paint={{ 'fill-color': theme.colors.circleHaloFill }} />
        <Layer id="circle-halo-edge" type="line" paint={{ 'line-color': theme.colors.circleHaloStroke, 'line-width': HALO_STROKE }} />
      </GeoJSONSource>
      {shown.map((member) => (
        // Longitude first. The pin hangs from its top edge, lifted by half the disc, so the disc's centre is the position.
        <Marker key={member.userId} id={member.userId} lngLat={[member.location!.lng, member.location!.lat]} anchor="top" offset={[0, -MEMBER_PIN_DISC / 2]}>
          <MemberPin member={member} />
        </Marker>
      ))}
    </MapLibreMap>
  );
}
