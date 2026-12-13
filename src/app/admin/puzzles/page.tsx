import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { getPuzzleSettings } from "@/lib/puzzles/service";
import {
  currentMonthKey,
  getAuditLog,
  getBatchReport,
  getDifficultyReport,
  getMonthlyReport,
  getOverview,
  getStudentReport,
  isMonthKey,
} from "@/lib/puzzles/admin-analytics";
import { PuzzleAdminClient } from "@/components/puzzles/puzzle-admin-client";

export const dynamic = "force-dynamic";

const TABS = ["overview", "monthly", "difficulty", "students", "batches", "controls"] as const;
type Tab = (typeof TABS)[number];

export default async function AdminPuzzlesPage({ searchParams }: { searchParams: Promise<{ tab?: string; scope?: string }> }) {
  await requireRole([Role.ADMIN]);
  const sp = await searchParams;
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "overview";
  // Month (YYYY-MM) or "all". Monthly report always needs a month.
  const scope = sp.scope === "all" ? "all" : isMonthKey(sp.scope) ? sp.scope : currentMonthKey();
  const month = isMonthKey(scope) ? scope : currentMonthKey();

  const [settings, overview, data] = await Promise.all([
    getPuzzleSettings(),
    getOverview(scope),
    (async () => {
      switch (tab) {
        case "monthly":
          return { monthly: await getMonthlyReport(month) };
        case "difficulty":
          return { difficulty: await getDifficultyReport(scope) };
        case "students":
          return { students: await getStudentReport(scope) };
        case "batches":
          return { batches: await getBatchReport(scope) };
        case "controls":
          return { audit: await getAuditLog(40), students: await getStudentReport("all") };
        default:
          return { difficulty: await getDifficultyReport(scope) };
      }
    })(),
  ]);

  return (
    <PuzzleAdminClient
      tab={tab}
      scope={scope}
      settings={settings}
      overview={overview}
      monthly={data.monthly ?? null}
      difficulty={data.difficulty ?? null}
      students={data.students ?? null}
      batches={data.batches ?? null}
      audit={data.audit ?? null}
    />
  );
}
