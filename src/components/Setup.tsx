import { useState, type FormEvent } from "react";
import type { Player, Visibility } from "../../shared/protocol";
import { rulesLabel, type Rules } from "../../shared/rules";
import { isYuta } from "../../shared/yuta";
import { api, ApiError } from "../api";
import type { View } from "../App";
import { useLobby } from "../sockets";
import { PlayerPicker } from "./PlayerPicker";
import { loadRules, RulesForm } from "./RulesForm";

type Props = {
  players: Player[];
  onPlayers: (ps: Player[]) => void;
  initialRoom: string;
  onStart: (v: View) => void;
  onHistory: (p: Player) => void;
};

export function Setup({ players, onPlayers, initialRoom, onStart, onHistory }: Props) {
  const [mode, setMode] = useState<"local" | "online">(initialRoom ? "online" : "local");
  const [visibility, setVisibility] = useState<Visibility>(initialRoom ? "private" : "public");
  const [black, setBlack] = useState<Player | null>(null);
  const [white, setWhite] = useState<Player | null>(null);
  const [me, setMe] = useState<Player | null>(null);
  const [code, setCode] = useState(initialRoom);
  const [rules, setRules] = useState<Rules>(loadRules);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lobby = useLobby(mode === "online" && visibility === "public");

  const run = async (f: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError("");
    try {
      await f();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  const startLocal = () =>
    black &&
    white &&
    run(async () => {
      const { code, token } = await api.createRoom({ mode: "local", visibility: "private", rules, blackId: black.id, whiteId: white.id });
      onStart({ name: "game", code, join: { role: "control", token: token! } });
    }, "対局を始められませんでした");

  const createOnline = (v: Visibility) =>
    me &&
    run(async () => {
      const { code } = await api.createRoom({ mode: "online", visibility: v, rules });
      onStart({ name: "game", code, join: { role: "play", playerId: me.id } });
    }, "部屋を作れませんでした");

  const joinRoom = (e: FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (!me || c.length !== 4) return;
    void run(async () => {
      const info = await api.roomInfo(c);
      if (info.mode !== "online") throw new ApiError(400, "その部屋には入れません");
      onStart({ name: "game", code: c, join: { role: "play", playerId: me.id } });
    }, "部屋に入れませんでした");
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
              onHistory={onHistory}
            />
            <PlayerPicker
              label="白(後手)"
              stone="white"
              value={white}
              onChange={setWhite}
              players={players}
              onPlayers={onPlayers}
              taken={black?.id}
              onHistory={onHistory}
            />
          </div>
          <RulesForm value={rules} onChange={setRules} />
          <div className="start-bar">
            <button className="btn btn-primary btn-lg" disabled={!black || !white || busy} onClick={() => void startLocal()}>
              対局を始める
            </button>
            {(!black || !white) && <p className="hint">黒と白の両方を選ぶと始められます</p>}
          </div>
        </>
      ) : (
        <>
          <div className="pickers pickers-one">
            <PlayerPicker label="あなた" value={me} onChange={setMe} players={players} onPlayers={onPlayers} onHistory={onHistory} />
          </div>
          {me && (
            <>
              <div className="seg seg-lg" role="radiogroup" aria-label="対戦の相手">
                <button role="radio" aria-checked={visibility === "public"} onClick={() => setVisibility("public")}>
                  公開
                  <small>待っている人と対戦</small>
                </button>
                <button role="radio" aria-checked={visibility === "private"} onClick={() => setVisibility("private")}>
                  限定
                  <small>部屋コードを知っている人と</small>
                </button>
              </div>

              {visibility === "public" ? (
                <div className="online-actions">
                  <section className="online-card">
                    <h3>待っている人</h3>
                    <p>選んで「対戦」を押すと始まります。先に押した人が対戦できます。</p>
                    {lobby.waiting.length === 0 ? (
                      <p className="hint">{lobby.status === "open" ? "いま待っている人はいません" : "一覧を読み込んでいます"}</p>
                    ) : (
                      <ul className="waiting-list">
                        {lobby.waiting.map((w) => {
                          const host = w.black;
                          const own = host?.id === me.id;
                          return (
                            <li key={w.code} className={`waiting-item${host && isYuta(host.name) ? " is-yuta" : ""}`}>
                              <div>
                                <strong>{host?.name}</strong>
                                <small>
                                  {host?.rating}・{rulesLabel(w.rules)}
                                </small>
                              </div>
                              <button
                                className="btn btn-primary"
                                disabled={own || busy}
                                onClick={() => onStart({ name: "game", code: w.code, join: { role: "play", playerId: me.id } })}
                              >
                                {own ? "あなた" : "対戦"}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                  <section className="online-card">
                    <h3>自分が待つ</h3>
                    <p>待機中の一覧に載ります。待つ人が先手(黒)です。</p>
                    <RulesForm value={rules} onChange={setRules} />
                    <button className="btn btn-primary" disabled={busy} onClick={() => void createOnline("public")}>
                      この設定で待つ
                    </button>
                  </section>
                </div>
              ) : (
                <div className="online-actions">
                  <section className="online-card">
                    <h3>部屋を作る</h3>
                    <p>部屋コードが出るので、相手に伝えてください。作った人が先手(黒)です。</p>
                    <RulesForm value={rules} onChange={setRules} />
                    <button className="btn btn-primary" disabled={busy} onClick={() => void createOnline("private")}>
                      部屋を作る
                    </button>
                  </section>
                  <form className="online-card" onSubmit={joinRoom}>
                    <h3>部屋に入る</h3>
                    <p>相手から聞いた4文字の部屋コードを入れてください。設定は部屋を作った人が決めます。</p>
                    <div className="name-form">
                      <input
                        className="code-input"
                        value={code}
                        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))}
                        placeholder="ABCD"
                        aria-label="部屋コード"
                        autoCapitalize="characters"
                      />
                      <button className="btn btn-primary" disabled={code.length !== 4 || busy}>
                        入る
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </>
          )}
          {!me && <p className="hint">先に「あなた」のアカウントを選んでください</p>}
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
