"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

export default function SceneVideo({ name, onEnd }: { name: string; onEnd?: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const reduced = useReducedMotion();
  const still = failed || !!reduced;

  useEffect(() => {
    if (still) return;
    const v = ref.current!;
    v.muted = true;
    v.play().catch(() => setFailed(true));
  }, [still]);

  // If there is no video to watch, do not leave the visitor waiting
  useEffect(() => {
    if (!onEnd) return;
    const t = setTimeout(onEnd, still ? 10000 : 13000);
    return () => clearTimeout(t);
  }, [still]); // eslint-disable-line react-hooks/exhaustive-deps

  const poster = `/posters/${name}.jpg`;
  if (still) return <img className="media" src={poster} alt="" />;
  return (
    <video ref={ref} className="media" src={`/videos/${name}.mp4`} poster={poster}
      autoPlay muted playsInline preload="auto" onEnded={onEnd} onError={() => setFailed(true)} />
  );
}
