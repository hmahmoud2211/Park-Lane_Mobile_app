import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Whether this build can draw Family Circle's map. iPhones use Apple Maps, which needs no key. Android uses Google
 * Maps, which crashes the app the moment a map is created without its key, so the map is shown only when the build
 * was made with GOOGLE_MAPS_ANDROID_API_KEY (app.config.js sets `extra.googleMapsAndroid`). The web app has no map.
 */
export const mapAvailable =
  Platform.OS === 'ios' || (Platform.OS === 'android' && Constants.expoConfig?.extra?.googleMapsAndroid === true);
