import { colorOf, MIN_RESIGN_MOVES, replay, type Color, type Move, type Result } from "../shared/game";
import type { MatchDetail, MatchOutcome, MatchRow, Player, Reason, RoomMode } from "../shared/protocol";
import { INITIAL_RATING, updateRatings } from "../shared/rating";
import type { Rules } from "../shared/rules";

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
const ALIVE = "deleted_at IS NULL";

export async function listPlayers(db: D1Database): Promise<Player[]> {
  const r = await db
    .prepare(`SELECT ${COLS} FROM players WHERE ${ALIVE} ORDER BY rating DESC, wins DESC, created_at ASC`)
    .all<Player>();
  return r.results;
}

/** 削除されていないアカウント */
export async function getPlayer(db: D1Database, id: string): Promise<Player | null> {
  return db.prepare(`SELECT ${COLS} FROM players WHERE id = ? AND ${ALIVE}`).bind(id).first<Player>();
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
  rules: Rules;
  /** 投了・時間切れで終わったときの負けた側(五や盤が埋まったときは undefined) */
  ended?: { reason: "resign" | "timeout"; loser: Color };
  mode: RoomMode;
};

/** 手順を再生して結果を確かめ、レートと戦績を更新して記録する */
export async function recordMatch(db: D1Database, input: MatchInput): Promise<MatchOutcome> {
  if (typeof input.blackId !== "string" || typeof input.whiteId !== "string")
    throw new HttpError(400, "アカウントの指定が不正です");
  if (input.blackId === input.whiteId) throw new HttpError(400, "同じアカウント同士では記録できません");
  if (!Array.isArray(input.moves) || input.moves.length > 225) throw new HttpError(400, "手順が不正です");
  const r = replay(input.moves, input.rules);
  if (r.invalidAt >= 0) throw new HttpError(400, "手順が不正です");
  let result: Result;
  let reason: Reason;
  if (r.winner) {
    result = r.winner;
    reason = "five";
  } else if (input.ended) {
    if (input.moves.length < MIN_RESIGN_MOVES)
      throw new HttpError(400, `投了・時間切れは${MIN_RESIGN_MOVES}手目以降から記録されます`);
    // 時間切れになるのは手番の側だけ
    if (input.ended.reason === "timeout" && input.ended.loser !== colorOf(input.moves.length))
      throw new HttpError(400, "時間切れの指定が不正です");
    result = input.ended.loser === "black" ? "white" : "black";
    reason = input.ended.reason;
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
        "INSERT INTO matches (id, black_id, white_id, result, reason, mode, moves, black_delta, white_delta, created_at, time_limit, renju) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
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
        input.rules.time,
        input.rules.renju ? 1 : 0,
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

// ===== 対局記録(棋譜の振り返り) =====

type MatchDbRow = {
  id: string;
  black_id: string;
  white_id: string;
  black_name: string;
  white_name: string;
  black_deleted: number | null;
  white_deleted: number | null;
  result: Result;
  reason: Reason;
  mode: RoomMode;
  moves: string;
  black_delta: number;
  white_delta: number;
  created_at: number;
  time_limit: number | null;
  renju: number;
};

const MATCH_SELECT = `SELECT m.*, b.name AS black_name, w.name AS white_name,
  b.deleted_at AS black_deleted, w.deleted_at AS white_deleted
  FROM matches m JOIN players b ON b.id = m.black_id JOIN players w ON w.id = m.white_id`;

function toRow(r: MatchDbRow): Omit<MatchRow, "moves"> {
  return {
    id: r.id,
    black: { id: r.black_id, name: r.black_name, deleted: r.black_deleted !== null },
    white: { id: r.white_id, name: r.white_name, deleted: r.white_deleted !== null },
    result: r.result,
    reason: r.reason,
    mode: r.mode,
    blackDelta: r.black_delta,
    whiteDelta: r.white_delta,
    rules: { time: r.time_limit, renju: !!r.renju },
    createdAt: r.created_at,
  };
}

/** その人の対局(新しい順、最大200件) */
export async function listMatches(db: D1Database, playerId: string): Promise<MatchRow[]> {
  const r = await db
    .prepare(`${MATCH_SELECT} WHERE m.black_id = ?1 OR m.white_id = ?1 ORDER BY m.created_at DESC LIMIT 200`)
    .bind(playerId)
    .all<MatchDbRow>();
  return r.results.map((row) => ({ ...toRow(row), moves: (JSON.parse(row.moves) as Move[]).length }));
}

export async function getMatch(db: D1Database, id: string): Promise<MatchDetail | null> {
  const row = await db.prepare(`${MATCH_SELECT} WHERE m.id = ?`).bind(id).first<MatchDbRow>();
  return row ? { ...toRow(row), moves: JSON.parse(row.moves) as Move[] } : null;
}

// ===== 管理者の操作 =====

export async function renamePlayer(db: D1Database, id: string, name: string): Promise<void> {
  if (!(await getPlayer(db, id))) throw new HttpError(404, "アカウントが見つかりません");
  try {
    await db.prepare("UPDATE players SET name = ?, name_key = ? WHERE id = ?").bind(name, nameKey(name), id).run();
  } catch (e) {
    if (String(e).includes("UNIQUE")) throw new HttpError(409, "同じ名前のアカウントが既にあります");
    throw e;
  }
}

/** 削除: 対局記録の相手として名前は残し、一覧・ランキング・対局からは消す。同じ名前はまた作れる */
export async function deletePlayer(db: D1Database, id: string): Promise<void> {
  const r = await db
    .prepare(`UPDATE players SET deleted_at = ?, name_key = 'deleted:' || id WHERE id = ? AND ${ALIVE}`)
    .bind(Date.now(), id)
    .run();
  if (!r.meta.changes) throw new HttpError(404, "アカウントが見つかりません");
}

/**
 * 統合: remove の対局を keep に付け替え、keep の戦績とレートを対局記録から数え直してから remove を消す。
 * レートは初期値 + 各対局の増減の合計(どちらのアカウントで得た増減も合算する)。
 * 2つのアカウントどうしの対局は自分対自分になるので、記録ごと取り除く
 */
export async function mergePlayers(db: D1Database, keepId: string, removeId: string): Promise<Player> {
  if (keepId === removeId) throw new HttpError(400, "同じアカウントは統合できません");
  const [keep, remove] = await Promise.all([getPlayer(db, keepId), getPlayer(db, removeId)]);
  if (!keep || !remove) throw new HttpError(404, "アカウントが見つかりません");
  await db.batch([
    db
      .prepare("DELETE FROM matches WHERE (black_id = ?1 AND white_id = ?2) OR (black_id = ?2 AND white_id = ?1)")
      .bind(keepId, removeId),
    db.prepare("UPDATE matches SET black_id = ?1 WHERE black_id = ?2").bind(keepId, removeId),
    db.prepare("UPDATE matches SET white_id = ?1 WHERE white_id = ?2").bind(keepId, removeId),
    db
      .prepare(
        `UPDATE players SET
          games = (SELECT COUNT(*) FROM matches WHERE black_id = ?1 OR white_id = ?1),
          wins = (SELECT COUNT(*) FROM matches WHERE (black_id = ?1 AND result = 'black') OR (white_id = ?1 AND result = 'white')),
          losses = (SELECT COUNT(*) FROM matches WHERE (black_id = ?1 AND result = 'white') OR (white_id = ?1 AND result = 'black')),
          draws = (SELECT COUNT(*) FROM matches WHERE (black_id = ?1 OR white_id = ?1) AND result = 'draw'),
          rating = ?2 + COALESCE((SELECT SUM(CASE WHEN black_id = ?1 THEN black_delta ELSE white_delta END) FROM matches WHERE black_id = ?1 OR white_id = ?1), 0)
        WHERE id = ?1`,
      )
      .bind(keepId, INITIAL_RATING),
    db.prepare("DELETE FROM players WHERE id = ?").bind(removeId),
  ]);
  return (await getPlayer(db, keepId))!;
}
