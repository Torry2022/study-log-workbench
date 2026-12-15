"use client";

import { useEffect, useState } from "react";
import type { ThemePreference } from "../components/QuickSettings";

export function useTheme(storageKey = "study-log-theme") {
  const [preference, setPreference] = useState<ThemePreference>(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      return stored === "dark" || stored === "light" ? stored : "system";
    } catch { return "system"; }
  });
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    typeof document !== "undefined" && document.documentElement.dataset.theme === "dark" ? "dark" : "light");

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    let timer: number | undefined;
    function update() {
      const next = preference === "dark" || (preference === "system" && media.matches) ? "dark" : "light";
      if (root.dataset.theme && root.dataset.theme !== next && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        root.classList.add("theme-transitioning");
        void root.offsetWidth;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => root.classList.remove("theme-transitioning"), 260);
      }
      setTheme(next);
      root.dataset.theme = next;
    }
    update();
    media.addEventListener("change", update);
    return () => {
      media.removeEventListener("change", update);
      window.clearTimeout(timer);
      root.classList.remove("theme-transitioning");
    };
  }, [preference]);

  function chooseTheme(value: ThemePreference) {
    setPreference(value);
    try { localStorage.setItem(storageKey, value); } catch { /* Keep the in-memory preference. */ }
  }
  return { theme, preference, chooseTheme };
}
