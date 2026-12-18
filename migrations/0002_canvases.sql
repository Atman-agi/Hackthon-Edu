CREATE TABLE IF NOT EXISTS canvases (
  id TEXT PRIMARY KEY,
  snapshot TEXT NOT NULL,
  version INTEGER NOT NULL,
  due INTEGER
);
CREATE INDEX IF NOT EXISTS canvases_due_idx ON canvases(due) WHERE due IS NOT NULL;
