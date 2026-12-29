"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, MotionConfig, MotionGlobalConfig } from "motion/react";
import confetti from "canvas-confetti";
import SceneVideo from "./components/SceneVideo";
import GiftBox from "./components/GiftBox";
import EmployeePicker from "./components/EmployeePicker";
import AppreciationQuote from "./components/AppreciationQuote";
import { APP_CONFIG } from "./config";
import { EmployeeProfile, finaleHeadline, findEmployee, santaGreeting } from "./data/employees";
import { clearGame, getSeen, loadGame, recordAnswer, recordGame, saveGame, setSeen, syncStores } from "./data/progress";
import "./santa.css";

type Question = { id: string; q: string; code?: string | null; options: string[]; level?: "easy" | "medium" | "hard" };
type Result = { score: number; quote: string; scoreMessage?: string };
type Picked = { choice: string; correct: boolean; answer?: string; explanation?: string };
type Scene = "entrance" | "quiz" | "workshop" | "count" | "reveal" | "finale";

const COMPANY = APP_CONFIG.IS_COMPANY_MODE;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Confetti drawn in a Web Worker (where supported) so it never stalls the animations on the page
let fx: confetti.CreateTypes | null = null;
function burst(options: confetti.Options) {
  if (!fx) {
    const canvas = document.createElement("canvas");
    canvas.className = "fx";
    document.body.appendChild(canvas);
    fx = confetti.create(canvas, { resize: true, useWorker: true, disableForReducedMotion: true });
  }
  fx(options);
}

export default function Home() {
  const [scene, setScene] = useState<Scene>("entrance");
  const [name, setName] = useState("");
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [session, setSession] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [tally, setTally] = useState<Record<string, boolean>>({});
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [gift, setGift] = useState<number | null>(null);
  const [count, setCount] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const employee = findEmployee(employeeId);
  // Static mode (per employee): no videos, gifts or animations, straight from quiz to result
  const still = APP_CONFIG.STATIC_MODE || (COMPANY && !!employee?.staticMode);
  MotionGlobalConfig.skipAnimations = still;
  const who = employee?.shortName ?? name;

  // Bumped on every reset so late responses from an old session are ignored
  const run = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  function later(fn: () => void, ms: number) { timers.current.push(setTimeout(fn, ms)); }
  function stopFireworks() { timers.current.forEach(clearTimeout); timers.current = []; fx?.reset(); }
  useEffect(() => stopFireworks, []);

  // Resume a game in progress (e.g. after visiting /report) instead of starting over
  useEffect(() => {
    syncStores();
    const g = loadGame();
    if (!g) return;
    if (COMPANY ? !findEmployee(g.employeeId) : !g.name) { clearGame(); return; }
    setEmployeeId(g.employeeId); setName(g.name); setSession(g.session);
    setQuestions(g.questions as Question[]); setIndex(g.index); setTally(g.tally);
    setPicked(COMPANY ? (g.picked as Picked | null) : null); // public mode auto-advances, so re-show the question
    setScene("quiz");
  }, []);

  // Keep the game in progress saved; it is cleared when the game ends or restarts
  useEffect(() => {
    if (scene === "quiz" && session && questions.length) saveGame({ employeeId, name, session, questions, index, tally, picked });
  }, [scene, session, questions, index, tally, picked, employeeId, name]);

  async function call(url: string, body?: object, quiet = false) {
    setError("");
    try {
      const res = await fetch(url, {
        cache: "no-store",
        ...(body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      });
      if (!res.ok) throw new Error();
      return await res.json();
    } catch {
      if (!quiet) setError("Santa couldn’t reach the server. Please try again.");
      return null;
    }
  }

  function clearQuiz() {
    run.current++;
    stopFireworks();
    clearGame();
    setSession(null); setQuestions([]); setTally({}); setIndex(0);
    setPicked(null); setResult(null); setGift(null); setBusy(false); setError("");
  }

  async function begin(forEmployee = employee) {
    if (busy) return;
    const me = run.current;
    setBusy(true);
    // Remember which questions this person has seen so the next game has no repeats
    // One memory per device, shared by everyone who plays on it, so no question ever repeats here
    const seen = getSeen();
    const exclude = `exclude=${encodeURIComponent(seen.join(","))}`;
    const data = COMPANY && forEmployee
      ? await call(`/api/py/questions?employee=${encodeURIComponent(forEmployee.id)}&${exclude}`)
      : await call(`/api/py/questions?${exclude}`);
    if (me !== run.current) return;
    setBusy(false);
    if (!data) return;
    const ids: string[] = data.questions.map((q: Question) => q.id);
    // The backend starts a fresh round when the bank runs out; start the memory over too
    const next = ids.some((id) => seen.includes(id)) ? ids : [...seen, ...ids];
    setSeen(next);
    setSession(data.session); setQuestions(data.questions);
    setScene("quiz");
  }

  function start(e: React.FormEvent) {
    e.preventDefault();
    if (COMPANY ? employee : name.trim()) begin();
  }

  // Public mode: the original auto-advancing flow, now scored on the backend session
  async function choosePublic(choice: string) {
    if (busy) return;
    const me = run.current;
    setBusy(true);
    const id = questions[index].id;
    const check = await call("/api/py/answer", { session, id, choice });
    if (me !== run.current) return;
    if (check) {
      setSession(check.session);
      setPicked({ choice, correct: check.correct });
      recordAnswer(id, check.correct, name.trim());
      await wait(1300);
      if (me !== run.current) return;
      if (index < questions.length - 1) {
        setIndex(index + 1);
        setPicked(null);
      } else {
        const data = await call("/api/py/submit", { session: check.session });
        if (me !== run.current) return;
        if (data) {
          clearGame();
          recordGame({ by: name.trim(), score: data.score, total: questions.length, at: Date.now() });
          setResult(data); setScene(still ? "finale" : "workshop");
        } else setPicked(null);
      }
    }
    setBusy(false);
  }

  // Company mode: every visitor answers all five questions, with a friendly explanation after each
  async function chooseCompany(choice: string) {
    if (busy || picked) return;
    const me = run.current;
    setBusy(true);
    const id = questions[index].id;
    const res = await call("/api/py/answer", { session, id, choice });
    if (me !== run.current) return;
    if (res) {
      setSession(res.session);
      setPicked({ choice, correct: res.correct, answer: res.answer, explanation: res.explanation });
      setTally((t) => ({ ...t, [id]: res.correct }));
      recordAnswer(id, res.correct, employee?.name ?? who);
    }
    setBusy(false);
  }

  async function nextQuestion() {
    if (busy) return;
    if (index < questions.length - 1) { setIndex(index + 1); setPicked(null); return; }
    const me = run.current;
    setBusy(true);
    const data = await call("/api/py/submit", { session, employee: employeeId }, true);
    if (me !== run.current) return;
    const ownQuote = data?.employee?.id === employeeId && data?.quote;
    const score = typeof data?.score === "number" ? data.score : Object.values(tally).filter(Boolean).length;
    clearGame();
    recordGame({ by: employee?.name ?? who, score, total: questions.length, at: Date.now() });
    // Fall back to the backend's per-answer results and the profile's own message
    setResult({
      score,
      scoreMessage: data?.scoreMessage ?? "Santa is proud of you for taking on every challenge!",
      quote: ownQuote || employee!.personalizedMessage,
    });
    setBusy(false);
    setScene(still ? "finale" : "workshop");
  }

  async function open(i: number) {
    if (gift !== null) return;
    const me = run.current;
    setGift(i);
    for (let t = 0; t < 4; t++) {
      later(() => burst({ particleCount: 70, spread: t ? 360 : 90, startVelocity: 40, shapes: ["star", "circle"], colors: ["#ffd166", "#fff4d6", "#c1121f"], origin: { x: [0.25, 0.1, 0.4, 0.25][t], y: [0.65, 0.3, 0.25, 0.2][t] } }), 300 + t * 350);
    }
    await wait(2200);
    if (me !== run.current) return;
    setScene("count");
    for (const n of [3, 2, 1]) { setCount(n); await wait(900); if (me !== run.current) return; }
    setScene("reveal");
    const colors = ["#ffd166", "#fff4d6", "#c1121f"];
    for (let t = 0; t < 10; t++) {
      later(() => burst({ particleCount: 45, spread: 360, startVelocity: 30, shapes: ["star", "circle"], colors, origin: { x: 0.15 + (t % 3) * 0.35, y: 0.25 + (t % 2) * 0.2 } }), 2500 + t * 400);
    }
  }

  // Public: back to the name form. Company: same employee, brand-new session with five new questions.
  function reset() {
    clearQuiz();
    setScene("entrance");
    if (COMPANY && employee) begin(employee);
    else setName("");
  }

  function selectEmployee(e: EmployeeProfile | null) {
    clearQuiz();
    setEmployeeId(e?.id ?? null);
    setScene("entrance");
  }

  const gifts = result && result.score >= 3 ? 6 : 1;
  const message = (COMPANY && employee && (result?.quote || employee.personalizedMessage)) || result?.quote || "Small steps every day build big things.";
  const video = { entrance: "santa-entrance", workshop: "santa-workshop", count: "gift-reveal", reveal: "gift-reveal", finale: "santa-sleigh", quiz: "" }[scene];
  const nextVideo = { entrance: "", quiz: "santa-workshop", workshop: "gift-reveal", count: "", reveal: "santa-sleigh", finale: "" }[scene];
  const q = questions[index];

  return (
    <MotionConfig reducedMotion="user">
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Mountains+of+Christmas:wght@700&family=Nunito:wght@400;700&display=swap" />
      <main className={`stage${still ? " still" : ""}`}>
        <AnimatePresence>
          <motion.div key={video || "quiz"} className="layer" initial={still ? false : { opacity: 0, scale: scene === "quiz" ? 1 : 1.08 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1 }}>
            {scene === "quiz" ? <img className="media dim" src="/posters/santa-entrance.jpg" alt="" />
              : scene === "count" ? <img className="media" src="/posters/gift-reveal.jpg" alt="" />
              : still ? <img className="media" src={`/posters/${video}.jpg`} alt="" />
              : <SceneVideo name={video} onEnd={scene === "finale" && !COMPANY ? reset : undefined} />}
          </motion.div>
        </AnimatePresence>
        {nextVideo && !still && <video key={nextVideo} src={`/videos/${nextVideo}.mp4`} preload="auto" muted hidden />}
        <div className="aurora" aria-hidden="true" />
        {Array.from({ length: 24 }, (_, i) => (
          <span key={i} className="flake" aria-hidden="true" style={{ left: `${(i * 41) % 100}%`, fontSize: 7 + (i % 4) * 4, animationDuration: `${8 + (i % 6) * 2}s`, animationDelay: `-${i}s` }}>❄</span>
        ))}

        <AnimatePresence mode="wait">
          <motion.section key={scene === "quiz" ? `q${index}` : scene === "entrance" ? `entrance-${employeeId}` : scene} className={`ui ${scene}${COMPANY ? " company" : ""}`}
            initial={still ? false : { opacity: 0, y: 50 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.5, delay: scene === "entrance" ? (employeeId ? 0.3 : 1.5) : scene === "workshop" ? 3 : 0 } }}
            exit={{ opacity: 0, y: -30, transition: { duration: 0.25 } }}>
            {scene === "entrance" && !COMPANY && (
              <form className="glass" onSubmit={start}>
                <h1>Santa’s Christmas Python Adventure</h1>
                <p>Ho ho ho! Welcome, my friend. What’s your name?</p>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={30} />
                <button className="primary" disabled={busy || !name.trim()}>{busy ? "Loading…" : "Start My Adventure"}</button>
              </form>
            )}

            {scene === "entrance" && COMPANY && !employee && (
              <div className="glass">
                <p className="eyebrow">🎄 {APP_CONFIG.COMPANY_NAME} Christmas</p>
                <h1>Who are you from our Christmas team?</h1>
                <p>Santa has prepared something special for every member of the {APP_CONFIG.COMPANY_SHORT_NAME} family!</p>
                <EmployeePicker onSelect={selectEmployee} />
              </div>
            )}

            {scene === "entrance" && COMPANY && employee && (
              <form className="glass" onSubmit={start}>
                <p className="eyebrow">🎅 Santa found you on his list</p>
                <h1>{employee.name}</h1>
                <p className="santa-says">{santaGreeting(employee)}</p>
                <button className="primary" disabled={busy}>{busy ? "Loading…" : "Start My Christmas Adventure"}</button>
                <button type="button" className="ghost" onClick={() => selectEmployee(null)}>Not {employee.shortName}? Choose another name</button>
              </form>
            )}

            {scene === "quiz" && q && (
              <div className="glass">
                <div className="lights" role="img" aria-label={`Question ${index + 1} of ${questions.length}`}>
                  {questions.map((x, i) => <i key={x.id} className={i <= index ? "on" : ""} />)}
                </div>
                <p className="progress">
                  Question {index + 1} of {questions.length}
                  {q.level && <span className={`level ${q.level}`}>{q.level}</span>}
                </p>
                <p className="santa-says" aria-live="polite">
                  {COMPANY
                    ? picked ? (picked.correct ? "🎅 Wonderful! Santa is impressed. Keep going!" : "🎅 Not quite, but every answer is a chance to learn something new. Here’s how it works…")
                      : index === 0 ? `🎅 ${who}, here is my first challenge!` : "🎅 You can do it!"
                    : picked ? (picked.correct ? "🎅 Ho ho! That’s right!" : "🎅 Not quite, but keep going!") : index === 0 ? `🎅 ${name}, here is my challenge!` : "🎅 You can do it!"}
                </p>
                <h2 className="question">{q.q}</h2>
                {q.code && <pre className="code"><code>{q.code}</code></pre>}
                {q.options.map((o, i) => (
                  <motion.button key={o} disabled={busy || (COMPANY && !!picked)} onClick={() => (COMPANY ? chooseCompany(o) : choosePublic(o))}
                    className={`option ${picked?.choice === o ? (picked.correct ? "right" : "wrong") : picked?.answer === o ? "right" : ""}`}
                    initial={still ? false : { opacity: 0, x: -30 }} whileHover={still ? undefined : { scale: 1.03 }} whileTap={still ? undefined : { scale: 0.96 }}
                    animate={{ opacity: 1, x: !still && picked?.choice === o && !picked.correct ? [0, -10, 10, -6, 0] : 0 }}
                    transition={{ delay: picked ? 0 : i * 0.08 }}>
                    {o}
                  </motion.button>
                ))}
                {COMPANY && picked && (
                  <motion.div className="explain" initial={still ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                    {!picked.correct && <p><b>Answer:</b> {picked.answer}</p>}
                    <p>{picked.explanation}</p>
                    <button className="primary" onClick={nextQuestion} disabled={busy} autoFocus>
                      {busy ? "Wrapping your results…" : index < questions.length - 1 ? "Next question" : "See my results"}
                    </button>
                  </motion.div>
                )}
                <a className="ghost report-link" href="/report">📊 Progress report</a>
              </div>
            )}

            {scene === "workshop" && (
              <>
                <h2>{result!.score} out of {questions.length}, {who}!</h2>
                {COMPANY && result!.scoreMessage && <p className="score-message">{result!.scoreMessage}</p>}
                <p>{gifts === 6 ? "I’ve wrapped six gifts. Choose one." : "I still saved a special gift for you."}</p>
                <div className={`gifts ${gifts === 1 ? "single" : ""}`}>
                  {Array.from({ length: gifts }, (_, i) => (
                    <GiftBox key={i} index={i} state={gift === null ? "idle" : gift === i ? "open" : "faded"} onOpen={() => open(i)} />
                  ))}
                </div>
                <p className="hint">{gift !== null ? "Your magic is unfolding…" : gifts === 1 ? "Click to open your special gift" : "Click a gift to open it"}</p>
              </>
            )}

            {scene === "count" && <motion.b key={count} className="count" initial={{ scale: 2.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>{count}</motion.b>}

            {scene === "reveal" && (
              <motion.div className="glass gift-quote" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 3.5, type: "spring" }}>
                <h2>Your gift, {who}</h2>
                <blockquote>{message}</blockquote>
                <button className="primary" onClick={() => setScene("finale")}>Thank you</button>
              </motion.div>
            )}

            {scene === "finale" && !COMPANY && (
              <div className="glass">
                <h1>Merry Christmas, {name}!</h1>
                <p>Your score: {result!.score} out of {questions.length}</p>
                <blockquote>
                  {message.split(" ").map((w, i) => (
                    <motion.span key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 + i * 0.18 }}>{w} </motion.span>
                  ))}
                </blockquote>
                <button className="primary" onClick={reset}>Play Again</button>
                <a className="ghost" href="/report">View progress report</a>
              </div>
            )}

            {scene === "finale" && COMPANY && employee && (
              <div className="glass finale-card">
                <p className="eyebrow">🎅 Santa’s sleigh brings a message for</p>
                <h1>{employee.name}</h1>
                <p className="headline">{finaleHeadline(employee)}</p>
                <div className="stats">
                  <span>⭐ Score: {result!.score} / {questions.length}</span>
                  {!still && <span>🎁 {gifts === 1 ? "Your special gift" : `Gift ${gift! + 1} of 6`} opened</span>}
                </div>
                <AppreciationQuote text={message} still={still} />
                <p className="wishes">Merry Christmas and a Happy New Year from all of us at {APP_CONFIG.COMPANY_NAME}! 🎄</p>
                <div className="actions">
                  <button className="primary" onClick={reset} disabled={busy}>{busy ? "Loading…" : "Play Again"}</button>
                  <button type="button" className="ghost" onClick={() => selectEmployee(null)}>Change person</button>
                </div>
                <a className="ghost" href="/report">View progress report</a>
              </div>
            )}
            {error && <p role="alert" className="glass">{error}</p>}
          </motion.section>
        </AnimatePresence>
      </main>
    </MotionConfig>
  );
}
