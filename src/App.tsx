import { useCallback, useEffect, useState } from "react";
import type { Player } from "../shared/protocol";
import { api, ApiError, readPref, readResume, writePref, writeResume } from "./api";
import { Abyss } from "./components/Abyss";
import { Admin } from "./components/Admin";
import { Game, type AbyssSignal } from "./components/Game";
import { GameList } from "./components/GameParts";
import { Gate } from "./components/Gate";
import { History } from "./components/History";
import { Ranking } from "./components/Ranking";
import { Replay } from "./components/Replay";
import { Setup } from "./components/Setup";
import { useLobby, type Join } from "./sockets";

export type View =
  | { name: "setup" }
  | { name: "ranking" }
  | { name: "watch" }
  | { name: "game"; code: string; join: Join }
  | { name: "history"; player: { id: string; name: string } }
  | { name: "replay"; matchId: string; player: { id: string; name: string } }
  | { name: "admin" };

const roomFromUrl = () => new URLSearchParams(location.search).get("room")?.toUpperCase() ?? "";
const NO_ABYSS: AbyssSignal = { active: false, pulse: 0, present: false };

export function App() {
  const [passed, setPassed] = useState<boolean | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [view, setViewRaw] = useState<View>(() => {
    // 再読み込みしたら、このタブで入っていた対局に戻る
    const r = readResume();
    const linked = roomFromUrl();
    if (r && linked && r.code !== linked) return { name: "setup" }; // 招待リンクで別の部屋へ来たときはそちらを優先
    if (r?.role === "control") return { name: "game", code: r.code, join: { role: "control", token: r.token } };
    if (r?.role === "play") return { name: "game", code: r.code, join: { role: "play", playerId: r.meId } };
    return { name: "setup" };
  });
  const [effects, setEffects] = useState(() => readPref("gomoku.abyss", true));
  /** 対局画面から伝わる「今ユウタの番か」・置かれた手の数(演出の反応用)・ユウタが対局者にいるか */
  const [abyss, setAbyss] = useState<AbyssSignal>(NO_ABYSS);

  const setView = useCallback((v: View) => {
    if (v.name === "game" && v.join.role !== "watch") {
      writeResume(
        v.join.role === "control"
          ? { code: v.code, role: "control", token: v.join.token }
          : { code: v.code, role: "play", meId: v.join.playerId },
      );
    } else writeResume(null);
    if (v.name !== "game" && location.search) history.replaceState(null, "", location.pathname);
    if (v.name === "game" && v.join.role === "play") history.replaceState(null, "", `?room=${v.code}`);
    setViewRaw(v);
  }, []);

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
    if (view.name !== "game") setAbyss(NO_ABYSS);
  }, [view.name]);

  const abyssOn = effects && abyss.active;
  useEffect(() => {
    document.documentElement.dataset.abyss = abyssOn ? "on" : "off";
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      const el = m as HTMLMetaElement;
      el.dataset.base ??= el.content;
      el.content = abyssOn ? "#020b1a" : el.dataset.base;
    });
  }, [abyssOn]);

  const toggleEffects = () => {
    setEffects((v) => {
      writePref("gomoku.abyss", !v);
      return !v;
    });
  };

  if (passed === null) return <div className="boot" aria-busy="true" />;
  if (!passed) return <Gate onPassed={() => setPassed(true)} />;

  /** 対局者として対局画面にいる間は、タブとロゴのリンクを消す(誤操作で抜けないように) */
  const locked = view.name === "game" && view.join.role !== "watch";
  const go = (v: View) => {
    setView(v);
    void refresh();
  };
  const openHistory = (p: { id: string; name: string }) => setView({ name: "history", player: p });
  const watch = (code: string) => setView({ name: "game", code, join: { role: "watch" } });

  return (
    <>
      <Abyss active={abyssOn} pulse={abyss.pulse} />
      <div className="shell">
        <header className="topbar">
          {locked ? (
            <span className="brand">
              <span className="brand-stone" aria-hidden />
              五目並べ
            </span>
          ) : (
            <>
              <button className="brand" onClick={() => go({ name: "setup" })} aria-label="最初の画面へ">
                <span className="brand-stone" aria-hidden />
                五目並べ
              </button>
              <nav className="tabs" aria-label="画面">
                <button aria-current={view.name === "setup" ? "page" : undefined} onClick={() => go({ name: "setup" })}>
                  対局
                </button>
                <button
                  aria-current={view.name === "watch" || view.name === "game" ? "page" : undefined}
                  onClick={() => go({ name: "watch" })}
                >
                  観戦
                </button>
                <button
                  aria-current={view.name === "ranking" || view.name === "history" || view.name === "replay" ? "page" : undefined}
                  onClick={() => go({ name: "ranking" })}
                >
                  ランキング
                </button>
              </nav>
            </>
          )}
          {view.name === "game" && abyss.present && (
            <label className="fx-toggle" title="ユウタの番に深海の演出を出す">
              <input type="checkbox" role="switch" checked={effects} onChange={toggleEffects} />
              <span className="fx-track" aria-hidden>
                <span className="fx-thumb" />
              </span>
              <span className="fx-label">深海演出</span>
            </label>
          )}
        </header>

        <main>
          {view.name === "setup" && (
            <Setup players={players} onPlayers={setPlayers} initialRoom={roomFromUrl()} onStart={setView} onHistory={openHistory} />
          )}
          {view.name === "ranking" && <Ranking players={players} onHistory={openHistory} />}
          {view.name === "watch" && <Watch onWatch={watch} />}
          {view.name === "game" && (
            <Game
              key={`${view.code}-${view.join.role}`}
              code={view.code}
              join={view.join}
              onAbyss={setAbyss}
              onExit={() => go(view.join.role === "watch" ? { name: "watch" } : { name: "setup" })}
              onWatch={watch}
            />
          )}
          {view.name === "history" && (
            <History
              player={view.player}
              onOpen={(matchId) => setView({ name: "replay", matchId, player: view.player })}
              onBack={() => go({ name: "ranking" })}
            />
          )}
          {view.name === "replay" && (
            <Replay matchId={view.matchId} onBack={() => setView({ name: "history", player: view.player })} />
          )}
          {view.name === "admin" && <Admin players={players} onPlayers={setPlayers} onBack={() => go({ name: "setup" })} />}
        </main>

        {!locked && view.name !== "admin" && (
          <footer className="footer">
            <button className="btn btn-quiet" onClick={() => setView({ name: "admin" })}>
              管理者はこちら
            </button>
          </footer>
        )}
      </div>
    </>
  );
}

function Watch({ onWatch }: { onWatch: (code: string) => void }) {
  const { games, status } = useLobby();
  return (
    <div className="watch">
      <div className="page-head">
        <h2>観戦</h2>
      </div>
      <p className="hint">行われている対局の一覧です。押すと観戦できます(見るだけで、打つことはできません)。</p>
      <GameList
        games={games}
        onWatch={onWatch}
        empty={status === "open" ? "いま行われている対局はありません" : "一覧を読み込んでいます"}
      />
    </div>
  );
}
