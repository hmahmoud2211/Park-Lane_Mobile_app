import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import { layers, namedFlavor, type Flavor } from '@protomaps/basemaps';

/**
 * The look of Family Circle's map: the Protomaps basemap layers over our own map server's tiles, coloured from the
 * app's theme instead of Protomaps' greys. No React and no network; MapLibre loads the addresses itself.
 *
 * The server has no style.json, so the style is built here. Keep `@protomaps/basemaps` on major version 5: its
 * layers match the server's tiles (basemap schema v4) and use only the Noto Sans fonts the server has
 * (docs/FAMILY_CIRCLE.md).
 */

/** The map's colour tokens in src/theme/colors.ts. */
export type MapColors = Record<
  | 'basemapLand'
  | 'basemapUrban'
  | 'basemapWater'
  | 'basemapPark'
  | 'basemapFarm'
  | 'basemapSand'
  | 'basemapBuilding'
  | 'basemapBuilding3d'
  | 'basemapRoadCasing'
  | 'basemapTunnel'
  | 'basemapRoadMinor'
  | 'basemapRoad'
  | 'basemapMainRoad'
  | 'basemapRail'
  | 'basemapBoundary'
  | 'basemapLabelMinor'
  | 'basemapLabelMajor'
  | 'basemapLabelCity'
  | 'basemapLabelWater',
  string
>;

export type MapLanguage = 'ar' | 'en';

/** The name the layers know the tiles by. `layers()` and the style's `sources` must agree on it. */
const SOURCE = 'protomaps';

/**
 * Layers left out so the family's pins stand out: shop and restaurant icons, road number shields, one-way arrows
 * and house numbers. The ids are from `@protomaps/basemaps` 5.
 */
const HIDDEN_LAYERS: ReadonlySet<string> = new Set(['pois', 'roads_shields', 'roads_oneway', 'address_label']);

/** Every part of the Protomaps basemap in a theme colour. Its `pois` colours stay: that layer is left out. */
export function parkLaneFlavor(colors: MapColors): Flavor {
  const land = colors.basemapLand;
  const urban = colors.basemapUrban;
  const park = colors.basemapPark;
  const casing = colors.basemapRoadCasing;
  const tunnel = colors.basemapTunnel;
  const minor = colors.basemapRoadMinor;
  const road = colors.basemapRoad;
  const main = colors.basemapMainRoad;
  return {
    ...namedFlavor('dark'),

    // Outside Egypt the server has no tiles, so the background is what a member abroad stands on.
    background: land,
    earth: land,
    glacier: land,
    water: colors.basemapWater,
    park_a: park,
    park_b: park,
    wood_a: park,
    wood_b: park,
    scrub_a: park,
    scrub_b: park,
    zoo: park,
    sand: colors.basemapSand,
    beach: colors.basemapSand,
    hospital: urban,
    industrial: urban,
    school: urban,
    pedestrian: urban,
    aerodrome: urban,
    military: urban,
    pier: urban,
    runway: minor,
    buildings: colors.basemapBuilding,
    landcover: {
      grassland: park,
      scrub: park,
      forest: park,
      farmland: colors.basemapFarm,
      urban_area: urban,
      barren: land,
      glacier: land,
    },

    tunnel_other_casing: casing,
    tunnel_minor_casing: casing,
    tunnel_link_casing: casing,
    tunnel_major_casing: casing,
    tunnel_highway_casing: casing,
    tunnel_other: tunnel,
    tunnel_minor: tunnel,
    tunnel_link: tunnel,
    tunnel_major: tunnel,
    tunnel_highway: tunnel,

    minor_service_casing: casing,
    minor_casing: casing,
    link_casing: casing,
    major_casing_early: casing,
    major_casing_late: casing,
    highway_casing_early: casing,
    highway_casing_late: casing,
    other: minor,
    minor_service: minor,
    minor_a: minor,
    minor_b: minor,
    link: road,
    major: road,
    highway: main,

    bridges_other_casing: casing,
    bridges_minor_casing: casing,
    bridges_link_casing: casing,
    bridges_major_casing: casing,
    bridges_highway_casing: casing,
    bridges_other: minor,
    bridges_minor: minor,
    bridges_link: road,
    bridges_major: road,
    bridges_highway: main,

    railway: colors.basemapRail,
    boundaries: colors.basemapBoundary,

    roads_label_minor: colors.basemapLabelMinor,
    roads_label_minor_halo: land,
    roads_label_major: colors.basemapLabelMajor,
    roads_label_major_halo: land,
    subplace_label: colors.basemapLabelMinor,
    subplace_label_halo: land,
    city_label: colors.basemapLabelCity,
    city_label_halo: land,
    state_label: colors.basemapLabelMinor,
    state_label_halo: land,
    country_label: colors.basemapLabelMajor,
    ocean_label: colors.basemapLabelWater,
    address_label: colors.basemapLabelMinor,
    address_label_halo: land,
  };
}

/** Buildings start to rise at this zoom and stand at full height from the second: far out, a flat map reads better. */
const RISE_FROM_ZOOM = 14;
const RISE_FULL_ZOOM = 15.5;
/**
 * The height, in metres, given to a building OpenStreetMap has no height for: about two storeys. Without it only the
 * few measured buildings would stand up and the rest of the street would lie flat.
 */
const UNMEASURED_HEIGHT_M = 7;
const BUILDING_3D_OPACITY = 0.85;

/**
 * The flat `buildings` layer swapped for one that stands up, reading the tiles' `height` and `min_height`. It goes
 * above the roads and under the first label: drawn where the flat one sits, the roads behind a building would be
 * painted over its walls.
 */
function withBuildings3d(flat: StyleSpecification['layers'], colors: MapColors): StyleSpecification['layers'] {
  const buildings = flat.find((layer) => layer.id === 'buildings');
  if (!buildings || buildings.type !== 'fill') return flat;
  const rest = flat.filter((layer) => layer !== buildings);
  const standing: StyleSpecification['layers'][number] = {
    id: 'buildings_3d',
    type: 'fill-extrusion',
    source: SOURCE,
    'source-layer': 'buildings',
    ...(buildings.filter ? { filter: buildings.filter } : {}),
    paint: {
      'fill-extrusion-color': colors.basemapBuilding3d,
      'fill-extrusion-opacity': BUILDING_3D_OPACITY,
      'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], RISE_FROM_ZOOM, 0, RISE_FULL_ZOOM, ['coalesce', ['get', 'height'], UNMEASURED_HEIGHT_M]],
      'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], RISE_FROM_ZOOM, 0, RISE_FULL_ZOOM, ['coalesce', ['get', 'min_height'], 0]],
    },
  };
  const firstLabel = rest.findIndex((layer) => layer.type === 'symbol');
  return firstLabel < 0 ? [...rest, standing] : [...rest.slice(0, firstLabel), standing, ...rest.slice(firstLabel)];
}

/**
 * The MapLibre style for the Circle map. `baseUrl` is the map server (config/maps.ts). `buildings3d` makes the
 * buildings stand up when the map is tilted. Build the style once and keep it: a new style object makes MapLibre
 * load the map again.
 */
export function circleMapStyle(baseUrl: string, colors: MapColors, lang: MapLanguage, buildings3d = false): StyleSpecification {
  const flat = layers(SOURCE, parkLaneFlavor(colors), { lang }).filter((layer) => !HIDDEN_LAYERS.has(layer.id));
  return {
    version: 8,
    glyphs: `${baseUrl}/assets/fonts/{fontstack}/{range}.pbf`,
    // The app is dark, so the icons that remain (town dots) are the server's dark set.
    sprite: `${baseUrl}/assets/sprites/v4/dark`,
    sources: {
      // The map index carries the tile address, zoom 0-15, Egypt's bounds and the OpenStreetMap credit.
      [SOURCE]: { type: 'vector', url: `${baseUrl}/tiles/parklane.json` },
    },
    layers: buildings3d ? withBuildings3d(flat, colors) : flat,
  };
}
