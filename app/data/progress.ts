// Progress kept in this browser's localStorage (per device, no server):
//   santa-seen     string[]                       question ids already shown (used to avoid repeats)
//   santa-results  { [id]: { ok, by, at } }       the answer given to each question
//   santa-games    Game[]                         one entry per finished game
// Reading these never changes them, so the /report page is safe to open any time.

export const SEEN_KEY = "santa-seen";
export const RESULTS_KEY = "santa-results";
export const GAMES_KEY = "santa-games";

export type QuestionResult = { ok: boolean; by: string; at: number };
export type Game = { by: string; score: number; total: number; at: number };

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try { return JSON.parse(localStorage.getItem(key) || "") ?? fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

export const getSeen = () => read<string[]>(SEEN_KEY, []);
export const setSeen = (ids: string[]) => write(SEEN_KEY, ids);
export const getResults = () => read<Record<string, QuestionResult>>(RESULTS_KEY, {});
export const getGames = () => read<Game[]>(GAMES_KEY, []);

export function recordAnswer(id: string, ok: boolean, by: string) {
  write(RESULTS_KEY, { ...getResults(), [id]: { ok, by, at: Date.now() } });
}

export function recordGame(game: Game) {
  write(GAMES_KEY, [...getGames(), game].slice(-200));
}
