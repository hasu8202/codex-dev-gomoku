// ある人の対局の一覧 → 押すと棋譜の再生へ
import { useEffect, useState } from "react";
import type { MatchRow } from "../../shared/protocol";
import { rulesLabel } from "../../shared/rules";
import { api, ApiError } from "../api";
import { REASON } from "./GameParts";

const date = (t: number) =>
  new Date(t).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

export const nameOf = (s: MatchRow["black"]) => (s.deleted ? `${s.name}(削除済み)` : s.name);

type Props = { player: { id: string; name: string }; onOpen: (matchId: string) => void; onBack: () => void };

export function History({ player, onOpen, onBack }: Props) {
  const [rows, setRows] = useState<MatchRow[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.matches(player.id).then(setRows, (e) => setError(e instanceof ApiError ? e.message : "読み込めませんでした"));
  }, [player.id]);

  return (
    <div className="history">
      <div className="page-head">
        <h2>{player.name} の対局</h2>
        <button className="btn" onClick={onBack}>
          戻る
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!rows && !error && <p className="hint">読み込んでいます</p>}
      {rows && rows.length === 0 && <p className="hint">まだ対局の記録がありません。</p>}
      {rows && rows.length > 0 && (
        <ul className="match-list">
          {rows.map((m) => {
            const color = m.black.id === player.id ? "black" : "white";
            const opp = color === "black" ? m.white : m.black;
            const res = m.result === "draw" ? "draw" : m.result === color ? "win" : "loss";
            const delta = color === "black" ? m.blackDelta : m.whiteDelta;
            return (
              <li key={m.id}>
                <button className="match-item" onClick={() => onOpen(m.id)}>
                  <span className={`match-result match-${res}`}>{res === "win" ? "勝ち" : res === "loss" ? "負け" : "引分"}</span>
                  <span className="match-main">
                    <strong>
                      <span className={`stone stone-${color} stone-xs`} aria-hidden /> 対 {nameOf(opp)}
                    </strong>
                    <small>
                      {date(m.createdAt)}・{REASON[m.reason]}・{m.moves}手・{m.mode === "local" ? "同じ端末" : "オンライン"}・
                      {rulesLabel(m.rules)}
                    </small>
                  </span>
                  <span className={`match-delta ${delta >= 0 ? "up" : "down"}`}>
                    {delta >= 0 ? "+" : "−"}
                    {Math.abs(delta)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
