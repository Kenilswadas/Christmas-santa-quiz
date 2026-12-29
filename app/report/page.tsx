"use client";

import { useEffect, useState } from "react";
import { getGames, getResults, getSeen, syncStores, Game, QuestionResult } from "../data/progress";
import "../santa.css";
import "./report.css";

type Level = "easy" | "medium" | "hard";
type BankItem = { id: string; level: Level };
const LEVELS: Level[] = ["easy", "medium", "hard"];

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const when = (t: number) => new Date(t).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Reads this device's stored progress and shows it. Never writes, so nothing restarts or resets.
export default function Report() {
  const [bank, setBank] = useState<BankItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [seen, setSeenIds] = useState<string[]>([]);
  const [results, setResults] = useState<Record<string, QuestionResult>>({});
  const [games, setGames] = useState<Game[]>([]);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    syncStores();
    setSeenIds(getSeen()); setResults(getResults()); setGames(getGames());
    fetch("/api/py/bank", { cache: "no-store" }).then((r) => r.json()).then((d) => setBank(d.questions)).catch(() => setFailed(true));
  }, []);

  const total = bank?.length ?? 0;
  const levelOf = new Map(bank?.map((q) => [q.id, q.level]) ?? []);
  const seenSet = new Set(seen.filter((id) => levelOf.has(id)));
  const pending = total - seenSet.size;
  const answered = Object.entries(results).filter(([id]) => levelOf.has(id));
  const correct = answered.filter(([, r]) => r.ok).length;
  const perGame = games.length ? games[games.length - 1].total : 15;
  const gamesLeft = Math.floor(pending / perGame);
  const people = Array.from(new Set(games.map((g) => g.by))).filter(Boolean);
  const byLevel = LEVELS.map((lv) => {
    const ids = bank?.filter((q) => q.level === lv).map((q) => q.id) ?? [];
    const seenHere = ids.filter((id) => seenSet.has(id)).length;
    const done = ids.filter((id) => results[id]);
    const right = done.filter((id) => results[id].ok).length;
    return { lv, total: ids.length, seen: seenHere, pending: ids.length - seenHere, attempted: done.length, right };
  });
  const attempted = answered.sort((a, b) => b[1].at - a[1].at);
  const shown = showAll ? attempted : attempted.slice(0, 30);

  return (
    <main className="stage still report">
      <div className="report-wrap">
        <header className="glass">
          <p className="eyebrow">🎄 Santa’s quiz · this device</p>
          <h1>Progress report</h1>
          <p className="muted">Built from what this browser has stored. Opening this page changes nothing and never restarts the quiz.</p>
          <a className="primary back" href="/">← Back to the quiz</a>
        </header>

        {failed && <p role="alert" className="glass">Santa couldn’t reach the server for the question list. Totals are unavailable, but your history is shown below.</p>}

        <section className="tiles" aria-label="Overview">
          <div className="glass tile"><b>{answered.length}<small> / {total || "?"}</small></b><span>questions answered</span></div>
          <div className="glass tile"><b>{total ? pending : "?"}</b><span>still pending</span></div>
          <div className="glass tile"><b>{answered.length ? `${pct(correct, answered.length)}%` : "–"}</b><span>accuracy ({correct} ✓ · {answered.length - correct} ✗)</span></div>
          <div className="glass tile"><b>{games.length}</b><span>games finished</span></div>
        </section>

        <section className="glass">
          <h2>Overall progress</h2>
          <div className="bar" role="progressbar" aria-valuenow={pct(seenSet.size, total)} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${pct(seenSet.size, total)}%` }} />
          </div>
          <p className="muted">{pct(seenSet.size, total)}% of the bank seen on this device · {total ? `${gamesLeft} more game${gamesLeft === 1 ? "" : "s"} of ${perGame} before any question repeats` : ""}</p>
          {people.length > 0 && <p className="muted">Played here by: {people.join(", ")}</p>}
        </section>

        <section className="glass">
          <h2>By level</h2>
          <div className="scroll"><table>
            <thead><tr><th>Level</th><th>Total</th><th>Seen</th><th>Pending</th><th>Correct</th><th>Accuracy</th></tr></thead>
            <tbody>
              {byLevel.map((r) => (
                <tr key={r.lv}>
                  <td><span className={`level ${r.lv}`}>{r.lv}</span></td>
                  <td>{r.total}</td><td>{r.seen}</td><td>{r.pending}</td>
                  <td>{r.right} / {r.attempted}</td>
                  <td>{r.attempted ? `${pct(r.right, r.attempted)}%` : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>

        <section className="glass">
          <h2>Game history</h2>
          {games.length === 0 ? <p className="muted">No finished games on this device yet.</p> : (
            <div className="scroll"><table>
              <thead><tr><th>#</th><th>Who</th><th>Score</th><th>When</th></tr></thead>
              <tbody>
                {[...games].reverse().map((g, i) => (
                  <tr key={g.at + i}><td>{games.length - i}</td><td>{g.by || "—"}</td><td>{g.score} / {g.total}</td><td>{when(g.at)}</td></tr>
                ))}
              </tbody>
            </table></div>
          )}
        </section>

        <section className="glass">
          <h2>Answered questions</h2>
          <p className="muted">Newest first. Pending questions stay hidden so nothing is spoiled.</p>
          {attempted.length === 0 ? <p className="muted">Nothing answered yet.</p> : (
            <ul className="attempts">
              {shown.map(([id, r]) => (
                <li key={id} className={r.ok ? "ok" : "no"}>
                  <span className="mark" aria-label={r.ok ? "correct" : "wrong"}>{r.ok ? "✓" : "✗"}</span>
                  <code>{id}</code>
                  {levelOf.get(id) && <span className={`level ${levelOf.get(id)}`}>{levelOf.get(id)}</span>}
                  <span className="who-when">{r.by || "—"} · {when(r.at)}</span>
                </li>
              ))}
            </ul>
          )}
          {attempted.length > 30 && (
            <button type="button" className="ghost" onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `Show all ${attempted.length}`}</button>
          )}
          {seenSet.size > answered.length && <p className="muted">{seenSet.size - answered.length} more question{seenSet.size - answered.length === 1 ? " is" : "s are"} seen but not answered yet (a game in progress, or played before results were recorded). They are excluded from future games but have no ✓/✗.</p>}
        </section>
      </div>
    </main>
  );
}
