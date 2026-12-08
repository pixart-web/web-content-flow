"use client";

import type {
  AbTestPlanSnapshot,
  AdsCampaignPlanSnapshot,
} from "@/domain/ads/ads-schemas";

const input =
  "border-default rounded-control mt-1 min-h-11 w-full border px-3 font-normal";
const area =
  "border-default rounded-control mt-1 min-h-24 w-full border p-3 font-normal";
const lines = (value: readonly string[]) => value.join("\n");
const parseLines = (value: string) =>
  value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);

function TextField({
  label,
  value,
  disabled,
  multiline,
  onChange,
}: {
  label: string;
  value: string;
  disabled: boolean;
  multiline?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block text-sm font-semibold">
      {label}
      {multiline ? (
        <textarea
          className={area}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          value={value}
        />
      ) : (
        <input
          className={input}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          value={value}
        />
      )}
    </label>
  );
}

export function CampaignPlanEditor({
  draft,
  editing,
  update,
}: {
  draft: AdsCampaignPlanSnapshot;
  editing: boolean;
  update: (next: AdsCampaignPlanSnapshot) => void;
}) {
  const total = draft.budgetSplit.reduce(
    (sum, part) => sum + part.sharePercent,
    0,
  );
  return (
    <div className="space-y-4">
      <p className="border-default bg-surface-subtle rounded-control border p-3 text-sm">
        Planning document — budgets in brackets are placeholders to confirm. No
        results are predicted.
      </p>
      <fieldset className="border-default bg-surface rounded-card grid gap-4 border p-5 md:grid-cols-3">
        <legend className="px-1 font-semibold">Budget</legend>
        <TextField
          disabled={!editing}
          label="Total"
          onChange={(totalPlaceholder) =>
            update({ ...draft, budget: { ...draft.budget, totalPlaceholder } })
          }
          value={draft.budget.totalPlaceholder}
        />
        <TextField
          disabled={!editing}
          label="Currency"
          onChange={(currency) =>
            update({ ...draft, budget: { ...draft.budget, currency } })
          }
          value={draft.budget.currency}
        />
        <TextField
          disabled={!editing}
          label="Pacing"
          onChange={(pacing) =>
            update({ ...draft, budget: { ...draft.budget, pacing } })
          }
          value={draft.budget.pacing}
        />
      </fieldset>
      <fieldset className="border-default bg-surface rounded-card space-y-3 border p-5">
        <legend className="px-1 font-semibold">Budget split</legend>
        <p
          aria-live="polite"
          className={
            total === 100 ? "text-sm" : "text-danger text-sm font-semibold"
          }
        >
          Total: {total}% {total === 100 ? "" : "— must add up to 100%"}
        </p>
        {draft.budgetSplit.map((part, index) => (
          <div className="grid gap-3 md:grid-cols-[1fr_8rem_2fr]" key={part.id}>
            <TextField
              disabled={!editing}
              label="Label"
              onChange={(label) =>
                update({
                  ...draft,
                  budgetSplit: draft.budgetSplit.map((value, i) =>
                    i === index ? { ...part, label } : value,
                  ),
                })
              }
              value={part.label}
            />
            <label className="block text-sm font-semibold">
              Share %
              <input
                className={input}
                disabled={!editing}
                max={100}
                min={0}
                onChange={(event) =>
                  update({
                    ...draft,
                    budgetSplit: draft.budgetSplit.map((value, i) =>
                      i === index
                        ? {
                            ...part,
                            sharePercent: Math.max(
                              0,
                              Math.min(
                                100,
                                Math.round(Number(event.target.value) || 0),
                              ),
                            ),
                          }
                        : value,
                    ),
                  })
                }
                type="number"
                value={part.sharePercent}
              />
            </label>
            <TextField
              disabled={!editing}
              label="Rationale"
              onChange={(rationale) =>
                update({
                  ...draft,
                  budgetSplit: draft.budgetSplit.map((value, i) =>
                    i === index ? { ...part, rationale } : value,
                  ),
                })
              }
              value={part.rationale}
            />
          </div>
        ))}
      </fieldset>
      {draft.audiences.map((audience, index) => (
        <fieldset
          className="border-default bg-surface rounded-card grid gap-3 border p-5"
          key={audience.id}
        >
          <legend className="px-1 font-semibold">{audience.name}</legend>
          <TextField
            disabled={!editing}
            label="Definition"
            multiline
            onChange={(definition) =>
              update({
                ...draft,
                audiences: draft.audiences.map((value, i) =>
                  i === index ? { ...audience, definition } : value,
                ),
              })
            }
            value={audience.definition}
          />
          <TextField
            disabled={!editing}
            label="Targeting (one per line)"
            multiline
            onChange={(text) =>
              update({
                ...draft,
                audiences: draft.audiences.map((value, i) =>
                  i === index
                    ? { ...audience, targeting: parseLines(text) }
                    : value,
                ),
              })
            }
            value={lines(audience.targeting)}
          />
          <TextField
            disabled={!editing}
            label="Exclusions (one per line)"
            multiline
            onChange={(text) =>
              update({
                ...draft,
                audiences: draft.audiences.map((value, i) =>
                  i === index
                    ? { ...audience, exclusions: parseLines(text) }
                    : value,
                ),
              })
            }
            value={lines(audience.exclusions)}
          />
        </fieldset>
      ))}
      <fieldset className="border-default bg-surface rounded-card grid gap-3 border p-5">
        <legend className="px-1 font-semibold">
          Schedule, bidding and checks
        </legend>
        <TextField
          disabled={!editing}
          label="Flight"
          onChange={(flight) =>
            update({ ...draft, schedule: { ...draft.schedule, flight } })
          }
          value={draft.schedule.flight}
        />
        <TextField
          disabled={!editing}
          label="Phases (one per line)"
          multiline
          onChange={(text) =>
            update({
              ...draft,
              schedule: { ...draft.schedule, phases: parseLines(text) },
            })
          }
          value={lines(draft.schedule.phases)}
        />
        <TextField
          disabled={!editing}
          label="Bidding"
          multiline
          onChange={(bidding) => update({ ...draft, bidding })}
          value={draft.bidding}
        />
        <TextField
          disabled={!editing}
          label="Assumptions to confirm (one per line)"
          multiline
          onChange={(text) =>
            update({ ...draft, assumptionsToConfirm: parseLines(text) })
          }
          value={lines(draft.assumptionsToConfirm)}
        />
        <div>
          <p className="text-sm font-semibold">KPIs</p>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {draft.kpis.map((kpi) => (
              <li key={kpi.id}>
                <strong>{kpi.metric}</strong> — {kpi.measurement}
              </li>
            ))}
          </ul>
        </div>
      </fieldset>
    </div>
  );
}

export function AbTestPlanEditor({
  draft,
  editing,
  update,
}: {
  draft: AbTestPlanSnapshot;
  editing: boolean;
  update: (next: AbTestPlanSnapshot) => void;
}) {
  const fields = [
    ["hypothesis", "Hypothesis", true],
    ["variableTested", "Variable tested", false],
    ["control", "Control (A)", true],
    ["variant", "Variant (B)", true],
    ["primaryMetric", "Primary metric", false],
    ["minimumRunGuidance", "How long to run", false],
    ["decisionRule", "Decision rule", true],
  ] as const;
  return (
    <div className="space-y-4">
      <p className="border-default bg-surface-subtle rounded-control border p-3 text-sm">
        Test plan — one variable per test. Results are measured in the ad
        platform, not predicted here.
      </p>
      {draft.tests.map((test, index) => (
        <fieldset
          className="border-default bg-surface rounded-card grid gap-3 border p-5"
          key={test.id}
        >
          <legend className="px-1 font-semibold">
            Test {index + 1}: {test.variableTested}
          </legend>
          {fields.map(([key, label, multiline]) => (
            <TextField
              disabled={!editing}
              key={key}
              label={label}
              multiline={multiline}
              onChange={(value) =>
                update({
                  ...draft,
                  tests: draft.tests.map((item, i) =>
                    i === index ? { ...test, [key]: value } : item,
                  ),
                })
              }
              value={test[key]}
            />
          ))}
        </fieldset>
      ))}
      <fieldset className="border-default bg-surface rounded-card border p-5">
        <legend className="px-1 font-semibold">Testing principles</legend>
        <TextField
          disabled={!editing}
          label="One per line"
          multiline
          onChange={(text) =>
            update({ ...draft, testingPrinciples: parseLines(text) })
          }
          value={lines(draft.testingPrinciples)}
        />
      </fieldset>
    </div>
  );
}
