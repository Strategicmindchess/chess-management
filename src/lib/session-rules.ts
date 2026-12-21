import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import {
  addDays,
  startOfWeek,
  startOfMonth,
  addMonths,
  format,
} from "date-fns";

export const connections = [
  "HEAD_ASSIGNED",
  "CONNECTED",
  "HELD_NOT_CONNECTED",
  "DEMO_NOT_HELD",
] as const;
export const conversions = [
  "PENDING_DECISION",
  "CONVERTED",
  "NOT_CONVERTED",
] as const;
export const words = (text: string) =>
  text.trim().split(/\s+/).filter(Boolean).length;
// Same wording as the metric cards so dropdowns and stats match.
const names: Record<string, string> = {
  HELD_NOT_CONNECTED: "Held but not connected",
  DEMO_NOT_HELD: "Not conducted",
};
export const label = (value: string) =>
  names[value] ??
  value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

export function sessionPay(state: {
  kind: string;
  fee: number;
  completedAt: Date | null;
  connection: string | null;
  conversion: string;
}) {
  if (state.connection === "DEMO_NOT_HELD")
    return { payoutAmount: 0, payoutStatus: "Not held" };
  if (!state.completedAt)
    return { payoutAmount: 0, payoutStatus: "Not payable" };
  if (state.kind !== "DEMO")
    return { payoutAmount: state.fee, payoutStatus: "Earned" };
  const converted = Number(process.env.DEMO_CONVERTED_FEE?.trim() || 400);
  if (!Number.isSafeInteger(converted) || converted < 0)
    throw new Error("Invalid converted demo fee");
  return {
    payoutAmount: state.conversion === "CONVERTED" ? converted : state.fee,
    payoutStatus:
      state.conversion === "PENDING_DECISION" ? "Provisional" : "Earned",
  };
}

export const zone = "Asia/Kolkata";
export function dateRange(
  period: string,
  from: string,
  to: string,
  now = new Date(),
) {
  const today = new Date(formatInTimeZone(now, zone, "yyyy-MM-dd") + "T00:00");
  let start = today,
    end = addDays(today, 1);
  if (period === "week") {
    start = startOfWeek(today, { weekStartsOn: 1 });
    end = addDays(start, 7);
  } else if (period === "month") {
    start = startOfMonth(today);
    end = addMonths(start, 1);
  } else if (period === "custom") {
    start = new Date(from + "T00:00");
    end = addDays(new Date(to + "T00:00"), 1);
    if (!(end > start)) return undefined;
  } else if (period !== "day") return undefined;
  const midnight = (date: Date) =>
    fromZonedTime(format(date, "yyyy-MM-dd") + "T00:00", zone);
  return { gte: midnight(start), lt: midnight(end) };
}
