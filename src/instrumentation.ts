/**
 * Runs once when the server starts. Keeps SMC tournaments moving on their own
 * (start on time, end games on time, pair the next round), even when nobody
 * has a tournament page open. The tick is cheap when nothing is happening.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.SWISS_TICK === "off") return;
  const { tick } = await import("@/lib/tournaments/service");
  const g = globalThis as unknown as { __smcSwissTimer?: ReturnType<typeof setInterval> };
  if (g.__smcSwissTimer) return;
  g.__smcSwissTimer = setInterval(() => {
    tick().catch((e) => console.error("[swiss] tick failed:", e instanceof Error ? e.message : e));
  }, 1000);
}
