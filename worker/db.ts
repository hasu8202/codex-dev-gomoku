import { MIN_RESIGN_MOVES, replay, type Move, type Result } from "../shared/game";
import type { MatchOutcome, Player } from "../shared/protocol";
import { updateRatings } from "../shared/rating";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const nameKey = (name: string) => name.normalize("NFKC").toLowerCase().replace(/\s+/g, "");

export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw
    .normalize("NFKC")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .trim()
    .replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 16) return null;
  return name;
}

const COLS = "id, name, rating, games, wins, losses, draws";

export async function listPlayers(db: D1Database): Promise<Player[]> {
  const r = await db
    .prepare(`SELECT ${COLS} FROM players ORDER BY rating DESC, wins DESC, created_at ASC`)
    .all<Player>();
  return r.results;
}

export async function getPlayer(db: D1Database, id: string): Promise<Player | null> {
  return db.prepare(`SELECT ${COLS} FROM players WHERE id = ?`).bind(id).first<Player>();
}

export async function createPlayer(db: D1Database, name: string): Promise<{ player: Player; created: boolean }> {
  const key = nameKey(name);
  const id = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO players (id, name, name_key, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(name_key) DO NOTHING",
    )
    .bind(id, name, key, Date.now())
    .run();
  const player = await db.prepare(`SELECT ${COLS} FROM players WHERE name_key = ?`).bind(key).first<Player>();
  if (!player) throw new Error("player insert failed");
  return { player, created: player.id === id };
}

export type MatchInput = {
  blackId: string;
  whiteId: string;
  moves: Move[];
  /** 投了した側(投了でなければ undefined) */
  resigned?: "black" | "white";
  mode: "local" | "online";
};

/** 手順を再生して結果を確かめ、レートと戦績を更新して記録する */
export async function recordMatch(db: D1Database, input: MatchInput): Promise<MatchOutcome> {
  if (typeof input.blackId !== "string" || typeof input.whiteId !== "string")
    throw new HttpError(400, "アカウントの指定が不正です");
  if (input.blackId === input.whiteId) throw new HttpError(400, "同じアカウント同士では記録できません");
  if (!Array.isArray(input.moves) || input.moves.length > 225) throw new HttpError(400, "手順が不正です");
  const r = replay(input.moves);
  if (r.invalidAt >= 0) throw new HttpError(400, "手順が不正です");
  let result: Result;
  let reason: MatchOutcome["reason"];
  if (r.winner) {
    result = r.winner;
    reason = "five";
  } else if (input.resigned === "black" || input.resigned === "white") {
    if (input.moves.length < MIN_RESIGN_MOVES)
      throw new HttpError(400, `投了は${MIN_RESIGN_MOVES}手目以降から記録されます`);
    result = input.resigned === "black" ? "white" : "black";
    reason = "resign";
  } else if (r.full) {
    result = "draw";
    reason = "full";
  } else {
    throw new HttpError(400, "まだ勝負がついていません");
  }

  const [b, w] = await Promise.all([getPlayer(db, input.blackId), getPlayer(db, input.whiteId)]);
  if (!b || !w) throw new HttpError(404, "アカウントが見つかりません");
  const score = result === "black" ? 1 : result === "white" ? 0 : 0.5;
  const [nb, nw] = updateRatings(b, w, score);
  const upd = db.prepare(
    "UPDATE players SET rating = ?, games = games + 1, wins = wins + ?, losses = losses + ?, draws = draws + ? WHERE id = ?",
  );
  await db.batch([
    upd.bind(nb, +(result === "black"), +(result === "white"), +(result === "draw"), b.id),
    upd.bind(nw, +(result === "white"), +(result === "black"), +(result === "draw"), w.id),
    db
      .prepare(
        "INSERT INTO matches (id, black_id, white_id, result, reason, mode, moves, black_delta, white_delta, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        crypto.randomUUID(),
        b.id,
        w.id,
        result,
        reason,
        input.mode,
        JSON.stringify(input.moves),
        nb - b.rating,
        nw - w.rating,
        Date.now(),
      ),
  ]);
  return {
    result,
    reason,
    line: r.line,
    black: { before: b.rating, after: nb },
    white: { before: w.rating, after: nw },
  };
}
