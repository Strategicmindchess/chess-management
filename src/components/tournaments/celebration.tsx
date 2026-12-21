"use client";

import { useEffect, useRef } from "react";

/**
 * A few seconds of gold, silver, bronze and SMC-brown confetti falling over the
 * page when a tournament's winners are shown. Skipped for people who ask their
 * device for reduced motion. Nothing on the page is blocked while it falls.
 */
export function Celebration({ seconds = 5, storageKey }: { seconds?: number; /** Remembered for this visit so it plays only once. */ storageKey?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    try {
      if (storageKey) window.sessionStorage.setItem(storageKey, "1");
    } catch {
      /* private mode */
    }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = () => {
      cv.width = window.innerWidth * dpr;
      cv.height = window.innerHeight * dpr;
    };
    size();
    window.addEventListener("resize", size);

    const colours = ["#f4c430", "#ffe58a", "#c8952e", "#cfd3d8", "#e08a4e", "#5a3a24", "#3f9b4a", "#ffffff"];
    const W = () => cv.width;
    const H = () => cv.height;
    const count = window.innerWidth < 640 ? 90 : 170;
    const bits = Array.from({ length: count }, () => ({
      x: Math.random() * W(),
      y: -Math.random() * H() * 0.6,
      w: (6 + Math.random() * 7) * dpr,
      h: (3 + Math.random() * 5) * dpr,
      vx: (Math.random() - 0.5) * 2.2 * dpr,
      vy: (2.2 + Math.random() * 3) * dpr,
      a: Math.random() * Math.PI * 2,
      va: (Math.random() - 0.5) * 0.25,
      sway: Math.random() * Math.PI * 2,
      colour: colours[Math.floor(Math.random() * colours.length)],
      round: Math.random() < 0.25,
    }));

    const start = performance.now();
    const total = seconds * 1000;
    let raf = 0;
    const frame = (now: number) => {
      const t = now - start;
      ctx.clearRect(0, 0, W(), H());
      // Fade out over the last second.
      ctx.globalAlpha = Math.max(0, Math.min(1, (total - t) / 1000));
      for (const b of bits) {
        b.sway += 0.05;
        b.x += b.vx + Math.sin(b.sway) * 0.6 * dpr;
        b.y += b.vy;
        b.a += b.va;
        // Keep it raining until the last 1.5 s.
        if (b.y > H() + 20 && t < total - 1500) {
          b.y = -20;
          b.x = Math.random() * W();
        }
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.a);
        ctx.fillStyle = b.colour;
        if (b.round) {
          ctx.beginPath();
          ctx.arc(0, 0, b.h * 0.8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Flip effect: the strip narrows as it turns.
          ctx.fillRect(-b.w / 2, (-b.h / 2) * Math.abs(Math.cos(b.a * 2)), b.w, b.h * Math.abs(Math.cos(b.a * 2)) + 1);
        }
        ctx.restore();
      }
      if (t < total) raf = requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, W(), H());
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", size);
    };
  }, [seconds, storageKey]);

  return <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 z-[60] h-full w-full" data-testid="celebration" />;
}
