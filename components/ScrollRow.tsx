"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "@/lib/i18n";

// A row of tools that scrolls sideways when they don't fit. An arrow on a side
// says there is more that way; at either end that side's arrow is gone.
export default function ScrollRow({ children, className = "" }: { children: ReactNode; className?: string }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setMore((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    // The row itself and what is in it can both change width.
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, []);

  const go = (direction: 1 | -1) => box.current?.scrollBy({ left: direction * box.current.clientWidth * 0.7, behavior: "smooth" });
  const arrow = "absolute inset-y-0 z-10 flex w-9 items-center from-surface from-60% to-transparent text-muted transition-colors hover:text-foreground";

  return (
    <div className={`relative ${className}`}>
      <div ref={box} className="overflow-x-auto [scrollbar-width:none]">
        {children}
      </div>
      {more.left && (
        <button type="button" onClick={() => go(-1)} aria-label={t("Sola kaydır")} title={t("Sola kaydır")} className={`${arrow} left-0 justify-start bg-gradient-to-r`}>
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
      {more.right && (
        <button type="button" onClick={() => go(1)} aria-label={t("Sağa kaydır")} title={t("Sağa kaydır")} className={`${arrow} right-0 justify-end bg-gradient-to-l`}>
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
