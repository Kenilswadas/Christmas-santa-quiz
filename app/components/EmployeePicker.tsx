"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { EmployeeProfile, searchEmployees } from "../data/employees";

function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return <>{text.slice(0, at)}<mark>{text.slice(at, at + q.length)}</mark>{text.slice(at + q.length)}</>;
}

const MIN_CHARS = 3;

// Visitors can only pick a name from Santa's list; free text never becomes an identity.
export default function EmployeePicker({ onSelect }: { onSelect: (e: EmployeeProfile) => void }) {
  const [query, setQuery] = useState("");
  const typed = query.trim().length;
  // Names stay secret until at least MIN_CHARS letters are typed
  const matches = typed >= MIN_CHARS ? searchEmployees(query) : [];

  return (
    <div className="picker">
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="🔎 Start typing your name…"
        aria-label="Search for your name" aria-controls="team-list" autoComplete="off" maxLength={30}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (query.trim() && matches.length) onSelect(matches[0]); } }} />
      <ul id="team-list" className="team" aria-label="Christmas team">
        {matches.map((e, i) => (
          <motion.li key={e.id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03 }}>
            <button type="button" className="member" onClick={() => onSelect(e)}>
              <span className="bauble" aria-hidden="true">{e.name[0]}</span>
              <span className="who"><Highlight text={e.name} query={query} /></span>
            </button>
          </motion.li>
        ))}
        {!matches.length && (
          <li className="none" aria-live="polite">
            {typed === 0 ? `🤫 Santa’s list is a secret! Type at least ${MIN_CHARS} letters of your name.`
              : typed < MIN_CHARS ? `✨ Keep going… ${MIN_CHARS - typed} more letter${MIN_CHARS - typed > 1 ? "s" : ""} to unlock Santa’s list!`
              : "Santa can’t find that name on his list yet. Try another spelling! 🎅"}
          </li>
        )}
      </ul>
    </div>
  );
}
