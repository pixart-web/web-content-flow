import { parsePeriod, toCsv } from "@/domain/insights/periods";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { getInsights } from "@/server/services/insights-service";

// Insights as CSV: one row per project plus the totals and the activity.
export async function GET(request: Request) {
  const user = await requireUser("/app/insights");
  const url = new URL(request.url);
  const days = parsePeriod(url.searchParams.get("period"));
  const projectId = url.searchParams.get("project") ?? undefined;
  const insights = await getInsights(getPrisma(), {
    userId: user.id,
    projectId,
    days,
  });
  const rows: (string | number | null)[][] = [
    ["Metric", "Current", "Previous", "Change %"],
    ...(
      [
        ["Content created", insights.created],
        ["Approved", insights.approved],
        ["Published", insights.published],
        ["Generation jobs", insights.generations],
      ] as const
    ).map(([label, value]) => [
      label,
      value.current,
      value.previous,
      value.change,
    ]),
    [],
    [
      "Project",
      "Pieces",
      "In review",
      "Approved",
      "Published",
      "Last activity",
    ],
    ...insights.projects.map((project) => [
      project.name,
      project.items,
      project.waiting,
      project.approved,
      project.published,
      project.lastActivity.toISOString(),
    ]),
    [],
    ["When", "Project", "Type", "Event"],
    ...insights.activity.map((entry) => [
      entry.at.toISOString(),
      entry.projectName,
      entry.kind,
      entry.summary,
    ]),
  ];
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="insights-${days}d.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
