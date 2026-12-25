"use client";

import { useEffect, useRef } from "react";

function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

export function HomeMotion({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sections = [...root.querySelectorAll<HTMLElement>(".home-section")];
    let frame = 0;
    let turning = false;
    let turnAnimation: Animation | null = null;

    const headerPx = () =>
      document.querySelector("header")?.getBoundingClientRect().height || 69;

    const updateFromScroll = (scrollY = window.scrollY) => {
      if (reduced) return;
      const header = headerPx();
      const view = Math.max(window.innerHeight - header, 1);
      const last = sections[sections.length - 1];
      for (const section of sections) {
        const top = section.offsetTop - scrollY;
        const enter = clamp((header + view - top) / view);
        const leave = section === last ? 0 : clamp((header - top) / view);
        section.style.setProperty("--enter", enter.toFixed(3));
        section.style.setProperty("--leave", leave.toFixed(3));
      }
    };

    const update = () => {
      frame = 0;
      updateFromScroll();
    };

    const onScroll = () => {
      if (turning) return;
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        updateFromScroll();
      });
    };

    const sectionTop = (section: HTMLElement) =>
      Math.max(0, section.offsetTop - headerPx());

    const nearestIndex = () => {
      const y = window.scrollY + 8;
      let index = 0;
      for (let i = 0; i < sections.length; i += 1) {
        if (sectionTop(sections[i]) <= y) index = i;
      }
      return index;
    };

    const clearTurn = () => {
      turning = false;
      turnAnimation = null;
      root.classList.remove("is-turning");
      root.style.transform = "";
      for (const section of sections) section.removeAttribute("data-turn");
      document.documentElement.style.scrollSnapType = "";
      document.documentElement.style.scrollBehavior = "";
    };

    const goToIndex = (index: number) => {
      const next = sections[index];
      if (!next || turning) return;
      const top = sectionTop(next);
      if (reduced) {
        window.scrollTo(0, top);
        return;
      }
      const start = window.scrollY;
      const delta = top - start;
      if (Math.abs(delta) < 2) return;

      turning = true;
      const current = sections[nearestIndex()];
      current?.setAttribute("data-turn", "leave");
      next.setAttribute("data-turn", "enter");
      root.classList.add("is-turning");
      document.documentElement.style.scrollSnapType = "none";
      document.documentElement.style.scrollBehavior = "auto";

      turnAnimation = root.animate(
        [{ transform: "translateY(0px)" }, { transform: `translateY(${-delta}px)` }],
        {
          duration: 680,
          easing: "linear",
          fill: "forwards",
        },
      );

      const started = performance.now();
      const tick = (now: number) => {
        if (!turning) {
          frame = 0;
          return;
        }
        const t = Math.min(1, (now - started) / 680);
        updateFromScroll(start + delta * t);
        if (t < 1) {
          frame = window.requestAnimationFrame(tick);
        } else {
          frame = 0;
        }
      };
      frame = window.requestAnimationFrame(tick);

      turnAnimation.onfinish = () => {
        window.scrollTo(0, top);
        turnAnimation?.cancel();
        clearTurn();
        if (frame) window.cancelAnimationFrame(frame);
        frame = 0;
        updateFromScroll();
      };
    };

    const onCue = (event: Event) => {
      const link = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>(
        "a.home-scroll-cue",
      );
      if (!link) return;
      const href = link.getAttribute("href");
      if (!href?.startsWith("#")) return;
      event.preventDefault();
      history.replaceState(null, "", href);
      const index = sections.findIndex((section) => section.id === href.slice(1));
      if (index >= 0) goToIndex(index);
    };

    const lastIndex = () => sections.length - 1;

    const lastSectionTop = () => sectionTop(sections[lastIndex()]);

    const lastSectionEnd = () => {
      const last = sections[lastIndex()];
      return Math.max(0, last.offsetTop + last.offsetHeight - window.innerHeight);
    };

    const onLastSection = () => nearestIndex() === lastIndex();

    const onWheel = (event: WheelEvent) => {
      if (reduced) return;
      if (Math.abs(event.deltaY) < 10) return;
      if (turning) {
        event.preventDefault();
        return;
      }
      if (onLastSection()) {
        const goingDown = event.deltaY > 0;
        if (goingDown && window.scrollY < lastSectionEnd() - 2) return;
        if (!goingDown && window.scrollY > lastSectionTop() + 2) return;
        event.preventDefault();
        if (!goingDown) goToIndex(lastIndex() - 1);
        return;
      }
      event.preventDefault();
      const next = nearestIndex() + (event.deltaY > 0 ? 1 : -1);
      if (next < 0 || next >= sections.length) return;
      goToIndex(next);
    };

    const onKey = (event: KeyboardEvent) => {
      if (reduced) return;
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      const down = event.key === "ArrowDown" || event.key === "PageDown";
      const up = event.key === "ArrowUp" || event.key === "PageUp";
      if (!down && !up) return;
      if (turning) {
        event.preventDefault();
        return;
      }
      if (onLastSection()) {
        if (down && window.scrollY < lastSectionEnd() - 2) {
          event.preventDefault();
          window.scrollBy(0, Math.round(window.innerHeight * 0.72));
          return;
        }
        if (up && window.scrollY > lastSectionTop() + 2) {
          event.preventDefault();
          window.scrollBy(0, -Math.round(window.innerHeight * 0.72));
          return;
        }
        event.preventDefault();
        if (up) goToIndex(lastIndex() - 1);
        return;
      }
      event.preventDefault();
      const next = nearestIndex() + (down ? 1 : -1);
      if (next < 0 || next >= sections.length) return;
      goToIndex(next);
    };

    updateFromScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    root.addEventListener("click", onCue);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      root.removeEventListener("click", onCue);
      turnAnimation?.cancel();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={ref} className="home-motion">
      {children}
    </div>
  );
}
