"use client";

import { useEffect, useEffectEvent, useState, type RefObject } from "react";
import { Minimize2, Moon, Pause, Play, RotateCcw, Sun, Sunset, Volume2, VolumeX } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { playKey, preloadSound } from "@/lib/typingSounds";
import { STAGES, carriageFraction, clockText, nextSessionMinutes, nextStage, sessionProgress, type StageId } from "@/lib/typewriter";
import type { WritingModes } from "@/lib/writingModes";
import { buttonPrimary, buttonSmall } from "@/lib/ui";

// The Daktilo writing mode as a scene: a backdrop behind the paper, a lamp
// over the line being typed, a rail under it with a carriage that follows the
// caret, and a dock with the scene, the sound and a session timer. The paper
// itself is the writing screen's own sheet (components/ChapterForm.tsx), set
// in the typewriter's face; app/globals.css draws all of it.

const SCENE_ICON: Record<StageId, typeof Moon> = { night: Moon, dusk: Sunset, day: Sun };

// A running session, or a paused one (no end time, the time left kept).
type Session = { total: number; startWords: number; endsAt: number | null; left: number };

const dockButton = "stage-btn inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg [&>svg]:size-[1.125rem]";

// Where the text column is on the screen, so the rail can measure the carriage.
function useColumnBounds(ref: RefObject<HTMLElement | null>) {
  const [bounds, setBounds] = useState({ left: 0, right: 0 });
  useEffect(() => {
    const measure = () => {
      const rect = ref.current?.getBoundingClientRect();
      if (!rect) return;
      setBounds((prev) => (Math.abs(prev.left - rect.left) < 0.5 && Math.abs(prev.right - rect.right) < 0.5 ? prev : { left: rect.left, right: rect.right }));
    };
    const observer = new ResizeObserver(measure);
    if (ref.current) observer.observe(ref.current);
    window.addEventListener("resize", measure);
    void document.fonts?.ready.then(measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref]);
  return bounds;
}

export default function TypewriterStage({
  modes,
  onChange,
  words,
  caret,
  columnRef,
  onExit,
}: {
  modes: WritingModes;
  onChange: (patch: Partial<WritingModes>) => void;
  words: number;
  // Where the caret is on the screen.
  caret: { left: number; top: number } | null;
  // The text column the rail's ruler spans.
  columnRef: RefObject<HTMLElement | null>;
  onExit: () => void;
}) {
  const { t, num } = useI18n();
  const bounds = useColumnBounds(columnRef);
  const [session, setSession] = useState<Session | null>(null);
  const [now, setNow] = useState(0);
  const [done, setDone] = useState<{ words: number; minutes: number } | null>(null);

  const finish = useEffectEvent(() => {
    if (!session) return;
    setDone({ words: Math.max(0, words - session.startWords), minutes: Math.round(session.total / 60_000) });
    setSession(null);
    // The bell, unless the writer turned the sound off.
    if (modes.sound !== "none") playKey("daktilo", "enter", Math.max(modes.volume, 0.3));
  });

  const endsAt = session?.endsAt ?? null;
  useEffect(() => {
    if (endsAt === null) return;
    const timer = window.setInterval(() => {
      const at = Date.now();
      setNow(at);
      if (at >= endsAt) {
        window.clearInterval(timer);
        finish();
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [endsAt]);

  // The result card gives way after a while.
  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setDone(null), 14_000);
    return () => window.clearTimeout(timer);
  }, [done]);

  function toggleRun() {
    const at = Date.now();
    if (!session) {
      const total = modes.stageMinutes * 60_000;
      if (modes.sound !== "none") preloadSound("daktilo");
      setDone(null);
      setNow(at);
      setSession({ total, startWords: words, endsAt: at + total, left: total });
    } else if (session.endsAt !== null) {
      setSession({ ...session, endsAt: null, left: Math.max(0, session.endsAt - at) });
    } else {
      setNow(at);
      setSession({ ...session, endsAt: at + session.left });
    }
  }

  function toggleSound() {
    if (modes.sound !== "none") {
      onChange({ sound: "none" });
      return;
    }
    onChange({ sound: "daktilo" });
    preloadSound("daktilo");
    // A taste of it, so turning it on is heard.
    window.setTimeout(() => playKey("daktilo", "char", modes.volume), 60);
  }

  const running = session?.endsAt != null;
  const left = !session ? modes.stageMinutes * 60_000 : session.endsAt !== null ? Math.max(0, session.endsAt - now) : session.left;
  const progress = session ? sessionProgress(session.total, left) : 0;
  const written = session ? Math.max(0, words - session.startWords) : 0;
  const scene = STAGES.find((stage) => stage.id === modes.stage) ?? STAGES[0];
  const SceneIcon = SCENE_ICON[scene.id];
  const soundOn = modes.sound !== "none";
  const fraction = caret ? carriageFraction(caret.left, bounds.left, bounds.right) : 0;
  const columnWidth = bounds.right - bounds.left;

  return (
    <>
      <div aria-hidden="true" className="stage-backdrop" />
      <div aria-hidden="true" className="stage-lamp" />
      <div aria-hidden="true" className="stage-rail">
        <span className="stage-rail-line" />
        {columnWidth > 0 && (
          <span className="stage-ruler" style={{ left: bounds.left, width: columnWidth }}>
            <span className="stage-stop stage-stop-left" />
            <span className="stage-stop stage-stop-right" />
            <span className="stage-carriage" style={{ left: `${fraction * 100}%` }} />
          </span>
        )}
      </div>

      <div role="toolbar" aria-label={t("Daktilo araçları")} className="stage-dock">
        <button
          type="button"
          onClick={() => onChange({ stage: nextStage(modes.stage) })}
          title={t("Fon: {name}", { name: t(scene.label) })}
          aria-label={t("Fon: {name}", { name: t(scene.label) })}
          className={dockButton}
        >
          <SceneIcon aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={toggleSound}
          aria-pressed={soundOn}
          title={soundOn ? t("Yazma sesini kapat") : t("Yazma sesini aç")}
          aria-label={soundOn ? t("Yazma sesini kapat") : t("Yazma sesini aç")}
          className={dockButton}
        >
          {soundOn ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
        </button>
        {soundOn && (
          <input
            type="range"
            min={0.05}
            max={1}
            step={0.05}
            value={modes.volume}
            onChange={(event) => onChange({ volume: Number(event.target.value) })}
            onPointerUp={() => playKey(modes.sound, "char", modes.volume)}
            aria-label={t("Ses düzeyi")}
            className="stage-volume"
          />
        )}
        <span aria-hidden="true" className="stage-sep" />
        <button
          type="button"
          onClick={toggleRun}
          title={running ? t("Duraklat") : session ? t("Sürdür") : t("Oturumu başlat")}
          aria-label={running ? t("Duraklat") : session ? t("Sürdür") : t("Oturumu başlat")}
          className={dockButton}
        >
          {running ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </button>
        <button
          type="button"
          disabled={!!session}
          onClick={() => onChange({ stageMinutes: nextSessionMinutes(modes.stageMinutes) })}
          title={session ? undefined : t("Oturum süresi: {n} dk · değiştirmek için bas", { n: modes.stageMinutes })}
          className="stage-btn stage-time inline-flex h-10 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm tabular-nums"
        >
          <span aria-live="off">{clockText(left)}</span>
          {session && <span className="stage-written">+{num(written)}</span>}
        </button>
        {session && (
          <button
            type="button"
            onClick={() => setSession(null)}
            title={t("Oturumu sıfırla")}
            aria-label={t("Oturumu sıfırla")}
            className={dockButton}
          >
            <RotateCcw aria-hidden="true" />
          </button>
        )}
        <span aria-hidden="true" className="stage-sep" />
        <button type="button" onClick={onExit} title={t("Daktilo modundan çık")} aria-label={t("Daktilo modundan çık")} className={dockButton}>
          <Minimize2 aria-hidden="true" />
        </button>
      </div>

      <div aria-hidden="true" className="stage-progress" data-on={session ? "true" : "false"}>
        <span style={{ width: `${progress * 100}%` }} />
      </div>

      {done && (
        <div role="status" className="stage-done menu-pop">
          <p className="stage-done-label">{t("Süre doldu")}</p>
          <p className="stage-done-number">{num(done.words)}</p>
          <p className="stage-done-note">{t("{m} dakikada yazdığın kelime", { m: done.minutes })}</p>
          <button type="button" onClick={() => setDone(null)} className={`${buttonPrimary} ${buttonSmall} mt-4`}>
            {t("Tamam")}
          </button>
        </div>
      )}
    </>
  );
}
