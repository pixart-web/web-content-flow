"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  fieldClass,
  primaryButtonClass,
} from "@/components/shared/action-form";
import { ASSET_KIND_LABELS, ASSET_KINDS } from "@/domain/assets/assets";

export function AssetUpload({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [pending, setPending] = useState(false);

  async function upload(form: HTMLFormElement) {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/assets`, {
        method: "POST",
        body: new FormData(form),
      });
      const body = (await response.json().catch(() => null)) as {
        results?: {
          name: string;
          ok: boolean;
          duplicate?: boolean;
          error?: string;
        }[];
        error?: string;
      } | null;
      if (!response.ok || !body?.results) {
        setMessage({ ok: false, text: body?.error ?? "The upload failed." });
        return;
      }
      const failed = body.results.filter((r) => !r.ok);
      const added = body.results.filter((r) => r.ok && !r.duplicate).length;
      const duplicates = body.results.filter((r) => r.duplicate).length;
      setMessage({
        ok: failed.length === 0,
        text: [
          added ? `${added} added.` : "",
          duplicates ? `${duplicates} already in the library.` : "",
          ...failed.map((r) => `${r.name}: ${r.error}`),
        ]
          .filter(Boolean)
          .join(" "),
      });
      form.reset();
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="grid gap-4 sm:grid-cols-[1fr_12rem_auto] sm:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        void upload(event.currentTarget);
      }}
    >
      <div>
        <label className="text-sm font-semibold" htmlFor="asset-files">
          Files
        </label>
        <input
          aria-describedby="asset-files-hint"
          className={`${fieldClass} mt-1 py-2`}
          id="asset-files"
          multiple
          name="files"
          required
          type="file"
        />
        <p className="text-secondary mt-1 text-xs" id="asset-files-hint">
          Up to 25 MB each: images, SVG, fonts, PDF, DOCX, text, MP4.
        </p>
      </div>
      <div>
        <label className="text-sm font-semibold" htmlFor="asset-kind">
          Add as
        </label>
        <select className={`${fieldClass} mt-1`} id="asset-kind" name="kind">
          <option value="">Detect from the file</option>
          {ASSET_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {ASSET_KIND_LABELS[kind]}
            </option>
          ))}
        </select>
      </div>
      <button className={primaryButtonClass} disabled={pending}>
        {pending ? "Uploading…" : "Upload"}
      </button>
      <p
        aria-live="polite"
        className={`text-sm sm:col-span-3 ${message?.ok ? "text-success" : "text-error"}`}
      >
        {message?.text ?? ""}
      </p>
    </form>
  );
}
