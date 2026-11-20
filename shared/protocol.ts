// 画面とサーバーでやり取りする型
import type { Color, Move, Result } from "./game";

export type Player = {
  id: string;
  name: string;
  rating: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
};

export type Seat = { id: string; name: string; rating: number };

export type MatchOutcome = {
  result: Result;
  reason: "five" | "resign" | "full";
  line: Move[] | null;
  /** 対局前後のレート */
  black: { before: number; after: number };
  white: { before: number; after: number };
};

export type RoomState = {
  code: string;
  black: Seat | null;
  white: Seat | null;
  moves: Move[];
  status: "waiting" | "playing" | "done";
  outcome: MatchOutcome | null;
  rematch: Color[];
  online: Color[];
};

export type ClientMsg = { t: "move"; x: number; y: number } | { t: "resign" } | { t: "rematch" };

export type ServerMsg =
  | { t: "state"; state: RoomState; you: Color | "spectator" }
  | { t: "error"; message: string };
