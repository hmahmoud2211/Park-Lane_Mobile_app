#!/usr/bin/env node
/**
 * Checks the App Store / Google Play build (EXPO_PUBLIC_STORE_MODE=1) before it is built, and fails if it would ship
 * something the stores have rejected before:
 *
 * - Health Passport or the clinic. Apple (guideline 5.1.1(ix)) and Google Play publish health apps only from an
 *   organization account, and the app's accounts are personal ones, so the store build leaves them out
 *   (config/flags.ts `health`). Google rejected a build with them on 23 November 2026. The rule once lived only on a
 *   release branch and a build from Master would have shipped Health again: this check stops that.
 * - An iOS background mode nothing uses (guideline 2.5.4): only "location" (Family Circle) is allowed.
 * - An iOS permission text that mentions health or is the plugins' generic "Allow $(PRODUCT_NAME) to ..." text
 *   (guideline 5.1.1(ii)).
 *
 * Run from frontend/: `npm run check:store` (iOS and Android). On EAS it runs by itself as the
 * `eas-build-post-install` hook, for the platform being built, and only for store profiles (`production`,
 * `store-preview`); other profiles are skipped.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Exported names from features/health, features/clinic and their screens: none may be in the store bundle. */
const HEALTH_CODE_MARKERS = [
  'HealthProvider',
  'HealthFrame',
  'HealthErrorNotice',
  'useHealthProfiles',
  'useHealthDocuments',
  'useClinicQuery',
  'HealthPassportScreen',
  'HealthUploadScreen',
  'ClinicScreen',
  'ClinicBookingScreen',
  '/api/clinic/',
];
const HEALTH_WORDS = /health|medical|clinic|doctor/i;
const ALLOWED_IOS_BACKGROUND_MODES = ['location'];

const onEas = process.env.EAS_BUILD === 'true';
if (onEas && process.env.EXPO_PUBLIC_STORE_MODE !== '1') {
  console.log('check-store-build: not a store build (EXPO_PUBLIC_STORE_MODE is not 1), skipped.');
  process.exit(0);
}

const env = { ...process.env, EXPO_PUBLIC_STORE_MODE: '1', EXPO_PUBLIC_DEMO_TOOLS: '0', CI: '1' };
const platforms = onEas ? [process.env.EAS_BUILD_PLATFORM] : ['ios', 'android'];
const problems = [];

function run(args) {
  return execFileSync('npx', ['expo', ...args], { env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'] });
}

function checkIosConfig() {
  const config = JSON.parse(run(['config', '--type', 'introspect', '--json']));
  const plist = config.ios?.infoPlist ?? {};
  for (const mode of plist.UIBackgroundModes ?? []) {
    if (!ALLOWED_IOS_BACKGROUND_MODES.includes(mode)) {
      problems.push(`iOS background mode "${mode}" is declared, but the store build only uses ${ALLOWED_IOS_BACKGROUND_MODES.join(', ')} (guideline 2.5.4). See app.config.js.`);
    }
  }
  for (const [key, value] of Object.entries(plist)) {
    if (!/^NS.*UsageDescription$/.test(key) || typeof value !== 'string') continue;
    if (HEALTH_WORDS.test(value)) problems.push(`iOS ${key} mentions health: "${value}". See app.config.js.`);
    if (value.includes('$(PRODUCT_NAME)')) problems.push(`iOS ${key} is a generic plugin text: "${value}". Set it in app.json.`);
  }
  const accuracy = plist.NSLocationTemporaryUsageDescriptionDictionary ?? {};
  for (const [key, value] of Object.entries(accuracy)) {
    if (String(value).includes('$(PRODUCT_NAME)')) problems.push(`iOS NSLocationTemporaryUsageDescriptionDictionary.${key} is a generic plugin text.`);
  }
  if (plist.ITSAppUsesNonExemptEncryption !== false) problems.push('iOS ITSAppUsesNonExemptEncryption is not false (app.json).');
  console.log('check-store-build: iOS settings checked.');
}

function checkBundle(platform) {
  const out = mkdtempSync(join(tmpdir(), `parklane-store-${platform}-`));
  try {
    run(['export', '--platform', platform, '--output-dir', out, '--no-bytecode', '--clear']);
    const dir = join(out, '_expo', 'static', 'js', platform);
    const bundle = readdirSync(dir)
      .filter((name) => name.endsWith('.js'))
      .map((name) => readFileSync(join(dir, name), 'utf8'))
      .join('\n');
    const found = HEALTH_CODE_MARKERS.filter((marker) => bundle.includes(marker));
    if (found.length > 0) {
      problems.push(`The ${platform} store bundle contains Health Passport / clinic code (${found.join(', ')}). They must stay behind the literal EXPO_PUBLIC_STORE_MODE checks in App.tsx and navigation/AppNavigator.tsx (config/flags.ts \`health\`).`);
    }
    console.log(`check-store-build: ${platform} bundle checked (${Math.round(bundle.length / 1024)} KB).`);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

for (const platform of platforms) {
  if (platform === 'ios') checkIosConfig();
  checkBundle(platform);
}

if (problems.length > 0) {
  console.error(`\ncheck-store-build: FAILED, the store build would ship what the stores reject:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('check-store-build: OK, no Health Passport or clinic, and the iOS settings are clean.');
