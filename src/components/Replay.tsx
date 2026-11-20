// 棋譜の振り返り: 1手ずつ再生。1倍は1手1秒、3倍まで
import { useEffect, useMemo, useState } from "react";
import { colorOf, replay as replayMoves } from "../../shared/game";
import type { MatchDetail } from "../../shared/protocol";
import { rulesLabel } from "../../shared/rules";
import { api, ApiError } from "../api";
import { Board } from "./Board";
import { REASON } from "./GameParts";
import { nameOf } from "./History";

const SPEEDS = [1, 1.5, 2, 3] as const;

export function Replay({ matchId, onBack }: { matchId: string; onBack: () => void }) {
  const [match, setMatch] = useState<MatchDetail | null>(null);
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);

  useEffect(() => {
    let live = true;
    api.match(matchId).then(
      (m) => {
        if (!live) return;
        setMatch(m);
        setStep(0);
        setPlaying(true);
      },
      (e) => live && setError(e instanceof ApiError ? e.message : "読み込めませんでした"),
    );
    return () => {
      live = false;
    };
  }, [matchId]);

  const total = match?.moves.length ?? 0;
  useEffect(() => {
    if (!playing || !match) return;
    if (step >= total) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setStep((s) => Math.min(total, s + 1)), 1000 / speed);
    return () => clearTimeout(t);
  }, [playing, step, speed, total, match]);

  const shown = useMemo(() => match?.moves.slice(0, step) ?? [], [match, step]);
  const line = useMemo(
    () => (match && step === total ? replayMoves(match.moves, match.rules).line : null),
    [match, step, total],
  );

  if (error)
    return (
      <div className="room-wait">
        <p className="error">{error}</p>
        <button className="btn" onClick={onBack}>
          戻る
        </button>
      </div>
    );
  if (!match) return <p className="hint">読み込んでいます</p>;

  const winner = match.result === "draw" ? null : match.result === "black" ? match.black : match.white;
  const go = (n: number) => {
    setPlaying(false);
    setStep(Math.max(0, Math.min(total, n)));
  };

  return (
    <div className="game replay">
      <div className="game-board">
        <Board moves={shown} line={line} turn={colorOf(step)} />
      </div>
      <aside className="game-side">
        <div className="replay-head">
          <p className="replay-names">
            <span className="stone stone-black stone-sm" aria-hidden /> {nameOf(match.black)}
            <span className="vs">対</span>
            <span className="stone stone-white stone-sm" aria-hidden /> {nameOf(match.white)}
          </p>
          <p className="hint">
            {new Date(match.createdAt).toLocaleString("ja-JP")}・{rulesLabel(match.rules)}
          </p>
          <p className="replay-result">
            {winner ? `${nameOf(winner)} の勝ち` : "引き分け"}({REASON[match.reason]})
          </p>
        </div>
        <p className="move-count">
          {step} / {total} 手
        </p>
        <input
          className="replay-seek"
          type="range"
          min={0}
          max={total}
          value={step}
          onChange={(e) => go(Number(e.target.value))}
          aria-label="手数"
        />
        <div className="replay-controls">
          <button className="btn" onClick={() => go(0)} aria-label="最初へ" title="最初へ">
            ⏮
          </button>
          <button className="btn" onClick={() => go(step - 1)} disabled={step === 0} aria-label="1手戻る" title="1手戻る">
            ◀
          </button>
          <button
            className="btn btn-primary replay-play"
            onClick={() => {
              if (step >= total) setStep(0);
              setPlaying((p) => !p);
            }}
          >
            {playing ? "一時停止" : "再生"}
          </button>
          <button className="btn" onClick={() => go(step + 1)} disabled={step >= total} aria-label="1手進む" title="1手進む">
            ▶
          </button>
          <button className="btn" onClick={() => go(total)} aria-label="最後へ" title="最後へ">
            ⏭
          </button>
        </div>
        <div className="seg" role="radiogroup" aria-label="再生の速さ">
          {SPEEDS.map((s) => (
            <button key={s} role="radio" aria-checked={speed === s} onClick={() => setSpeed(s)}>
              {s}倍
            </button>
          ))}
        </div>
        <div className="game-actions">
          <button className="btn" onClick={onBack}>
            一覧へ戻る
          </button>
        </div>
      </aside>
    </div>
  );
}
