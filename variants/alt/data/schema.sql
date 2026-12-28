-- 巷尾更正台 · SQLite 结构（node:sqlite）
CREATE TABLE IF NOT EXISTS corrections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  source_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','retracted')),
  revision INTEGER NOT NULL DEFAULT 1,
  published_at TEXT,
  retracted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS correction_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  correction_id INTEGER NOT NULL REFERENCES corrections(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  source_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE (correction_id, revision)
);

CREATE TABLE IF NOT EXISTS publication_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  correction_id INTEGER NOT NULL REFERENCES corrections(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('published','revised','retracted')),
  revision INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_corrections_status ON corrections(status);
CREATE INDEX IF NOT EXISTS idx_publication_events_correction ON publication_events(correction_id, kind);
-- 另一套正确实现：用唯一索引兜底“同一修订的同类事件只允许一条”。
CREATE UNIQUE INDEX IF NOT EXISTS ux_publication_events_once ON publication_events(correction_id, kind, revision);
