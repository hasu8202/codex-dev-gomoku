// 五目並べの盤と勝敗判定(画面とサーバーで共用)
export const SIZE = 15;
/** 投了で記録するのに必要な手数(1手目で投げてレートを動かすのを防ぐ) */
export const MIN_RESIGN_MOVES = 6;
export type Stone = 0 | 1 | 2; // 0=空 1=黒 2=白
export type Color = "black" | "white";
export type Move = [x: number, y: number];
export type Result = Color | "draw";

export const colorOf = (n: number): Color => (n % 2 === 0 ? "black" : "white");
export const stoneOf = (c: Color): Stone => (c === "black" ? 1 : 2);

export function emptyBoard(): Stone[] {
  return Array.from({ length: SIZE * SIZE }, () => 0 as Stone);
}

export const inside = (x: number, y: number) =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < SIZE && y < SIZE;

const DIRS: Move[] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

/** (x,y) に置いた石で5つ以上並んだら、その並びの座標を返す。自由ルール(6連以上も勝ち) */
export function findLine(board: Stone[], x: number, y: number): Move[] | null {
  const s = board[y * SIZE + x];
  if (!s) return null;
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
    if (line.length >= 5) return line;
  }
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

/** 手順を最初から再生する。勝ちが決まった後の手は不正扱い */
export function replay(moves: Move[]): Replay {
  const board = emptyBoard();
  let winner: Color | null = null;
  let line: Move[] | null = null;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (winner || !Array.isArray(m) || !inside(m[0], m[1]) || board[m[1] * SIZE + m[0]]) {
      return { board, winner, line, full: false, invalidAt: i };
    }
    const c = colorOf(i);
    board[m[1] * SIZE + m[0]] = stoneOf(c);
    const l = findLine(board, m[0], m[1]);
    if (l) {
      winner = c;
      line = l;
    }
  }
  return { board, winner, line, full: moves.length >= SIZE * SIZE, invalidAt: -1 };
}
