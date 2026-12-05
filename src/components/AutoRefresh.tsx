"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const EVERY_MS = 45_000;
const MIN_GAP_MS = 5_000;

/**
 * Keeps the lists fresh while the page is open: re-renders from the server when the tab
 * comes back into view and every 45s while it's visible, so two relatives browsing at
 * once see each other's claims. Client state (a half-typed name, scroll) is kept.
 */
export function AutoRefresh() {
  const router = useRouter();

  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < MIN_GAP_MS) return;
      last = Date.now();
      router.refresh();
    };
    const timer = window.setInterval(refresh, EVERY_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);

  return null;
}
