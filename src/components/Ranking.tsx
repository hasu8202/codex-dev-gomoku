import type { Player } from "../../shared/protocol";
import { isYuta } from "../../shared/yuta";
import { pct } from "./PlayerPicker";

export function Ranking({ players }: { players: Player[] }) {
  const ranked = players
    .filter((p) => p.games > 0)
    .sort((a, b) => b.rating - a.rating || b.wins - a.wins || a.name.localeCompare(b.name, "ja"));
  const unplayed = players.filter((p) => p.games === 0);
  const [first, second, third] = ranked;
  const rest = ranked.slice(3);

  if (ranked.length === 0) {
    return (
      <div className="ranking-empty">
        <p>まだ誰も対局していません。最初の一局で順位がつきます。</p>
      </div>
    );
  }

  return (
    <div className="ranking">
      <ol className="podium" aria-label="上位3人">
        {first && <PodiumStone p={first} rank={1} />}
        {second && <PodiumStone p={second} rank={2} />}
        {third && <PodiumStone p={third} rank={3} />}
      </ol>

      {rest.length > 0 && (
        <div className="table-wrap">
          <table className="rank-table">
            <thead>
              <tr>
                <th scope="col">順位</th>
                <th scope="col">名前</th>
                <th scope="col">レート</th>
                <th scope="col">対戦</th>
                <th scope="col">勝ち</th>
                <th scope="col">負け</th>
                <th scope="col">引分</th>
                <th scope="col">勝率</th>
              </tr>
            </thead>
            <tbody>
              {rest.map((p, i) => (
                <tr key={p.id}>
                  <td>{i + 4}</td>
                  <th scope="row">{p.name}</th>
                  <td className="num">{p.rating}</td>
                  <td className="num">{p.games}</td>
                  <td className="num">{p.wins}</td>
                  <td className="num">{p.losses}</td>
                  <td className="num">{p.draws}</td>
                  <td className="num">{pct(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {unplayed.length > 0 && (
        <p className="unplayed">
          まだ対局していないアカウント: {unplayed.map((p) => p.name).join("、")}
        </p>
      )}
      <p className="rating-note">レートは最初 1500 から始まり、強い相手に勝つほど大きく上がります。</p>
    </div>
  );
}

function PodiumStone({ p, rank }: { p: Player; rank: 1 | 2 | 3 }) {
  return (
    <li className={`podium-item podium-${rank}${isYuta(p.name) ? " is-yuta" : ""}`}>
      <div className="podium-stone">
        <span className="podium-rank">{rank}位</span>
        <span className="podium-name">{p.name}</span>
        <span className="podium-rate">{p.rating}</span>
      </div>
      <p className="podium-stats">
        {p.games}戦 {p.wins}勝 {p.losses}敗{p.draws ? ` ${p.draws}分` : ""} ・ 勝率 {pct(p)}
      </p>
    </li>
  );
}
