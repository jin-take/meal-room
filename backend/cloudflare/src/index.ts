interface Env {
  DB: D1Database;
  FIREBASE_PROJECT_ID: string;
  ALLOWED_ORIGIN?: string;
}

interface FirebaseClaims {
  sub: string;
  iss: string;
  aud: string;
  exp: number;
  iat: number;
  name?: string;
  email?: string;
  picture?: string;
  email_verified?: boolean;
}

interface FirebaseJwk extends JsonWebKey {
  kid?: string;
}

interface RoomDocument {
  schemaVersion: number;
  version: number;
  room: { id: string; name: string; inviteCode: string; hostMemberId: string; createdAt: string };
  members: Array<{ id: string; userId: string; name: string; role: 'host' | 'member'; joinedAt: string }>;
  recipes: unknown[];
  mealPlans: unknown[];
  shoppingItems: unknown[];
}

const FIREBASE_KEYS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const encoder = new TextEncoder();
let firebaseKeys: { expiresAt: number; keys: FirebaseJwk[] } | undefined;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    if (request.method === 'OPTIONS') return cors(new Response(null, { status: 204 }), origin, env);

    try {
      const url = new URL(request.url);
      if (url.pathname === '/health' && request.method === 'GET') {
        return cors(json({ status: 'ok' }), origin, env);
      }

      const user = await authenticate(request, env);
      await upsertUser(env.DB, user);

      if (url.pathname === '/v1/me' && request.method === 'GET') {
        const memberships = await env.DB.prepare(
          `SELECT r.id, r.name, r.version, m.role, m.joined_at AS joinedAt
           FROM room_members m JOIN rooms r ON r.id = m.room_id
           WHERE m.firebase_uid = ? ORDER BY m.joined_at DESC`,
        ).bind(user.sub).all();
        return cors(json({ user: publicUser(user), rooms: memberships.results }), origin, env);
      }

      if (url.pathname === '/v1/rooms' && request.method === 'POST') {
        const body = await readObject(request);
        const name = textField(body, 'name', 1, 100);
        const created = await createRoom(env.DB, user, name);
        return cors(json(created, 201), origin, env);
      }

      if (url.pathname === '/v1/rooms/join' && request.method === 'POST') {
        const body = await readObject(request);
        const inviteCode = textField(body, 'inviteCode', 8, 32).toUpperCase();
        const joined = await joinRoom(env.DB, user, inviteCode);
        return cors(json(joined), origin, env);
      }

      const roomMatch = url.pathname.match(/^\/v1\/rooms\/([A-Za-z0-9_-]+)$/);
      if (roomMatch && request.method === 'GET') {
        const room = await getRoomForMember(env.DB, user.sub, roomMatch[1]);
        return cors(json(room), origin, env);
      }
      if (roomMatch && request.method === 'PUT') {
        const body = await readObject(request);
        const expectedVersion = Number(body.expectedVersion);
        if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw apiError(400, 'invalid_expected_version');
        const data = body.data;
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw apiError(400, 'invalid_room_data');
        const result = await updateRoom(env.DB, user.sub, roomMatch[1], expectedVersion, data);
        return cors(json(result), origin, env);
      }

      throw apiError(404, 'not_found');
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 500;
      const code = error instanceof ApiError ? error.code : 'internal_error';
      return cors(json({ code }, status), origin, env);
    }
  },
};

class ApiError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}

function apiError(status: number, code: string) { return new ApiError(status, code); }

async function authenticate(request: Request, env: Env): Promise<FirebaseClaims> {
  const value = request.headers.get('Authorization');
  const match = value?.match(/^Bearer (.+)$/i);
  if (!match) throw apiError(401, 'unauthorized');

  const parts = match[1].split('.');
  if (parts.length !== 3) throw apiError(401, 'unauthorized');
  let header: { alg?: string; kid?: string };
  let claims: FirebaseClaims;
  try {
    header = JSON.parse(decodeBase64Url(parts[0]));
    claims = JSON.parse(decodeBase64Url(parts[1]));
  } catch {
    throw apiError(401, 'unauthorized');
  }
  if (header.alg !== 'RS256' || !header.kid || !claims.sub || claims.sub.length > 128) throw apiError(401, 'unauthorized');
  const now = Math.floor(Date.now() / 1000);
  if (claims.aud !== env.FIREBASE_PROJECT_ID || claims.iss !== `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}` ||
      !claims.exp || claims.exp <= now || !claims.iat || claims.iat > now + 60) throw apiError(401, 'unauthorized');

  const key = await getFirebaseKey(header.kid);
  if (!key) throw apiError(401, 'unauthorized');
  let valid = false;
  try {
    const cryptoKey = await crypto.subtle.importKey('jwk', key, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, decodeBase64UrlBytes(parts[2]), encoder.encode(`${parts[0]}.${parts[1]}`));
  } catch { valid = false; }
  if (!valid) throw apiError(401, 'unauthorized');
  return claims;
}

async function getFirebaseKey(kid: string): Promise<FirebaseJwk | undefined> {
  if (!firebaseKeys || firebaseKeys.expiresAt < Date.now()) {
    const response = await fetch(FIREBASE_KEYS_URL);
    if (!response.ok) throw apiError(503, 'auth_unavailable');
    const cacheControl = response.headers.get('Cache-Control') ?? '';
    const maxAge = Number(cacheControl.match(/max-age=(\d+)/i)?.[1] ?? 300);
    firebaseKeys = { keys: ((await response.json()) as { keys: FirebaseJwk[] }).keys, expiresAt: Date.now() + maxAge * 1000 };
  }
  return firebaseKeys.keys.find((key) => key.kid === kid);
}

async function upsertUser(db: D1Database, user: FirebaseClaims) {
  const now = new Date().toISOString();
  await db.prepare(
    `INSERT INTO users(firebase_uid, display_name, email, picture_url, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(firebase_uid) DO UPDATE SET display_name = excluded.display_name,
       email = excluded.email, picture_url = excluded.picture_url, updated_at = excluded.updated_at`,
  ).bind(user.sub, (user.name || user.email || 'MealRoomユーザー').slice(0, 100), user.email ?? null, user.picture ?? null, now, now).run();
}

async function createRoom(db: D1Database, user: FirebaseClaims, name: string) {
  const now = new Date().toISOString();
  const id = `room_${crypto.randomUUID()}`;
  const memberId = `member_${crypto.randomUUID()}`;
  const inviteCode = randomInviteCode();
  const data: RoomDocument = {
    schemaVersion: 2,
    version: 1,
    room: { id, name, inviteCode, hostMemberId: memberId, createdAt: now },
    members: [{ id: memberId, userId: user.sub, name: (user.name || user.email || 'MealRoomユーザー').slice(0, 100), role: 'host', joinedAt: now }],
    recipes: [], mealPlans: [], shoppingItems: [],
  };
  await db.batch([
    db.prepare('INSERT INTO rooms(id, name, invite_code_hash, version, data_json, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)')
      .bind(id, name, await sha256(inviteCode), JSON.stringify(data), now, now),
    db.prepare('INSERT INTO room_members(room_id, firebase_uid, role, joined_at) VALUES (?, ?, \'host\', ?)').bind(id, user.sub, now),
  ]);
  return { room: data, inviteCode };
}

async function joinRoom(db: D1Database, user: FirebaseClaims, inviteCode: string) {
  const row = await db.prepare('SELECT id, name, version, data_json FROM rooms WHERE invite_code_hash = ?')
    .bind(await sha256(inviteCode)).first<{ id: string; name: string; version: number; data_json: string }>();
  if (!row) throw apiError(404, 'room_not_found');
  const now = new Date().toISOString();
  const memberId = `member_${crypto.randomUUID()}`;
  const data = JSON.parse(row.data_json) as RoomDocument;
  const existing = data.members.find((member) => member.userId === user.sub);
  if (!existing) {
    const member = { id: memberId, userId: user.sub, name: (user.name || user.email || 'MealRoomユーザー').slice(0, 100), role: 'member' as const, joinedAt: now };
    data.members.push(member);
    data.version = row.version + 1;
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO room_members(room_id, firebase_uid, role, joined_at) VALUES (?, ?, \'member\', ?)').bind(row.id, user.sub, now),
      db.prepare('UPDATE rooms SET data_json = ?, version = ?, updated_at = ? WHERE id = ? AND version = ?')
        .bind(JSON.stringify(data), data.version, now, row.id, row.version),
    ]);
  }
  return getRoomForMember(db, user.sub, row.id);
}

async function getRoomForMember(db: D1Database, uid: string, roomId: string) {
  const row = await db.prepare(
    `SELECT r.data_json, r.version FROM rooms r JOIN room_members m ON m.room_id = r.id
     WHERE r.id = ? AND m.firebase_uid = ?`,
  ).bind(roomId, uid).first<{ data_json: string; version: number }>();
  if (!row) throw apiError(404, 'room_not_found');
  return { room: JSON.parse(row.data_json), version: row.version };
}

async function updateRoom(db: D1Database, uid: string, roomId: string, expectedVersion: number, input: unknown) {
  const current = await db.prepare(
    `SELECT r.version, r.data_json, m.role FROM rooms r JOIN room_members m ON m.room_id = r.id
     WHERE r.id = ? AND m.firebase_uid = ?`,
  ).bind(roomId, uid).first<{ version: number; data_json: string; role: string }>();
  if (!current) throw apiError(404, 'room_not_found');
  if (current.version !== expectedVersion) throw apiError(409, 'version_conflict');
  const data = input as Record<string, unknown>;
  const existing = JSON.parse(current.data_json) as RoomDocument;
  if (!data.room || typeof data.room !== 'object' || Array.isArray(data.room)) throw apiError(400, 'invalid_room_data');
  const requestedRoom = data.room as Record<string, unknown>;
  if (typeof requestedRoom.name !== 'string' || !requestedRoom.name.trim() || requestedRoom.name.length > 100) throw apiError(400, 'invalid_room_name');
  data.room = { ...existing.room, ...requestedRoom, id: roomId, inviteCode: existing.room.inviteCode, hostMemberId: existing.room.hostMemberId };
  // Membership is managed by authenticated join/leave operations, never by a client snapshot.
  data.members = existing.members;
  data.version = expectedVersion + 1;
  const now = new Date().toISOString();
  const result = await db.prepare(
    'UPDATE rooms SET name = ?, version = ?, data_json = ?, updated_at = ? WHERE id = ? AND version = ?',
  ).bind(String((data.room as { name?: unknown } | undefined)?.name ?? 'Room').slice(0, 100), expectedVersion + 1, JSON.stringify(data), now, roomId, expectedVersion).run();
  if (!result.meta.changes) throw apiError(409, 'version_conflict');
  return { version: expectedVersion + 1, updatedAt: now };
}

function publicUser(user: FirebaseClaims) {
  return { id: user.sub, displayName: user.name || user.email || 'MealRoomユーザー', email: user.email ?? null, pictureUrl: user.picture ?? null };
}

function randomInviteCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return [...bytes].map((value) => alphabet[value % alphabet.length]).join('');
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function textField(body: Record<string, unknown>, key: string, min: number, max: number) {
  const value = body[key];
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) throw apiError(400, `invalid_${key}`);
  return value.trim();
}

async function readObject(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch { throw apiError(400, 'invalid_json'); }
}

function decodeBase64Url(value: string) { return new TextDecoder().decode(decodeBase64UrlBytes(value)); }
function decodeBase64UrlBytes(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}

function cors(response: Response, origin: string | null, env: Env) {
  const allowed = env.ALLOWED_ORIGIN ?? 'https://meal-room.link';
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', origin === allowed ? allowed : allowed);
  headers.set('Vary', 'Origin');
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
