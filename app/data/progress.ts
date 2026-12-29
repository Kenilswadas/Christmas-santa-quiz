// Progress kept in this browser, in three places that repair each other:
//   localStorage    (primary, full detail)
//   cookies         (compact mirror, split into <4 KB chunks, 1 year)
//   sessionStorage  (third copy, lives as long as the tab)
// Whichever store still has the data refills the others on the next load. If all three are cleared the
// data is gone; "clear browsing data" in a browser normally clears localStorage and cookies together.
//
// Keys:
//   santa-seen     string[]                       question ids already shown (used to avoid repeats)
//   santa-results  { [id]: { ok, by, at } }       the answer given to each question
//   santa-games    Game[]                         one entry per finished game
//   santa-game     SavedGame                      the game in progress, so leaving the page (e.g. to /report) resumes it
// Reading never changes the data, so the /report page is safe to open any time.

export const SEEN_KEY = "santa-seen";
export const RESULTS_KEY = "santa-results";
export const GAMES_KEY = "santa-games";
export const GAME_KEY = "santa-game";

export type QuestionResult = { ok: boolean; by: string; at: number };
export type Game = { by: string; score: number; total: number; at: number };
export type SavedGame = {
  employeeId: string | null; name: string; session: string;
  questions: unknown[]; index: number; tally: Record<string, boolean>; picked: unknown; savedAt: number;
};

const GAME_MAX_AGE = 2 * 60 * 60 * 1000; // the backend's session lifetime
const COOKIE_CHUNK = 3000;                // characters per cookie (after encoding), safely under the 4 KB limit
const COOKIE_BUDGET = 8000;               // total characters of all mirror cookies, so requests stay small
const COOKIE_AGE = 365 * 24 * 60 * 60;
const GAMES_KEPT = 200;

// ---------- cookies (chunked) ----------

function cookieRead(name: string): string | null {
  if (typeof document === "undefined") return null;
  const all = new Map(document.cookie.split("; ").filter(Boolean).map((c) => { const i = c.indexOf("="); return [c.slice(0, i), c.slice(i + 1)] as const; }));
  const parts: string[] = [];
  for (let i = 0; ; i++) {
    const v = all.get(`${name}.${i}`);
    if (v === undefined) break;
    parts.push(v);
  }
  if (!parts.length) return null;
  try { return decodeURIComponent(parts.join("")); } catch { return null; }
}

function cookieWrite(name: string, value: string | null) {
  if (typeof document === "undefined") return;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  const encoded = value === null ? "" : encodeURIComponent(value);
  const chunks = encoded ? Math.ceil(encoded.length / COOKIE_CHUNK) : 0;
  for (let i = 0; i < chunks; i++) {
    document.cookie = `${name}.${i}=${encoded.slice(i * COOKIE_CHUNK, (i + 1) * COOKIE_CHUNK)}; Max-Age=${COOKIE_AGE}; Path=/; SameSite=Lax${secure}`;
  }
  for (let i = chunks; i < chunks + 8; i++) {           // remove leftover chunks from a longer previous value
    document.cookie = `${name}.${i}=; Max-Age=0; Path=/; SameSite=Lax${secure}`;
  }
}

// ---------- compact codecs for the cookie copy ----------
// Names are stored once in a JSON header; each entry refers to them by index. Times are seconds in base 36.

const t36 = (ms: number) => Math.floor(ms / 1000).toString(36);
const from36 = (s: string) => parseInt(s, 36) * 1000;

function withNames<T>(items: T[], by: (x: T) => string, entry: (x: T, nameIdx: number) => string) {
  const names: string[] = [];
  const idx = (n: string) => { let i = names.indexOf(n); if (i < 0) { i = names.length; names.push(n); } return i; };
  const entries = items.map((x) => entry(x, idx(by(x)))).join("|");   // fills `names` first
  return JSON.stringify(names) + "\n" + entries;
}
function splitNames(s: string): [string[], string[]] {
  const nl = s.indexOf("\n");
  if (nl < 0) return [[], []];
  try { return [JSON.parse(s.slice(0, nl)), s.slice(nl + 1).split("|").filter(Boolean)]; } catch { return [[], []]; }
}

type Codec<T> = { enc: (v: T) => string; dec: (s: string) => T };
const codecs = {
  [SEEN_KEY]: {
    enc: (ids: string[]) => ids.join(","),
    dec: (s: string) => s.split(",").filter(Boolean),
  } as Codec<string[]>,
  [RESULTS_KEY]: {
    enc: (r: Record<string, QuestionResult>) =>
      withNames(Object.entries(r), ([, v]) => v.by, ([id, v], n) => `${id}.${v.ok ? 1 : 0}.${n}.${t36(v.at)}`),
    dec: (s: string) => {
      const [names, entries] = splitNames(s); const out: Record<string, QuestionResult> = {};
      for (const e of entries) { const [id, ok, n, at] = e.split("."); if (id) out[id] = { ok: ok === "1", by: names[+n] ?? "", at: from36(at) }; }
      return out;
    },
  } as Codec<Record<string, QuestionResult>>,
  [GAMES_KEY]: {
    enc: (g: Game[]) => withNames(g, (x) => x.by, (x, n) => `${n}.${x.score}.${x.total}.${t36(x.at)}`),
    dec: (s: string) => {
      const [names, entries] = splitNames(s);
      return entries.map((e) => { const [n, score, total, at] = e.split("."); return { by: names[+n] ?? "", score: +score, total: +total, at: from36(at) }; });
    },
  } as Codec<Game[]>,
  [GAME_KEY]: { enc: (g: SavedGame | null) => (g ? JSON.stringify(g) : ""), dec: (s: string) => (s ? JSON.parse(s) : null) } as Codec<SavedGame | null>,
};
type Key = keyof typeof codecs;

// ---------- storage with mutual repair ----------

function lsGet(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
function lsSet(key: string, value: string | null) { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch {} }
function ssGet(key: string): string | null { try { return sessionStorage.getItem(key); } catch { return null; } }
function ssSet(key: string, value: string | null) { try { value === null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, value); } catch {} }

function read<K extends Key>(key: K, fallback: ReturnType<(typeof codecs)[K]["dec"]>) {
  type T = ReturnType<(typeof codecs)[K]["dec"]>;
  if (typeof window === "undefined") return fallback;
  const raw = lsGet(key);
  if (raw !== null) { try { return (JSON.parse(raw) ?? fallback) as T; } catch { /* fall through to the copies */ } }
  // localStorage was cleared: restore it from the cookie copy, or failing that the tab's sessionStorage copy
  let value: T | null = null;
  const mirrored = cookieRead(key);
  if (mirrored !== null) { try { value = (codecs[key] as unknown as Codec<T>).dec(mirrored); } catch {} }
  if (value === null) { const ss = ssGet(key); if (ss !== null) { try { value = JSON.parse(ss); } catch {} } }
  if (value === null) return fallback;
  lsSet(key, JSON.stringify(value));
  return value;
}

function write<K extends Key>(key: K, value: ReturnType<(typeof codecs)[K]["dec"]>) {
  if (value === null) {              // a deletion must reach every copy, or the repair step would bring it back
    lsSet(key, null); ssSet(key, null); cookieWrite(key, null);
    return;
  }
  lsSet(key, JSON.stringify(value));
  mirror();
}

// Rewrite the cookie copy of everything from localStorage, within the size budget.
// Priority when space is short: seen list, then results, then games (oldest dropped), then the game in progress.
function mirror() {
  if (typeof window === "undefined") return;
  const seen = getSeen(), results = getResults(), game = loadGame();
  let games = getGames();
  const enc = () => ({
    [SEEN_KEY]: codecs[SEEN_KEY].enc(seen),
    [RESULTS_KEY]: codecs[RESULTS_KEY].enc(results),
    [GAMES_KEY]: codecs[GAMES_KEY].enc(games),
    [GAME_KEY]: codecs[GAME_KEY].enc(game),
  });
  let parts = enc();
  const size = (p: Record<string, string>, keys: string[]) => keys.reduce((n, k) => n + encodeURIComponent(p[k]).length, 0);
  const core = [SEEN_KEY, RESULTS_KEY, GAMES_KEY];
  while (games.length && size(parts, core) > COOKIE_BUDGET) { games = games.slice(Math.ceil(games.length / 4)); parts = enc(); }
  const gameFits = size(parts, [...core, GAME_KEY]) <= COOKIE_BUDGET;
  cookieWrite(SEEN_KEY, parts[SEEN_KEY]);
  cookieWrite(RESULTS_KEY, parts[RESULTS_KEY]);
  cookieWrite(GAMES_KEY, parts[GAMES_KEY]);
  cookieWrite(GAME_KEY, gameFits && game ? parts[GAME_KEY] : null);
  for (const k of [SEEN_KEY, RESULTS_KEY, GAMES_KEY, GAME_KEY]) ssSet(k, lsGet(k));   // third copy, full detail
}

// Call once when a page loads: refills localStorage from a surviving copy (via read) and the copies from localStorage.
export function syncStores() { mirror(); }

// ---------- public API ----------

export const getSeen = () => read(SEEN_KEY, [] as string[]);
export const setSeen = (ids: string[]) => write(SEEN_KEY, ids);
export const getResults = () => read(RESULTS_KEY, {} as Record<string, QuestionResult>);
export const getGames = () => read(GAMES_KEY, [] as Game[]);

export function recordAnswer(id: string, ok: boolean, by: string) {
  write(RESULTS_KEY, { ...getResults(), [id]: { ok, by, at: Date.now() } });
}

export function recordGame(game: Game) {
  write(GAMES_KEY, [...getGames(), game].slice(-GAMES_KEPT));
}

export const saveGame = (g: Omit<SavedGame, "savedAt">) => write(GAME_KEY, { ...g, savedAt: Date.now() });
export function loadGame(): SavedGame | null {
  const g = read(GAME_KEY, null as SavedGame | null);
  return g && Date.now() - g.savedAt < GAME_MAX_AGE ? g : null;
}
export const clearGame = () => write(GAME_KEY, null);
