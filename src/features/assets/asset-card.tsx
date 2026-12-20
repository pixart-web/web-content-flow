"use client";

import { useState, useTransition } from "react";

import {
  ActionForm,
  Field,
  fieldClass,
  type FormState,
} from "@/components/shared/action-form";
import {
  ASSET_ROLES,
  formatBytes,
  type AssetKind,
} from "@/domain/assets/assets";

type Asset = {
  id: string;
  kind: string;
  role: string | null;
  name: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  altText: string | null;
  tags: string[];
  projectId?: string;
};

export function AssetCard({
  asset,
  update,
  remove,
  suggestAlt,
}: {
  asset: Asset;
  update: (state: FormState, formData: FormData) => Promise<FormState>;
  remove: () => Promise<void>;
  suggestAlt: () => Promise<FormState>;
}) {
  const [altMessage, setAltMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const src = `/app/media/assets/${asset.id}`;
  const roles = ASSET_ROLES[asset.kind as AssetKind];
  const image = asset.mimeType.startsWith("image/");
  const font = asset.kind === "FONT";
  const fontFamily = `asset-${asset.id}`;
  return (
    <li className="border-default bg-surface rounded-card overflow-hidden border">
      <div className="bg-surface-subtle flex h-36 items-center justify-center p-3">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt={asset.altText ?? ""}
            className="max-h-full max-w-full object-contain"
            src={src}
          />
        ) : font ? (
          <>
            <style>{`@font-face{font-family:"${fontFamily}";src:url("${src}")}`}</style>
            <p className="text-3xl" style={{ fontFamily }}>
              Aa Bb 123
            </p>
          </>
        ) : asset.mimeType.startsWith("video/") ? (
          <video className="max-h-full" controls preload="metadata" src={src} />
        ) : asset.mimeType.startsWith("audio/") ? (
          <audio
            aria-label={asset.name}
            className="w-full"
            controls
            preload="metadata"
            src={src}
          />
        ) : (
          <span className="text-secondary text-sm uppercase">
            {asset.fileName.split(".").pop()}
          </span>
        )}
      </div>
      <div className="p-4">
        <p className="truncate font-semibold">{asset.name}</p>
        <p className="text-secondary text-xs">
          {formatBytes(asset.byteSize)}
          {asset.role && roles?.[asset.role] ? ` · ${roles[asset.role]}` : ""}
          {image && !asset.altText ? " · no ALT text" : ""}
        </p>
        <details className="mt-3">
          <summary className="text-link cursor-pointer text-sm font-semibold">
            Edit
          </summary>
          <div className="mt-3">
            <ActionForm action={update} submitLabel="Save">
              <Field id={`name-${asset.id}`} label="Name">
                <input
                  className={fieldClass}
                  defaultValue={asset.name}
                  id={`name-${asset.id}`}
                  name="name"
                  required
                />
              </Field>
              {roles ? (
                <Field id={`role-${asset.id}`} label="Role in the brand kit">
                  <select
                    className={fieldClass}
                    defaultValue={asset.role ?? ""}
                    id={`role-${asset.id}`}
                    name="role"
                  >
                    <option value="">None</option>
                    {Object.entries(roles).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : (
                <input name="role" type="hidden" value="" />
              )}
              {image ? (
                <Field id={`alt-${asset.id}`} label="ALT text">
                  <input
                    className={fieldClass}
                    defaultValue={asset.altText ?? ""}
                    id={`alt-${asset.id}`}
                    key={asset.altText ?? ""}
                    maxLength={250}
                    name="altText"
                  />
                </Field>
              ) : (
                <input name="altText" type="hidden" value="" />
              )}
              <Field id={`tags-${asset.id}`} label="Tags (comma separated)">
                <input
                  className={fieldClass}
                  defaultValue={asset.tags.join(", ")}
                  id={`tags-${asset.id}`}
                  name="tags"
                />
              </Field>
            </ActionForm>
            <div className="mt-3 flex flex-wrap gap-4 text-sm">
              {image ? (
                <button
                  className="text-link font-semibold underline underline-offset-2"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await suggestAlt();
                      setAltMessage(result?.message ?? "");
                    })
                  }
                  type="button"
                >
                  {pending ? "Suggesting…" : "Suggest ALT text"}
                </button>
              ) : null}
              {image &&
              asset.mimeType !== "image/svg+xml" &&
              asset.mimeType !== "image/gif" ? (
                <a
                  className="text-link font-semibold underline"
                  href={`/app/projects/${asset.projectId}/assets/${asset.id}`}
                >
                  Edit and history
                </a>
              ) : null}
              <a className="text-link underline" href={`${src}?download=1`}>
                Download
              </a>
              <button
                className="text-error font-semibold underline underline-offset-2"
                onClick={() => {
                  if (confirm(`Remove ${asset.name}? This cannot be undone.`))
                    startTransition(() => remove());
                }}
                type="button"
              >
                Remove
              </button>
            </div>
            <p aria-live="polite" className="text-secondary mt-2 text-xs">
              {altMessage}
            </p>
          </div>
        </details>
      </div>
    </li>
  );
}
