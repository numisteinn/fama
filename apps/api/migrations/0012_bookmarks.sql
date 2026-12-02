CREATE TABLE bookmarks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
  chapter_index INTEGER NOT NULL,
  offset_ms INTEGER NOT NULL,
  end_offset_ms INTEGER,
  quote TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX bookmarks_user_episode_pos ON bookmarks (user_id, episode_id, chapter_index ASC, offset_ms ASC);
CREATE INDEX bookmarks_user_created ON bookmarks (user_id, created_at DESC);
