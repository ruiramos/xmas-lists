"use client";

import { useCallback, useSyncExternalStore } from "react";

const KEY = "xmas-gifter-name";
const listeners = new Set<() => void>();

function read() {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

/** Remembers the gifter's name in this browser so they only type it once. */
export function useGifterName() {
  const name = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => "",
  );
  const setName = useCallback((value: string) => {
    try {
      localStorage.setItem(KEY, value.trim());
    } catch {}
    listeners.forEach((l) => l());
  }, []);
  return [name, setName] as const;
}
