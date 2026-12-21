import {
  linkReport,
  pageLinks,
  type SiteBrief,
  sitePlanFromBrief,
} from "@/domain/site-plan/site-plan";
import { WebsiteDocumentV1Schema } from "@/domain/website-studio/website-document";
import {
  Check,
  field,
  Notice,
  Panel,
  primaryButton,
  StudioHeader,
} from "@/features/studios/studio-ui";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";

const PAGES = [
  "about",
  "services",
  "products",
  "pricing",
  "faq",
  "blog",
  "contact",
] as const;
type PageKey = (typeof PAGES)[number];

export default async function SitePlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const { project } = await requireProjectOwner(projectId);
  const brief = await getPrisma().projectBrief.findUnique({
    where: { projectId },
    select: { data: true },
  });
  const data = (brief?.data ?? {}) as Record<
    string,
    Record<string, unknown> | undefined
  >;
  const text = (v: unknown, fallback: string) =>
    typeof v === "string" && v.trim() ? v : fallback;
  const asked = ([] as string[])
    .concat(query.page ?? [])
    .filter((p): p is PageKey => (PAGES as readonly string[]).includes(p));
  const siteBrief: SiteBrief = {
    brandName: text(data.project?.brandName, project.name),
    productOrService: text(data.project?.productOrService, "What we offer"),
    valueProposition: text(data.audience?.valueProposition, ""),
    desiredCustomerAction: text(
      data.objective?.desiredCustomerAction,
      "Get in touch",
    ),
    ...(asked.length ? { selectedPages: asked } : {}),
  };
  const { document, menu } = sitePlanFromBrief(siteBrief);
  // Extra pages typed here: "/path | text with [links](/target)".
  const extra = String(typeof query.extra === "string" ? query.extra : "")
    .split(/\r?\n/)
    .map((line) => /^\s*(\/[a-z0-9-]+)\s*\|\s*(.+)$/.exec(line))
    .filter((m): m is RegExpExecArray => !!m)
    .slice(0, 20);
  const draft = structuredClone(document);
  let problem: string | null = null;
  extra.forEach((m, i) =>
    draft.pages.push({
      id: `extra-${i + 1}`,
      path: m[1]!,
      sections: [
        { id: `extra-${i + 1}-body`, type: "text", body: m[2]!.slice(0, 2000) },
      ],
    }),
  );
  const parsed = WebsiteDocumentV1Schema.safeParse(draft);
  if (!parsed.success)
    problem = parsed.error.issues[0]?.message ?? "Check the extra pages.";
  const site = parsed.success ? parsed.data : document;
  const report = linkReport(site, menu);
  return (
    <div className="max-w-5xl">
      <StudioHeader
        phases="29"
        projectId={projectId}
        projectName={project.name}
        title="Site plan"
      >
        A page map built from the brief
        {brief ? "" : " (there is no brief yet, so defaults are used)"}. The
        check follows every link from the home page and the menu, and lists
        pages nothing reaches and links to pages that do not exist.
      </StudioHeader>
      <form className="mt-6 grid gap-3">
        <fieldset className="flex flex-wrap gap-4">
          <legend className="text-sm font-semibold">Pages</legend>
          {PAGES.map((page) => (
            <label className="flex items-center gap-1 text-sm" key={page}>
              <input
                defaultChecked={
                  asked.length
                    ? asked.includes(page)
                    : ["about", "services", "faq", "contact"].includes(page)
                }
                name="page"
                type="checkbox"
                value={page}
              />{" "}
              {page}
            </label>
          ))}
        </fieldset>
        <label className="text-sm font-semibold">
          Extra pages to test, one per line: /path | text with [links](/target)
          <textarea
            className={field}
            defaultValue={
              typeof query.extra === "string"
                ? query.extra
                : "/summer-promo | Summer offers. See the [old specials](/specials)."
            }
            name="extra"
            rows={3}
          />
        </label>
        <div>
          <button className={primaryButton}>Build and check</button>
        </div>
      </form>
      <Notice message={problem ?? undefined} tone="alert" />
      <Panel title="Check">
        <ul className="space-y-1">
          <Check ok={report.orphans.length === 0}>
            {report.orphans.length
              ? `Orphan pages (nothing links to them): ${report.orphans.join(", ")}`
              : "Every page can be reached from the home page or the menu."}
          </Check>
          <Check ok={report.broken.length === 0}>
            {report.broken.length
              ? `Broken links: ${report.broken.map((b) => `${b.from} → ${b.to}`).join(", ")}`
              : "No link points at a missing page."}
          </Check>
        </ul>
      </Panel>
      <Panel title="Page map">
        <p className="text-secondary text-sm">Menu: {menu.join(" · ")}</p>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {site.pages.map((page) => (
            <li
              className="border-default rounded-control border p-3 text-sm"
              key={page.id}
            >
              <p className="font-semibold">
                {page.path}{" "}
                {page.title ? (
                  <span className="text-secondary font-normal">
                    · {page.title}
                  </span>
                ) : null}
              </p>
              <p className="text-secondary mt-1">
                Links to: {pageLinks(page).join(", ") || "nothing"}
              </p>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
