"use client";

import { motion } from "motion/react";

type Props = { index: number; state: "idle" | "open" | "faded"; onOpen: () => void };

export default function GiftBox({ index, state, onOpen }: Props) {
  const idle = state === "idle";
  return (
    <motion.button
      type="button" className={`present ${state}`} aria-label={`Open gift ${index + 1}`} onClick={onOpen} disabled={!idle}
      initial={{ opacity: 0, scale: 0.3, y: 80 }}
      animate={{ opacity: state === "faded" ? 0.15 : 1, scale: state === "open" ? 1.12 : state === "faded" ? 0.8 : 1, y: 0 }}
      transition={{ type: "spring", delay: idle ? index * 0.12 : 0 }}
      whileHover={idle ? { scale: 1.1 } : undefined} whileTap={idle ? { scale: 0.95 } : undefined}
    >
      {/* Floating bob and sway run as CSS animations, off the main thread */}
      <span className="bob" style={{ animationDelay: `${index * 0.3}s` }}><span className="sway">
      <span className="aura" />
      {state === "open" && <span className="rays" />}
      <span className="hop">
        <span className="base" />
        <motion.span className="top" animate={state === "open" ? { y: "-95%", x: "18%", rotate: 24 } : { y: 0, x: 0, rotate: 0 }} transition={{ type: "spring", bounce: 0.4, duration: 0.9 }}>
          <span className="bow" />
        </motion.span>
      </span>
      {Array.from({ length: 6 }, (_, i) => <span key={i} className={`spark s${i}`}>✦</span>)}
      {state === "open" && Array.from({ length: 16 }, (_, i) => (
        <motion.span key={i} className="mote" initial={{ x: 0, y: 0, opacity: 1 }}
          animate={{ x: Math.cos(i) * (60 + i * 7), y: -80 - ((i * 53) % 150), opacity: 0 }}
          transition={{ duration: 1.5, delay: i * 0.03 }} />
      ))}
      </span></span>
    </motion.button>
  );
}
