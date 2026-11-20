// 五目並べの盤と勝敗判定(画面とサーバーで共用)
import { isForbidden } from "./renju";
import type { Rules } from "./rules";

export const SIZE = 15;
/** 投了・時間切れで記録するのに必要な手数(1手目で投げてレートを動かすのを防ぐ) */
export const MIN_RESIGN_MOVES = 6;
export type Stone = 0 | 1 | 2; // 0=空 1=黒 2=白
export type Color = "black" | "white";
export type Move = [x: number, y: number];
export type Result = Color | "draw";

export const colorOf = (n: number): Color => (n % 2 === 0 ? "black" : "white");
export const stoneOf = (c: Color): Stone => (c === "black" ? 1 : 2);
export const other = (c: Color): Color => (c === "black" ? "white" : "black");

export function emptyBoard(): Stone[] {
  return Array.from({ length: SIZE * SIZE }, () => 0 as Stone);
}

export const inside = (x: number, y: number) =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < SIZE && y < SIZE;

export const DIRS: Move[] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

/**
 * (x,y) に置いた石で勝ちの並びができたら、その座標を返す。
 * 自由ルールは5つ以上で勝ち。禁じ手ありなら黒はちょうど5つだけが勝ち(白は5つ以上)
 */
export function findLine(board: Stone[], x: number, y: number, renju = false): Move[] | null {
  const s = board[y * SIZE + x];
  if (!s) return null;
  const exact = renju && s === 1;
  for (const [dx, dy] of DIRS) {
    const line: Move[] = [[x, y]];
    for (const sign of [1, -1]) {
      let cx = x + dx * sign;
      let cy = y + dy * sign;
      while (inside(cx, cy) && board[cy * SIZE + cx] === s) {
        line.push([cx, cy]);
        cx += dx * sign;
        cy += dy * sign;
      }
    }
    if (exact ? line.length === 5 : line.length >= 5) return line;
  }
  return null;
}

/** 手順どおりに石を並べた盤(正しさは確かめない) */
export function boardOf(moves: Move[]): Stone[] {
  const b = emptyBoard();
  moves.forEach(([x, y], i) => (b[y * SIZE + x] = stoneOf(colorOf(i))));
  return b;
}

/** 次の手が打てるか。打てなければ理由を返す */
export function illegalReason(board: Stone[], x: number, y: number, color: Color, rules: Pick<Rules, "renju">): string | null {
  if (!inside(x, y)) return "盤の外です";
  if (board[y * SIZE + x]) return "そこには置けません";
  if (rules.renju && color === "black" && isForbidden(board, x, y)) return "禁じ手です(三三・四四・長連)";
  return null;
}

export type Replay = {
  board: Stone[];
  winner: Color | null;
  line: Move[] | null;
  full: boolean;
  /** 不正な手があった位置(なければ -1) */
  invalidAt: number;
};

/** 手順を最初から再生する。勝ちが決まった後の手・禁じ手は不正扱い */
export function replay(moves: Move[], rules: Pick<Rules, "renju"> = { renju: false }): Replay {
  const board = emptyBoard();
  let winner: Color | null = null;
  let line: Move[] | null = null;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const c = colorOf(i);
    if (winner || !Array.isArray(m) || illegalReason(board, m[0], m[1], c, rules)) {
      return { board, winner, line, full: false, invalidAt: i };
    }
    board[m[1] * SIZE + m[0]] = stoneOf(c);
    const l = findLine(board, m[0], m[1], rules.renju);
    if (l) {
      winner = c;
      line = l;
    }
  }
  return { board, winner, line, full: moves.length >= SIZE * SIZE, invalidAt: -1 };
}
