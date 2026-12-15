import { requireUser } from "@/server/auth/require-user";
import { listAudit } from "@/server/audit/audit-log";
import { getPrisma } from "@/server/db/prisma";

const formatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
});

// Account audit trail: sign-ins, failed sign-ins and settings changes.
// Project changes stay in Insights → Activity.
export default async function AuditLogPage() {
  const user = await requireUser("/app/settings/audit");
  const entries = await listAudit(getPrisma(), user.id, 200);
  return (
    <div className="max-w-3xl">
      <header>
        <p className="text-secondary text-sm">Settings</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">Audit log</h1>
        <p className="text-secondary mt-3">
          The last 200 sign-ins and settings changes on this account. Content
          changes are in Insights → Activity.
        </p>
      </header>
      {entries.length ? (
        <ol className="border-default bg-surface rounded-card mt-6 divide-y border">
          {entries.map((entry) => (
            <li
              className="flex flex-wrap justify-between gap-2 p-4 text-sm"
              key={entry.id}
            >
              <span>
                <span className="font-semibold">{entry.summary}</span>
                <span className="text-secondary"> · {entry.kind}</span>
              </span>
              <time
                className="text-secondary"
                dateTime={entry.createdAt.toISOString()}
              >
                {formatter.format(entry.createdAt)}
              </time>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-secondary mt-6">Nothing recorded yet.</p>
      )}
    </div>
  );
}
