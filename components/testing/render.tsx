import type { ReactElement } from "react";
import { act, render } from "@testing-library/react";
import { vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { I18nProvider, type Locale } from "@/lib/i18n";
import ToastProvider from "@/components/Toaster";

// Renders a component the way the app does: inside the language provider and
// the toast provider. Returns a `user` that clicks and types like a person.
// `fakeTimers`: debounces, toasts and delays are driven by `advance(ms)` instead
// of the clock (restored after each test by the setup file).
export function renderApp(ui: ReactElement, { locale = "tr", fakeTimers = false }: { locale?: Locale; fakeTimers?: boolean } = {}) {
  if (fakeTimers) vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  const user = userEvent.setup(fakeTimers ? { advanceTimers: (ms) => void vi.advanceTimersByTime(ms) } : {});
  const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const view = render(
    <I18nProvider initialLocale={locale}>
      <ToastProvider>{ui}</ToastProvider>
    </I18nProvider>,
  );
  return { user, advance, ...view };
}

export { userEvent };
