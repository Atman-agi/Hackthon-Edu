CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  intent_json TEXT NOT NULL,
  progress_json TEXT NOT NULL DEFAULT '{"week":1,"completed":0,"total":8,"stage":"准备启动"}',
  feedback TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS artifacts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  week INTEGER NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  content_json TEXT NOT NULL,
  rationale TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY(session_id) REFERENCES sessions(id)
);
CREATE INDEX IF NOT EXISTS artifacts_session_idx ON artifacts(session_id, created_at DESC);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);
