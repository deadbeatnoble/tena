"use client";

import { useEffect, useRef, useState } from "react";

export function HeroChart({ className = "" }: { className?: string }) {
  const chartRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const frame = window.requestAnimationFrame(() => setPlaying(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const replay = () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setPlaying(false);
    window.requestAnimationFrame(() => {
      void chartRef.current?.offsetWidth;
      setPlaying(true);
    });
  };

  return (
    <div
      ref={chartRef}
      className={`hero-chart ${playing ? "is-playing" : ""} ${className}`}
      aria-hidden="true"
      onClick={replay}
    >
      <svg className="hero-chart-svg" viewBox="0 0 520 420" fill="none">
        <defs>
          <clipPath id="hero-plate-left">
            <rect x="36" y="48" width="200" height="292" rx="18" />
          </clipPath>
          <clipPath id="hero-plate-right">
            <rect x="284" y="48" width="200" height="292" rx="18" />
          </clipPath>
        </defs>
        <g className="hero-chart-left">
          <g clipPath="url(#hero-plate-left)">
            <rect x="36" y="48" width="200" height="292" fill="#f4f8fc" />
            <rect x="36" y="48" width="200" height="28" fill="#163e8c" />
            <rect className="hero-chart-rule" x="58" y="104" width="108" height="10" rx="3" fill="#163e8c" />
            <rect x="58" y="130" width="156" height="8" rx="3" fill="#c5d2e3" />
            <rect x="58" y="150" width="142" height="8" rx="3" fill="#c5d2e3" />
            <rect x="58" y="170" width="150" height="8" rx="3" fill="#c5d2e3" />
            <rect x="58" y="206" width="156" height="72" rx="12" fill="#e7eef6" />
            <rect className="hero-chart-scan" x="36" y="86" width="200" height="18" fill="#dce7f8" />
          </g>
        </g>
        <rect x="248" y="48" width="24" height="292" rx="8" fill="#d5e2f4" />
        <g className="hero-chart-right">
          <g clipPath="url(#hero-plate-right)">
            <rect x="284" y="48" width="200" height="292" fill="#ffffff" />
            <rect x="284" y="48" width="200" height="28" fill="#0e2a66" />
            <rect className="hero-chart-rule" x="306" y="104" width="96" height="10" rx="3" fill="#163e8c" />
            <rect x="306" y="130" width="156" height="8" rx="3" fill="#c5d2e3" />
            <rect x="306" y="150" width="138" height="8" rx="3" fill="#c5d2e3" />
            <rect x="306" y="170" width="148" height="8" rx="3" fill="#c5d2e3" />
            <rect x="306" y="206" width="156" height="56" rx="12" fill="#f4e3b8" />
            <rect className="hero-chart-scan hero-chart-scan-late" x="284" y="86" width="200" height="18" fill="#f4e3b8" />
          </g>
        </g>
        <rect className="hero-chart-tab" x="484" y="118" width="16" height="64" rx="6" fill="#c4840a" />
        <g className="hero-muac">
          <rect x="92" y="360" width="336" height="28" rx="14" fill="#ffffff" />
          <rect className="hero-muac-green" x="104" y="366" width="96" height="16" rx="8" fill="#2f7d4a" />
          <rect className="hero-muac-yellow" x="212" y="366" width="96" height="16" rx="8" fill="#c4840a" />
          <rect className="hero-muac-red" x="320" y="366" width="96" height="16" rx="8" fill="#b42318" />
        </g>
      </svg>
    </div>
  );
}
