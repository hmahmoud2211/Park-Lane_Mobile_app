/**
 * Screenshot backend, DEVELOPMENT ONLY. Never point it at production data.
 *
 * Runs the EMS backend on 127.0.0.1:8787 over a COPY of a local dev database (the seed-dev demo site), with the
 * test suite's fake Home Assistant (backend/test/fakeHa.ts) attached to the demo apartment, so the store build's
 * smart-home screens show devices without any real hub. Settings for real systems in backend/.env (eWeLink CUBE,
 * Alexa, LG rethink) are blanked, so nothing here can reach a real device.
 *
 *   SHOT_DATA_DIR=/path/to/copy node docs/store-release/app-store-screenshots/automation/shot-backend.ts
 *
 * Make the copy with `sqlite3 backend/data/ems.db ".backup <copy>/ems.db"` (see capture-screenshots.sh).
 */
import { fileURLToPath } from 'node:url';

const BACKEND = fileURLToPath(new URL('../../../../backend/', import.meta.url));
const dataDir = process.env.SHOT_DATA_DIR;
if (!dataDir) {
  console.error('Set SHOT_DATA_DIR to a folder holding a COPY of the dev database (ems.db).');
  process.exit(1);
}

for (const key of [
  'CUBE_URL', 'CUBE_PASSWORD', 'CUBE_TOKEN', 'MDNS_INTERFACE', 'RETHINK_MQTT_URL',
  'ALEXA_SKILL_ID', 'ALEXA_LWA_CLIENT_ID', 'ALEXA_LWA_CLIENT_SECRET', 'ALEXA_OAUTH_CLIENT_ID',
  'ALEXA_OAUTH_CLIENT_SECRET', 'ALEXA_REDIRECT_URIS', 'PUBLIC_URL', 'EMS_PUBLIC_URL', 'WEATHER_CONTACT',
]) process.env[key] = '';
Object.assign(process.env, {
  DATA_DIR: dataDir,
  PORT: '8787',
  HOST: '127.0.0.1',
  ADMIN_API_KEY: 'screenshot-admin',
  HA_ALLOWED_NETWORKS: '127.0.0.0/8',
  HA_COMMAND_TIMEOUT_MS: '1500',
});

const { FakeHa, demoHome } = await import(`${BACKEND}test/fakeHa.ts`);
const { createApp } = await import(`${BACKEND}src/app.ts`);
const { adminApi } = await import(`${BACKEND}scripts/lib/adminApi.ts`);

const HUB_TOKEN = 'screenshot-hub-token-0000000000';
const ha = new FakeHa(demoHome(), HUB_TOKEN);
await ha.listen();
const app = createApp();
await new Promise<void>((resolve) => app.listen(8787, '127.0.0.1', resolve));

const unitName = process.env.SHOT_UNIT || 'A-101';
const call = adminApi('http://127.0.0.1:8787', 'screenshot-admin');
const units = (await call('GET', '/api/admin/units')) as { id: string; name: string }[];
const unit = units.find((u) => u.name === unitName || u.name === `Demo · ${unitName}`);
if (!unit) throw new Error(`Unit ${unitName} not found in the copied database`);
await call('POST', '/api/admin/hubs', { unitId: unit.id, baseUrl: `http://127.0.0.1:${ha.port}`, token: HUB_TOKEN });
console.log(`SCREENSHOT BACKEND READY on http://127.0.0.1:8787 (fake hub on ${ha.port}, unit ${unit.name})`);
