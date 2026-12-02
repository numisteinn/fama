CREATE TABLE queue_items (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (user_id, episode_id)
);

CREATE INDEX queue_items_user_position ON queue_items (user_id, position ASC);
