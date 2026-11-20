// 盤の横の折りたたみパネル: 推定勝率(さらに折りたためる)・対局の設定・観戦人数・ほかの対局
import { useMemo, useState } from "react";
import { colorOf } from "../../shared/game";
import { blackWinChance } from "../../shared/evaluate";
import type { RoomState } from "../../shared/protocol";
import { rulesLabel } from "../../shared/rules";
import { isYuta } from "../../shared/yuta";
import { useLobby } from "../sockets";
import { GameList, modeLabel, WinBar } from "./GameParts";

type Props = {
  state: RoomState;
  /** 観戦者は初期で開き、ほかの対局の一覧も出す */
  spectator: boolean;
  onWatch: (code: string) => void;
};

export function InfoPanel({ state, spectator, onWatch }: Props) {
  const [open, setOpen] = useState(spectator);
  const [chanceOpen, setChanceOpen] = useState(true);
  const lobby = useLobby(spectator && open);
  const others = lobby.games.filter((g) => g.code !== state.code);

  const black = state.black;
  const white = state.white;
  const chance = useMemo(
    () =>
      black && white && open && chanceOpen
        ? blackWinChance({ moves: state.moves, rules: state.rules, blackRating: black.rating, whiteRating: white.rating })
        : 0.5,
    [state.moves, state.rules, black, white, open, chanceOpen],
  );
  const turnSeat = colorOf(state.moves.length) === "black" ? black : white;
  const neon = state.status === "playing" && !!turnSeat && isYuta(turnSeat.name);

  return (
    <section className={`info-panel${open ? " is-open" : ""}`} aria-label="対局の情報">
      <button className="info-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="info-toggle-icon" aria-hidden>
          {open ? "‹" : "›"}
        </span>
        <span className="info-toggle-text">{open ? "情報を閉じる" : "情報"}</span>
      </button>
      {open && (
        <div className="info-body">
          {black && white && (
            <div className="info-section">
              <button className="info-sub" aria-expanded={chanceOpen} onClick={() => setChanceOpen((v) => !v)}>
                推定勝率 <span aria-hidden>{chanceOpen ? "▾" : "▸"}</span>
              </button>
              {chanceOpen && (
                <>
                  <WinBar black={chance} blackName={black.name} whiteName={white.name} neon={neon} />
                  <p className="info-note">レート差と盤面の形(四・三など)から出した目安です。</p>
                </>
              )}
            </div>
          )}
          <dl className="info-facts">
            <div>
              <dt>方法</dt>
              <dd>{modeLabel(state)}</dd>
            </div>
            <div>
              <dt>設定</dt>
              <dd>{rulesLabel(state.rules)}</dd>
            </div>
            <div>
              <dt>観戦</dt>
              <dd>{state.spectators}人</dd>
            </div>
          </dl>
          {spectator && (
            <div className="info-section">
              <h3 className="info-title">ほかの対局</h3>
              <GameList games={others} onWatch={onWatch} empty="ほかに行われている対局はありません" />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
