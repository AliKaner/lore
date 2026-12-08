import { useEffect, useState } from "react";

// A value that follows `value` only once it has stopped changing for `delay`
// ms: type fast and the search runs once, not on every key.
export function useDebounce<T>(value: T, delay = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
