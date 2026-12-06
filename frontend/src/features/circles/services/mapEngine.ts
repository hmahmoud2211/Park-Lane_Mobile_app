import { TurboModuleRegistry } from 'react-native';

/**
 * True in a development or store build, where MapLibre's native code is linked. False in Expo Go, which does not
 * have it: MapLibre's package throws the moment it is imported there, so CircleMap asks this first.
 */
export function isMapEngineAvailable(): boolean {
  return TurboModuleRegistry.get('MLRNMapViewModule') != null;
}
