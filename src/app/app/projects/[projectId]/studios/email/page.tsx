import { parseContactsCsv, simulateSend } from "@/domain/email-crm/email-crm";
import {
  field,
  Panel,
  primaryButton,
  StudioHeader,
} from "@/features/studios/studio-ui";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";

const SAMPLE = `email,name,consent_at,consent_source,opted_out_at,tags
ana@example.pt,Ana,2026-11-02,shop form,,newsletter
rui@example.pt,Rui,,,,newsletter
marta@example.pt,Marta,2026-10-01,event,2026-12-01,newsletter
ANA@example.pt,Ana again,2026-11-02,shop form,,newsletter
not-an-email,X,2026-11-02,form,,newsletter
joao@example.pt,João,2026-09-09,form,,newsletter
blocked@example.pt,B,2026-09-09,form,,newsletter`;

const REASONS = {
  no_consent: "No recorded consent",
  opted_out: "Opted out",
  suppressed: "On the suppression list",
  invalid_email: "Not a valid address",
  duplicate: "Repeated address",
} as const;

export default async function EmailPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const { project } = await requireProjectOwner(projectId);
  const emails = await getPrisma().contentItem.findMany({
    where: {
      projectId,
      module: "COPY",
      type: { in: ["MARKETING_EMAIL", "NEWSLETTER"] },
    },
    select: { id: true, title: true, status: true },
    take: 30,
  });
  const csv = typeof query.csv === "string" ? query.csv : SAMPLE;
  const suppression =
    typeof query.suppression === "string"
      ? query.suppression
      : "blocked@example.pt";
  const tag = typeof query.tag === "string" ? query.tag : "newsletter";
  const itemId = typeof query.item === "string" ? query.item : "";
  const item = emails.find((e) => e.id === itemId);
  const result =
    query.csv !== undefined
      ? simulateSend(parseContactsCsv(csv), {
          suppression: suppression.split(/[\s,;]+/).filter(Boolean),
          ...(tag ? { tag } : {}),
        })
      : null;
  return (
    <div className="max-w-5xl">
      <StudioHeader
        phases="36"
        projectId={projectId}
        projectName={project.name}
        title="Email send check"
      >
        A simulated send from a contact list. Contacts without recorded consent,
        who opted out, are on the suppression list, are invalid or repeated are
        left out, each with the reason. No email is sent and the list is not
        stored.
      </StudioHeader>
      <form className="mt-6 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold sm:col-span-2">
          Contacts (CSV: email, name, consent_at, consent_source, opted_out_at,
          tags separated by ;)
          <textarea
            className={`${field} font-mono text-xs`}
            defaultValue={csv}
            name="csv"
            rows={8}
          />
        </label>
        <label className="text-sm font-semibold">
          Suppression list
          <input
            className={field}
            defaultValue={suppression}
            name="suppression"
          />
        </label>
        <label className="text-sm font-semibold">
          Only contacts tagged
          <input className={field} defaultValue={tag} name="tag" />
        </label>
        {emails.length ? (
          <label className="text-sm font-semibold sm:col-span-2">
            Email to send
            <select className={field} defaultValue={itemId} name="item">
              <option value="">—</option>
              {emails.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title} ({e.status.toLowerCase()})
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div>
          <button className={primaryButton}>Simulate the send</button>
        </div>
      </form>
      {result ? (
        <div className="grid gap-x-6 md:grid-cols-2">
          <Panel title={`Would be sent to ${result.summary.sent}`}>
            {item ? (
              <p className="text-secondary mb-2 text-sm">
                “{item.title}”
                {item.status !== "APPROVED" && item.status !== "PUBLISHED"
                  ? " — not approved yet, so a real send would wait."
                  : ""}
              </p>
            ) : null}
            <ul className="space-y-1 text-sm">
              {result.recipients.map((c) => (
                <li key={c.email}>
                  {c.email}{" "}
                  <span className="text-secondary">
                    · consent {c.consent?.at} ({c.consent?.source})
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title={`Left out: ${result.summary.excluded}`}>
            <ul className="space-y-1 text-sm">
              {result.excluded.map((c, i) => (
                <li key={`${c.email}-${i}`}>
                  {c.email}{" "}
                  <span className="text-secondary">· {REASONS[c.reason]}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      ) : null}
    </div>
  );
}
