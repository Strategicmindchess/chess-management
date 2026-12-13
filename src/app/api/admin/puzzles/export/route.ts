import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import {
  currentMonthKey,
  getBatchReport,
  getDifficultyReport,
  getMonthlyReport,
  getStudentReport,
  isMonthKey,
} from "@/lib/puzzles/admin-analytics";

export const dynamic = "force-dynamic";

// GET /api/admin/puzzles/export?report=monthly|students|batches|difficulty&scope=2026-12|all&format=csv|xlsx
export async function GET(req: NextRequest) {
  try {
    await requireRole([Role.ADMIN]);
  } catch (err: any) {
    if (err?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = new URL(req.url).searchParams;
  const report = sp.get("report") ?? "monthly";
  const rawScope = sp.get("scope");
  const scope = rawScope === "all" ? "all" : isMonthKey(rawScope) ? rawScope : currentMonthKey();
  const format = sp.get("format") === "xlsx" ? "xlsx" : "csv";

  let rows: Record<string, string | number>[] = [];
  let sheet = "Report";
  if (report === "monthly") {
    const month = isMonthKey(rawScope) ? rawScope : currentMonthKey();
    const r = await getMonthlyReport(month);
    sheet = `Leaderboard ${r.month}`;
    rows = r.leaderboard.map((x) => ({
      Rank: x.rank,
      Student: x.name,
      Points: x.points,
      "Unique correct solves": x.uniqueSolves,
      Attempts: x.attempts,
      Correct: x.correct,
      Incorrect: x.incorrect,
      "Accuracy %": x.accuracy,
      "Active days": x.activeDays,
    }));
  } else if (report === "students") {
    sheet = "Students";
    rows = (await getStudentReport(scope)).map((x) => ({
      Student: x.name,
      Email: x.email,
      Batches: x.batches,
      Points: x.points,
      "Unique correct solves": x.uniqueSolves,
      Attempts: x.attempts,
      Correct: x.correct,
      Incorrect: x.incorrect,
      "Accuracy %": x.accuracy,
      "Active days": x.activeDays,
    }));
  } else if (report === "batches") {
    sheet = "Batches";
    rows = (await getBatchReport(scope)).map((x) => ({
      Batch: x.batch,
      Code: x.code,
      Students: x.students,
      "Active solvers": x.activeSolvers,
      Attempts: x.attempts,
      Correct: x.correct,
      Incorrect: x.incorrect,
      "Accuracy %": x.accuracy,
      Points: x.points,
      "Avg points / student": x.avgPoints,
    }));
  } else if (report === "difficulty") {
    sheet = "Difficulty";
    rows = (await getDifficultyReport(scope)).map((x) => ({
      Level: x.level,
      "Rating range": x.ratingRange,
      "Base points": x.basePoints,
      "Puzzles available": x.puzzlesAvailable,
      Attempts: x.attempts,
      Correct: x.correct,
      Incorrect: x.incorrect,
      "Accuracy %": x.accuracy,
      Points: x.points,
    }));
  } else {
    return NextResponse.json({ error: "Unknown report" }, { status: 400 });
  }

  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: "No data for this period" }]);
  const name = `smc-puzzles-${report}-${scope}`;
  if (format === "csv") {
    return new NextResponse("﻿" + XLSX.utils.sheet_to_csv(ws), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}.csv"`,
      },
    });
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet.slice(0, 31));
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}.xlsx"`,
    },
  });
}
