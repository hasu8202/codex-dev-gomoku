import { useMemo, useState, type FormEvent } from "react";
import { PROVISIONAL_GAMES, type Player } from "../../shared/protocol";
import { winRate } from "../../shared/rating";
import { api, ApiError, recentIds, touchRecent } from "../api";

export const pct = (p: Player) => `${Math.round(winRate(p.wins, p.games) * 100)}%`;

export function StatRow({ p }: { p: Player }) {
  return (
    <dl className="stat-row">
      <div>
        <dt>レート</dt>
        <dd>
          {p.rating}
          {p.games < PROVISIONAL_GAMES && <Provisional />}
        </dd>
      </div>
      <div>
        <dt>対戦</dt>
        <dd>{p.games}</dd>
      </div>
      <div>
        <dt>勝ち</dt>
        <dd>{p.wins}</dd>
      </div>
      <div>
        <dt>負け</dt>
        <dd>{p.losses}</dd>
      </div>
      <div>
        <dt>勝率</dt>
        <dd>{p.games ? pct(p) : "—"}</dd>
      </div>
    </dl>
  );
}

/** 5戦未満のレートにつける「仮」の印 */
export const Provisional = () => (
  <span className="provisional" title={`${PROVISIONAL_GAMES}戦未満なので仮のレートです`}>
    仮
  </span>
);

type Props = {
  label: string;
  stone?: "black" | "white";
  value: Player | null;
  onChange: (p: Player | null) => void;
  players: Player[];
  onPlayers: (ps: Player[]) => void;
  /** もう一方で選ばれているアカウント(同じ人どうしの対局を防ぐ) */
  taken?: string;
  /** 対局の記録を開く */
  onHistory?: (p: Player) => void;
};

export function PlayerPicker({ label, stone, value, onChange, players, onPlayers, taken, onHistory }: Props) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const ordered = useMemo(() => {
    const recent = recentIds();
    const rank = (id: string) => {
      const i = recent.indexOf(id);
      return i < 0 ? Infinity : i;
    };
    return [...players].sort((a, b) => rank(a.id) - rank(b.id) || b.rating - a.rating);
  }, [players]);

  const pick = (p: Player) => {
    if (p.id === taken) {
      setError("もう一方と同じアカウントは選べません");
      return;
    }
    setError("");
    touchRecent(p.id);
    onChange(p);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    setBusy(true);
    setError("");
    try {
      const { player } = await api.createPlayer(n);
      if (!players.some((p) => p.id === player.id)) onPlayers([...players, player]);
      setName("");
      pick(player);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "登録できませんでした");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="picker" aria-label={label}>
      <h3 className="picker-title">
        {stone && <span className={`stone stone-${stone} stone-sm`} aria-hidden />}
        {label}
      </h3>

      {value ? (
        <div className="picked">
          <div className="picked-head">
            <strong>{value.name}</strong>
            <button className="btn btn-quiet" onClick={() => onChange(null)}>
              変える
            </button>
          </div>
          <StatRow p={value} />
          {onHistory && value.games > 0 && (
            <button className="btn btn-quiet picked-history" onClick={() => onHistory(value)}>
              対局の記録を見る
            </button>
          )}
        </div>
      ) : (
        <>
          <form className="name-form" onSubmit={submit}>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="名前を入力"
              maxLength={16}
              aria-label={`${label}の名前`}
            />
            <button className="btn btn-primary" disabled={busy || !name.trim()}>
              決定
            </button>
          </form>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {ordered.length > 0 && (
            <>
              <p className="saved-title">保存されたアカウント</p>
              <ul className="saved">
                {ordered.map((p) => (
                  <li key={p.id}>
                    <button className="saved-item" disabled={p.id === taken} onClick={() => pick(p)}>
                      <span className="saved-name">{p.name}</span>
                      <span className="saved-meta">
                        {p.rating}
                        <small>
                          {p.wins}勝{p.losses}敗{p.games ? ` ${pct(p)}` : ""}
                        </small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
