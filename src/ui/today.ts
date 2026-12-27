import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { localDate } from './format';

/** Often enough to notice midnight on a screen left on. */
const CHECK_MS = 60_000;

function watch(onChange: () => void) {
  const timer = setInterval(onChange, CHECK_MS);
  // Timers stop while a phone or laptop sleeps, so coming back checks at once.
  document.addEventListener('visibilitychange', onChange);
  window.addEventListener('focus', onChange);
  window.addEventListener('pageshow', onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onChange);
    window.removeEventListener('focus', onChange);
    window.removeEventListener('pageshow', onChange);
  };
}

/**
 * Today's date, which redraws whatever uses it when the day changes. The Shell uses it, and
 * every screen inside redraws with it, so an app left open overnight doesn't stay on yesterday.
 */
export const useToday = () => useSyncExternalStore(watch, () => localDate());

/**
 * A choice that starts at `current`, such as this month, and moves on with it. Once something
 * else is picked, it stays there.
 */
export function useFollowing<T extends string | number>(current: T) {
  const [value, setValue] = useState(current);
  const [seen, setSeen] = useState(current);
  if (seen !== current) {
    setSeen(current);
    if (value === seen) setValue(current);
  }
  return [value, setValue] as const;
}

/** Moves a new entry's date on when the day changes, unless another date was chosen. */
export function useDateMovesOn(today: string, date: string, move: (() => void) | null) {
  const day = useRef(today);
  useEffect(() => {
    const before = day.current;
    if (before === today) return;
    day.current = today;
    if (date === before) move?.();
  }, [date, move, today]);
}
