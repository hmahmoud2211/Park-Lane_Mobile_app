/**
 * Family Circle (backend/src/routes/circles.ts, docs/plans/FAMILY_CIRCLE_PLAN.md): groups of accounts that share
 * their phone's location and battery with each other, like Life360. A Circle is not tied to an apartment: its owner
 * invites anyone with a Park-Lane account by code. Everyone turns their own sharing on or off, per Circle, and is
 * seen only where they share. App sessions only, except POST /api/location/report, which also takes the narrow
 * `location` token a background task holds.
 */

export type CircleRole = 'owner' | 'member';

/** One position from the phone. */
export interface LocationPoint {
  /** Degrees, -90..90. */
  lat: number;
  /** Degrees, -180..180. */
  lng: number;
  /** How far off the position may be, in metres (at most 1000). */
  accuracyM: number;
  /** ISO time the phone took it. */
  at: string;
  /**
   * How fast the phone was moving when it took the point, in metres per second (multiply by 3.6 for km/h). Null or
   * left out when the phone could not tell, and by backends and apps from before speed was sent.
   */
  speedMps?: number | null;
}

export interface BatteryInfo {
  /** 0..1 */
  level: number;
  charging: boolean;
}

/** POST /api/location/report: points the phone collected since its last report (1 to 200), and its battery. */
export interface LocationReport {
  points: LocationPoint[];
  battery: BatteryInfo | null;
}

/** The answer to a report. */
export interface LocationReportResult {
  /** Whether a point was newer than the saved one and replaced it. */
  accepted: boolean;
  /** False when the person shares in no Circle: the phone should stop its background updates. */
  sharing: boolean;
  /**
   * Someone in a Circle where the person shares has the map open: send fast ("live") updates until this time
   * (milliseconds since the epoch), then go back to normal ones. Null when nobody is watching.
   */
  liveUntil: number | null;
}

/**
 * POST /api/location/watch { circleId }: the map is open, so the Circle's sharing members go live for a minute. The
 * app repeats it about every 30 seconds while the map stays open (and stops after 10 minutes).
 */
export interface LiveWatch {
  /** Until when the members go live, unless watched again (milliseconds since the epoch). */
  liveUntil: number;
  /** How many members were asked to go live (the Circle's sharing members besides the watcher). */
  members: number;
}

/** A person's latest position and battery, as someone in a Circle with them sees it. */
export interface MemberPosition {
  userId: string;
  location: LocationPoint | null;
  battery: BatteryInfo | null;
  /**
   * ISO time since when the person has been around where they are now (within about 150 m). It moves forward with
   * every position while they travel; once it is 10 minutes old they count as stopped there ("here for 2 h").
   * Null or left out when unknown, and by backends from before location history.
   */
  hereSince?: string | null;
}

/** A spot on the map, in degrees. */
export interface LatLng {
  lat: number;
  lng: number;
}

/** Somewhere a person stopped for 10 minutes or more. */
export interface HistoryStay extends LatLng {
  kind: 'stay';
  id: string;
  /** ISO time they got there. */
  arrivedAt: string;
  /** ISO time they left; null while they are still there. */
  leftAt: string | null;
}

/** A ride or walk from one stop to the next. It ends where the person then stays for 10 minutes. */
export interface HistoryTrip {
  kind: 'trip';
  id: string;
  /** ISO time they set off. */
  startedAt: string;
  /** ISO time they got to where they then stayed; null while they are still on the way. */
  endedAt: string | null;
  from: LatLng;
  /** Where it ended; null while they are still on the way. */
  to: LatLng | null;
  /** Metres travelled along the way. */
  distanceM: number;
  /** The fastest the phone reported on the way, in metres per second; null when it reported no speed. */
  maxSpeedMps: number | null;
  /** The way taken, from start to end: `[lat, lng]` about every 40 m (thinned on long rides). */
  path: [lat: number, lng: number][];
}

export type HistoryEntry = HistoryStay | HistoryTrip;

/**
 * GET /api/circles/:id/members/:userId/history?from=<ms>&to=<ms>: where a member has been between two times
 * (milliseconds since the epoch), newest first. Anyone in the Circle may ask about a member who shares in it, and
 * sees only what happened since that member turned sharing on there; a person sees all of their own.
 */
export interface LocationHistory {
  entries: HistoryEntry[];
  /** How many days of history the backend keeps. */
  keptDays: number;
}

export interface CircleMember extends MemberPosition {
  name: string;
  role: CircleRole;
  /** The signed-in person. */
  you: boolean;
  /** ISO time they joined the Circle. */
  since: string;
  /** Whether they share in this Circle. When false, `location` and `battery` are null. */
  sharing: boolean;
}

/** GET /api/circles answers a list of these; making, renaming, joining and sharing answer one. */
export interface Circle {
  id: string;
  name: string;
  /** The signed-in person's role here. */
  role: CircleRole;
  /** Whether the signed-in person shares in this Circle. */
  sharing: boolean;
  members: CircleMember[];
  /** The Circle's saved places, oldest first. Left out by a backend from before places. */
  places?: CirclePlace[];
}

/**
 * A place a Circle saved, such as Home or School: a round area on the map that everyone in the Circle sees. When a
 * member who shares in the Circle enters or leaves it, the others get a notification (kind `circles`).
 */
export interface CirclePlace {
  id: string;
  name: string;
  /** The centre, in degrees. */
  lat: number;
  lng: number;
  /** How far the place reaches from its centre, in metres (50 to 2000). */
  radiusM: number;
  /** Who saved it; '' when they have deleted their account. */
  addedBy: string;
  /** ISO time it was saved. */
  createdAt: string;
  /** Whether the signed-in person may remove it: they saved it, or they own the Circle. */
  removable: boolean;
}

/** POST /api/circles/:id/places (anyone in the Circle; at most 10 places): answers the Circle with the place in it. */
export interface NewCirclePlace {
  /** Up to 40 characters. */
  name: string;
  lat: number;
  lng: number;
  /** 50 to 2000. */
  radiusM: number;
}

/** POST /api/circles/:id/invites (owners): a code another account enters to join; single use, 24 hours. */
export interface CircleInvite {
  /** For DELETE /api/circles/:id/invites/:inviteId. */
  id: string;
  /** Eight characters as XXXX-XXXX, without 0/O and 1/I. Shown this once: the backend keeps only its hash. */
  code: string;
  /** Milliseconds since the epoch. */
  expiresAt: number;
}

/** GET /api/circles/:id/invites (owners): the Circle's invites nobody has used yet, newest first. */
export interface OpenCircleInvite {
  id: string;
  invitedBy: string;
  /** Milliseconds since the epoch. */
  createdAt: number;
  expiresAt: number;
}

/**
 * POST /api/circles/invites/check { code }: what joining would do, so the app can ask "Join Family?". Refused like
 * joining: `invalid` (no such code), `invite_expired`, `invite_used`.
 */
export interface CircleInvitePreview {
  circle: { name: string; members: number };
  invitedBy: string;
  expiresAt: number;
  /** The signed-in account is already in this Circle. */
  alreadyMember: boolean;
}

/**
 * POST /api/location/token: a token that can only send location reports, for the phone's background task. It
 * never outlives the session that asked for it, and signing out ends it.
 */
export interface LocationToken {
  token: string;
  /** Milliseconds since the epoch. */
  expiresAt: number;
}
