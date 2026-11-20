// 画面とサーバーでやり取りする型
import type { Color, Move, Result } from "./game";
import type { Rules } from "./rules";

export type Player = {
  id: string;
  name: string;
  rating: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
};

/** この戦数に満たない人のレートは「仮」 */
export const PROVISIONAL_GAMES = 5;

export type Seat = { id: string; name: string; rating: number };

export type Reason = "five" | "resign" | "full" | "timeout";

export type MatchOutcome = {
  result: Result;
  reason: Reason;
  line: Move[] | null;
  /** 対局前後のレート */
  black: { before: number; after: number };
  white: { before: number; after: number };
};

/** local = 同じ端末(1つの接続が両方を打つ) / online = それぞれの端末 */
export type RoomMode = "local" | "online";
/** public = 待機中の一覧に載る / private = 部屋コードを知っている人だけ */
export type Visibility = "public" | "private";

export type RoomState = {
  code: string;
  mode: RoomMode;
  visibility: Visibility;
  rules: Rules;
  black: Seat | null;
  white: Seat | null;
  moves: Move[];
  /** aborted = 切断や退出で、記録せずに中止 */
  status: "waiting" | "playing" | "done" | "aborted";
  outcome: MatchOutcome | null;
  /** 記録できなかったときの理由 */
  recordError: string | null;
  abortReason: string | null;
  rematch: Color[];
  online: Color[];
  spectators: number;
  /** 持ち時間ありの対局で、今の手番が切れる時刻(サーバー時刻) */
  deadline: number | null;
  /** 切断中で時計を止めているときの残り(ミリ秒) */
  paused: number | null;
  /** 切断した人が戻らなければ中止になる時刻 */
  abortAt: number | null;
  /** 同じ端末の「待った」を直前に使ったか(続けては使えない) */
  undone: boolean;
};

export type ClientMsg =
  | { t: "move"; x: number; y: number }
  | { t: "resign" }
  | { t: "rematch" }
  | { t: "undo" }
  | { t: "leave" };

/** you: both = 同じ端末で両方を打つ人 */
export type ServerMsg =
  | { t: "state"; state: RoomState; you: Color | "both" | "spectator"; now: number }
  | { t: "error"; message: string }
  | { t: "closed"; message: string }
  /** 席に座ったときだけ: 座り直しに使う鍵 */
  | { t: "seat"; token: string };

/** ロビー(待機中・対局中の一覧)に載せる部屋の要約 */
export type RoomSummary = {
  code: string;
  mode: RoomMode;
  visibility: Visibility;
  rules: Rules;
  black: Seat | null;
  white: Seat | null;
  status: "waiting" | "playing";
  moves: number;
  spectators: number;
  updatedAt: number;
};

export type LobbyMsg = { t: "lobby"; waiting: RoomSummary[]; games: RoomSummary[] };

/** 対局記録の一覧の1行 */
export type MatchRow = {
  id: string;
  black: { id: string; name: string; deleted: boolean };
  white: { id: string; name: string; deleted: boolean };
  result: Result;
  reason: Reason;
  mode: RoomMode;
  moves: number;
  blackDelta: number;
  whiteDelta: number;
  rules: Rules;
  createdAt: number;
};

export type MatchDetail = Omit<MatchRow, "moves"> & { moves: Move[] };
