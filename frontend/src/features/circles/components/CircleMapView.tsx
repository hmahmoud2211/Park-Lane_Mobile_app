import { Camera, GeoJSONSource, Layer, Map as MapLibreMap, Marker, type InitialViewState } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';

import { mapsConfig } from '../../../config/maps';
import { useAppTheme } from '../../../hooks/useAppTheme';
import { useNow } from '../../../hooks/useNow';
import { useGlidingMembers } from '../hooks/useGlidingMembers';
import { accuracyHalos, boundsFor, cameraFor, placeAreas } from '../services/circleRules';
import { circleMapStyle } from '../services/mapStyle';
import type { CirclePlace } from '../types';
import type { CircleMapProps } from './CircleMap';
import { MEMBER_PIN_DISC, MemberPin } from './MemberPin';
import { PlaceTag } from './PlaceTag';

/**
 * Room between the outermost people and the map's edge when it opens on several: half a pin's disc above, half a
 * pin's width at the sides, and the name tag below.
 */
const FIT_PADDING = { top: 36, right: 70, bottom: 56, left: 70 };
/** Where the credit button and the compass sit: clear of the panel's rounded corners. */
const ORNAMENT_INSET = 8;
const HALO_STROKE = 1;
const PLACE_STROKE = 1.5;
/** A place being made has a dashed edge: this long a dash and gap, in line widths. */
const DRAFT_DASH = [2, 2];
/** A place's name sits this far above its centre, so a pin standing on the centre does not cover it. */
const PLACE_TAG_LIFT = MEMBER_PIN_DISC / 2 + 4;
/** How often "Just now" and a speed under the pins are worked out again. */
const WORDING_REFRESH_MS = 30_000;

const NO_PLACES: readonly CirclePlace[] = [];
/** The map leans back and its buildings stand up; with `pitch` 0 it is flat, seen from straight above. */
const TILTED = mapsConfig.pitch > 0;

/**
 * The Circle map itself, drawn by MapLibre from our own map server (config/maps.ts) in the app's colours
 * (services/mapStyle.ts). Loaded only through CircleMap, which first checks that MapLibre is in the build.
 *
 * The map's credit button stays on: it shows "© OpenStreetMap" from the map index, which the licence requires.
 */
export function CircleMapView({ members, places = NO_PLACES, draft = null, onPickSpot, onTouchingChange, style }: CircleMapProps) {
  const theme = useAppTheme();
  const located = useMemo(() => members.filter((member) => member.location !== null), [members]);
  // Where the map opens: worked out once from who was there when it appeared, so pins moving later don't yank it.
  // Several people are fitted as a box; one spot has no size to fit, so it opens at street level on its centre.
  const initialView = useMemo<InitialViewState | undefined>(() => {
    const bounds = boundsFor(located);
    if (bounds) return { bounds, padding: FIT_PADDING, pitch: mapsConfig.pitch };
    const camera = cameraFor(located);
    return camera ? { center: [camera.longitude, camera.latitude], zoom: camera.zoom, pitch: mapsConfig.pitch } : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [located.length]);
  // Pins slide to each new position instead of jumping (live view sends one every few seconds).
  const shown = useGlidingMembers(located);
  const now = useNow(WORDING_REFRESH_MS);
  // Built once: a new style object makes MapLibre load the whole map again.
  const mapStyle = useMemo(() => circleMapStyle(mapsConfig.baseUrl, theme.colors, mapsConfig.language, TILTED), [theme]);
  const halos = useMemo(() => accuracyHalos(shown), [shown]);
  const placeShapes = useMemo(() => placeAreas(places), [places]);
  const draftShape = useMemo(() => placeAreas(draft ? [{ ...draft, id: 'draft' }] : []), [draft]);

  // The page behind is told while a finger is on the map, so dragging the map never scrolls the page as well.
  const touching = useRef(false);
  const tell = useRef(onTouchingChange);
  useEffect(() => {
    tell.current = onTouchingChange;
  });
  const setTouching = (next: boolean) => {
    if (touching.current === next) return;
    touching.current = next;
    tell.current?.(next);
  };
  const onFingerUp = (event: GestureResponderEvent) => {
    // Two fingers zooming: the page stays held until the last one lifts.
    if (event.nativeEvent.touches.length === 0) setTouching(false);
  };
  // The map going away mid-touch (another Circle picked) must not leave the page held.
  useEffect(
    () => () => {
      if (touching.current) tell.current?.(false);
    },
    [],
  );

  return (
    <View style={style} onTouchStart={() => setTouching(true)} onTouchEnd={onFingerUp} onTouchCancel={() => setTouching(false)}>
      <MapLibreMap
        style={styles.map}
        mapStyle={mapStyle}
        // The map sits in a rounded panel inside a scrolling page: a texture view is clipped and scrolls like any view.
        androidView="texture"
        // Said out loud although it is the default: only then does the Android map ask the scrolling page to leave
        // a drag alone, so the map pans up and down instead of the page scrolling.
        dragPan
        // Two fingers turn the map and tilt it, as in any map app. The compass shows once it is turned; a tap on it
        // puts north back up.
        touchRotate
        touchPitch={TILTED}
        compass
        compassHiddenFacingNorth
        compassPosition={{ top: ORNAMENT_INSET, right: ORNAMENT_INSET }}
        logo={false}
        tintColor={theme.colors.textAccentSoft}
        attributionPosition={{ bottom: ORNAMENT_INSET, right: ORNAMENT_INSET }}
        onLongPress={
          onPickSpot
            ? (event) => {
                // Longitude first.
                const [lng, lat] = event.nativeEvent.lngLat;
                onPickSpot({ lat, lng });
              }
            : undefined
        }
      >
        <Camera initialViewState={initialView} maxZoom={mapsConfig.maxZoom} />
        {/* Drawn in this order: places at the bottom, the place being made over them, people's halos on top. */}
        <GeoJSONSource id="circle-places" data={placeShapes}>
          <Layer id="circle-place-fill" type="fill" paint={{ 'fill-color': theme.colors.circlePlaceFill }} />
          <Layer id="circle-place-edge" type="line" paint={{ 'line-color': theme.colors.circlePlaceStroke, 'line-width': PLACE_STROKE }} />
        </GeoJSONSource>
        <GeoJSONSource id="circle-draft" data={draftShape}>
          <Layer id="circle-draft-fill" type="fill" paint={{ 'fill-color': theme.colors.circleDraftFill }} />
          <Layer
            id="circle-draft-edge"
            type="line"
            paint={{ 'line-color': theme.colors.circleDraftStroke, 'line-width': PLACE_STROKE, 'line-dasharray': DRAFT_DASH }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="circle-halos" data={halos}>
          <Layer id="circle-halo-fill" type="fill" paint={{ 'fill-color': theme.colors.circleHaloFill }} />
          <Layer id="circle-halo-edge" type="line" paint={{ 'line-color': theme.colors.circleHaloStroke, 'line-width': HALO_STROKE }} />
        </GeoJSONSource>
        {places.map((place) => (
          <Marker key={place.id} id={`place-${place.id}`} lngLat={[place.lng, place.lat]} anchor="bottom" offset={[0, -PLACE_TAG_LIFT]}>
            <PlaceTag name={place.name} />
          </Marker>
        ))}
        {draft ? (
          <Marker id="place-draft" lngLat={[draft.lng, draft.lat]} anchor="bottom" offset={[0, -PLACE_TAG_LIFT]}>
            <PlaceTag name={draft.label} draft />
          </Marker>
        ) : null}
        {shown.map((member) => (
          // Longitude first. The pin hangs from its top edge, lifted by half the disc, so the disc's centre is the position.
          <Marker key={member.userId} id={member.userId} lngLat={[member.location!.lng, member.location!.lat]} anchor="top" offset={[0, -MEMBER_PIN_DISC / 2]}>
            <MemberPin member={member} places={places} nowMs={now} />
          </Marker>
        ))}
      </MapLibreMap>
    </View>
  );
}

const styles = StyleSheet.create({
  map: {
    flex: 1,
  },
});
