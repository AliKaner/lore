import { useEffect, useState } from "react";
import { vi } from "vitest";
import { getFunctionName, type FunctionReference } from "convex/server";

// A tiny stand-in for the `convex/react` hooks, for component tests. It is a
// registry keyed by the function's name ("books:get"): a test says what a query
// answers, and which mutations/actions exist, and then asserts on the calls the
// component made. There is no backend behind it — whatever the test registers
// is what the component sees.
//
// A query nobody registered throws, so a component reading something the test
// did not plan for fails loudly instead of rendering "loading" forever.
// `undefined` is Convex's "still loading"; register `null` for "not found".

type Args = Record<string, unknown>;
type Answer = unknown | ((args: Args) => unknown);
type Handler = (args: Args) => unknown;

const queries = new Map<string, Answer>();
const handlers = new Map<string, Handler>();
const calls: { name: string; args: Args }[] = [];
const listeners = new Set<() => void>();
let auth = { isLoading: false, isAuthenticated: false };

export const nameOf = (ref: FunctionReference<"query" | "mutation" | "action", "public" | "internal">) =>
  getFunctionName(ref);

function notify() {
  listeners.forEach((listener) => listener());
}

export const fake = {
  reset() {
    queries.clear();
    handlers.clear();
    calls.length = 0;
    auth = { isLoading: false, isAuthenticated: false };
  },
  // What a query answers; a function gets the arguments the component passed.
  query(ref: FunctionReference<"query">, answer: Answer) {
    queries.set(nameOf(ref), answer);
    notify();
  },
  // What a mutation or action does when called (default: resolves undefined).
  handle(ref: FunctionReference<"mutation" | "action">, handler: Handler) {
    handlers.set(nameOf(ref), handler);
  },
  setAuth(next: Partial<typeof auth>) {
    auth = { ...auth, ...next };
    notify();
  },
  // Every mutation/action the component called, in order.
  called(ref?: FunctionReference<"mutation" | "action">) {
    const name = ref ? nameOf(ref) : null;
    return calls.filter((call) => name === null || call.name === name);
  },
};

function answer(name: string, args: Args) {
  if (!queries.has(name)) throw new Error(`Test did not register query ${name}`);
  const value = queries.get(name);
  return typeof value === "function" ? (value as (a: Args) => unknown)(args) : value;
}

function useRegistryVersion() {
  // Re-render when the test changes an answer after mount.
  const [, set] = useState(0);
  useEffect(() => {
    const listener = () => set((n: number) => n + 1);
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, []);
}

export function useQuery(ref: FunctionReference<"query">, args?: Args | "skip") {
  useRegistryVersion();
  if (args === "skip") return undefined;
  return answer(nameOf(ref), args ?? {});
}

export function usePaginatedQuery(ref: FunctionReference<"query">, args: Args | "skip") {
  useRegistryVersion();
  if (args === "skip") return { results: [], status: "LoadingFirstPage", loadMore: vi.fn() };
  const value = answer(nameOf(ref), args) as { results: unknown[]; status?: string } | undefined;
  if (value === undefined) return { results: [], status: "LoadingFirstPage", loadMore: vi.fn() };
  return { status: "Exhausted", loadMore: vi.fn(), ...value };
}

function call(name: string, args: Args) {
  calls.push({ name, args });
  return Promise.resolve(handlers.get(name)?.(args));
}

export function useMutation(ref: FunctionReference<"mutation">) {
  const name = nameOf(ref);
  return Object.assign((args: Args = {}) => call(name, args), { withOptimisticUpdate: () => (args: Args = {}) => call(name, args) });
}

export function useAction(ref: FunctionReference<"action">) {
  const name = nameOf(ref);
  return (args: Args = {}) => call(name, args);
}

export function useConvexAuth() {
  useRegistryVersion();
  return auth;
}

export function useConvexConnectionState() {
  return { isWebSocketConnected: true, hasEverConnected: true };
}

// Imperative client, as `useConvex()` gives it: queries answer from the
// registry, mutations and actions are recorded like the hooks' are.
export function useConvex() {
  return {
    query: (ref: FunctionReference<"query">, args: Args = {}) => Promise.resolve(answer(nameOf(ref), args)),
    mutation: (ref: FunctionReference<"mutation">, args: Args = {}) => call(nameOf(ref), args),
    action: (ref: FunctionReference<"action">, args: Args = {}) => call(nameOf(ref), args),
  };
}
