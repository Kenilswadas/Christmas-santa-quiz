// Single source of truth is api/employees.json (also read by FastAPI).
// Edit names and appreciation messages there.
import data from "../../api/employees.json";

export type EmployeeProfile = {
  id: string;
  name: string;
  shortName: string;
  shortDescription: string;
  personalizedMessage: string;
  skillTags?: string[];
  greeting?: string;
  // Optional per-person quiz settings
  questionCount?: number; // default: QUESTION_COUNT on the backend (15)
  staticMode?: boolean; // no videos, gifts or animations: quiz then result
};

export const EMPLOYEES: EmployeeProfile[] = data;

export const findEmployee = (id: string | null) => EMPLOYEES.find((e) => e.id === id) ?? null;

// Case-insensitive, partial matching on any part of the name
export function searchEmployees(query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return EMPLOYEES;
  return EMPLOYEES
    .filter((e) => e.name.toLowerCase().includes(q))
    .sort((a, b) => Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q)));
}

export const santaGreeting = (e: EmployeeProfile) =>
  e.greeting ?? `Ho Ho Ho! Welcome, ${e.shortName}! Ready to unlock your Christmas surprise?`;

export const finaleHeadline = (e: EmployeeProfile) => `${e.shortName}, your next big achievement is waiting to be built!`;
