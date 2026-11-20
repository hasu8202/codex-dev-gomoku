// 対局画面(同じ端末・オンライン・観戦で共通)。手はすべて部屋のサーバーへ送り、返ってきた状態を映す
import { useEffect, useMemo, useState } from "react";
import { boardOf, colorOf, findLine, MIN_RESIGN_MOVES, type Color } from "../../shared/game";
import { forbiddenPoints } from "../../shared/renju";
import { rulesLabel, timeLeft } from "../../shared/rules";
import { isYuta } from "../../shared/yuta";
import { useRoom, type Join } from "../sockets";
import { Board } from "./Board";
import { Outcome, Plate } from "./GameParts";
import { InfoPanel } from "./InfoPanel";

export type AbyssSignal = { active: boolean; pulse: number; present: boolean };

type Props = {
  code: string;
  join: Join;
  onAbyss: (a: AbyssSignal) => void;
  onExit: () => void;
  onWatch: (code: string) => void;
};

export function Game({ code, join, onAbyss, onExit, onWatch }: Props) {
  const { state, you, offset, status, notice, fatal, send } = useRoom(code, join);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const moves = useMemo(() => state?.moves ?? [], [state?.moves]);
  const turn = colorOf(moves.length);
  const playing = state?.status === "playing";
  const turnSeat = state ? state[turn] : null;
  const yutaPresent = !!state && [state.black, state.white].some((s) => s && isYuta(s.name));

  useEffect(() => {
    onAbyss({ active: !!playing && !!turnSeat && isYuta(turnSeat.name), pulse: moves.length, present: yutaPresent });
  }, [playing, turnSeat, moves.length, yutaPresent, onAbyss]);

  // 持ち時間の表示を進める
  const ticking = (state?.deadline ?? state?.abortAt ?? null) !== null;
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [ticking]);

  const canMove = !!playing && state?.paused === null && (you === "both" || you === turn);
  const forbidden = useMemo(
    () => (state?.rules.renju && playing && turn === "black" ? forbiddenPoints(boardOf(moves)) : []),
    [state?.rules.renju, playing, turn, moves],
  );

  if (fatal) {
    return (
      <div className="room-wait">
        <p className="room-wait-title">{fatal}</p>
        <div className="game-actions">
          {join.role === "play" && fatal.includes("観戦") && (
            <button className="btn btn-primary" onClick={() => onWatch(code)}>
              観戦する
            </button>
          )}
          <button className="btn" onClick={onExit}>
            戻る
          </button>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="room-wait">
        <p>{status === "closed" ? "部屋につながりません。もう一度試しています" : "部屋につないでいます"}</p>
        <button className="btn" onClick={onExit}>
          戻る
        </button>
      </div>
    );
  }

  const spectator = you === "spectator";
  const local = state.mode === "local";
  const line = (() => {
    if (state.status !== "done" || !moves.length) return null;
    if (state.outcome) return state.outcome.line;
    const [lx, ly] = moves[moves.length - 1];
    return findLine(boardOf(moves), lx, ly, state.rules.renju);
  })();

  // サーバーの時刻は通信のたびにしか進まないので、表示は持ち時間を超えないようにそろえる
  const limit = state.rules.time;
  const seconds =
    !limit || !playing
      ? null
      : state.deadline !== null
        ? Math.min(limit, Math.ceil(timeLeft(state.deadline, offset, now) / 1000))
        : state.paused !== null
          ? Math.min(limit, Math.ceil(state.paused / 1000))
          : null;
  const clockFor = (c: Color) => (playing && turn === c ? seconds : null);

  const leave = () => {
    if (!spectator && state.status === "playing") {
      if (!confirm("対局の途中です。やめると記録せずに中止になります。やめますか?")) return;
      send({ t: "leave" });
    } else if (!spectator && state.status === "waiting") {
      send({ t: "leave" });
    }
    onExit();
  };

  const shareUrl = `${location.origin}/?room=${code}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt("このリンクを相手に送ってください", shareUrl);
    }
  };

  const mine = you === "black" || you === "white" ? you : null;
  const waitingRematch = state.status === "done" && mine !== null && state.rematch.includes(mine);
  const otherWantsRematch = state.status === "done" && mine !== null && state.rematch.length === 1 && !waitingRematch;
  const offlineSide = (["black", "white"] as Color[]).find((c) => state[c] && !state.online.includes(c));
  const abortIn = state.abortAt ? Math.max(0, Math.ceil(timeLeft(state.abortAt, offset, now) / 1000)) : null;

  let statusText = "";
  if (playing) {
    statusText = `${moves.length}手目・`;
    if (local) statusText += `${turnSeat?.name ?? ""}の番`;
    else if (spectator) statusText += `観戦中・${turnSeat?.name ?? ""}の番`;
    else statusText += canMove ? "あなたの番です" : "相手の番です";
  }

  const leaveLabel = spectator ? "観戦をやめる" : local ? (state.status === "playing" ? "対局をやめる" : "対局者を選び直す") : "部屋を出る";

  return (
    <div className="game">
      <InfoPanel key={`${code}-${spectator}`} state={state} spectator={spectator} onWatch={onWatch} />
      <div className="game-board">
        <Board
          moves={moves}
          line={line}
          turn={turn}
          forbidden={forbidden}
          onPlay={canMove ? (x, y) => send({ t: "move", x, y }) : undefined}
        />
      </div>
      <aside className="game-side">
        {!local && state.visibility === "private" && !spectator && (
          <div className="room-code">
            <span>部屋コード</span>
            <strong>{code}</strong>
            <button className="btn btn-quiet" onClick={copy}>
              {copied ? "コピーしました" : "招待リンクをコピー"}
            </button>
          </div>
        )}
        {spectator && <p className="spectating">観戦中・{rulesLabel(state.rules)}</p>}
        <Plate
          color="black"
          seat={state.black}
          active={!!playing && turn === "black"}
          offline={!local && !!state.black && !state.online.includes("black")}
          you={you === "black"}
          clock={clockFor("black")}
          paused={state.paused !== null}
        />
        <Plate
          color="white"
          seat={state.white}
          active={!!playing && turn === "white"}
          offline={!local && !!state.white && !state.online.includes("white")}
          you={you === "white"}
          clock={clockFor("white")}
          paused={state.paused !== null}
        />

        {state.status === "waiting" && !local && (
          <p className="hint">
            {state.visibility === "public"
              ? "公開の待機中一覧に載っています。相手が「対戦」を押すと始まります。"
              : "相手を待っています。部屋コードか招待リンクを伝えてください。"}
          </p>
        )}
        {playing && <p className="move-count">{statusText}</p>}
        {playing && state.rules.renju && turn === "black" && forbidden.length > 0 && (
          <p className="hint">×は黒の禁じ手です</p>
        )}
        {playing && state.abortAt !== null && offlineSide && (
          <p className="hint" role="status">
            {local ? "画面" : state[offlineSide]?.name}の接続が切れています。
            {state.paused !== null ? "時計を止めて待っています。" : "戻るのを待っています。"}
            {abortIn !== null ? `あと${Math.floor(abortIn / 60)}分${String(abortIn % 60).padStart(2, "0")}秒戻らなければ、記録せずに中止します` : ""}
          </p>
        )}
        {status !== "open" && <p className="hint">接続し直しています</p>}
        {notice && (
          <p className="error" role="alert">
            {notice}
          </p>
        )}

        {state.status === "aborted" && (
          <div className="outcome outcome-aborted" role="status">
            <p className="outcome-title">中止</p>
            <p className="outcome-reason">{state.abortReason}</p>
          </div>
        )}
        {state.status === "done" && state.outcome && state.black && state.white && (
          <Outcome outcome={state.outcome} black={state.black} white={state.white} />
        )}
        {state.status === "done" && !state.outcome && !state.recordError && <p className="hint">結果を記録しています</p>}
        {state.status === "done" && state.recordError && (
          <p className="error" role="alert">
            {state.recordError}
          </p>
        )}

        <div className="game-actions">
          {playing && local && !spectator && (
            <button
              className="btn"
              disabled={moves.length === 0 || state.undone}
              onClick={() => send({ t: "undo" })}
              title="直前の1手を取り消す(続けては使えません)"
            >
              待った
            </button>
          )}
          {playing && !spectator && (
            <button
              className="btn"
              disabled={moves.length < MIN_RESIGN_MOVES}
              title={`投了は${MIN_RESIGN_MOVES}手目以降からできます`}
              onClick={() => confirm(`${local ? `${turnSeat?.name ?? ""} が` : ""}投了します。よろしいですか?`) && send({ t: "resign" })}
            >
              投了
            </button>
          )}
          {state.status === "done" && !spectator && (
            <button
              className="btn btn-primary"
              disabled={waitingRematch || (!state.outcome && !state.recordError)}
              onClick={() => send({ t: "rematch" })}
            >
              {waitingRematch ? "相手の返事を待っています" : otherWantsRematch ? "再戦を受ける" : "先手を入れ替えてもう一局"}
            </button>
          )}
          <button className="btn" onClick={leave}>
            {leaveLabel}
          </button>
        </div>
      </aside>
    </div>
  );
}
