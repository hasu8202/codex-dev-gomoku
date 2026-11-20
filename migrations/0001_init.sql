-- プレイヤー(名前だけのアカウント)
CREATE TABLE players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE, -- 重複判定用(NFKC + 小文字 + 空白除去)
  rating INTEGER NOT NULL DEFAULT 1500,
  games INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- 対局の記録
CREATE TABLE matches (
  id TEXT PRIMARY KEY,
  black_id TEXT NOT NULL REFERENCES players(id),
  white_id TEXT NOT NULL REFERENCES players(id),
  result TEXT NOT NULL CHECK (result IN ('black', 'white', 'draw')),
  reason TEXT NOT NULL CHECK (reason IN ('five', 'resign', 'full')),
  mode TEXT NOT NULL CHECK (mode IN ('local', 'online')),
  moves TEXT NOT NULL, -- JSON [[x,y],...]
  black_delta INTEGER NOT NULL,
  white_delta INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX matches_created ON matches(created_at DESC);

-- 合言葉の試行回数(接続元ごと、10分の枠)
CREATE TABLE gate_attempts (
  ip TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);
