"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Board colour options shared by the Puzzles page, the dashboard puzzle card
 * and the classroom Live Board. "classic" is the original SMC board and stays
 * the default; the choice is remembered on this device.
 */
export const BOARD_THEMES = [
  { key: "wood", label: "Wood", light: "#f0cca1", dark: "#c16a37" },
  { key: "blue", label: "Blue", light: "#eae9d2", dark: "#4b7399" },
  { key: "classic", label: "Classic", light: "#f0d9b5", dark: "#b58863" },
] as const;

export type BoardThemeKey = (typeof BOARD_THEMES)[number]["key"];

const STORAGE_KEY = "smc-board-theme";
const EVENT = "smc-board-theme-change";
const DEFAULT: BoardThemeKey = "classic";

function read(): BoardThemeKey {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return BOARD_THEMES.some((t) => t.key === v) ? (v as BoardThemeKey) : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => e.key === STORAGE_KEY && cb();
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** The chosen board colours, kept in step across every board on the page. */
export function useBoardTheme(): [BoardThemeKey, (k: BoardThemeKey) => void] {
  const theme = useSyncExternalStore(subscribe, read, () => DEFAULT);
  const set = useCallback((k: BoardThemeKey) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, k);
    } catch {
      /* private mode: keep it for this page only */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [theme, set];
}

/** Class name that paints a chessground board in the chosen colours. */
export const boardThemeClass = (k: BoardThemeKey) => (k === "classic" ? "" : `smc-board-${k}`);

/** Three small two-tone swatches to pick the board colours. */
export function BoardThemePicker({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useBoardTheme();
  return (
    <div role="radiogroup" aria-label="Board colours" className={`flex items-center gap-2 ${className}`}>
      <span className="text-[13px] font-semibold text-[#5c5148]">Board</span>
      {BOARD_THEMES.map((t) => (
        <button
          key={t.key}
          type="button"
          role="radio"
          aria-checked={theme === t.key}
          aria-label={`${t.label} board`}
          title={`${t.label} board`}
          onClick={() => setTheme(t.key)}
          className={`grid h-8 w-8 grid-cols-2 overflow-hidden rounded-lg transition ${
            theme === t.key ? "ring-2 ring-[#c8892a] ring-offset-2 ring-offset-[#fbf6ee]" : "ring-1 ring-[#e3d8c9] hover:ring-[#c8892a]/60"
          }`}
        >
          <span style={{ background: t.light }} />
          <span style={{ background: t.dark }} />
          <span style={{ background: t.dark }} />
          <span style={{ background: t.light }} />
        </button>
      ))}
    </div>
  );
}
