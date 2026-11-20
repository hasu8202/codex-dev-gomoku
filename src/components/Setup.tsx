import { useState, type FormEvent } from "react";
import type { Player } from "../../shared/protocol";
import { api, ApiError } from "../api";
import type { View } from "../App";
import { PlayerPicker } from "./PlayerPicker";

type Props = {
  players: Player[];
  onPlayers: (ps: Player[]) => void;
  initialRoom: string;
  onStart: (v: View) => void;
};

export function Setup({ players, onPlayers, initialRoom, onStart }: Props) {
  const [mode, setMode] = useState<"local" | "online">(initialRoom ? "online" : "local");
  const [black, setBlack] = useState<Player | null>(null);
  const [white, setWhite] = useState<Player | null>(null);
  const [me, setMe] = useState<Player | null>(null);
  const [code, setCode] = useState(initialRoom);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const createRoom = async () => {
    if (!me) return;
    setBusy(true);
    setError("");
    try {
      onStart({ name: "online", me, code: await api.createRoom() });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "部屋を作れませんでした");
    } finally {
      setBusy(false);
    }
  };

  const joinRoom = async (e: FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (!me || !c) return;
    setBusy(true);
    setError("");
    try {
      await api.checkRoom(c);
      onStart({ name: "online", me, code: c });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "部屋に入れませんでした");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="setup">
      <div className="mode-switch" role="tablist" aria-label="対局の方法">
        <button role="tab" aria-selected={mode === "local"} onClick={() => setMode("local")}>
          同じ端末で
          <small>1台を交代で使う</small>
        </button>
        <button role="tab" aria-selected={mode === "online"} onClick={() => setMode("online")}>
          オンラインで
          <small>それぞれの端末から</small>
        </button>
      </div>

      {mode === "local" ? (
        <>
          <div className="pickers">
            <PlayerPicker
              label="黒(先手)"
              stone="black"
              value={black}
              onChange={setBlack}
              players={players}
              onPlayers={onPlayers}
              taken={white?.id}
            />
            <PlayerPicker
              label="白(後手)"
              stone="white"
              value={white}
              onChange={setWhite}
              players={players}
              onPlayers={onPlayers}
              taken={black?.id}
            />
          </div>
          <div className="start-bar">
            <button
              className="btn btn-primary btn-lg"
              disabled={!black || !white}
              onClick={() => black && white && onStart({ name: "local", black, white })}
            >
              対局を始める
            </button>
            {(!black || !white) && <p className="hint">黒と白の両方を選ぶと始められます</p>}
          </div>
        </>
      ) : (
        <>
          <div className="pickers pickers-one">
            <PlayerPicker label="あなた" value={me} onChange={setMe} players={players} onPlayers={onPlayers} />
          </div>
          <div className="online-actions">
            <div className="online-card">
              <h3>部屋を作る</h3>
              <p>部屋コードが出るので、相手に伝えてください。作った人が先手(黒)です。</p>
              <button className="btn btn-primary" disabled={!me || busy} onClick={createRoom}>
                部屋を作る
              </button>
            </div>
            <form className="online-card" onSubmit={joinRoom}>
              <h3>部屋に入る</h3>
              <p>相手から聞いた4文字の部屋コードを入れてください。</p>
              <div className="name-form">
                <input
                  className="code-input"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))}
                  placeholder="ABCD"
                  aria-label="部屋コード"
                  autoCapitalize="characters"
                />
                <button className="btn btn-primary" disabled={!me || code.length !== 4 || busy}>
                  入る
                </button>
              </div>
            </form>
          </div>
          {!me && <p className="hint">先に「あなた」のアカウントを選んでください</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
}
