import { useCallback, useEffect, useState } from "react";
import type { Player } from "../shared/protocol";
import { api, ApiError, readPref, writePref } from "./api";
import { Abyss } from "./components/Abyss";
import { Gate } from "./components/Gate";
import { LocalGame } from "./components/LocalGame";
import { OnlineGame } from "./components/OnlineGame";
import { Ranking } from "./components/Ranking";
import { Setup } from "./components/Setup";

export type View =
  | { name: "setup" }
  | { name: "ranking" }
  | { name: "local"; black: Player; white: Player }
  | { name: "online"; me: Player; code: string };

const roomFromUrl = () => new URLSearchParams(location.search).get("room")?.toUpperCase() ?? "";

export function App() {
  const [passed, setPassed] = useState<boolean | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [view, setView] = useState<View>({ name: "setup" });
  const [effects, setEffects] = useState(() => readPref("gomoku.abyss", true));
  /** 対局画面から伝わる「今ユウタの番か」と、置かれた手の数(演出の反応用) */
  const [abyss, setAbyss] = useState({ active: false, pulse: 0 });

  useEffect(() => {
    api.session().then(
      (s) => setPassed(s.passed),
      () => setPassed(false),
    );
  }, []);

  const refresh = useCallback(async () => {
    try {
      setPlayers(await api.players());
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setPassed(false);
    }
  }, []);

  useEffect(() => {
    if (passed) void refresh();
  }, [passed, refresh]);

  useEffect(() => {
    if (view.name !== "local" && view.name !== "online") setAbyss({ active: false, pulse: 0 });
  }, [view.name]);

  const abyssOn = effects && abyss.active;
  useEffect(() => {
    document.documentElement.dataset.abyss = abyssOn ? "on" : "off";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", abyssOn ? "#020b1a" : "#d5d6c0");
  }, [abyssOn]);

  const toggleEffects = () => {
    setEffects((v) => {
      writePref("gomoku.abyss", !v);
      return !v;
    });
  };

  if (passed === null) return <div className="boot" aria-busy="true" />;
  if (!passed) return <Gate onPassed={() => setPassed(true)} />;

  const inGame = view.name === "local" || view.name === "online";
  const backToSetup = () => {
    if (view.name === "online") history.replaceState(null, "", location.pathname);
    setView({ name: "setup" });
    void refresh();
  };

  return (
    <>
      <Abyss active={abyssOn} pulse={abyss.pulse} />
      <div className="shell">
        <header className="topbar">
          <button className="brand" onClick={backToSetup} aria-label="最初の画面へ">
            <span className="brand-stone" aria-hidden />
            五目並べ
          </button>
          <nav className="tabs" aria-label="画面">
            <button aria-current={!inGame && view.name === "setup" ? "page" : undefined} onClick={backToSetup}>
              対局
            </button>
            <button
              aria-current={view.name === "ranking" ? "page" : undefined}
              onClick={() => {
                if (view.name === "online") history.replaceState(null, "", location.pathname);
                setView({ name: "ranking" });
                void refresh();
              }}
            >
              ランキング
            </button>
          </nav>
          <label className="fx-toggle" title="ユウタの番に深海の演出を出す">
            <input type="checkbox" role="switch" checked={effects} onChange={toggleEffects} />
            <span className="fx-track" aria-hidden>
              <span className="fx-thumb" />
            </span>
            <span className="fx-label">深海演出</span>
          </label>
        </header>

        <main>
          {view.name === "setup" && (
            <Setup
              players={players}
              onPlayers={setPlayers}
              initialRoom={roomFromUrl()}
              onStart={(v) => {
                if (v.name === "online") history.replaceState(null, "", `?room=${v.code}`);
                setView(v);
              }}
            />
          )}
          {view.name === "ranking" && <Ranking players={players} />}
          {view.name === "local" && (
            <LocalGame
              key={`${view.black.id}-${view.white.id}`}
              black={view.black}
              white={view.white}
              onAbyss={setAbyss}
              onSwap={(b, w) => setView({ name: "local", black: b, white: w })}
              onExit={backToSetup}
            />
          )}
          {view.name === "online" && (
            <OnlineGame me={view.me} code={view.code} onAbyss={setAbyss} onExit={backToSetup} />
          )}
        </main>
      </div>
    </>
  );
}
