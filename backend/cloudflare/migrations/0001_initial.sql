PRAGMA foreign_keys = ON;

CREATE TABLE users (
  firebase_uid TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  email TEXT,
  picture_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE rooms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  invite_code_hash TEXT NOT NULL UNIQUE,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE room_members (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  firebase_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('host', 'member')),
  joined_at TEXT NOT NULL,
  PRIMARY KEY (room_id, firebase_uid)
);

CREATE INDEX room_members_by_user ON room_members(firebase_uid, joined_at DESC);
