"use client";

import Image, { type StaticImageData } from "next/image";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/**
 * Silent walkthrough of the real 3D store. The poster shows at once; the video file downloads only when the film
 * scrolls into view (nothing on first load, see tests/e2e/perf.spec.ts). With "reduce motion" or data saver on it
 * waits for the play button. The button also pauses it (WCAG 2.2.2).
 */
export function StoreFilm({ src, poster, label }: { src: string; poster: StaticImageData; label: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const userPaused = useRef(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (saveData || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return el.pause();
        if (!userPaused.current) el.play().catch(() => {}); // autoplay refused: the play button stays
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const toggle = () => {
    const el = video.current;
    if (!el) return;
    userPaused.current = !el.paused;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  };

  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[1.75rem] bg-ink sm:rounded-[2.25rem]">
      <Image src={poster} alt="" fill sizes="(min-width: 1152px) 1104px, 96vw" className="object-cover" />
      <video
        ref={video}
        src={src}
        muted
        loop
        playsInline
        preload="none"
        aria-label={label}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="absolute inset-0 h-full w-full object-cover"
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pause the store film" : "Play the store film"}
        className="absolute bottom-4 right-4 grid h-12 w-12 place-items-center rounded-full bg-white text-ink shadow-lg transition hover:bg-amber sm:bottom-6 sm:right-6"
      >
        {playing ? <Pause aria-hidden className="h-5 w-5" fill="currentColor" /> : <Play aria-hidden className="ml-0.5 h-5 w-5" fill="currentColor" />}
      </button>
    </div>
  );
}
