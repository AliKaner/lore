import { createRef, type ReactElement } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { screen } from "@testing-library/react";
import TypewriterStage from "@/components/TypewriterStage";
import ToastProvider from "@/components/Toaster";
import { renderApp } from "@/components/testing/render";
import { I18nProvider } from "@/lib/i18n";
import { playKey, preloadSound } from "@/lib/typingSounds";
import type { WritingModes } from "@/lib/writingModes";

vi.mock("@/lib/typingSounds", () => ({ playKey: vi.fn(), preloadSound: vi.fn() }));

const base: WritingModes = {
  typewriter: true,
  focus: false,
  sound: "none",
  volume: 0.6,
  complete: true,
  spell: true,
  poetry: true,
  arcade: false,
  editorial: false,
  zen: false,
  stage: "night",
  stageMinutes: 15,
};

// What rerender() needs to put the stage back inside the app's providers.
const inApp = (ui: ReactElement) => (
  <I18nProvider initialLocale="tr">
    <ToastProvider>{ui}</ToastProvider>
  </I18nProvider>
);

// A text column 400px wide, starting 100px from the left of the screen.
function column() {
  const element = document.createElement("div");
  element.getBoundingClientRect = () => ({ left: 100, right: 500, top: 0, bottom: 0, width: 400, height: 0, x: 100, y: 0, toJSON: () => ({}) });
  const ref = createRef<HTMLElement>();
  ref.current = element;
  return ref;
}

function open(modes: Partial<WritingModes> = {}, { words = 0, caret = null, fakeTimers = false }: { words?: number; caret?: { left: number; top: number } | null; fakeTimers?: boolean } = {}) {
  const onChange = vi.fn();
  const onExit = vi.fn();
  const view = renderApp(<TypewriterStage modes={{ ...base, ...modes }} onChange={onChange} words={words} caret={caret} columnRef={column()} onExit={onExit} />, { fakeTimers });
  return { ...view, onChange, onExit };
}

beforeEach(() => {
  vi.useRealTimers();
  vi.mocked(playKey).mockClear();
  vi.mocked(preloadSound).mockClear();
});

describe("the dock", () => {
  test("is a labelled toolbar with the scene, the sound, the timer and the way out", () => {
    open();
    expect(screen.getByRole("toolbar", { name: "Daktilo araçları" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fon: Gece" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Yazma sesini aç" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Oturumu başlat" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Daktilo modundan çık" })).toBeInTheDocument();
  });

  test("the scene button names the scene that is on and moves to the next", async () => {
    const { user, onChange } = open({ stage: "dusk" });
    await user.click(screen.getByRole("button", { name: "Fon: Alacakaranlık" }));
    expect(onChange).toHaveBeenCalledWith({ stage: "day" });
  });

  test("the way out calls onExit", async () => {
    const { user, onExit } = open();
    await user.click(screen.getByRole("button", { name: "Daktilo modundan çık" }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});

describe("sound", () => {
  test("turning it on picks the typewriter sound and loads it", async () => {
    const { user, onChange } = open();
    await user.click(screen.getByRole("button", { name: "Yazma sesini aç" }));
    expect(onChange).toHaveBeenCalledWith({ sound: "daktilo" });
    expect(preloadSound).toHaveBeenCalledWith("daktilo");
  });

  test("turning it off is silence, and the volume slider goes with it", async () => {
    const { user, onChange } = open({ sound: "daktilo" });
    expect(screen.getByRole("slider", { name: "Ses düzeyi" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Yazma sesini kapat" }));
    expect(onChange).toHaveBeenCalledWith({ sound: "none" });
  });

  test("there is no volume slider while the sound is off", () => {
    open({ sound: "none" });
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });
});

describe("the session timer", () => {
  test("shows the session length, and pressing it steps to the next length", async () => {
    const { user, onChange } = open({ stageMinutes: 15 });
    const time = screen.getByRole("button", { name: /15:00/u });
    await user.click(time);
    expect(onChange).toHaveBeenCalledWith({ stageMinutes: 25 });
  });

  test("starting counts down, pausing holds the time, resuming goes on", async () => {
    const { user, advance } = open({ stageMinutes: 5 }, { fakeTimers: true });
    await user.click(screen.getByRole("button", { name: "Oturumu başlat" }));
    advance(61_000);
    expect(screen.getByText("03:59")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Duraklat" }));
    advance(30_000);
    expect(screen.getByText("03:59")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sürdür" }));
    advance(60_000);
    expect(screen.getByText("02:59")).toBeInTheDocument();
  });

  test("the length cannot be changed while a session runs, and a reset brings it back", async () => {
    const { user, advance } = open({ stageMinutes: 5 }, { fakeTimers: true });
    await user.click(screen.getByRole("button", { name: "Oturumu başlat" }));
    advance(10_000);
    expect(screen.getByRole("button", { name: /04:50/u })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Oturumu sıfırla" }));
    expect(screen.getByRole("button", { name: /05:00/u })).toBeEnabled();
  });

  test("when the time is up it says how many words were written, and rings the bell with sound on", async () => {
    const onChange = vi.fn();
    const onExit = vi.fn();
    const ref = column();
    const { user, advance, rerender } = renderApp(
      <TypewriterStage modes={{ ...base, stageMinutes: 5, sound: "daktilo" }} onChange={onChange} words={100} caret={null} columnRef={ref} onExit={onExit} />,
      { fakeTimers: true },
    );
    await user.click(screen.getByRole("button", { name: "Oturumu başlat" }));
    // Forty more words come out during the session.
    rerender(inApp(<TypewriterStage modes={{ ...base, stageMinutes: 5, sound: "daktilo" }} onChange={onChange} words={140} caret={null} columnRef={ref} onExit={onExit} />));
    advance(5 * 60_000 + 500);
    expect(screen.getByText("Süre doldu")).toBeInTheDocument();
    expect(screen.getByText("40")).toBeInTheDocument();
    expect(playKey).toHaveBeenCalledWith("daktilo", "enter", expect.any(Number));
    await user.click(screen.getByRole("button", { name: "Tamam" }));
    expect(screen.queryByText("Süre doldu")).not.toBeInTheDocument();
  });

  test("with the sound off the bell stays quiet", async () => {
    const { user, advance } = open({ stageMinutes: 5, sound: "none" }, { fakeTimers: true });
    await user.click(screen.getByRole("button", { name: "Oturumu başlat" }));
    advance(5 * 60_000 + 500);
    expect(screen.getByText("Süre doldu")).toBeInTheDocument();
    expect(playKey).not.toHaveBeenCalled();
  });
});

describe("the carriage", () => {
  test("stands at the left margin with no caret, and follows the caret across the column", () => {
    const { container, rerender } = open();
    const carriage = () => container.querySelector<HTMLElement>(".stage-carriage")!;
    expect(carriage().style.left).toBe("0%");
    rerender(inApp(<TypewriterStage modes={base} onChange={vi.fn()} words={0} caret={{ left: 300, top: 200 }} columnRef={column()} onExit={vi.fn()} />));
    // 200px into a 400px column is halfway.
    expect(carriage().style.left).toBe("50%");
  });
});
