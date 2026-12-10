-- Central library foundation for issue #28. Apply to a dedicated D1 database.
CREATE TABLE IF NOT EXISTS library_games (
  id TEXT PRIMARY KEY CHECK(length(id)=64),
  sha1 TEXT NOT NULL CHECK(length(sha1)=40),
  crc32 TEXT NOT NULL CHECK(length(crc32)=8),
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 240),
  console_id TEXT NOT NULL CHECK(console_id IN ('nes','md','sms','gg','snes','gb','gbc','gba')),
  filename TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK(byte_size > 0 AND byte_size <= 16777216),
  object_key TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  license TEXT NOT NULL,
  rights_evidence TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'draft' CHECK(visibility IN ('draft','public')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  published_at INTEGER
);
CREATE INDEX IF NOT EXISTS library_public_idx ON library_games(visibility,console_id,title,id);
CREATE TABLE IF NOT EXISTS library_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
