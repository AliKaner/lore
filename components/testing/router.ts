import { vi } from "vitest";

// What the app router was asked to do, and where the page is.
export const router = {
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
};
export const navigation = { pathname: "/", search: "" };

export function resetRouter() {
  Object.values(router).forEach((fn) => fn.mockReset());
  navigation.pathname = "/";
  navigation.search = "";
}
