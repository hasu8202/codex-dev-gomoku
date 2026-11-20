import { describe, expect, it } from "vitest";
import { blackWinChance, boardScore, winningPoints } from "./evaluate";
import { emptyBoard, replay, SIZE, type Move, type Stone } from "./game";
import { expected } from "./rating";
import { forbiddenPoints, isForbidden } from "./renju";
import { cleanRules, earliest, rulesLabel, timeLeft } from "./rules";

/** 黒と白の石を置いた盤 */
function board(black: Move[], white: Move[] = []): Stone[] {
  const b = emptyBoard();
  for (const [x, y] of black) b[y * SIZE + x] = 1;
  for (const [x, y] of white) b[y * SIZE + x] = 2;
  return b;
}

/** 黒・白を交互に並べた手順(白は黒より1つ少ないか同じ数) */
function seq(black: Move[], white: Move[]): Move[] {
  const out: Move[] = [];
  black.forEach((m, i) => {
    out.push(m);
    if (white[i]) out.push(white[i]);
  });
  return out;
}

describe("禁じ手(連珠ルール・黒だけ)", () => {
  it("三三は禁じ手", () => {
    expect(isForbidden(board([[5, 7], [6, 7], [7, 5], [7, 6]]), 7, 7)).toBe(true);
  });
  it("四三は打てる", () => {
    expect(isForbidden(board([[4, 7], [5, 7], [6, 7], [7, 5], [7, 6]]), 7, 7)).toBe(false);
  });
  it("四四は禁じ手(2方向)", () => {
    expect(isForbidden(board([[4, 7], [5, 7], [6, 7], [7, 4], [7, 5], [7, 6]]), 7, 7)).toBe(true);
  });
  it("四四は禁じ手(1本の線の中の2つの四)", () => {
    expect(isForbidden(board([[3, 7], [5, 7], [6, 7], [9, 7]]), 7, 7)).toBe(true);
  });
  it("長連(6つ以上)は禁じ手", () => {
    expect(isForbidden(board([[2, 7], [3, 7], [4, 7], [6, 7], [7, 7]]), 5, 7)).toBe(true);
  });
  it("ちょうど5つができるなら、三三と重なっても打てる", () => {
    expect(isForbidden(board([[3, 7], [4, 7], [5, 7], [6, 7], [7, 5], [7, 6], [5, 5], [6, 6]]), 7, 7)).toBe(false);
  });
  it("両側を白に止められた三は数えない", () => {
    expect(isForbidden(board([[5, 7], [6, 7], [7, 5], [7, 6]], [[4, 7], [8, 7]]), 7, 7)).toBe(false);
  });
  it("飛び三どうしの三三も禁じ手", () => {
    // 横: 4 _ 6 [7] / 縦: 7,4 _ 7,6 [7,7]
    expect(isForbidden(board([[4, 7], [6, 7], [7, 4], [7, 6]]), 7, 7)).toBe(true);
  });
  it("禁じ手の点を一覧にできる", () => {
    const b = board([[5, 7], [6, 7], [7, 5], [7, 6]]);
    expect(forbiddenPoints(b)).toContain(7 * SIZE + 7);
  });
  it("再生でも黒の禁じ手は不正、白の長連は勝ち", () => {
    const three3 = seq(
      [[5, 7], [6, 7], [7, 5], [7, 6], [7, 7]],
      [[0, 0], [2, 0], [4, 0], [6, 0]],
    );
    expect(replay(three3, { renju: true }).invalidAt).toBe(8);
    expect(replay(three3, { renju: false }).invalidAt).toBe(-1);
    const whiteSix = seq(
      [[0, 14], [2, 14], [4, 14], [6, 14], [8, 14], [10, 14]],
      [[2, 7], [3, 7], [4, 7], [6, 7], [7, 7], [5, 7]],
    );
    expect(replay(whiteSix, { renju: true }).winner).toBe("white");
  });
  it("禁じ手ありでは黒の6連は勝ちにならない(打てない)", () => {
    const blackSix = seq(
      [[2, 7], [3, 7], [4, 7], [6, 7], [7, 7], [5, 7]],
      [[0, 14], [2, 14], [4, 14], [6, 14], [8, 14]],
    );
    expect(replay(blackSix, { renju: true }).invalidAt).toBe(10);
    expect(replay(blackSix).winner).toBe("black");
  });
});

describe("盤面評価と推定勝率", () => {
  it("初手の前はレート差だけ", () => {
    expect(blackWinChance({ moves: [], rules: { renju: false }, blackRating: 1500, whiteRating: 1500 })).toBe(0.5);
    expect(blackWinChance({ moves: [], rules: { renju: false }, blackRating: 1600, whiteRating: 1400 })).toBeCloseTo(
      expected(1600, 1400),
    );
  });
  it("色を入れ替えると点数の符号が逆になる", () => {
    const a: Move[] = [[5, 5], [6, 6], [7, 7]];
    const c: Move[] = [[9, 3], [10, 3]];
    expect(boardScore(board(a, c), false)).toBe(-boardScore(board(c, a), false));
  });
  it("黒に活四があれば黒がほぼ勝ち", () => {
    const moves = seq(
      [[4, 7], [5, 7], [6, 7], [7, 7]],
      [[0, 0], [14, 14], [0, 14]],
    );
    expect(blackWinChance({ moves, rules: { renju: false }, blackRating: 1500, whiteRating: 1500 })).toBeGreaterThan(0.85);
  });
  it("自分の番に四があれば、その側がほぼ勝ち", () => {
    const moves = seq(
      [[0, 0], [14, 14], [0, 14], [9, 9], [11, 2]],
      [[4, 7], [5, 7], [6, 7], [7, 7]],
    );
    // 9手目の後で白の番。白は (3,7) か (8,7) で勝てる
    expect(blackWinChance({ moves, rules: { renju: false }, blackRating: 1500, whiteRating: 1500 })).toBeLessThan(0.1);
  });
  it("禁じ手ありでは、黒の長連になる点は勝ちの点に数えない", () => {
    const b = board([[2, 7], [3, 7], [4, 7], [5, 7], [7, 7]]);
    expect(winningPoints(b, "black", false)).toEqual(expect.arrayContaining([7 * SIZE + 1, 7 * SIZE + 6]));
    expect(winningPoints(b, "black", true)).toEqual([7 * SIZE + 1]);
  });
  it("勝負がついた手順は 1 か 0", () => {
    const moves = seq(
      [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]],
      [[0, 5], [1, 5], [2, 5], [3, 5]],
    );
    expect(blackWinChance({ moves, rules: { renju: false }, blackRating: 1200, whiteRating: 1800 })).toBe(1);
  });
  it("見込みは0〜1に収まる", () => {
    const moves = seq([[7, 7], [8, 8]], [[7, 8]]);
    const p = blackWinChance({ moves, rules: { renju: true }, blackRating: 1500, whiteRating: 1500 });
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(1);
  });
});

describe("対局の設定と時間", () => {
  it("正しい設定だけ通す", () => {
    expect(cleanRules({ time: null, renju: false })).toEqual({ time: null, renju: false });
    expect(cleanRules({ time: 30, renju: true })).toEqual({ time: 30, renju: true });
    expect(cleanRules({ time: 0, renju: true })).toBeNull();
    expect(cleanRules({ time: 301, renju: true })).toBeNull();
    expect(cleanRules({ time: 1.5, renju: true })).toBeNull();
    expect(cleanRules({ time: 10 })).toBeNull();
    expect(cleanRules("x")).toBeNull();
  });
  it("説明の文", () => {
    expect(rulesLabel({ time: 30, renju: true })).toBe("1手30秒・禁じ手あり");
    expect(rulesLabel({ time: 90, renju: false })).toBe("1手1分30秒・禁じ手なし");
    expect(rulesLabel({ time: null, renju: false })).toBe("持ち時間なし・禁じ手なし");
  });
  it("残り時間はサーバーとの時差を考える", () => {
    expect(timeLeft(10_000, 0, 4_000)).toBe(6_000);
    expect(timeLeft(10_000, 1_000, 4_000)).toBe(5_000);
    expect(timeLeft(10_000, 0, 12_000)).toBe(0);
  });
  it("一番早い予定", () => {
    expect(earliest(null, 5, 3, undefined)).toBe(3);
    expect(earliest(null, undefined)).toBeNull();
  });
});
