"use client";

import { motion } from "motion/react";

// The emotional highlight of the finale: a glowing golden message panel.
export default function AppreciationQuote({ text, delay = 0.6 }: { text: string; delay?: number }) {
  const words = text.split(" ");
  return (
    <motion.figure className="appreciation" initial={{ opacity: 0, scale: 0.92, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ delay, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}>
      {Array.from({ length: 14 }, (_, i) => (
        <span key={i} className="gold-dust" aria-hidden="true"
          style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 0.7) % 5}s`, animationDuration: `${5 + (i % 4)}s` }} />
      ))}
      <span className="quote-mark" aria-hidden="true">“</span>
      <blockquote>
        <span className="sr-only">{text}</span>
        {words.map((w, i) => (
          <motion.span key={i} aria-hidden="true" initial={{ opacity: 0, filter: "blur(6px)" }} animate={{ opacity: 1, filter: "blur(0px)" }}
            transition={{ delay: delay + 0.5 + i * 0.07, duration: 0.5 }}>{w} </motion.span>
        ))}
      </blockquote>
    </motion.figure>
  );
}
