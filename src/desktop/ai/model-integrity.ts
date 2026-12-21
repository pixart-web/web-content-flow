import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

// Fase 03 (Model Hub): before a model is activated, every file it runs from
// is checked on disk against the hash the catalog pins. A file that was
// changed after download (a corrupted copy, a swapped checkpoint) is
// rejected, not loaded. Hashing streams the file, so a 10 GB checkpoint
// never sits in memory.

export type FileCheck = Readonly<{
  path: string;
  status: "verified" | "missing" | "size_mismatch" | "hash_mismatch";
  expectedSha256: string;
  actualSha256: string | null;
  expectedBytes: number;
  actualBytes: number | null;
}>;

export type ModelIntegrity = Readonly<{
  modelId: string;
  verified: boolean;
  files: readonly FileCheck[];
}>;

export class ModelIntegrityError extends Error {
  constructor(readonly integrity: ModelIntegrity) {
    const bad = integrity.files.filter((file) => file.status !== "verified");
    super(
      `${integrity.modelId} failed the integrity check: ${bad
        .map((file) => `${file.path} (${file.status})`)
        .join(", ")}.`,
    );
    this.name = "ModelIntegrityError";
  }
}

export async function sha256File(
  path: string,
  signal?: AbortSignal,
): Promise<string> {
  const hash = createHash("sha256");
  const stream = createReadStream(path, {
    highWaterMark: 4 * 1024 * 1024,
    ...(signal ? { signal } : {}),
  });
  for await (const chunk of stream) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

export async function checkFile(input: {
  path: string;
  sha256: string;
  sizeBytes: number;
  signal?: AbortSignal;
}): Promise<FileCheck> {
  const base = {
    path: input.path,
    expectedSha256: input.sha256,
    expectedBytes: input.sizeBytes,
  };
  const info = await stat(input.path).catch(() => null);
  if (!info?.isFile())
    return {
      ...base,
      status: "missing",
      actualSha256: null,
      actualBytes: null,
    };
  // A different size is already a different file: skip the slow hash.
  if (info.size !== input.sizeBytes)
    return {
      ...base,
      status: "size_mismatch",
      actualSha256: null,
      actualBytes: info.size,
    };
  const actual = await sha256File(input.path, input.signal);
  return {
    ...base,
    status: actual === input.sha256 ? "verified" : "hash_mismatch",
    actualSha256: actual,
    actualBytes: info.size,
  };
}

export function assertVerified(integrity: ModelIntegrity): ModelIntegrity {
  if (!integrity.verified) throw new ModelIntegrityError(integrity);
  return integrity;
}

const result = (modelId: string, files: FileCheck[]): ModelIntegrity => ({
  modelId,
  verified: files.every((file) => file.status === "verified"),
  files,
});

// ComfyUI models: plain files under the ComfyUI `models` folder.
export async function verifyFiles(input: {
  modelId: string;
  root: string;
  files: readonly { path: string; sha256: string; sizeBytes: number }[];
  signal?: AbortSignal;
}): Promise<ModelIntegrity> {
  const files: FileCheck[] = [];
  for (const file of input.files)
    files.push(
      await checkFile({
        path: join(input.root, file.path),
        sha256: file.sha256,
        sizeBytes: file.sizeBytes,
        ...(input.signal ? { signal: input.signal } : {}),
      }),
    );
  return result(input.modelId, files);
}

// Ollama models: a manifest per tag that lists content-addressed blobs
// (blobs/sha256-<hex>). The catalog pins the registry manifest digest, the
// one /api/tags reports. Ollama 0.40 keeps that registry manifest (or, for
// MLX models, a manifest list naming one manifest per runner) as a blob and
// lists it as a layer of the local manifest; older versions use the
// manifest file itself. Every blob is hashed against its name, and the
// pinned manifest must name the same weights the local one does.

type Blob = { digest?: string; size?: number; mediaType?: string };
type OllamaManifest = {
  config?: Blob;
  layers?: Blob[];
  manifests?: { digest?: string }[];
};

// application/vnd.docker.distribution.manifest.v2+json and
// application/vnd.ollama.manifest.list.v2+json.
const isManifestBlob = (mediaType: string | undefined) =>
  Boolean(mediaType?.includes(".manifest."));

export function ollamaManifestPath(modelsDir: string, tag: string) {
  const [name, version = "latest"] = tag.split(":") as [string, string?];
  const [namespace, repository] = name.includes("/")
    ? (name.split("/", 2) as [string, string])
    : ["library", name];
  return join(
    modelsDir,
    "manifests",
    "registry.ollama.ai",
    namespace,
    repository,
    version,
  );
}

const hexOf = (digest: string | undefined) =>
  digest?.startsWith("sha256:") ? digest.slice("sha256:".length) : null;

const weightsOf = (manifest: OllamaManifest) =>
  [manifest.config, ...(manifest.layers ?? [])]
    .filter((blob) => blob && !isManifestBlob(blob.mediaType))
    .map((blob) => blob!.digest)
    .sort()
    .join(",");

export async function verifyOllamaModel(input: {
  modelId: string;
  modelsDir: string;
  tag: string;
  manifestDigest: string;
  signal?: AbortSignal;
}): Promise<ModelIntegrity> {
  const manifestFile = ollamaManifestPath(input.modelsDir, input.tag);
  const raw = await readFile(manifestFile).catch(() => null);
  if (!raw)
    return result(input.modelId, [
      {
        path: manifestFile,
        status: "missing",
        expectedSha256: input.manifestDigest,
        actualSha256: null,
        expectedBytes: 0,
        actualBytes: null,
      },
    ]);
  const local = JSON.parse(raw.toString("utf8")) as OllamaManifest;
  const blobs = [local.config, ...(local.layers ?? [])].filter(
    (blob): blob is Blob => Boolean(blob),
  );
  const fileDigest = createHash("sha256").update(raw).digest("hex");
  const manifestMismatch: FileCheck = {
    path: manifestFile,
    status: "hash_mismatch",
    expectedSha256: input.manifestDigest,
    actualSha256: fileDigest,
    expectedBytes: raw.length,
    actualBytes: raw.length,
  };

  const registryLayer = blobs.find(
    (blob) =>
      isManifestBlob(blob.mediaType) &&
      hexOf(blob.digest) === input.manifestDigest,
  );
  const files: FileCheck[] = [];
  if (fileDigest !== input.manifestDigest && !registryLayer)
    files.push(manifestMismatch);

  for (const blob of blobs) {
    const hex = hexOf(blob.digest);
    const path = join(input.modelsDir, "blobs", `sha256-${hex ?? "invalid"}`);
    if (!hex || typeof blob.size !== "number") {
      files.push({
        path,
        status: "hash_mismatch",
        expectedSha256: hex ?? "",
        actualSha256: null,
        expectedBytes: blob.size ?? 0,
        actualBytes: null,
      });
      continue;
    }
    files.push(
      await checkFile({
        path,
        sha256: hex,
        sizeBytes: blob.size,
        ...(input.signal ? { signal: input.signal } : {}),
      }),
    );
  }

  // A local manifest edited to point at other weights fails here: the
  // pinned (already hash-verified) manifest must name the same blobs.
  if (registryLayer && files.every((file) => file.status === "verified")) {
    const readBlob = async (hex: string) =>
      JSON.parse(
        await readFile(join(input.modelsDir, "blobs", `sha256-${hex}`), "utf8"),
      ) as OllamaManifest;
    const verifiedHexes = new Set(blobs.map((blob) => hexOf(blob.digest)));
    const pinned = await readBlob(input.manifestDigest);
    const candidates = pinned.layers ? [pinned] : [];
    for (const entry of pinned.manifests ?? []) {
      const hex = hexOf(entry.digest);
      if (hex && verifiedHexes.has(hex)) candidates.push(await readBlob(hex));
    }
    const expected = weightsOf(local);
    if (!candidates.some((manifest) => weightsOf(manifest) === expected))
      files.push(manifestMismatch);
  }

  return result(input.modelId, files);
}
