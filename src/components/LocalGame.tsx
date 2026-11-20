import { useEffect, useMemo, useState } from "react";
import { colorOf, MIN_RESIGN_MOVES, replay, type Move } from "../../shared/game";
import type { MatchOutcome, Player } from "../../shared/protocol";
import { isYuta } from "../../shared/yuta";
import { api, ApiError } from "../api";
import { Board } from "./Board";
import { Outcome, Plate } from "./GameParts";

type Props = {
  black: Player;
  white: Player;
  onAbyss: (a: { active: boolean; pulse: number }) => void;
  onSwap: (black: Player, white: Player) => void;
  onExit: () => void;
};

export function LocalGame({ black, white, onAbyss, onSwap, onExit }: Props) {
  const [moves, setMoves] = useState<Move[]>([]);
  const [undone, setUndone] = useState(false);
  const [ended, setEnded] = useState<"black" | "white" | "auto" | null>(null);
  const [outcome, setOutcome] = useState<MatchOutcome | null>(null);
  const [error, setError] = useState("");
  const [seats, setSeats] = useState({ black, white });

  const r = useMemo(() => replay(moves), [moves]);
  const turn = colorOf(moves.length);
  const finished = !!r.winner || r.full || !!ended;
  const current = turn === "black" ? seats.black : seats.white;

  useEffect(() => {
    onAbyss({ active: !finished && isYuta(current.name), pulse: moves.length });
  }, [finished, current.name, moves.length, onAbyss]);

  // 勝負がついたら記録する
  const save = async (resigned?: "black" | "white") => {
    setError("");
    try {
      const o = await api.recordMatch({ blackId: black.id, whiteId: white.id, moves, resigned });
      setOutcome(o);
      setSeats({
        black: { ...black, rating: o.black.after },
        white: { ...white, rating: o.white.after },
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "結果を記録できませんでした");
    }
  };

  useEffect(() => {
    if ((r.winner || r.full) && !ended) {
      setEnded("auto");
      void save();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.winner, r.full]);

  const play = (x: number, y: number) => {
    setMoves((m) => [...m, [x, y]]);
    setUndone(false);
  };

  const resign = () => {
    if (!confirm(`${current.name} が投了します。よろしいですか?`)) return;
    setEnded(turn);
    void save(turn);
  };

  return (
    <div className="game">
      <div className="game-board">
        <Board moves={moves} line={r.line} turn={turn} onPlay={finished ? undefined : play} />
      </div>
      <aside className="game-side">
        <Plate color="black" seat={seats.black} active={!finished && turn === "black"} />
        <Plate color="white" seat={seats.white} active={!finished && turn === "white"} />
        <p className="move-count">{moves.length}手目</p>

        {outcome && <Outcome outcome={outcome} black={seats.black} white={seats.white} />}
        {finished && !outcome && !error && <p className="hint">結果を記録しています</p>}
        {error && (
          <p className="error" role="alert">
            {error}{" "}
            <button className="btn btn-quiet" onClick={() => void save(ended === "black" || ended === "white" ? ended : undefined)}>
              もう一度記録する
            </button>
          </p>
        )}

        <div className="game-actions">
          {!finished ? (
            <>
              <button
                className="btn"
                disabled={moves.length === 0 || undone}
                onClick={() => {
                  setMoves((m) => m.slice(0, -1));
                  setUndone(true);
                }}
                title="直前の1手を取り消す(続けては使えません)"
              >
                待った
              </button>
              <button
                className="btn"
                disabled={moves.length < MIN_RESIGN_MOVES}
                onClick={resign}
                title={`投了は${MIN_RESIGN_MOVES}手目以降からできます`}
              >
                投了
              </button>
            </>
          ) : (
            <>
              <button className="btn btn-primary" disabled={!outcome} onClick={() => onSwap(seats.white, seats.black)}>
                先手を入れ替えてもう一局
              </button>
              <button className="btn" onClick={onExit}>
                対局者を選び直す
              </button>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
