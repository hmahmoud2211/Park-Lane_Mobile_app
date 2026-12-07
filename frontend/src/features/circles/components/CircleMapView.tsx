import {
  Camera,
  GeoJSONSource,
  Layer,
  Map as MapLibreMap,
  Marker,
  type CameraRef,
  type InitialViewState,
} from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';

import { mapsConfig } from '../../../config/maps';
import { useAppTheme } from '../../../hooks/useAppTheme';
import { useNow } from '../../../hooks/useNow';
import { useGlidingMembers } from '../hooks/useGlidingMembers';
import { accuracyHalos, boundsFor, cameraFor, placeAreas } from '../services/circleRules';
import { dotsOf, trailOf } from '../services/historyRules';
import { circleMapStyle } from '../services/mapStyle';
import type { CirclePlace } from '../types';
import type { CircleMapProps } from './CircleMap.types';
import { MEMBER_PIN_DISC, MemberPin } from './MemberPin';
import { PlaceTag } from './PlaceTag';

/**
 * Room between the outermost people and the map's edge when it opens on several: half a pin's disc above, half a
 * pin's width at the sides, and the name tag below.
 */
const FIT_PADDING = { top: 36, right: 70, bottom: 56, left: 70 };
/** Where the credit button and the compass sit: clear of the panel's rounded corners, one under the other. */
const ORNAMENT_INSET = 8;
const ORNAMENT_STEP = 44;
const HALO_STROKE = 1;
const PLACE_STROKE = 1.5;
/** A place being made has a dashed edge: this long a dash and gap, in line widths. */
const DRAFT_DASH = [2, 2];
/** A place's name sits this far above its centre, so a pin standing on the centre does not cover it. */
const PLACE_TAG_LIFT = MEMBER_PIN_DISC / 2 + 4;
/** A ride from someone's history: a 4dp line on a 7dp dark edge, with a dot at each end. */
const TRAIL_WIDTH = 4;
const TRAIL_EDGE_WIDTH = 7;
const TRAIL_DOT = 5;
const TRAIL_DOT_STROKE = 2;
/** How close the map goes in on one person or one stop, and how long it takes to get there. */
const FOCUS_ZOOM = 15.5;
const MOVE_MS = 700;
/** How often "Just now" and a speed under the pins are worked out again. */
const WORDING_REFRESH_MS = 30_000;

const NO_PLACES: readonly CirclePlace[] = [];
const NO_INSETS = { top: 0, bottom: 0 };
/** The map leans back and its buildings stand up; with `pitch` 0 it is flat, seen from straight above. */
const TILTED = mapsConfig.pitch > 0;

/**
 * The Circle map itself, drawn by MapLibre from our own map server (config/maps.ts) in the app's colours
 * (services/mapStyle.ts). Loaded only through CircleMap, which first checks that MapLibre is in the build.
 *
 * The map's credit button stays on: it shows "© OpenStreetMap" from the map index, which the licence requires.
 */
export function CircleMapView({
  members,
  places = NO_PLACES,
  draft = null,
  highlight = null,
  focus = null,
  insets = NO_INSETS,
  onPickSpot,
  onMemberPress,
  onTouchingChange,
  style,
}: CircleMapProps) {
  const theme = useAppTheme();
  const located = useMemo(() => members.filter((member) => member.location !== null), [members]);
  /** What lies over the map: people and rides are fitted into the part that is left. */
  const cover = useMemo(() => ({ top: insets.top, right: 0, bottom: insets.bottom, left: 0 }), [insets.top, insets.bottom]);
  // Where the map opens: worked out once from who was there when it appeared, so pins moving later don't yank it.
  // Several people are fitted as a box; one spot has no size to fit, so it opens at street level on its centre.
  const initialView = useMemo<InitialViewState | undefined>(() => {
    const bounds = boundsFor(located);
    if (bounds) {
      const padding = { top: FIT_PADDING.top + cover.top, right: FIT_PADDING.right, bottom: FIT_PADDING.bottom + cover.bottom, left: FIT_PADDING.left };
      return { bounds, padding, pitch: mapsConfig.pitch };
    }
    const camera = cameraFor(located);
    return camera ? { center: [camera.longitude, camera.latitude], zoom: camera.zoom, pitch: mapsConfig.pitch, padding: cover } : undefined;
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
  const trail = useMemo(() => trailOf(highlight?.kind === 'trip' ? highlight : null), [highlight]);
  const trailDots = useMemo(() => {
    if (!highlight) return dotsOf([]);
    if (highlight.kind === 'stay') return dotsOf([highlight]);
    return dotsOf([{ id: 'from', ...highlight.from }, ...(highlight.to ? [{ id: 'to', ...highlight.to }] : [])]);
  }, [highlight]);

  // The camera goes where the screen points it, each time the screen points somewhere new.
  const camera = useRef<CameraRef>(null);
  const focusKey = focus?.key ?? null;
  useEffect(() => {
    if (!focus) return;
    if ('bounds' in focus) {
      const padding = { top: FIT_PADDING.top + cover.top, right: FIT_PADDING.right, bottom: FIT_PADDING.bottom + cover.bottom, left: FIT_PADDING.left };
      camera.current?.fitBounds(focus.bounds, { padding, duration: MOVE_MS });
    } else {
      camera.current?.easeTo({ center: [focus.lng, focus.lat], zoom: FOCUS_ZOOM, padding: cover, duration: MOVE_MS });
    }
    // Only a new `key` moves the map: the same focus drawn again must not pull it back from where a finger took it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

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

  // Under a header, the map's own buttons move down out of its way; otherwise the credit keeps its bottom corner.
  const covered = insets.top > 0 || insets.bottom > 0;
  const creditPosition = covered ? { top: insets.top + ORNAMENT_INSET, right: ORNAMENT_INSET } : { bottom: ORNAMENT_INSET, right: ORNAMENT_INSET };
  const compassPosition = { top: insets.top + ORNAMENT_INSET + (covered ? ORNAMENT_STEP : 0), right: ORNAMENT_INSET };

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
        compassPosition={compassPosition}
        logo={false}
        tintColor={theme.colors.textAccentSoft}
        attributionPosition={creditPosition}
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
        <Camera ref={camera} initialViewState={initialView} maxZoom={mapsConfig.maxZoom} />
        {/* Drawn in this order: places at the bottom, the place being made, people's halos, a ride from history on top. */}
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
        <GeoJSONSource id="circle-trail" data={trail}>
          <Layer
            id="circle-trail-edge"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': theme.colors.circleTrailEdge, 'line-width': TRAIL_EDGE_WIDTH }}
          />
          <Layer
            id="circle-trail-line"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': theme.colors.circleTrail, 'line-width': TRAIL_WIDTH }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="circle-trail-ends" data={trailDots}>
          <Layer
            id="circle-trail-dots"
            type="circle"
            paint={{
              'circle-radius': TRAIL_DOT,
              'circle-color': theme.colors.circleTrail,
              'circle-stroke-color': theme.colors.circleTrailEdge,
              'circle-stroke-width': TRAIL_DOT_STROKE,
            }}
          />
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
        {highlight?.kind === 'stay' ? (
          <Marker id="history-stay" lngLat={[highlight.lng, highlight.lat]} anchor="bottom" offset={[0, -TRAIL_DOT - TRAIL_DOT_STROKE - 2]}>
            <PlaceTag name={highlight.label} />
          </Marker>
        ) : null}
        {shown.map((member) => (
          // Longitude first. The pin hangs from its top edge, lifted by half the disc, so the disc's centre is the position.
          <Marker
            key={member.userId}
            id={member.userId}
            lngLat={[member.location!.lng, member.location!.lat]}
            anchor="top"
            offset={[0, -MEMBER_PIN_DISC / 2]}
            onPress={onMemberPress ? () => onMemberPress(member.userId) : undefined}
          >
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
