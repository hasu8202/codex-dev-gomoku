import type { Color } from "../../shared/game";
import type { MatchOutcome, Seat } from "../../shared/protocol";
import { isYuta } from "../../shared/yuta";

type PlateProps = {
  color: Color;
  seat: Seat | null;
  active: boolean;
  /** オンラインで、つながっていないとき */
  offline?: boolean;
  you?: boolean;
};

export function Plate({ color, seat, active, offline, you }: PlateProps) {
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
      {active && <span className="plate-turn">の番</span>}
    </div>
  );
}

const REASON = { five: "五つ並びました", resign: "投了", full: "盤が埋まりました" } as const;

export function Outcome({
  outcome,
  black,
  white,
}: {
  outcome: MatchOutcome;
  black: Seat;
  white: Seat;
}) {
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
            {outcome.black.after} <span className={outcome.black.after >= outcome.black.before ? "up" : "down"}>{delta(outcome.black)}</span>
          </dd>
        </div>
        <div>
          <dt>{white.name}</dt>
          <dd>
            {outcome.white.after} <span className={outcome.white.after >= outcome.white.before ? "up" : "down"}>{delta(outcome.white)}</span>
          </dd>
        </div>
      </dl>
    </div>
  );
}
