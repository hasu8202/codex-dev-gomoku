// 連珠ルールの禁じ手(黒だけ): 三三・四四・長連(6つ以上)。ちょうど5つができる手は禁じ手より優先して勝ち
import type { Stone } from "./game";

const N = 15; // SIZE と同じ(game.ts と循環して初期化順に頼らないよう直接持つ)
const DIRS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
] as const;
const BLACK = 1;
const MAX_DEPTH = 6;

const ok = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N;

/** (x,y) の黒から dx,dy の両向きに続く黒の数 [負の向き, 正の向き] */
function span(b: Stone[], x: number, y: number, dx: number, dy: number): [number, number] {
  let neg = 0;
  let pos = 0;
  while (ok(x - dx * (neg + 1), y - dy * (neg + 1)) && b[(y - dy * (neg + 1)) * N + x - dx * (neg + 1)] === BLACK) neg++;
  while (ok(x + dx * (pos + 1), y + dy * (pos + 1)) && b[(y + dy * (pos + 1)) * N + x + dx * (pos + 1)] === BLACK) pos++;
  return [neg, pos];
}

const lengthAt = (b: Stone[], x: number, y: number, dx: number, dy: number) => {
  const [n, p] = span(b, x, y, dx, dy);
  return n + p + 1;
};

/** (x,y) の黒を含む「ちょうど5つ」を作れる空点の位置(直線上の距離 k) */
function fivePoints(b: Stone[], x: number, y: number, dx: number, dy: number): number[] {
  const out: number[] = [];
  for (let k = -4; k <= 4; k++) {
    if (k === 0) continue;
    const cx = x + dx * k;
    const cy = y + dy * k;
    if (!ok(cx, cy) || b[cy * N + cx]) continue;
    b[cy * N + cx] = BLACK;
    const [n, p] = span(b, x, y, dx, dy);
    if (n + p + 1 === 5 && -n <= k && k <= p) out.push(k);
    b[cy * N + cx] = 0;
  }
  return out;
}

/** この向きの四の数(0〜2)。両端が開いた四(達四)は1つと数える */
function foursIn(b: Stone[], x: number, y: number, dx: number, dy: number): number {
  const pts = fivePoints(b, x, y, dx, dy);
  if (pts.length === 0) return 0;
  if (pts.length === 1) return 1;
  if (pts.length === 2 && Math.abs(pts[1] - pts[0]) === 5) return 1;
  return 2;
}

const straightFour = (b: Stone[], x: number, y: number, dx: number, dy: number) => {
  const pts = fivePoints(b, x, y, dx, dy);
  return pts.length === 2 && Math.abs(pts[1] - pts[0]) === 5;
};

/** この向きが活三か: 禁じ手でない1手で達四にできる */
function openThreeIn(b: Stone[], x: number, y: number, dx: number, dy: number, depth: number): boolean {
  if (fivePoints(b, x, y, dx, dy).length) return false; // 既に四になっている向きは三ではない
  for (let k = -4; k <= 4; k++) {
    if (k === 0) continue;
    const cx = x + dx * k;
    const cy = y + dy * k;
    if (!ok(cx, cy) || b[cy * N + cx]) continue;
    b[cy * N + cx] = BLACK;
    const yes = straightFour(b, x, y, dx, dy) && !forbiddenPlaced(b, cx, cy, depth + 1);
    b[cy * N + cx] = 0;
    if (yes) return true;
  }
  return false;
}

/** (x,y) に黒が置かれている前提で、その手が禁じ手か */
function forbiddenPlaced(b: Stone[], x: number, y: number, depth: number): boolean {
  let over = false;
  for (const [dx, dy] of DIRS) {
    const len = lengthAt(b, x, y, dx, dy);
    if (len === 5) return false; // 五ができれば勝ち
    if (len >= 6) over = true;
  }
  if (over) return true;
  if (depth > MAX_DEPTH) return false;
  let fours = 0;
  for (const [dx, dy] of DIRS) fours += foursIn(b, x, y, dx, dy);
  if (fours >= 2) return true;
  let threes = 0;
  for (const [dx, dy] of DIRS) {
    if (openThreeIn(b, x, y, dx, dy, depth) && ++threes >= 2) return true;
  }
  return false;
}

/** 空いている (x,y) に黒が打つと禁じ手になるか */
export function isForbidden(board: Stone[], x: number, y: number): boolean {
  if (!ok(x, y) || board[y * N + x]) return false;
  const b = board.slice();
  b[y * N + x] = BLACK;
  return forbiddenPlaced(b, x, y, 0);
}

/** 黒が打てない空点をすべて(画面の×印用) */
export function forbiddenPoints(board: Stone[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < N * N; i++) {
    if (board[i]) continue;
    const x = i % N;
    const y = (i / N) | 0;
    // 近くに黒がなければ禁じ手にはならない
    let near = false;
    for (let dy = -4; dy <= 4 && !near; dy++)
      for (let dx = -4; dx <= 4 && !near; dx++) if (ok(x + dx, y + dy) && board[(y + dy) * N + x + dx] === BLACK) near = true;
    if (near && isForbidden(board, x, y)) out.push(i);
  }
  return out;
}
