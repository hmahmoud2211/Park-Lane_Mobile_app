/**
 * app.json, plus the one value that must not be committed: the Google Maps key Family Circle's map needs on Android
 * (react-native-maps). EAS builds read it from the EAS environment variable GOOGLE_MAPS_ANDROID_API_KEY (set it once
 * with `npx eas-cli@latest env:create`, see docs/FAMILY_CIRCLE.md); local builds from .env.local. The key goes in
 * through the react-native-maps config plugin, which is why the plugin is listed here and not in app.json. Without
 * a key the app still builds, and the Android map has nothing to draw. iPhones use Apple Maps and need no key.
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
    plugins: [...(config.plugins ?? []), ['react-native-maps', { androidGoogleMapsApiKey: apiKey }]],
  };
};
