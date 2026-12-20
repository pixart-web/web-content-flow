import { type ComfyuiCatalogEntry, versionAtLeast } from "./comfyui-catalog";
import { LicenseNotAcceptedError } from "./model-downloads";
import {
  assertVerified,
  type ModelIntegrity,
  verifyFiles,
} from "./model-integrity";

// Fase 03: a ComfyUI model is activated only when its licence was accepted,
// the ComfyUI that will run it is at least the version its workflow was
// proven on, and every file on disk matches the catalog hash.

export class RuntimeVersionError extends Error {
  constructor(
    readonly modelId: string,
    readonly required: string,
    readonly actual: string | null,
  ) {
    super(
      `${modelId} needs ComfyUI ${required} or later; this one is ${actual ?? "unknown"}.`,
    );
    this.name = "RuntimeVersionError";
  }
}

export type ComfyuiActivation = Readonly<{
  modelId: string;
  kind: ComfyuiCatalogEntry["kind"];
  version: string;
  comfyuiVersion: string;
  license: ComfyuiCatalogEntry["license"]["spdx"];
  licenseAcceptedAt: string;
  files: readonly { path: string; sha256: string }[];
  verifiedAt: string;
}>;

const withSlash = (url: string) => (url.endsWith("/") ? url : `${url}/`);

// ComfyUI reports its version in /system_stats (system.comfyui_version).
export async function comfyuiVersion(
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const response = await fetchImpl(
    new URL("system_stats", withSlash(baseUrl)),
    { signal: AbortSignal.timeout(5_000) },
  ).catch(() => null);
  if (!response?.ok) return null;
  const body = (await response.json().catch(() => null)) as {
    system?: { comfyui_version?: unknown };
  } | null;
  const version = body?.system?.comfyui_version;
  return typeof version === "string" ? version : null;
}

export async function activateComfyuiModel(input: {
  entry: ComfyuiCatalogEntry;
  modelsRoot: string;
  comfyuiVersion: string | null;
  licenseAcceptedAt: Date | null;
  now?: Date;
  signal?: AbortSignal;
}): Promise<{ activation: ComfyuiActivation; integrity: ModelIntegrity }> {
  const { entry } = input;
  if (!input.licenseAcceptedAt) throw new LicenseNotAcceptedError(entry.id);
  if (!versionAtLeast(input.comfyuiVersion, entry.minComfyuiVersion))
    throw new RuntimeVersionError(
      entry.id,
      entry.minComfyuiVersion,
      input.comfyuiVersion,
    );
  const integrity = assertVerified(
    await verifyFiles({
      modelId: entry.id,
      root: input.modelsRoot,
      files: entry.files,
      ...(input.signal ? { signal: input.signal } : {}),
    }),
  );
  return {
    integrity,
    activation: {
      modelId: entry.id,
      kind: entry.kind,
      version: entry.version,
      comfyuiVersion: input.comfyuiVersion!,
      license: entry.license.spdx,
      licenseAcceptedAt: input.licenseAcceptedAt.toISOString(),
      files: entry.files.map((file) => ({
        path: file.path,
        sha256: file.sha256,
      })),
      verifiedAt: (input.now ?? new Date()).toISOString(),
    },
  };
}
