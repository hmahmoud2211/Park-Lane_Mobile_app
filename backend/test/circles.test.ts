import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';

import type {
  Circle,
  CircleInvite,
  CircleInvitePreview,
  LiveWatch,
  LocationHistory,
  LocationReportResult,
  LocationToken,
  OpenCircleInvite,
} from '../../shared/contracts/circles.ts';
import type { NotificationPage } from '../../shared/contracts/notifications.ts';

/**
 * Family Circle: making Circles, invite codes (also for people outside any unit), each member's own sharing, what
 * others may see, location reports and their checks, the background task's narrow token, leaving and removal,
 * account deletion, a point's speed, saved places with their "arrived" and "left" alerts, and location history:
 * rides that end where the person then stays ten minutes, and the stops between them.
 */

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

const appPort = await freePort();
const BASE = `http://127.0.0.1:${appPort}`;
const PASSWORD = 'correct horse battery';

Object.assign(process.env, { DATA_DIR: mkdtempSync(join(tmpdir(), 'ems-circles-')), ADMIN_API_KEY: 'admin-key-for-circle-tests' });

const { createApp } = await import('../src/app.ts');
const { resetLimits } = await import('../src/ems/rateLimit.ts');
const { closeRealtimeConnections } = await import('../src/ems/realtime.ts');
const { db } = await import('../src/ems/db.ts');

const server = createApp();

before(async () => {
  await new Promise<void>((resolve) => server.listen(appPort, '127.0.0.1', resolve));
});

after(async () => {
  closeRealtimeConnections();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => resetLimits());

interface Envelope<T> {
  status: number;
  data: T;
  error?: { code: string; message: string };
}

async function api<T = Record<string, unknown>>(method: string, path: string, options: { token?: string; body?: unknown } = {}): Promise<Envelope<T>> {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  return { status: response.status, ...((await response.json()) as { data: T; error?: { code: string; message: string } }) };
}

function ok<T>(result: Envelope<T>): T {
  assert.equal(result.status, 200, JSON.stringify(result.error));
  return result.data;
}

let people = 0;
async function person(name: string): Promise<{ token: string; id: string }> {
  people += 1;
  const result = await api<{ token: string; user: { id: string } }>('POST', '/api/auth/register', {
    body: { email: `person${people}@circles.test`, password: PASSWORD, name },
  });
  return { token: result.data.token, id: result.data.user.id };
}

const point = (lat: number, lng: number, at = new Date(), accuracyM = 15) => ({ lat, lng, accuracyM, at: at.toISOString() });

/** A father with a Circle, and his son in it (neither lives in a unit). */
async function family(): Promise<{ father: { token: string; id: string }; son: { token: string; id: string }; circle: Circle }> {
  const father = await person('Father');
  const son = await person('Son');
  const circle = ok(await api<Circle>('POST', '/api/circles', { token: father.token, body: { name: '  Family  ' } }));
  const invite = ok(await api<CircleInvite>('POST', `/api/circles/${circle.id}/invites`, { token: father.token }));
  ok(await api('POST', '/api/circles/join', { token: son.token, body: { code: invite.code.toLowerCase() } }));
  return { father, son, circle };
}

const circleOf = async (token: string, id: string) => ok(await api<Circle[]>('GET', '/api/circles', { token })).find((circle) => circle.id === id);

describe('Circles and invites', () => {
  test('the maker owns the Circle; anyone with an account joins with a code, sharing off', async () => {
    const { father, son, circle } = await family();
    assert.equal(circle.name, 'Family');
    assert.equal(circle.role, 'owner');
    assert.equal(circle.sharing, false);

    const seen = await circleOf(son.token, circle.id);
    assert.ok(seen);
    assert.equal(seen.role, 'member');
    assert.deepEqual(
      seen.members.map((member) => [member.name, member.role, member.you, member.sharing]),
      [
        ['Father', 'owner', false, false],
        ['Son', 'member', true, false],
      ],
    );
    assert.equal((await circleOf(father.token, circle.id))?.members.length, 2);
  });

  test('a code can be checked first, works once, and an unknown code is refused', async () => {
    const owner = await person('Owner');
    const circle = ok(await api<Circle>('POST', '/api/circles', { token: owner.token, body: { name: 'Friends' } }));
    const invite = ok(await api<CircleInvite>('POST', `/api/circles/${circle.id}/invites`, { token: owner.token }));
    assert.match(invite.code, /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);

    const first = await person('First');
    const preview = ok(await api<CircleInvitePreview>('POST', '/api/circles/invites/check', { token: first.token, body: { code: invite.code } }));
    assert.deepEqual(preview.circle, { name: 'Friends', members: 1 });
    assert.equal(preview.invitedBy, 'Owner');
    assert.equal(preview.alreadyMember, false);

    const listed = ok(await api<OpenCircleInvite[]>('GET', `/api/circles/${circle.id}/invites`, { token: owner.token }));
    assert.deepEqual(listed.map((open) => open.id), [invite.id]);

    ok(await api('POST', '/api/circles/join', { token: first.token, body: { code: invite.code } }));
    // Using it again is harmless for the person it was for, and refused for anyone else.
    ok(await api('POST', '/api/circles/join', { token: first.token, body: { code: invite.code } }));
    const second = await person('Second');
    assert.equal((await api('POST', '/api/circles/join', { token: second.token, body: { code: invite.code } })).error?.code, 'invite_used');
    assert.equal((await api('POST', '/api/circles/join', { token: second.token, body: { code: 'ABCD-EFGH' } })).error?.code, 'invalid');
  });

  test('only owners invite, rename and remove; outsiders get 404', async () => {
    const { son, circle } = await family();
    assert.equal((await api('POST', `/api/circles/${circle.id}/invites`, { token: son.token })).status, 403);
    assert.equal((await api('PATCH', `/api/circles/${circle.id}`, { token: son.token, body: { name: 'Mine' } })).status, 403);
    assert.equal((await api('DELETE', `/api/circles/${circle.id}`, { token: son.token })).status, 403);

    const stranger = await person('Stranger');
    assert.equal((await api('PUT', `/api/circles/${circle.id}/sharing`, { token: stranger.token, body: { sharing: true } })).status, 404);
    assert.equal((await api('GET', `/api/circles/${circle.id}/invites`, { token: stranger.token })).status, 404);
    assert.equal(await circleOf(stranger.token, circle.id), undefined);
  });

  test('a name is required, and cancelled invites stop working', async () => {
    const owner = await person('Owner');
    assert.equal((await api('POST', '/api/circles', { token: owner.token, body: { name: '   ' } })).status, 400);
    const circle = ok(await api<Circle>('POST', '/api/circles', { token: owner.token, body: { name: 'Home' } }));
    const invite = ok(await api<CircleInvite>('POST', `/api/circles/${circle.id}/invites`, { token: owner.token }));
    assert.deepEqual(ok(await api('DELETE', `/api/circles/${circle.id}/invites/${invite.id}`, { token: owner.token })), []);
    const late = await person('Late');
    assert.equal((await api('POST', '/api/circles/join', { token: late.token, body: { code: invite.code } })).error?.code, 'invalid');
  });

  test('an owner who leaves hands the Circle on; the last one to leave removes it', async () => {
    const { father, son, circle } = await family();
    const invite = ok(await api<CircleInvite>('POST', `/api/circles/${circle.id}/invites`, { token: father.token }));
    ok(await api('DELETE', `/api/circles/${circle.id}/members/${father.id}`, { token: father.token }));

    const seen = await circleOf(son.token, circle.id);
    assert.equal(seen?.role, 'owner');
    assert.equal(seen?.members.length, 1);
    // The leaving owner's open invite ended with them (removed, so the code is unknown now).
    const late = await person('Late');
    assert.equal((await api('POST', '/api/circles/join', { token: late.token, body: { code: invite.code } })).error?.code, 'invalid');

    ok(await api('DELETE', `/api/circles/${circle.id}/members/${son.id}`, { token: son.token }));
    assert.equal(db().prepare('SELECT 1 FROM circles WHERE id = ?').get(circle.id), undefined);
  });
});

describe('sharing and positions', () => {
  test('a position is seen only by people in a Circle where its owner shares', async () => {
    const { father, son, circle } = await family();

    // Not sharing yet: the report is not kept, and the phone is told to stop.
    assert.deepEqual(
      ok(await api<LocationReportResult>('POST', '/api/location/report', { token: son.token, body: { points: [point(30.05, 31.23)], battery: null } })),
      { accepted: false, sharing: false, liveUntil: null },
    );

    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: true } }));
    const report = { points: [point(30.04, 31.2, new Date(Date.now() - 60_000)), point(30.05, 31.23)], battery: { level: 0.734, charging: true } };
    assert.deepEqual(ok(await api<LocationReportResult>('POST', '/api/location/report', { token: son.token, body: report })), { accepted: true, sharing: true, liveUntil: null });

    const sonSeen = (await circleOf(father.token, circle.id))?.members.find((member) => member.userId === son.id);
    assert.equal(sonSeen?.sharing, true);
    assert.equal(sonSeen?.location?.lat, 30.05);
    assert.equal(sonSeen?.location?.lng, 31.23);
    assert.deepEqual(sonSeen?.battery, { level: 0.73, charging: true });

    // The point is sealed at rest.
    const stored = db().prepare('SELECT point FROM member_locations WHERE user_id = ?').get(son.id) as { point: string };
    assert.doesNotMatch(stored.point, /30\.05/);

    // Someone in another Circle with the father only sees nothing of the son.
    const other = ok(await api<Circle>('POST', '/api/circles', { token: father.token, body: { name: 'Work' } }));
    const colleague = await person('Colleague');
    const invite = ok(await api<CircleInvite>('POST', `/api/circles/${other.id}/invites`, { token: father.token }));
    ok(await api('POST', '/api/circles/join', { token: colleague.token, body: { code: invite.code } }));
    const colleagueView = ok(await api<Circle[]>('GET', '/api/circles', { token: colleague.token }));
    assert.ok(colleagueView.every((seen) => seen.members.every((member) => member.userId !== son.id)));

    // Turning sharing off hides the position and deletes it.
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: false } }));
    const hidden = (await circleOf(father.token, circle.id))?.members.find((member) => member.userId === son.id);
    assert.equal(hidden?.location, null);
    assert.equal(hidden?.battery, null);
    assert.equal(db().prepare('SELECT 1 FROM member_locations WHERE user_id = ?').get(son.id), undefined);
  });

  test('older points are ignored, bad ones refused or dropped', async () => {
    const { son, circle } = await family();
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: true } }));
    ok(await api('POST', '/api/location/report', { token: son.token, body: { points: [point(30.05, 31.23)], battery: null } }));

    const older = await api<LocationReportResult>('POST', '/api/location/report', {
      token: son.token,
      body: { points: [point(10, 10, new Date(Date.now() - 600_000))], battery: null },
    });
    assert.deepEqual(ok(older), { accepted: false, sharing: true, liveUntil: null });

    for (const body of [
      { points: [], battery: null },
      { points: [{ lat: 91, lng: 0, accuracyM: 5, at: new Date().toISOString() }], battery: null },
      { points: [point(1, 1)], battery: { level: 2, charging: false } },
      { points: Array.from({ length: 201 }, () => point(1, 1)), battery: null },
    ]) {
      assert.equal((await api('POST', '/api/location/report', { token: son.token, body })).status, 400, JSON.stringify(body).slice(0, 80));
    }

    // Too rough, or from the future: dropped quietly, nothing replaced.
    const dropped = await api<LocationReportResult>('POST', '/api/location/report', {
      token: son.token,
      body: { points: [point(1, 1, new Date(), 5000), point(2, 2, new Date(Date.now() + 3_600_000))], battery: null },
    });
    assert.deepEqual(ok(dropped), { accepted: false, sharing: true, liveUntil: null });
  });

  test('a removed member stops being seen and stops seeing', async () => {
    const { father, son, circle } = await family();
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: true } }));
    ok(await api('POST', '/api/location/report', { token: son.token, body: { points: [point(30.05, 31.23)], battery: null } }));

    ok(await api('DELETE', `/api/circles/${circle.id}/members/${son.id}`, { token: father.token }));
    assert.equal(await circleOf(son.token, circle.id), undefined);
    assert.equal(db().prepare('SELECT 1 FROM member_locations WHERE user_id = ?').get(son.id), undefined);
    assert.deepEqual(
      ok(await api<LocationReportResult>('POST', '/api/location/report', { token: son.token, body: { points: [point(30.06, 31.24)], battery: null } })),
      { accepted: false, sharing: false, liveUntil: null },
    );
  });

  test('the father’s open app gets the son’s new position over the realtime channel', async () => {
    const { father, son, circle } = await family();
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: true } }));

    const socket = new WebSocket(`ws://127.0.0.1:${appPort}/api/events`);
    const messages: { type: string; member?: { userId: string; location: { lat: number } | null } }[] = [];
    await new Promise<void>((resolve) => {
      socket.addEventListener('open', () => socket.send(JSON.stringify({ type: 'auth', token: father.token })));
      socket.addEventListener('message', (event) => {
        const message = JSON.parse(String(event.data));
        messages.push(message);
        if (message.type === 'ready') resolve();
      });
    });
    const moved = new Promise<void>((resolve) => {
      socket.addEventListener('message', (event) => {
        if (String(event.data).includes('location.updated')) resolve();
      });
    });
    ok(await api('POST', '/api/location/report', { token: son.token, body: { points: [point(30.07, 31.25)], battery: null } }));
    await moved;
    socket.close();
    const update = messages.find((message) => message.type === 'location.updated');
    assert.equal(update?.member?.userId, son.id);
    assert.equal(update?.member?.location?.lat, 30.07);
  });
});

describe('live view', () => {
  test('an open map makes the Circle’s sharing members live, told at once and in their next report', async () => {
    const { father, son, circle } = await family();
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: true } }));

    // The son's open app hears it straight away.
    const socket = new WebSocket(`ws://127.0.0.1:${appPort}/api/events`);
    await new Promise<void>((resolve) => {
      socket.addEventListener('open', () => socket.send(JSON.stringify({ type: 'auth', token: son.token })));
      socket.addEventListener('message', (event) => {
        if (String(event.data).includes('ready')) resolve();
      });
    });
    const told = new Promise<{ type: string; until: number }>((resolve) => {
      socket.addEventListener('message', (event) => {
        const message = JSON.parse(String(event.data));
        if (message.type === 'location.live') resolve(message);
      });
    });

    const before = Date.now();
    const watch = ok(await api<LiveWatch>('POST', '/api/location/watch', { token: father.token, body: { circleId: circle.id } }));
    assert.equal(watch.members, 1);
    assert.ok(watch.liveUntil >= before + 55_000 && watch.liveUntil <= Date.now() + 61_000);
    assert.equal((await told).until, watch.liveUntil);
    socket.close();

    // And a closed app learns it from the answer to its next report.
    const report = ok(await api<LocationReportResult>('POST', '/api/location/report', { token: son.token, body: { points: [point(30.05, 31.23)], battery: null } }));
    assert.equal(report.liveUntil, watch.liveUntil);

    // The watcher's own phone isn't made live by watching.
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: father.token, body: { sharing: true } }));
    const own = ok(await api<LocationReportResult>('POST', '/api/location/report', { token: father.token, body: { points: [point(30.01, 31.2)], battery: null } }));
    assert.equal(own.liveUntil, null);
  });

  test('members who don’t share are never made live, and outsiders can’t watch', async () => {
    const { father, son, circle } = await family();
    assert.equal(ok(await api<LiveWatch>('POST', '/api/location/watch', { token: father.token, body: { circleId: circle.id } })).members, 0);
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: true } }));
    const report = ok(await api<LocationReportResult>('POST', '/api/location/report', { token: son.token, body: { points: [point(30.05, 31.23)], battery: null } }));
    assert.equal(report.liveUntil, null);

    const stranger = await person('Stranger');
    assert.equal((await api('POST', '/api/location/watch', { token: stranger.token, body: { circleId: circle.id } })).status, 404);
    assert.equal((await api('POST', '/api/location/watch', { token: stranger.token, body: {} })).status, 404);
  });
});

describe('the background task’s location token', () => {
  test('it can send reports and nothing else, and signing out ends it', async () => {
    const { son, circle } = await family();
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: true } }));
    const { token } = ok(await api<LocationToken>('POST', '/api/location/token', { token: son.token }));

    ok(await api('POST', '/api/location/report', { token, body: { points: [point(30.05, 31.23)], battery: null } }));
    assert.equal((await api('GET', '/api/circles', { token })).status, 401);
    assert.equal((await api('POST', '/api/location/token', { token })).status, 401);
    assert.equal((await api('GET', '/api/unit', { token })).status, 401);

    ok(await api('POST', '/api/auth/logout', { token: son.token }));
    assert.equal((await api('POST', '/api/location/report', { token, body: { points: [point(30.06, 31.24)], battery: null } })).status, 401);
  });
});

describe('account deletion', () => {
  test('deleting the owner’s account hands the Circle on and removes their rows', async () => {
    const { father, son, circle } = await family();
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: father.token, body: { sharing: true } }));
    ok(await api('POST', '/api/location/report', { token: father.token, body: { points: [point(30.05, 31.23)], battery: null } }));

    ok(await api('POST', '/api/auth/delete-account', { token: father.token, body: { password: PASSWORD } }));
    const seen = await circleOf(son.token, circle.id);
    assert.equal(seen?.role, 'owner');
    assert.deepEqual(seen?.members.map((member) => member.name), ['Son']);
    assert.equal(db().prepare('SELECT 1 FROM member_locations WHERE user_id = ?').get(father.id), undefined);
    assert.equal(db().prepare('SELECT 1 FROM circle_members WHERE user_id = ?').get(father.id), undefined);
  });
});

/** A time a little after the last one asked for, so each report is newer than the one before. */
let ahead = 0;
function soon(): Date {
  ahead += 20;
  return new Date(Date.now() + ahead);
}

describe('speed', () => {
  test('a point’s speed reaches the people who may see it; a phone that cannot tell sends none', async () => {
    const { father, son, circle } = await family();
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: true } }));
    const seenSpeed = async () => (await circleOf(father.token, circle.id))?.members.find((member) => member.userId === son.id)?.location?.speedMps;

    ok(await api('POST', '/api/location/report', { token: son.token, body: { points: [{ ...point(30.05, 31.23, soon()), speedMps: 12.345 }], battery: null } }));
    assert.equal(await seenSpeed(), 12.3);

    // iPhones send -1 when they cannot tell; older apps send nothing.
    ok(await api('POST', '/api/location/report', { token: son.token, body: { points: [{ ...point(30.05, 31.23, soon()), speedMps: -1 }], battery: null } }));
    assert.equal(await seenSpeed(), null);
    ok(await api('POST', '/api/location/report', { token: son.token, body: { points: [point(30.05, 31.23, soon())], battery: null } }));
    assert.equal(await seenSpeed(), null);
  });
});

const SCHOOL = { name: '  School ', lat: 30.06, lng: 31.25, radiusM: 150 };
/** A point this many metres north of the school's centre (about 111 m for every 0.001° of latitude). */
const northOfSchool = (metres: number, accuracyM = 15) => point(SCHOOL.lat + metres / 111_320, SCHOOL.lng, soon(), accuracyM);
/** The Family Circle alerts in someone's inbox, oldest first. */
const alertsOf = async (token: string) =>
  ok(await api<NotificationPage>('GET', '/api/notifications', { token }))
    .items.filter((item) => item.kind === 'circles')
    .map((item) => item.title)
    .reverse();
const insideNow = (userId: string) => Number((db().prepare('SELECT COUNT(*) AS n FROM circle_place_presence WHERE user_id = ?').get(userId) as { n: number }).n);

describe('saved places', () => {
  test('anyone in the Circle saves a place; whoever saved it or an owner removes it', async () => {
    const { father, son, circle } = await family();
    const outsider = await person('Outsider');

    const withSchool = ok(await api<Circle>('POST', `/api/circles/${circle.id}/places`, { token: son.token, body: SCHOOL }));
    const school = withSchool.places?.[0];
    assert.equal(withSchool.places?.length, 1);
    assert.deepEqual(
      { name: school?.name, lat: school?.lat, lng: school?.lng, radiusM: school?.radiusM, addedBy: school?.addedBy, removable: school?.removable },
      { name: 'School', lat: 30.06, lng: 31.25, radiusM: 150, addedBy: 'Son', removable: true },
    );

    // Sealed at rest, like positions.
    const stored = db().prepare('SELECT area FROM circle_places WHERE id = ?').get(school!.id) as { area: string };
    assert.doesNotMatch(stored.area, /30\.06/);

    const withHome = ok(await api<Circle>('POST', `/api/circles/${circle.id}/places`, { token: father.token, body: { name: 'Home', lat: 30.01, lng: 31.2, radiusM: 100 } }));
    const home = withHome.places?.find((place) => place.name === 'Home');
    // The owner may remove both; the son only his own.
    assert.deepEqual(withHome.places?.map((place) => place.removable), [true, true]);
    assert.deepEqual((await circleOf(son.token, circle.id))?.places?.map((place) => [place.name, place.removable]), [
      ['School', true],
      ['Home', false],
    ]);
    assert.equal((await api('DELETE', `/api/circles/${circle.id}/places/${home!.id}`, { token: son.token })).status, 403);
    assert.equal((await api('DELETE', `/api/circles/${circle.id}/places/${school!.id}`, { token: outsider.token })).status, 404);
    assert.equal((await api('POST', `/api/circles/${circle.id}/places`, { token: outsider.token, body: SCHOOL })).status, 404);

    const afterRemoval = ok(await api<Circle>('DELETE', `/api/circles/${circle.id}/places/${school!.id}`, { token: father.token }));
    assert.deepEqual(afterRemoval.places?.map((place) => place.name), ['Home']);
    assert.equal((await api('DELETE', `/api/circles/${circle.id}/places/${school!.id}`, { token: father.token })).status, 404);
  });

  test('a place needs a name, a spot and a sensible size, and a Circle holds ten', async () => {
    const { father, circle } = await family();
    for (const body of [
      { ...SCHOOL, name: '   ' },
      { ...SCHOOL, lat: 95 },
      { ...SCHOOL, lng: 'east' },
      { ...SCHOOL, radiusM: 10 },
      { ...SCHOOL, radiusM: 5000 },
    ]) {
      assert.equal((await api('POST', `/api/circles/${circle.id}/places`, { token: father.token, body })).status, 400, JSON.stringify(body));
    }
    for (let n = 1; n <= 10; n += 1) {
      ok(await api('POST', `/api/circles/${circle.id}/places`, { token: father.token, body: { ...SCHOOL, name: `Place ${n}` } }));
    }
    assert.equal((await api('POST', `/api/circles/${circle.id}/places`, { token: father.token, body: SCHOOL })).status, 409);
  });

  test('the others are told once when a sharing member arrives at a place, and once when they leave', async () => {
    const { father, son, circle } = await family();
    ok(await api('POST', `/api/circles/${circle.id}/places`, { token: father.token, body: SCHOOL }));
    const report = async (body: ReturnType<typeof point>) => ok(await api('POST', '/api/location/report', { token: son.token, body: { points: [body], battery: null } }));

    // Not sharing: no position is kept, so nothing is told.
    await report(northOfSchool(0));
    assert.deepEqual(await alertsOf(father.token), []);

    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: true } }));
    await report(northOfSchool(2000));
    assert.deepEqual(await alertsOf(father.token), []);

    // A fix too rough to tell which side of the edge it is on changes nothing.
    await report(northOfSchool(20, 900));
    assert.deepEqual(await alertsOf(father.token), []);

    await report(northOfSchool(100));
    await report(northOfSchool(40));
    assert.deepEqual(await alertsOf(father.token), ['Son arrived at School']);

    // Just past the edge is not leaving yet: a phone at the gate would otherwise come and go all day.
    await report(northOfSchool(180));
    assert.deepEqual(await alertsOf(father.token), ['Son arrived at School']);

    await report(northOfSchool(400));
    await report(northOfSchool(900));
    assert.deepEqual(await alertsOf(father.token), ['Son arrived at School', 'Son left School']);

    // The alert names the Circle and opens it; the son himself is told nothing.
    const [latest] = ok(await api<NotificationPage>('GET', '/api/notifications', { token: father.token })).items;
    assert.equal(latest.body, 'Family Circle “Family”');
    assert.deepEqual(latest.ref, { type: 'circle', id: circle.id });
    assert.deepEqual(await alertsOf(son.token), []);
  });

  test('someone already inside a new place does not "arrive", and Circle alerts can be turned off', async () => {
    const { father, son, circle } = await family();
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: true } }));
    const report = async (body: ReturnType<typeof point>) => ok(await api('POST', '/api/location/report', { token: son.token, body: { points: [body], battery: null } }));

    await report(northOfSchool(30));
    ok(await api('POST', `/api/circles/${circle.id}/places`, { token: father.token, body: SCHOOL }));
    await report(northOfSchool(20));
    assert.deepEqual(await alertsOf(father.token), []);
    await report(northOfSchool(800));
    assert.deepEqual(await alertsOf(father.token), ['Son left School']);

    // Stopping sharing forgets where the son was, so sharing again inside the place is an arrival.
    await report(northOfSchool(10));
    assert.deepEqual(await alertsOf(father.token), ['Son left School', 'Son arrived at School']);
    assert.equal(insideNow(son.id), 1);
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: false } }));
    assert.equal(insideNow(son.id), 0);

    // The father turns Family Circle alerts off: the son's next arrival is not put in his inbox.
    ok(await api('PUT', '/api/notifications/prefs', { token: father.token, body: { circles: false } }));
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: true } }));
    await report(northOfSchool(10));
    assert.equal(insideNow(son.id), 1);
    assert.deepEqual(await alertsOf(father.token), ['Son left School', 'Son arrived at School']);
  });
});

const HOME = { lat: 30.02, lng: 31.3 };
const METRES_PER_DEGREE = 111_320;
/** Someone's day, told in minutes before `t0`: positions north of home, and what the history then says. */
function day(t0 = Date.now()) {
  // `|| 0` turns the -0 of a time a moment after t0 into 0.
  const minutesAgo = (iso: string | null) => (iso === null ? null : Math.round((t0 - Date.parse(iso)) / 60_000) || 0);
  return {
    t0,
    /** A position this many metres north of home, taken this many minutes ago. */
    at: (metres: number, minutes: number, speedMps?: number, accuracyM = 15) => ({
      lat: HOME.lat + metres / METRES_PER_DEGREE,
      lng: HOME.lng,
      accuracyM,
      at: new Date(t0 - minutes * 60_000).toISOString(),
      ...(speedMps === undefined ? {} : { speedMps }),
    }),
    /** Newest first: ['stay', arrived, left, metres north of home] or ['trip', started, ended, metres travelled], times in minutes ago. */
    brief: (history: LocationHistory) =>
      history.entries.map((entry) =>
        entry.kind === 'stay'
          ? ['stay', minutesAgo(entry.arrivedAt), minutesAgo(entry.leftAt), Math.round(((entry.lat - HOME.lat) * METRES_PER_DEGREE) / 10) * 10]
          : ['trip', minutesAgo(entry.startedAt), minutesAgo(entry.endedAt), Math.round(entry.distanceM / 10) * 10],
      ),
    minutesAgo,
  };
}
const historyOf = (token: string, circleId: string, userId: string, query = '') =>
  api<LocationHistory>('GET', `/api/circles/${circleId}/members/${userId}/history${query}`, { token });
const historyRows = (userId: string) => Number((db().prepare('SELECT COUNT(*) AS n FROM location_history WHERE user_id = ?').get(userId) as { n: number }).n);
/** As if the person had turned sharing on this long ago: a Circle sees their history only from that moment. */
const sharingSince = (userId: string, ms: number) => db().prepare('UPDATE circle_members SET sharing_since = ? WHERE user_id = ?').run(ms, userId);

describe('location history', () => {
  /** A son who shares, and a way to send his positions. */
  async function sharingFamily() {
    const { father, son, circle } = await family();
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: true } }));
    const report = async (...points: object[]) => ok(await api('POST', '/api/location/report', { token: son.token, body: { points, battery: null } }));
    return { father, son, circle, report };
  }

  test('a ride ends where the person then stays ten minutes, with the stops either side of it', async () => {
    const { father, son, circle, report } = await sharingFamily();
    const { at, brief, minutesAgo, t0 } = day();

    // At home for a while.
    await report(at(0, 120), at(10, 105));
    assert.deepEqual(brief(ok(await historyOf(son.token, circle.id, son.id))), [['stay', 120, null, 0]]);

    // Setting off, and the way there in one report, as a phone without signal sends it later. Then two more
    // positions at the far end, 4 and 14 minutes after getting there: the second makes it a stop.
    await report(at(400, 90, 8), at(1200, 88, 14), at(2400, 86, 16), at(3000, 84, 5));
    await report(at(3020, 80));
    assert.equal(historyRows(son.id), 2);
    await report(at(3010, 70));
    assert.equal(historyRows(son.id), 3);
    const own = ok(await historyOf(son.token, circle.id, son.id));
    assert.deepEqual(brief(own), [
      ['stay', 84, null, 3000],
      ['trip', 90, 84, 3000],
      ['stay', 120, 90, 0],
    ]);
    assert.equal(own.keptDays, 30);
    const trip = own.entries[1];
    assert.ok(trip.kind === 'trip');
    assert.equal(trip.maxSpeedMps, 16);
    assert.deepEqual(trip.from, HOME);
    assert.deepEqual(trip.path[0], [HOME.lat, HOME.lng]);
    assert.ok(trip.path.length >= 4 && Math.abs(trip.path[trip.path.length - 1][0] - trip.to!.lat) < 1e-5, 'the path runs from home to where it ended');

    // Sealed at rest, like positions.
    const stored = db().prepare('SELECT detail FROM location_history WHERE user_id = ?').all(son.id) as { detail: string }[];
    assert.equal(stored.length, 3);
    assert.ok(stored.every((row) => !/30\.0|31\.3/.test(row.detail)));

    // The father sees only what happened since the son began sharing: the stop he is at, from that moment.
    assert.deepEqual(brief(ok(await historyOf(father.token, circle.id, son.id))), [['stay', 0, null, 3000]]);
    assert.equal(minutesAgo((await circleOf(father.token, circle.id))?.members.find((member) => member.userId === son.id)?.hereSince ?? null), 0);
    // Had the son been sharing all morning, the father would see all of it, and since when he has been there.
    sharingSince(son.id, t0 - 6 * 3600_000);
    assert.deepEqual(brief(ok(await historyOf(father.token, circle.id, son.id))), brief(own));
    assert.equal(minutesAgo((await circleOf(father.token, circle.id))?.members.find((member) => member.userId === son.id)?.hereSince ?? null), 84);

    // A window of time picks the entries that touch it.
    assert.deepEqual(brief(ok(await historyOf(father.token, circle.id, son.id, `?from=${t0 - 130 * 60_000}&to=${t0 - 100 * 60_000}`))), [['stay', 120, 90, 0]]);
    assert.equal((await historyOf(father.token, circle.id, son.id, '?from=yesterday')).status, 400);
  });

  test('ten quiet minutes end a ride as well, since a phone standing still sends nothing', async () => {
    const { son, circle, report } = await sharingFamily();
    const { at, brief } = day();

    await report(at(0, 60), at(0, 45));
    // Arrived 26 minutes ago and silent since: the ride has ended there, although no row says so yet.
    await report(at(500, 30, 10), at(2000, 28, 12), at(2600, 26, 3));
    assert.deepEqual(brief(ok(await historyOf(son.token, circle.id, son.id))), [
      ['stay', 26, null, 2600],
      ['trip', 30, 26, 2600],
      ['stay', 60, 30, 0],
    ]);
    assert.equal(historyRows(son.id), 2);

    // Moving on saves that stop with the time it ended, and starts the next ride.
    await report(at(3200, 1, 9));
    assert.deepEqual(brief(ok(await historyOf(son.token, circle.id, son.id))), [
      ['trip', 1, null, 600],
      ['stay', 26, 1, 2600],
      ['trip', 30, 26, 2600],
      ['stay', 60, 30, 0],
    ]);
  });

  test('a short stop does not end a ride, and a rough position does not start one', async () => {
    const { son, circle, report } = await sharingFamily();
    const { at, brief } = day();

    await report(at(0, 60), at(0, 45));
    // A position 900 m off that is only good to 400 m says nothing about having moved.
    await report(at(900, 40, undefined, 400));
    assert.deepEqual(brief(ok(await historyOf(son.token, circle.id, son.id))), [['stay', 60, null, 0]]);

    // Five minutes at a traffic light, then on: one ride.
    await report(at(500, 20, 10), at(1500, 18, 12), at(1520, 13), at(2500, 11, 12), at(4000, 9, 15));
    assert.deepEqual(brief(ok(await historyOf(son.token, circle.id, son.id))), [
      ['trip', 20, null, 4000],
      ['stay', 60, 20, 0],
    ]);
  });

  test('a position that jumps away and back is not a ride: the stop goes on', async () => {
    const { son, circle, report } = await sharingFamily();
    const { at, brief } = day();

    await report(at(0, 90), at(5, 75));
    // One position 400 m off: for now it looks as if they went there.
    await report(at(400, 60));
    assert.deepEqual(brief(ok(await historyOf(son.token, circle.id, son.id))), [
      ['stay', 60, null, 400],
      ['trip', 60, 60, 400],
      ['stay', 90, 60, 0],
    ]);
    // The next ones are back home: they never left.
    await report(at(20, 58), at(10, 40));
    assert.deepEqual(brief(ok(await historyOf(son.token, circle.id, son.id))), [['stay', 90, null, 0]]);
    assert.equal(historyRows(son.id), 1);
  });

  test('history is for the Circle only, and goes when the person stops sharing or asks', async () => {
    const { father, son, circle, report } = await sharingFamily();
    const outsider = await person('Outsider');
    const { at, brief, t0 } = day();
    sharingSince(son.id, t0 - 6 * 3600_000);
    await report(at(0, 60), at(0, 45), at(600, 30, 10), at(2000, 28, 12), at(2010, 15));
    assert.equal(brief(ok(await historyOf(father.token, circle.id, son.id))).length, 3);

    assert.equal((await historyOf(outsider.token, circle.id, son.id)).status, 404);
    assert.equal((await historyOf(father.token, circle.id, outsider.id)).status, 404);
    assert.equal((await api('GET', `/api/circles/${circle.id}/members/${son.id}/history`)).status, 401);
    // The father does not share, so there is nothing of his to see.
    assert.deepEqual(ok(await historyOf(son.token, circle.id, father.id)).entries, []);

    // The son forgets his own history; it starts again with his next position.
    assert.deepEqual(ok(await api('DELETE', '/api/location/history', { token: son.token })), { deleted: true });
    assert.equal(historyRows(son.id), 0);
    assert.deepEqual(ok(await historyOf(father.token, circle.id, son.id)).entries, []);
    await report(at(2000, 0));
    assert.equal(historyRows(son.id), 1);
    // One position is not a ride yet: nothing to show until he has stayed or gone somewhere.
    assert.deepEqual(ok(await historyOf(son.token, circle.id, son.id)).entries, []);

    // Turning sharing off everywhere deletes it, like the position.
    ok(await api('PUT', `/api/circles/${circle.id}/sharing`, { token: son.token, body: { sharing: false } }));
    assert.equal(historyRows(son.id), 0);
    assert.equal(Number((db().prepare('SELECT COUNT(*) AS n FROM location_tracks WHERE user_id = ?').get(son.id) as { n: number }).n), 0);
    assert.deepEqual(ok(await historyOf(father.token, circle.id, son.id)).entries, []);
    assert.deepEqual(ok(await historyOf(son.token, circle.id, son.id)).entries, []);
  });
});
