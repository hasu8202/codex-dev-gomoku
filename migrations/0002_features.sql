-- 機能追加: 時間切れ・禁じ手・持ち時間を記録し、アカウントの削除(論理削除)に備える
PRAGMA defer_foreign_keys = true;

-- 削除したアカウントは残し(対局記録の相手として名前を出すため)、一覧からだけ消す
ALTER TABLE players ADD COLUMN deleted_at INTEGER;

-- reason の CHECK に timeout を足すため、表を作り直す
CREATE TABLE matches_new (
  id TEXT PRIMARY KEY,
  black_id TEXT NOT NULL REFERENCES players(id),
  white_id TEXT NOT NULL REFERENCES players(id),
  result TEXT NOT NULL CHECK (result IN ('black', 'white', 'draw')),
  reason TEXT NOT NULL CHECK (reason IN ('five', 'resign', 'full', 'timeout')),
  mode TEXT NOT NULL CHECK (mode IN ('local', 'online')),
  moves TEXT NOT NULL, -- JSON [[x,y],...]
  black_delta INTEGER NOT NULL,
  white_delta INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  time_limit INTEGER, -- 1手の秒数(なしは NULL)
  renju INTEGER NOT NULL DEFAULT 0 -- 1 = 禁じ手あり
);
INSERT INTO matches_new (id, black_id, white_id, result, reason, mode, moves, black_delta, white_delta, created_at)
  SELECT id, black_id, white_id, result, reason, mode, moves, black_delta, white_delta, created_at FROM matches;
DROP TABLE matches;
ALTER TABLE matches_new RENAME TO matches;
CREATE INDEX matches_created ON matches(created_at DESC);
CREATE INDEX matches_black ON matches(black_id, created_at DESC);
CREATE INDEX matches_white ON matches(white_id, created_at DESC);
