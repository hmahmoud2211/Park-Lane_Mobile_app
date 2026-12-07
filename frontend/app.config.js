const { withAndroidManifest, withInfoPlist } = require('expo/config-plugins');

/**
 * app.json, plus the changes app.json cannot express. Everything else stays in app.json.
 *
 * 1. Android: Google Play reads some hardware as required when the manifest only implies it: the Wi-Fi permissions
 *    of react-native-wifi-reborn and expo-network imply Wi-Fi, and the portrait-only Google code and document scanner
 *    screens (ML Kit) imply a portrait screen. Play then hides the app from devices without them and warns about it.
 *    Neither is needed to run the app, so the manifest says so explicitly.
 * 2. iOS store build (EXPO_PUBLIC_STORE_MODE=1, see src/config/flags.ts): Health Passport is left out, and with it
 *    the only feature that plays audio in the background (its spoken summary) and the only use of the photo library.
 *    App Review rejects a background mode nothing uses (guideline 2.5.4) and permission texts must describe what the
 *    app does, so that build drops the "audio" background mode and asks for the camera and photos in its own words.
 *    Android and every other build are unchanged. When Health Passport returns to the store build, delete this part.
 * 3. iOS, every build: expo-task-manager always adds the "fetch" background mode (for background fetch). The app runs
 *    only a background location task (Family Circle), which needs "location", not "fetch", and nothing in the app
 *    uses background fetch, so the mode is removed (guideline 2.5.4 again). Add it back only with a package that
 *    really fetches in the background.
 */
const OPTIONAL_FEATURES = ['android.hardware.wifi', 'android.hardware.screen.portrait'];

const STORE_MODE = process.env.EXPO_PUBLIC_STORE_MODE === '1';

const STORE_CAMERA_TEXT =
  'Parklane uses the camera so you can scan the QR code on a smart device, a gateway or a family invite, and so the assistant can see what you choose to show it.';
const STORE_PHOTOS_TEXT = 'Parklane opens your photo library only if you choose to add a picture.';

function withOptionalFeatures(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const features = manifest['uses-feature'] ?? [];
    for (const name of OPTIONAL_FEATURES) {
      const existing = features.find((feature) => feature.$?.['android:name'] === name);
      if (existing) {
        existing.$['android:required'] = 'false';
      } else {
        features.push({ $: { 'android:name': name, 'android:required': 'false' } });
      }
    }
    manifest['uses-feature'] = features;
    return mod;
  });
}

/** Removes the given modes from UIBackgroundModes, and the key itself when nothing is left. */
function withoutBackgroundModes(plist, removed) {
  const modes = (plist.UIBackgroundModes ?? []).filter((mode) => !removed.includes(mode));
  if (modes.length > 0) {
    plist.UIBackgroundModes = modes;
  } else {
    delete plist.UIBackgroundModes;
  }
  return plist;
}

const withoutAudio = (plist) => withoutBackgroundModes(plist, ['audio']);

/** expo-task-manager adds "fetch" in its own mod, so this mod (added before app.json's plugins) runs after it. */
function withoutBackgroundFetch(config) {
  return withInfoPlist(config, (mod) => ({ ...mod, modResults: withoutBackgroundModes(mod.modResults, ['fetch']) }));
}

/** Sets options on a plugin listed in app.json as [name, options]. */
function setPluginOptions(config, name, options) {
  const index = (config.plugins ?? []).findIndex((entry) => (Array.isArray(entry) ? entry[0] : entry) === name);
  if (index === -1) {
    throw new Error(`app.config.js: plugin ${name} is not in app.json`);
  }
  const entry = config.plugins[index];
  config.plugins[index] = [name, { ...(Array.isArray(entry) ? entry[1] : {}), ...options }];
}

function withStoreBuildIos(config) {
  // Both plugins write NSCameraUsageDescription; expo-image-picker also writes the photo-library text.
  setPluginOptions(config, 'expo-camera', { cameraPermission: STORE_CAMERA_TEXT });
  setPluginOptions(config, 'expo-image-picker', { cameraPermission: STORE_CAMERA_TEXT, photosPermission: STORE_PHOTOS_TEXT });
  if (config.ios?.infoPlist) {
    withoutAudio(config.ios.infoPlist);
  }
  // expo-audio adds the audio mode itself (its enableBackgroundPlayback, which Android's media service also uses), so
  // this removes it again. Mods run in the reverse order they were added; app.json's plugins are added after this
  // file returns, so a mod added here runs after expo-audio's.
  return withInfoPlist(config, (mod) => ({ ...mod, modResults: withoutAudio(mod.modResults) }));
}

module.exports = ({ config }) => withOptionalFeatures(withoutBackgroundFetch(STORE_MODE ? withStoreBuildIos(config) : config));
