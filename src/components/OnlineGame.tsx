import { useEffect, useRef, useState } from "react";
import { colorOf, emptyBoard, findLine, MIN_RESIGN_MOVES, SIZE, stoneOf, type Color } from "../../shared/game";
import type { ClientMsg, Player, RoomState, ServerMsg } from "../../shared/protocol";
import { isYuta } from "../../shared/yuta";
import { Board } from "./Board";
import { Outcome, Plate } from "./GameParts";

type Props = {
  me: Player;
  code: string;
  onAbyss: (a: { active: boolean; pulse: number }) => void;
  onExit: () => void;
};

export function OnlineGame({ me, code, onAbyss, onExit }: Props) {
  const [state, setState] = useState<RoomState | null>(null);
  const [you, setYou] = useState<Color | "spectator">("spectator");
  const [conn, setConn] = useState<"connecting" | "open" | "closed">("connecting");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let stopped = false;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout>;
    const connect = () => {
      setConn("connecting");
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${location.host}/api/rooms/${code}/ws?player=${encodeURIComponent(me.id)}`);
      wsRef.current = ws;
      ws.onopen = () => {
        retry = 0;
        setConn("open");
      };
      ws.onmessage = (ev) => {
        if (ev.data === "pong") return;
        const msg = JSON.parse(ev.data as string) as ServerMsg;
        if (msg.t === "state") {
          setState(msg.state);
          setYou(msg.you);
        } else {
          setNotice(msg.message);
          setTimeout(() => setNotice(""), 2500);
        }
      };
      ws.onclose = () => {
        if (stopped) return;
        setConn("closed");
        retry = Math.min(retry + 1, 6);
        timer = setTimeout(connect, 500 * 2 ** retry);
      };
    };
    connect();
    const ping = setInterval(() => wsRef.current?.readyState === WebSocket.OPEN && wsRef.current.send("ping"), 25000);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(ping);
      wsRef.current?.close();
    };
  }, [code, me.id]);

  const send = (m: ClientMsg) => wsRef.current?.readyState === WebSocket.OPEN && wsRef.current.send(JSON.stringify(m));

  const moves = state?.moves ?? [];
  const turn = colorOf(moves.length);
  const playing = state?.status === "playing";
  const turnSeat = state ? (turn === "black" ? state.black : state.white) : null;
  const line = (() => {
    if (!state || state.status !== "done" || !moves.length) return null;
    if (state.outcome) return state.outcome.line;
    const b = emptyBoard();
    moves.forEach(([x, y], i) => (b[y * SIZE + x] = stoneOf(colorOf(i))));
    const [lx, ly] = moves[moves.length - 1];
    return findLine(b, lx, ly);
  })();

  useEffect(() => {
    onAbyss({ active: !!playing && !!turnSeat && isYuta(turnSeat.name), pulse: moves.length });
  }, [playing, turnSeat, moves.length, onAbyss]);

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

  if (!state) {
    return (
      <div className="room-wait">
        <p>{conn === "closed" ? "部屋につながりません。もう一度試しています" : "部屋につないでいます"}</p>
        <button className="btn" onClick={onExit}>
          戻る
        </button>
      </div>
    );
  }

  const myTurn = playing && you === turn;
  const waitingRematch = state.status === "done" && you !== "spectator" && state.rematch.includes(you);
  const otherWantsRematch = state.status === "done" && you !== "spectator" && state.rematch.length === 1 && !waitingRematch;

  return (
    <div className="game">
      <div className="game-board">
        <Board moves={moves} line={line} turn={turn} onPlay={myTurn ? (x, y) => send({ t: "move", x, y }) : undefined} />
      </div>
      <aside className="game-side">
        <div className="room-code">
          <span>部屋コード</span>
          <strong>{code}</strong>
          <button className="btn btn-quiet" onClick={copy}>
            {copied ? "コピーしました" : "招待リンクをコピー"}
          </button>
        </div>
        <Plate
          color="black"
          seat={state.black}
          active={!!playing && turn === "black"}
          offline={!!state.black && !state.online.includes("black")}
          you={you === "black"}
        />
        <Plate
          color="white"
          seat={state.white}
          active={!!playing && turn === "white"}
          offline={!!state.white && !state.online.includes("white")}
          you={you === "white"}
        />

        {state.status === "waiting" && <p className="hint">相手を待っています。部屋コードを伝えてください。</p>}
        {playing && <p className="move-count">{moves.length}手目{myTurn ? "・あなたの番です" : you === "spectator" ? "・観戦中" : "・相手の番です"}</p>}
        {conn !== "open" && <p className="hint">接続し直しています</p>}
        {notice && (
          <p className="error" role="alert">
            {notice}
          </p>
        )}

        {state.status === "done" && state.outcome && state.black && state.white && (
          <Outcome outcome={state.outcome} black={state.black} white={state.white} />
        )}
        {state.status === "done" && !state.outcome && <p className="hint">結果を記録しています</p>}

        <div className="game-actions">
          {playing && you !== "spectator" && (
            <button
              className="btn"
              disabled={moves.length < MIN_RESIGN_MOVES}
              title={`投了は${MIN_RESIGN_MOVES}手目以降からできます`}
              onClick={() => confirm("投了します。よろしいですか?") && send({ t: "resign" })}
            >
              投了
            </button>
          )}
          {state.status === "done" && you !== "spectator" && (
            <button className="btn btn-primary" disabled={waitingRematch} onClick={() => send({ t: "rematch" })}>
              {waitingRematch ? "相手の返事を待っています" : otherWantsRematch ? "再戦を受ける" : "先手を入れ替えてもう一局"}
            </button>
          )}
          <button className="btn" onClick={onExit}>
            部屋を出る
          </button>
        </div>
      </aside>
    </div>
  );
}
