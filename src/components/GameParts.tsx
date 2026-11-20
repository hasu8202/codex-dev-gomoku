import type { Color } from "../../shared/game";
import type { MatchOutcome, Reason, RoomSummary, Seat } from "../../shared/protocol";
import { rulesLabel } from "../../shared/rules";
import { isYuta } from "../../shared/yuta";

type PlateProps = {
  color: Color;
  seat: Seat | null;
  active: boolean;
  /** オンラインで、つながっていないとき */
  offline?: boolean;
  you?: boolean;
  /** 持ち時間ありのときの残り(秒)。手番の側だけ */
  clock?: number | null;
  /** 時計が止まっているとき */
  paused?: boolean;
};

export function Plate({ color, seat, active, offline, you, clock, paused }: PlateProps) {
  const low = clock !== null && clock !== undefined && clock <= 5;
  return (
    <div className={`plate plate-${color}${active ? " is-turn" : ""}${seat && isYuta(seat.name) ? " is-yuta" : ""}`}>
      <span className={`stone stone-${color} stone-md`} aria-hidden />
      <div className="plate-text">
        <strong>{seat?.name ?? "待っています"}</strong>
        <small>
          {color === "black" ? "黒・先手" : "白・後手"}
          {seat ? ` / ${seat.rating}` : ""}
          {you ? " / あなた" : ""}
          {offline ? " / 接続が切れています" : ""}
        </small>
      </div>
      {active && clock !== null && clock !== undefined ? (
        <span className={`plate-clock${low ? " is-low" : ""}${paused ? " is-paused" : ""}`} aria-label={`残り${clock}秒`}>
          {clock}
          <small>秒</small>
        </span>
      ) : (
        active && <span className="plate-turn">の番</span>
      )}
    </div>
  );
}

export const REASON: Record<Reason, string> = {
  five: "五つ並びました",
  resign: "投了",
  full: "盤が埋まりました",
  timeout: "時間切れ",
};

export function Outcome({ outcome, black, white }: { outcome: MatchOutcome; black: Seat; white: Seat }) {
  const winner = outcome.result === "draw" ? null : outcome.result === "black" ? black : white;
  const delta = (d: { before: number; after: number }) => {
    const v = d.after - d.before;
    return `${v >= 0 ? "+" : "−"}${Math.abs(v)}`;
  };
  return (
    <div className="outcome" role="status">
      <p className="outcome-title">{winner ? `${winner.name} の勝ち` : "引き分け"}</p>
      <p className="outcome-reason">{REASON[outcome.reason]}</p>
      <dl className="outcome-rates">
        <div>
          <dt>{black.name}</dt>
          <dd>
            {outcome.black.after}{" "}
            <span className={outcome.black.after >= outcome.black.before ? "up" : "down"}>{delta(outcome.black)}</span>
          </dd>
        </div>
        <div>
          <dt>{white.name}</dt>
          <dd>
            {outcome.white.after}{" "}
            <span className={outcome.white.after >= outcome.white.before ? "up" : "down"}>{delta(outcome.white)}</span>
          </dd>
        </div>
      </dl>
    </div>
  );
}

/** 黒と白の割合のバー(推定勝率) */
export function WinBar({ black, blackName, whiteName, neon }: { black: number; blackName: string; whiteName: string; neon?: boolean }) {
  const b = Math.round(black * 100);
  return (
    <div className={`winbar${neon ? " is-neon" : ""}`}>
      <div className="winbar-track" role="img" aria-label={`推定勝率 黒 ${b}% 白 ${100 - b}%`}>
        <span className="winbar-black" style={{ width: `${b}%` }} />
        <span className="winbar-white" />
      </div>
      <div className="winbar-labels">
        <span>
          <span className="stone stone-black stone-xs" aria-hidden /> {blackName} <strong>{b}%</strong>
        </span>
        <span>
          <strong>{100 - b}%</strong> {whiteName} <span className="stone stone-white stone-xs" aria-hidden />
        </span>
      </div>
    </div>
  );
}

export const modeLabel = (r: Pick<RoomSummary, "mode" | "visibility">) =>
  r.mode === "local" ? "同じ端末" : r.visibility === "public" ? "オンライン・公開" : "オンライン・限定";

/** 行われている対局の一覧(観戦用) */
export function GameList({ games, onWatch, empty }: { games: RoomSummary[]; onWatch: (code: string) => void; empty: string }) {
  if (!games.length) return <p className="hint">{empty}</p>;
  return (
    <ul className="game-list">
      {games.map((g) => {
        const yuta = [g.black, g.white].some((s) => s && isYuta(s.name));
        return (
          <li key={g.code}>
            <button className={`game-item${yuta ? " is-yuta" : ""}`} onClick={() => onWatch(g.code)}>
              <span className="game-item-names">
                <span className="stone stone-black stone-xs" aria-hidden />
                {g.black?.name ?? "?"}
                <span className="vs">対</span>
                <span className="stone stone-white stone-xs" aria-hidden />
                {g.white?.name ?? "?"}
              </span>
              <span className="game-item-meta">
                {modeLabel(g)}・{rulesLabel(g.rules)}・{g.moves}手目・観戦{g.spectators}人
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
