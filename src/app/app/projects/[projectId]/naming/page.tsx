import { compareNames } from "@/domain/naming/name-comparison";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";

// Fase 08: compare up to three candidate names against this project's
// brief. Nothing is stored; availability checks stay with the owner.
export default async function NamingPage({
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
  const data = (brief?.data ?? {}) as {
    project?: Record<string, unknown>;
    audience?: Record<string, unknown>;
    direction?: Record<string, unknown>;
  };
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const list = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((v): v is string => typeof v === "string")
      : [];
  const names = [query.name1, query.name2, query.name3].map((value) =>
    typeof value === "string" ? value : "",
  );
  const results = names.some(Boolean)
    ? compareNames(names, {
        businessDescription: text(data.project?.businessDescription),
        productOrService: text(data.project?.productOrService),
        valueProposition: text(data.audience?.valueProposition),
        keywords: list(data.direction?.keywords),
        competitors: list(data.direction?.competitors),
      })
    : [];
  const field =
    "border-strong bg-surface rounded-control mt-1 w-full border px-3 py-2 text-sm";
  return (
    <div className="max-w-4xl">
      <header>
        <p className="text-secondary text-sm">{project.name}</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">Naming</h1>
        <p className="text-secondary mt-3 max-w-prose">
          Compare up to three names against the brief. Scores explain how each
          name fits; they do not say a name is free to use.
        </p>
      </header>
      {!brief ? (
        <p
          className="border-default bg-surface-subtle rounded-control mt-4 border p-3 text-sm"
          role="status"
        >
          There is no brief yet, so names are compared without it.
        </p>
      ) : null}
      <form className="border-default bg-surface rounded-card mt-6 grid gap-3 border p-4 sm:grid-cols-4 sm:items-end">
        {names.map((value, index) => (
          <label className="text-sm font-semibold" key={index}>
            Name {index + 1}
            <input
              className={field}
              defaultValue={value}
              maxLength={60}
              name={`name${index + 1}`}
            />
          </label>
        ))}
        <button className="bg-action-primary text-inverse hover:bg-action-primary-hover rounded-control min-h-11 px-4 text-sm font-semibold">
          Compare
        </button>
      </form>
      {results.length > 0 ? (
        <ol className="mt-8 space-y-4">
          {results.map((result, index) => (
            <li
              className="border-default bg-surface rounded-card border p-4"
              key={result.name}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-xl font-semibold">
                  {index + 1}. {result.name}
                </h2>
                <p className="text-sm font-semibold">{result.total} / 25</p>
              </div>
              <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
                {result.criteria.map((criterion) => (
                  <li key={criterion.id}>
                    <span className="font-semibold">
                      {criterion.label}: {criterion.score}/5
                    </span>{" "}
                    <span className="text-secondary">{criterion.note}</span>
                  </li>
                ))}
              </ul>
              <h3 className="mt-4 text-sm font-semibold">
                Brand checks still to do
              </h3>
              <ul className="text-secondary mt-1 space-y-1 text-sm">
                {result.pending.map((check) => (
                  <li key={check.id}>
                    <span className="text-primary font-semibold">
                      Pending · {check.label}:
                    </span>{" "}
                    {check.how}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
