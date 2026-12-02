CREATE TABLE pronunciations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  term TEXT NOT NULL,
  spoken TEXT NOT NULL,
  language TEXT,
  case_sensitive INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX pronunciations_user_term_lang ON pronunciations (user_id, term, COALESCE(language, ''));
CREATE INDEX pronunciations_user_updated ON pronunciations (user_id, updated_at DESC);
