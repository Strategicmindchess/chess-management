"use client";

import type { ReactNode } from "react";

// The site uses the light SMC theme only. Dark mode was removed; this
// provider is kept so existing imports keep working.
export function ThemeProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
