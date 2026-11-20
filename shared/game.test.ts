import { describe, expect, it } from "vitest";
import { replay, type Move } from "./game";
import { expected, updateRatings } from "./rating";
import { isYuta } from "./yuta";

// 黒が line の手を、白が離れた場所に打つ手順を作る
function blackPlays(line: Move[], whiteRow = 14): Move[] {
  const out: Move[] = [];
  line.forEach((m, i) => {
    out.push(m);
    if (i < line.length - 1) out.push([i * 2, whiteRow]); // 白は1つおきで並ばない
  });
  return out;
}

describe("勝敗判定", () => {
  it("横5つで黒の勝ち", () => {
    const r = replay(blackPlays([[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]));
    expect(r.winner).toBe("black");
    expect(r.line).toHaveLength(5);
  });
  it("縦・斜め・逆斜め", () => {
    expect(replay(blackPlays([[7, 2], [7, 3], [7, 4], [7, 5], [7, 6]])).winner).toBe("black");
    expect(replay(blackPlays([[2, 2], [3, 3], [4, 4], [5, 5], [6, 6]])).winner).toBe("black");
    expect(replay(blackPlays([[10, 2], [9, 3], [8, 4], [7, 5], [6, 6]])).winner).toBe("black");
  });
  it("盤の端でも判定する", () => {
    expect(replay(blackPlays([[14, 0], [14, 1], [14, 2], [14, 3], [14, 4]], 13)).winner).toBe("black");
  });
  it("4つでは勝ちにならない", () => {
    expect(replay(blackPlays([[0, 0], [1, 0], [2, 0], [3, 0]])).winner).toBeNull();
  });
  it("間を埋めて6連になっても勝ち(自由ルール)", () => {
    const r = replay(blackPlays([[0, 0], [1, 0], [2, 0], [4, 0], [5, 0], [3, 0]]));
    expect(r.winner).toBe("black");
    expect(r.line).toHaveLength(6);
  });
  it("同じ場所・盤外・勝負後の手は不正", () => {
    expect(replay([[0, 0], [0, 0]]).invalidAt).toBe(1);
    expect(replay([[15, 0]]).invalidAt).toBe(0);
    const win = blackPlays([[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]);
    expect(replay([...win, [9, 9]]).invalidAt).toBe(win.length);
  });
});

describe("レート", () => {
  it("同じレートなら勝者が K/2 上がる", () => {
    expect(updateRatings({ rating: 1500, games: 0 }, { rating: 1500, games: 0 }, 1)).toEqual([1520, 1480]);
  });
  it("格上に勝つと大きく上がる", () => {
    const [a] = updateRatings({ rating: 1400, games: 20 }, { rating: 1600, games: 20 }, 1);
    expect(a - 1400).toBeGreaterThan(12);
  });
  it("期待勝率は合計1", () => {
    expect(expected(1500, 1700) + expected(1700, 1500)).toBeCloseTo(1);
  });
});

describe("ユウタ判定", () => {
  it.each(["yujuta", "yujuuta", "yujyuta", "Yuta", "yuuta", "yuhta", "YUJUTA", "ユウタ", "ユジュタ", "ユジュウタ", "ゆうた", "ゆじゅうた", "yuta_kun", "ｙｕｊｕｔａ", "yuzyuta"])(
    "%s は真",
    (n) => expect(isYuta(n)).toBe(true),
  );
  it.each(["yuka", "yujin", "tatsuya", "yutaka", "yuki", "ryuta", "youta", "taro", ""])("%s は偽", (n) =>
    expect(isYuta(n)).toBe(false),
  );
});

import { rateKey } from "./net";

describe("接続元のまとめ方", () => {
  it("IPv4 はそのまま", () => expect(rateKey("203.0.113.5")).toBe("203.0.113.5"));
  it("IPv6 は /64 にまとめる", () => {
    expect(rateKey("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(rateKey("2001:0DB8:0001:0002:ffff:1:2:3")).toBe("2001:db8:1:2::/64");
    expect(rateKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
  });
});
