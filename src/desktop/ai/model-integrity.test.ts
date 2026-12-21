import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  COMFYUI_CATALOG,
  ComfyuiCatalogEntrySchema,
  findComfyuiEntry,
  versionAtLeast,
} from "./comfyui-catalog";
import { activateComfyuiModel, RuntimeVersionError } from "./comfyui-models";
import { LicenseNotAcceptedError } from "./model-downloads";
import {
  ModelIntegrityError,
  ollamaManifestPath,
  verifyFiles,
  verifyOllamaModel,
} from "./model-integrity";

const sha = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "wcf-integrity-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function put(relative: string, data: Buffer | string) {
  const path = join(root, relative);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, data);
  return {
    path: relative,
    sha256: sha(data),
    sizeBytes: Buffer.from(data).length,
  };
}

describe("ComfyUI catalog (fase 03)", () => {
  it("pins every image and video file with an allowed licence", () => {
    expect(new Set(COMFYUI_CATALOG.map((entry) => entry.kind))).toEqual(
      new Set(["image", "video"]),
    );
    for (const entry of COMFYUI_CATALOG) {
      expect(["Apache-2.0", "MIT"]).toContain(entry.license.spdx);
      for (const file of entry.files)
        expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("refuses a non-commercial licence and the Flux-2-Dev VAE", () => {
    const entry = findComfyuiEntry("flux2-klein-4b-fp8")!;
    expect(
      ComfyuiCatalogEntrySchema.safeParse({
        ...entry,
        license: { ...entry.license, spdx: "FLUX-Non-Commercial" },
      }).success,
    ).toBe(false);
    const vae = entry.files.find((file) => file.role === "vae")!;
    expect(vae.source.repository).not.toMatch(/Flux-2-Dev/);
  });

  it("compares runtime versions", () => {
    expect(versionAtLeast("0.46.0", "0.46.0")).toBe(true);
    expect(versionAtLeast("v0.47.1", "0.46.0")).toBe(true);
    expect(versionAtLeast("0.45.9", "0.46.0")).toBe(false);
    expect(versionAtLeast("1.0.0", "0.46.0")).toBe(true);
    expect(versionAtLeast(null, "0.46.0")).toBe(false);
    expect(versionAtLeast("nightly", "0.46.0")).toBe(false);
  });
});

describe("file integrity", () => {
  it("verifies intact files and rejects a changed, resized or missing one", async () => {
    const good = put("vae/a.safetensors", Buffer.alloc(4096, 7));
    const changed = put("text_encoders/b.safetensors", Buffer.alloc(4096, 1));
    const resized = put("diffusion_models/c.safetensors", "abc");
    // Same size, one byte different: only the hash can catch it.
    const tampered = Buffer.alloc(4096, 1);
    tampered[2048] = 2;
    writeFileSync(join(root, changed.path), tampered);
    writeFileSync(join(root, resized.path), "abcd");

    const result = await verifyFiles({
      modelId: "m",
      root,
      files: [
        good,
        changed,
        resized,
        { ...good, path: "vae/gone.safetensors" },
      ],
    });
    expect(result.verified).toBe(false);
    expect(result.files.map((file) => file.status)).toEqual([
      "verified",
      "hash_mismatch",
      "size_mismatch",
      "missing",
    ]);
  });

  it("activates a ComfyUI model only with licence, version and intact files", async () => {
    const files = [
      {
        role: "diffusion_model",
        ...put("diffusion_models/m.safetensors", "weights"),
      },
      { role: "vae", ...put("vae/v.safetensors", "vae") },
    ].map((file) => ({
      ...file,
      source: { repository: "r", file: file.path },
    }));
    const entry = ComfyuiCatalogEntrySchema.parse({
      ...findComfyuiEntry("flux2-klein-4b-fp8")!,
      files,
    });
    const accepted = new Date("2026-12-20T10:00:00Z");

    await expect(
      activateComfyuiModel({
        entry,
        modelsRoot: root,
        comfyuiVersion: "0.46.0",
        licenseAcceptedAt: null,
      }),
    ).rejects.toBeInstanceOf(LicenseNotAcceptedError);
    await expect(
      activateComfyuiModel({
        entry,
        modelsRoot: root,
        comfyuiVersion: "0.45.0",
        licenseAcceptedAt: accepted,
      }),
    ).rejects.toBeInstanceOf(RuntimeVersionError);

    const ok = await activateComfyuiModel({
      entry,
      modelsRoot: root,
      comfyuiVersion: "0.46.0",
      licenseAcceptedAt: accepted,
      now: accepted,
    });
    expect(ok.activation).toMatchObject({
      modelId: "flux2-klein-4b-fp8",
      kind: "image",
      comfyuiVersion: "0.46.0",
      license: "Apache-2.0",
      verifiedAt: accepted.toISOString(),
    });

    writeFileSync(join(root, "vae/v.safetensors"), "VAE");
    await expect(
      activateComfyuiModel({
        entry,
        modelsRoot: root,
        comfyuiVersion: "0.46.0",
        licenseAcceptedAt: accepted,
      }),
    ).rejects.toBeInstanceOf(ModelIntegrityError);
  });
});

describe("Ollama model integrity", () => {
  // Lays out a model the way Ollama 0.40 does: blobs by digest, the registry
  // manifest kept as a blob and listed as a layer of the local manifest.
  function ollamaModel(tag: string) {
    const blob = (data: string, mediaType: string) => {
      const digest = sha(data);
      put(`blobs/sha256-${digest}`, data);
      return {
        mediaType,
        digest: `sha256:${digest}`,
        size: Buffer.from(data).length,
      };
    };
    const config = blob(
      '{"model_format":"gguf"}',
      "application/vnd.docker.container.image.v1+json",
    );
    const weights = blob(
      "GGUF-weights-0123456789",
      "application/vnd.ollama.image.model",
    );
    const registry = JSON.stringify({
      schemaVersion: 2,
      config,
      layers: [weights],
    });
    const registryBlob = blob(
      registry,
      "application/vnd.docker.distribution.manifest.v2+json",
    );
    const local = JSON.stringify({
      schemaVersion: 2,
      config,
      layers: [weights, registryBlob],
    });
    const manifest = ollamaManifestPath(root, tag);
    mkdirSync(join(manifest, ".."), { recursive: true });
    writeFileSync(manifest, local);
    return {
      pinned: registryBlob.digest.slice(7),
      weights: weights.digest.slice(7),
      manifest,
      config,
      registryBlob,
    };
  }

  it("verifies the pinned model and rejects altered weights or another version", async () => {
    const model = ollamaModel("tiny:1b");
    const verify = (manifestDigest: string) =>
      verifyOllamaModel({
        modelId: "tiny",
        modelsDir: root,
        tag: "tiny:1b",
        manifestDigest,
      });

    expect((await verify(model.pinned)).verified).toBe(true);
    expect((await verify("0".repeat(64))).verified).toBe(false);

    const weightsPath = join(root, "blobs", `sha256-${model.weights}`);
    writeFileSync(weightsPath, "GGUF-weights-0123456788");
    const altered = await verify(model.pinned);
    expect(altered.verified).toBe(false);
    expect(
      altered.files.find((file) => file.path === weightsPath)?.status,
    ).toBe("hash_mismatch");
  });

  it("rejects a local manifest edited to point at other weights", async () => {
    const model = ollamaModel("tiny:1b");
    const other = put(`blobs/sha256-${sha("other-weights")}`, "other-weights");
    writeFileSync(
      model.manifest,
      JSON.stringify({
        schemaVersion: 2,
        config: model.config,
        layers: [
          {
            mediaType: "application/vnd.ollama.image.model",
            digest: `sha256:${other.sha256}`,
            size: other.sizeBytes,
          },
          model.registryBlob,
        ],
      }),
    );
    const result = await verifyOllamaModel({
      modelId: "tiny",
      modelsDir: root,
      tag: "tiny:1b",
      manifestDigest: model.pinned,
    });
    expect(result.verified).toBe(false);
  });

  it("follows a manifest list (MLX models) to the platform manifest", async () => {
    const model = ollamaModel("mlx:4b");
    const list = JSON.stringify({
      schemaVersion: 2,
      mediaType: "application/vnd.ollama.manifest.list.v2+json",
      manifests: [{ digest: model.registryBlob.digest }],
    });
    const listHex = sha(list);
    put(`blobs/sha256-${listHex}`, list);
    const local = JSON.parse(readFileSync(model.manifest, "utf8")) as {
      layers: object[];
    };
    local.layers.push({
      mediaType: "application/vnd.ollama.manifest.list.v2+json",
      digest: `sha256:${listHex}`,
      size: Buffer.from(list).length,
    });
    writeFileSync(model.manifest, JSON.stringify(local));
    const verify = () =>
      verifyOllamaModel({
        modelId: "mlx",
        modelsDir: root,
        tag: "mlx:4b",
        manifestDigest: listHex,
      });
    expect((await verify()).verified).toBe(true);
    writeFileSync(
      join(root, "blobs", `sha256-${model.weights}`),
      "GGUF-weights-0123456788",
    );
    expect((await verify()).verified).toBe(false);
  });

  it("reports a model that is not on disk", async () => {
    const result = await verifyOllamaModel({
      modelId: "x",
      modelsDir: root,
      tag: "x/flux2-klein",
      manifestDigest: "a".repeat(64),
    });
    expect(result.verified).toBe(false);
    expect(result.files[0]!.path).toBe(
      join(
        root,
        "manifests",
        "registry.ollama.ai",
        "x",
        "flux2-klein",
        "latest",
      ),
    );
  });
});
