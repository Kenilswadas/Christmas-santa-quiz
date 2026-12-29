// Progress kept in this browser's localStorage (per device, no server):
//   santa-seen     string[]                       question ids already shown (used to avoid repeats)
//   santa-results  { [id]: { ok, by, at } }       the answer given to each question
//   santa-games    Game[]                         one entry per finished game
//   santa-game     SavedGame                      the game in progress, so leaving the page (e.g. to /report) resumes it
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

export const GAME_KEY = "santa-game";
export type SavedGame = {
  employeeId: string | null; name: string; session: string;
  questions: unknown[]; index: number; tally: Record<string, boolean>; picked: unknown; savedAt: number;
};
const GAME_MAX_AGE = 2 * 60 * 60 * 1000; // the backend's session lifetime

export const saveGame = (g: Omit<SavedGame, "savedAt">) => write(GAME_KEY, { ...g, savedAt: Date.now() });
export function loadGame(): SavedGame | null {
  const g = read<SavedGame | null>(GAME_KEY, null);
  return g && Date.now() - g.savedAt < GAME_MAX_AGE ? g : null;
}
export const clearGame = () => { try { localStorage.removeItem(GAME_KEY); } catch {} };
