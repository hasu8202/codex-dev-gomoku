// 推定勝率: 開始時はレート差、手が進むほど盤面の形(四・三・飛び三など)を重く見る。画面だけで計算する
import { colorOf, findLine, other, replay, SIZE, stoneOf, type Color, type Move, type Stone } from "./game";
import { expected } from "./rating";
import { isForbidden } from "./renju";
import type { Rules } from "./rules";

/** 5マスの枠に同じ色だけが k 個あるときの点数(枠が重なるので、開いた三・四ほど多く数えられる) */
const WEIGHT = [0, 1, 8, 60, 400, 0];
const LINES: [number, number][] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

/** color が打てば勝てる空点(禁じ手ありの黒はちょうど5つだけ) */
export function winningPoints(board: Stone[], color: Color, renju: boolean): number[] {
  const s = stoneOf(color);
  const out: number[] = [];
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (board[i]) continue;
    board[i] = s;
    if (findLine(board, i % SIZE, (i / SIZE) | 0, renju)) out.push(i);
    board[i] = 0;
  }
  return out;
}

/** 盤面の点数(黒が有利ならプラス) */
export function boardScore(board: Stone[], renju: boolean): number {
  let black = 0;
  let white = 0;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      for (const [dx, dy] of LINES) {
        const ex = x + dx * 4;
        const ey = y + dy * 4;
        if (ex < 0 || ex >= SIZE || ey < 0 || ey >= SIZE) continue;
        let b = 0;
        let w = 0;
        let empty = -1;
        for (let k = 0; k < 5; k++) {
          const v = board[(y + dy * k) * SIZE + x + dx * k];
          if (v === 1) b++;
          else if (v === 2) w++;
          else empty = (y + dy * k) * SIZE + x + dx * k;
        }
        if (b && w) continue;
        if (w) white += WEIGHT[w];
        else if (b) {
          // 禁じ手ありでは、黒の枠の外にも黒が続く(6つ以上になる)枠や、残りの1点が禁じ手の四は数えない
          if (renju) {
            const before = [x - dx, y - dy];
            const after = [ex + dx, ey + dy];
            const blackAt = ([px, py]: number[]) =>
              px >= 0 && py >= 0 && px < SIZE && py < SIZE && board[py * SIZE + px] === 1;
            if (blackAt(before) || blackAt(after)) continue;
            if (b === 4 && empty >= 0 && isForbidden(board, empty % SIZE, (empty / SIZE) | 0)) continue;
          }
          black += WEIGHT[b];
        }
      }
    }
  }
  return black - white;
}

const sigmoid = (v: number) => 1 / (1 + Math.exp(-v));

export type WinInput = {
  moves: Move[];
  rules: Pick<Rules, "renju">;
  blackRating: number;
  whiteRating: number;
};

/** 黒が勝つ見込み(0〜1) */
export function blackWinChance({ moves, rules, blackRating, whiteRating }: WinInput): number {
  const prior = expected(blackRating, whiteRating);
  if (moves.length === 0) return prior;
  const r = replay(moves, rules);
  if (r.winner) return r.winner === "black" ? 1 : 0;
  if (r.full || r.invalidAt >= 0) return 0.5;
  const board = r.board;
  const toMove = colorOf(moves.length);
  const forBlack = (p: number) => (toMove === "black" ? p : 1 - p);

  let boardP: number;
  let weight = Math.min(0.85, moves.length / 30);
  const mine = winningPoints(board, toMove, rules.renju);
  const theirs = winningPoints(board, other(toMove), rules.renju);
  if (mine.length) {
    // 次の手で勝てる
    boardP = forBlack(0.97);
    weight = 0.95;
  } else if (theirs.length >= 2) {
    // 2か所を同時には止められない
    boardP = forBlack(0.06);
    weight = 0.9;
  } else {
    const tempo = toMove === "black" ? 25 : -25; // 打つ番の側が少し有利
    boardP = sigmoid((boardScore(board, rules.renju) + tempo) / 160);
  }
  return Math.min(0.99, Math.max(0.01, prior * (1 - weight) + boardP * weight));
}
