import { useMemo, useState, type MouseEvent } from "react";
import { colorOf, SIZE, type Color, type Move } from "../../shared/game";

const CELL = 40;
const PAD = 30;
const W = PAD * 2 + CELL * (SIZE - 1);
const STARS: Move[] = [
  [3, 3],
  [11, 3],
  [7, 7],
  [3, 11],
  [11, 11],
];
const COLS = "ABCDEFGHJKLMNOP";
const at = (i: number) => PAD + i * CELL;

type Props = {
  moves: Move[];
  line: Move[] | null;
  /** 打てるときだけ渡す */
  onPlay?: (x: number, y: number) => void;
  /** 打つ側の石の色(置く前の影に使う) */
  turn: Color;
  /** 禁じ手の点(y*15+x)。×印を出し、打てなくする */
  forbidden?: number[];
};

export function Board({ moves, line, onPlay, turn, forbidden }: Props) {
  const [hover, setHover] = useState<Move | null>(null);
  const occupied = useMemo(() => new Set(moves.map(([x, y]) => y * SIZE + x)), [moves]);
  const winSet = useMemo(() => new Set((line ?? []).map(([x, y]) => y * SIZE + x)), [line]);
  const last = moves[moves.length - 1];
  const banned = useMemo(() => new Set(forbidden ?? []), [forbidden]);

  const point = (e: MouseEvent<SVGSVGElement>): Move | null => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.round((((e.clientX - r.left) / r.width) * W - PAD) / CELL);
    const y = Math.round((((e.clientY - r.top) / r.height) * W - PAD) / CELL);
    return x >= 0 && y >= 0 && x < SIZE && y < SIZE ? [x, y] : null;
  };

  const free = (p: Move) => !occupied.has(p[1] * SIZE + p[0]) && !banned.has(p[1] * SIZE + p[0]);
  const hoverFree = hover && free(hover) ? hover : null;

  return (
    <div className={`board-wrap${onPlay ? " can-play" : ""}`}>
      <svg
        className="board"
        viewBox={`0 0 ${W} ${W}`}
        role="grid"
        aria-label={`碁盤 15×15。${moves.length}手目まで`}
        onPointerMove={(e) => e.pointerType === "mouse" && setHover(point(e))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => {
          if (!onPlay) return;
          const p = point(e);
          if (p && free(p)) onPlay(p[0], p[1]);
        }}
      >
        <defs>
          <radialGradient id="g-black" cx="35%" cy="30%" r="70%">
            <stop offset="0" stopColor="var(--stone-black-hi)" />
            <stop offset="1" stopColor="var(--stone-black)" />
          </radialGradient>
          <radialGradient id="g-white" cx="35%" cy="30%" r="75%">
            <stop offset="0" stopColor="var(--stone-white-hi)" />
            <stop offset="1" stopColor="var(--stone-white)" />
          </radialGradient>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <rect className="board-face" x="0" y="0" width={W} height={W} rx="10" />
        <g className="grid">
          {Array.from({ length: SIZE }, (_, i) => (
            <g key={i}>
              <line x1={at(0)} y1={at(i)} x2={at(SIZE - 1)} y2={at(i)} />
              <line x1={at(i)} y1={at(0)} x2={at(i)} y2={at(SIZE - 1)} />
            </g>
          ))}
          {STARS.map(([x, y]) => (
            <circle key={`${x}-${y}`} className="star" cx={at(x)} cy={at(y)} r="4" />
          ))}
        </g>
        <g className="coords" aria-hidden>
          {Array.from({ length: SIZE }, (_, i) => (
            <g key={i}>
              <text x={at(i)} y={PAD - 16}>
                {COLS[i]}
              </text>
              <text x={PAD - 18} y={at(i) + 4}>
                {i + 1}
              </text>
            </g>
          ))}
        </g>
        {banned.size > 0 && (
          <g className="forbidden" aria-hidden>
            {[...banned].map((i) => {
              const x = at(i % SIZE);
              const y = at(Math.floor(i / SIZE));
              return <path key={i} d={`M${x - 6} ${y - 6}L${x + 6} ${y + 6}M${x + 6} ${y - 6}L${x - 6} ${y + 6}`} />;
            })}
          </g>
        )}
        {hoverFree && onPlay && (
          <circle className={`ghost ghost-${turn}`} cx={at(hoverFree[0])} cy={at(hoverFree[1])} r="17" />
        )}
        <g className="stones">
          {moves.map(([x, y], i) => {
            const c = colorOf(i);
            const win = winSet.has(y * SIZE + x);
            return (
              <g key={`${x}-${y}`} className={`stone-g stone-g-${c}${win ? " is-win" : ""}`}>
                <circle className="stone-shadow" cx={at(x) + 1.5} cy={at(y) + 2.5} r="18" />
                <circle className={`stone-body stone-body-${c}`} cx={at(x)} cy={at(y)} r="18" />
              </g>
            );
          })}
        </g>
        {last && (
          <g key={moves.length} className="last" pointerEvents="none">
            <circle className="ripple" cx={at(last[0])} cy={at(last[1])} r="18" />
            <circle className={`last-dot last-dot-${colorOf(moves.length - 1)}`} cx={at(last[0])} cy={at(last[1])} r="4.5" />
          </g>
        )}
        {line && line.length > 0 && <WinStroke line={line} />}
      </svg>
    </div>
  );
}

function WinStroke({ line }: { line: Move[] }) {
  const sorted = [...line].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const [a, b] = [sorted[0], sorted[sorted.length - 1]];
  return <line className="win-stroke" x1={at(a[0])} y1={at(a[1])} x2={at(b[0])} y2={at(b[1])} />;
}
