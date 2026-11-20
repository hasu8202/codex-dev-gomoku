// 管理者画面: パスワードを通った人だけが、名前の変更・削除・統合をできる
import { useEffect, useState, type FormEvent } from "react";
import type { Player } from "../../shared/protocol";
import { api, ApiError } from "../api";

type Props = { players: Player[]; onPlayers: (ps: Player[]) => void; onBack: () => void };

export function Admin({ players, onPlayers, onBack }: Props) {
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [keepId, setKeepId] = useState("");
  const [removeId, setRemoveId] = useState("");

  useEffect(() => {
    api.admin.session().then(setAdmin, () => setAdmin(false));
  }, []);

  const run = async (f: () => Promise<Player[] | void>, message: string) => {
    setBusy(true);
    setError("");
    setDone("");
    try {
      const ps = await f();
      if (ps) onPlayers(ps);
      setDone(message);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) setAdmin(false);
      setError(e instanceof ApiError ? e.message : "うまくいきませんでした");
    } finally {
      setBusy(false);
    }
  };

  const login = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api.admin.login(password);
      setPassword("");
      setAdmin(true);
    }, "");
  };

  if (admin === null) return <p className="hint">確かめています</p>;

  if (!admin) {
    return (
      <div className="admin">
        <div className="page-head">
          <h2>管理者</h2>
          <button className="btn" onClick={onBack}>
            戻る
          </button>
        </div>
        <form className="admin-login online-card" onSubmit={login}>
          <p>アカウントの整理は管理者だけができます。パスワードを入れてください。</p>
          <label className="field">
            <span>管理者のパスワード</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              maxLength={200}
              autoFocus
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn-primary" disabled={busy || !password}>
            入る
          </button>
        </form>
      </div>
    );
  }

  const byId = (id: string) => players.find((p) => p.id === id);
  const keep = byId(keepId);
  const remove = byId(removeId);

  return (
    <div className="admin">
      <div className="page-head">
        <h2>管理者画面</h2>
        <div className="game-actions">
          <button
            className="btn"
            onClick={() =>
              void run(async () => {
                await api.admin.logout();
                setAdmin(false);
              }, "")
            }
          >
            管理を終える
          </button>
          <button className="btn" onClick={onBack}>
            戻る
          </button>
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {done && (
        <p className="done" role="status">
          {done}
        </p>
      )}

      <section className="online-card">
        <h3>アカウント</h3>
        <ul className="admin-list">
          {players.map((p) => (
            <li key={p.id}>
              {editing?.id === p.id ? (
                <form
                  className="name-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const name = editing.name.trim();
                    if (!name) return;
                    void run(async () => {
                      const ps = await api.admin.rename(p.id, name);
                      setEditing(null);
                      return ps;
                    }, `名前を「${name}」に変えました`);
                  }}
                >
                  <input
                    value={editing.name}
                    onChange={(e) => setEditing({ id: p.id, name: e.target.value })}
                    maxLength={16}
                    aria-label="新しい名前"
                    autoFocus
                  />
                  <button className="btn btn-primary" disabled={busy || !editing.name.trim()}>
                    保存
                  </button>
                  <button type="button" className="btn" onClick={() => setEditing(null)}>
                    やめる
                  </button>
                </form>
              ) : (
                <>
                  <span className="admin-name">
                    <strong>{p.name}</strong>
                    <small>
                      {p.rating}・{p.games}戦 {p.wins}勝 {p.losses}敗
                    </small>
                  </span>
                  <span className="admin-actions">
                    <button className="btn btn-chip" onClick={() => setEditing({ id: p.id, name: p.name })}>
                      名前を変える
                    </button>
                    <button
                      className="btn btn-chip btn-danger"
                      disabled={busy}
                      onClick={() =>
                        confirm(`「${p.name}」を削除します。ランキングや選択肢から消えます(対局記録の相手としての名前は残ります)。よろしいですか?`) &&
                        void run(() => api.admin.remove(p.id), `「${p.name}」を削除しました`)
                      }
                    >
                      削除
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="online-card">
        <h3>2つのアカウントを1つにまとめる</h3>
        <p>打ち間違いなどでできたアカウントを統合します。消える側の対局記録を残す側に付け替え、戦績とレートを合算します。</p>
        <div className="merge-form">
          <label className="field">
            <span>消える側</span>
            <select value={removeId} onChange={(e) => setRemoveId(e.target.value)}>
              <option value="">選んでください</option>
              {players.map((p) => (
                <option key={p.id} value={p.id} disabled={p.id === keepId}>
                  {p.name}({p.games}戦)
                </option>
              ))}
            </select>
          </label>
          <span className="merge-arrow" aria-hidden>
            →
          </span>
          <label className="field">
            <span>残す側</span>
            <select value={keepId} onChange={(e) => setKeepId(e.target.value)}>
              <option value="">選んでください</option>
              {players.map((p) => (
                <option key={p.id} value={p.id} disabled={p.id === removeId}>
                  {p.name}({p.games}戦)
                </option>
              ))}
            </select>
          </label>
        </div>
        <button
          className="btn btn-primary"
          disabled={busy || !keep || !remove}
          onClick={() =>
            keep &&
            remove &&
            confirm(
              `「${remove.name}」を「${keep.name}」にまとめます。「${remove.name}」は消え、元に戻せません。2人どうしの対局があれば、その記録は取り除きます。よろしいですか?`,
            ) &&
            void run(async () => {
              const ps = await api.admin.merge(keep.id, remove.id);
              setKeepId("");
              setRemoveId("");
              return ps;
            }, `「${remove.name}」を「${keep.name}」にまとめました`)
          }
        >
          まとめる
        </button>
      </section>
    </div>
  );
}
