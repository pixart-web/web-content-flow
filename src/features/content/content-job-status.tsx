"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { cancelGenerationJobAction } from "./job-actions";

type Job = {
  id: string;
  status: string;
  mode: string;
  attempt: number;
  maxAttempts: number;
  safeErrorCode: string | null;
  cancelRequested?: boolean;
  steps: { key: string; label: string; status: string }[];
};

export function ContentJobStatus({
  projectId,
  initialJob,
}: {
  projectId: string;
  initialJob: Job;
}) {
  const [job, setJob] = useState(initialJob);
  const [cancelling, startCancel] = useTransition();
  const router = useRouter();
  const terminal = ["COMPLETED", "PARTIAL", "FAILED", "CANCELLED"].includes(
    job.status,
  );
  useEffect(() => {
    if (terminal) return;
    const timer = window.setInterval(async () => {
      const response = await fetch(
        `/api/projects/${projectId}/generation-jobs/${job.id}`,
        { cache: "no-store" },
      );
      if (!response.ok) return;
      const next = (await response.json()) as Job;
      setJob(next);
      if (["COMPLETED", "PARTIAL", "FAILED", "CANCELLED"].includes(next.status))
        router.refresh();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [job.id, projectId, router, terminal]);

  const cancel = () =>
    startCancel(async () => {
      const outcome = await cancelGenerationJobAction(projectId, job.id);
      if (outcome === "CANCELLED")
        setJob((current) => ({ ...current, status: "CANCELLED" }));
      else if (outcome === "CANCEL_REQUESTED")
        setJob((current) => ({ ...current, cancelRequested: true }));
    });
  const stopping = cancelling || job.cancelRequested === true;

  return (
    <div
      className="border-default bg-surface-subtle rounded-card border p-4"
      aria-live="polite"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">
          {job.mode === "REAL" ? "Content job" : "Mock content job"} ·{" "}
          {job.status.replaceAll("_", " ").toLowerCase()}
        </p>
        {!terminal ? (
          <button
            type="button"
            onClick={cancel}
            disabled={stopping}
            className="rounded-control border-default text-secondary hover:text-primary border px-3 py-1 text-sm disabled:opacity-60"
          >
            {stopping ? "Cancelling…" : "Cancel"}
          </button>
        ) : null}
      </div>
      {job.status === "CANCELLED" ? (
        <p className="text-secondary mt-2 text-sm">
          Cancelled. Nothing from this job was saved.
        </p>
      ) : job.status === "FAILED" ? (
        <p className="text-error mt-2 text-sm">
          This version wasn’t created. Your current content is unchanged.
        </p>
      ) : job.status === "PARTIAL" ? (
        <p className="text-warning mt-2 text-sm">
          Some content is ready. One or more items could not be generated.
        </p>
      ) : stopping ? (
        <p className="text-secondary mt-2 text-sm">
          Stopping before anything is saved…
        </p>
      ) : (
        <p className="text-secondary mt-2 text-sm">
          {job.steps.find((step) => step.status === "RUNNING")?.label ??
            "Generation state is saved and you may continue navigating."}
        </p>
      )}
    </div>
  );
}
