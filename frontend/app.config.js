/**
 * app.json, plus the one value that must not be committed: the Google Maps key Family Circle's map needs on Android
 * (expo-maps). EAS builds read it from the EAS environment variable GOOGLE_MAPS_ANDROID_API_KEY, which must be set
 * for every environment the build profiles use (development, preview, production; see docs/FAMILY_CIRCLE.md); local
 * builds read it from .env.local.
 *
 * Without the key, Google Maps crashes the app the moment a map is created. So `extra.googleMapsAndroid` tells the
 * app whether this build has one (src/config/maps.ts), and a build without it leaves the Android map out.
 *
 * Everything else stays in app.json.
 */
module.exports = ({ config }) => {
  const apiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  if (!apiKey) {
    return config;
  }
  return {
    ...config,
    android: {
      ...config.android,
      config: {
        ...config.android?.config,
        googleMaps: { apiKey },
      },
    },
    extra: {
      ...config.extra,
      googleMapsAndroid: true,
    },
  };
};
