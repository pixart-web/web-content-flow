import { AutoRefresh } from "@/features/video-render/auto-refresh";
import {
  isTransformable,
  transformationSummary,
} from "@/domain/transformations/transformations";
import { latestTransformation } from "@/server/services/content-transformation-service";

import { transformContentAction } from "./transform-actions";
import { TransformForm } from "./transform-form";

const ACTIVE = ["PREPARING", "QUEUED", "RUNNING", "VALIDATING", "SAVING"];

const FAILURES: Record<string, string> = {
  CONFLICT:
    "The content changed while it was being transformed. Nothing was replaced; try again.",
  ITEM_NOT_FOUND: "This content no longer exists.",
  INVALID_OUTPUT:
    "The AI returned content that did not fit this content type. Nothing was replaced.",
};

/** Transform an item in place: rewrite, shorten, proofread, translate or
 * adapt it. Each run saves a new version, so Restore undoes it. */
export async function TransformSection({
  userId,
  projectId,
  path,
  item,
}: {
  userId: string;
  projectId: string;
  path: string;
  item: {
    id: string;
    module: string;
    type: string;
    currentVersionId: string | null;
  };
}) {
  if (!isTransformable(item.module, item.type) || !item.currentVersionId)
    return null;
  const job = await latestTransformation(userId, item.id);
  const running = job ? ACTIVE.includes(job.status) : false;
  const action = transformContentAction.bind(null, {
    projectId,
    itemId: item.id,
    expectedCurrentVersionId: item.currentVersionId,
    path,
  });
  return (
    <section
      aria-labelledby="transform-heading"
      className="border-default bg-surface rounded-card border p-4"
    >
      <AutoRefresh active={running} />
      <h3 className="font-semibold" id="transform-heading">
        Transform
      </h3>
      <p className="text-secondary mt-1 text-sm">
        Rewrite, shorten, proofread, translate or adapt this content. The result
        is saved as a new version; restore the previous one at any time.
      </p>
      <TransformForm
        action={action}
        disabled={running}
        {...(running
          ? { disabledReason: "A transformation is running on this item." }
          : {})}
      />
      {job?.transformation ? (
        <div aria-live="polite" className="mt-4 text-sm">
          <p>
            <span className="font-semibold">Last run:</span>{" "}
            {transformationSummary(job.transformation)} ·{" "}
            {running
              ? "in progress"
              : job.status === "COMPLETED"
                ? job.mode === "MOCK"
                  ? "done (mock mode: the text is unchanged)"
                  : "done"
                : "failed"}
          </p>
          {running ? (
            <ol className="text-secondary mt-2 list-inside list-decimal">
              {job.steps.map((step) => (
                <li key={step.key}>
                  {step.label}
                  {step.status === "COMPLETED"
                    ? " ✓"
                    : step.status === "RUNNING"
                      ? " …"
                      : ""}
                </li>
              ))}
            </ol>
          ) : null}
          {job.status === "FAILED" ? (
            <p className="text-error mt-1">
              {FAILURES[job.safeErrorCode ?? ""] ??
                "The transformation failed. The current version is unchanged."}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
