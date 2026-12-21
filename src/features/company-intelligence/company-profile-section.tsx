import type {
  CompanyFact,
  CompanyFactCategory,
} from "@/domain/company-intelligence/company-profile";

const labels: Record<CompanyFactCategory, string> = {
  offering: "What they offer",
  audience: "Who it is for",
  differentiator: "What sets them apart",
  proof: "Proof points",
  location: "Where",
  contact: "Contact",
  values: "Values",
};

// Fase 06: the company profile read from this project's documents. Each
// fact quotes the passage it came from; nothing here is invented.
export function CompanyProfileSection({
  facts,
}: {
  facts: readonly CompanyFact[];
}) {
  const groups = (Object.keys(labels) as CompanyFactCategory[])
    .map((category) => ({
      category,
      facts: facts.filter((fact) => fact.category === category),
    }))
    .filter((group) => group.facts.length > 0);
  return (
    <section className="mt-8" aria-labelledby="company-profile-heading">
      <h2
        className="font-display text-xl font-semibold"
        id="company-profile-heading"
      >
        Company profile
      </h2>
      <p className="text-secondary mt-1 max-w-prose text-sm">
        Facts found in these documents, each with the passage it comes from.
        Check them before using them in content.
      </p>
      {groups.length === 0 ? (
        <p className="text-secondary mt-3 text-sm">
          No facts found yet. Add documents that describe the company.
        </p>
      ) : (
        <div className="mt-4 space-y-5">
          {groups.map((group) => (
            <div key={group.category}>
              <h3 className="text-sm font-semibold">
                {labels[group.category]}
              </h3>
              <ul className="mt-2 space-y-2">
                {group.facts.map((fact) => (
                  <li
                    className="border-default bg-surface rounded-card border p-3 text-sm"
                    key={`${fact.source.chunkId}-${fact.source.start}`}
                  >
                    <p>{fact.statement}</p>
                    <p className="text-secondary mt-1 text-xs">
                      Source: {fact.source.documentTitle}, passage{" "}
                      {fact.source.chunkOrdinal + 1}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
