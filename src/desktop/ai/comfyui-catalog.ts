import { z } from "zod";

import { ALLOWED_LICENSES, hardwareProfiles } from "./model-catalog";

// Fase 03 / D-3: the image and video models WCF may run through a local
// ComfyUI. Like the Ollama catalog, each entry pins every file by SHA-256
// and size, states the licence (commercial use of the output must be
// allowed) and the ComfyUI version its workflow was proven on. The hashes
// are the Hugging Face LFS ids of the files, re-computed on disk on
// 2026-12-20 (docs/audits/2026-12-15-relatorio-tecnico.md §14).

const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const Version = z.string().regex(/^\d+\.\d+\.\d+$/);

export const ComfyuiModelFileSchema = z
  .object({
    role: z.enum(["diffusion_model", "text_encoder", "vae"]),
    // Relative to the ComfyUI `models` folder.
    path: z
      .string()
      .regex(/^(diffusion_models|text_encoders|vae)\/[A-Za-z0-9._-]+$/),
    sha256: Sha256,
    sizeBytes: z.number().int().positive(),
    source: z
      .object({ repository: z.string().min(1), file: z.string().min(1) })
      .strict(),
  })
  .strict();

export const ComfyuiCatalogEntrySchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9.-]*$/),
    displayName: z.string().min(1),
    runtime: z.literal("comfyui"),
    kind: z.enum(["image", "video"]),
    version: z.string().min(1),
    minComfyuiVersion: Version,
    files: z.array(ComfyuiModelFileSchema).min(1),
    license: z
      .object({
        spdx: z.enum(ALLOWED_LICENSES),
        verifiedAt: z.iso.date(),
        url: z.url(),
      })
      .strict(),
    minProfile: z.enum(hardwareProfiles),
    evaluation: z
      .object({
        status: z.enum(["candidate", "not_recommended", "rejected"]),
        summary: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export type ComfyuiCatalogEntry = z.infer<typeof ComfyuiCatalogEntrySchema>;

const APACHE = {
  spdx: "Apache-2.0",
  url: "https://www.apache.org/licenses/LICENSE-2.0",
} as const;

const entries: ComfyuiCatalogEntry[] = [
  {
    id: "flux2-klein-4b-fp8",
    displayName: "FLUX.2 [klein] 4B (FP8, distilled)",
    runtime: "comfyui",
    kind: "image",
    version: "FLUX.2-klein-4b-fp8 (2026-01-15)",
    minComfyuiVersion: "0.46.0",
    files: [
      {
        role: "diffusion_model",
        path: "diffusion_models/flux-2-klein-4b-fp8.safetensors",
        sha256:
          "97ed34fe0567e436200f2faee3939b88f2b5d99f8af2a4dc16532c4245c0ccb6",
        sizeBytes: 4_070_624_520,
        source: {
          repository: "black-forest-labs/FLUX.2-klein-4b-fp8",
          file: "flux-2-klein-4b-fp8.safetensors",
        },
      },
      {
        role: "text_encoder",
        path: "text_encoders/qwen_3_4b.safetensors",
        sha256:
          "6c671498573ac2f7a5501502ccce8d2b08ea6ca2f661c458e708f36b36edfc5a",
        sizeBytes: 8_044_982_048,
        source: {
          repository: "Comfy-Org/Flux-2-Klein-4B",
          file: "split_files/text_encoders/qwen_3_4b.safetensors",
        },
      },
      {
        // From the Apache repository, not Comfy-Org/Flux-2-Dev (non-commercial).
        role: "vae",
        path: "vae/flux2-vae.safetensors",
        sha256:
          "868fe7b343cc8f3a19dbcfcafbc3d5f888802be3f89bd81b65b3621a066ce8f3",
        sizeBytes: 336_211_292,
        source: {
          repository: "Comfy-Org/Flux-2-Klein-4B",
          file: "split_files/vae/flux2-vae.safetensors",
        },
      },
    ],
    license: { ...APACHE, verifiedAt: "2026-12-20" },
    minProfile: "standard",
    evaluation: {
      status: "candidate",
      summary:
        "1024×1024 in 4 steps on Apple M4 32 GB: 91 s cold, 66 s warm. The 9B variant is non-commercial and stays out.",
    },
  },
  {
    id: "wan2.2-ti2v-5b",
    displayName: "Wan 2.2 TI2V 5B",
    runtime: "comfyui",
    kind: "video",
    version: "Wan2.2-TI2V-5B (Comfy-Org repackaged, fp16)",
    minComfyuiVersion: "0.46.0",
    files: [
      {
        role: "diffusion_model",
        path: "diffusion_models/wan2.2_ti2v_5B_fp16.safetensors",
        sha256:
          "456f901338bd9eadbded3828b819109a9b68e8a525ca5cf8d0049a69fcfeca1e",
        sizeBytes: 9_999_658_848,
        source: {
          repository: "Comfy-Org/Wan-2.2",
          file: "split_files/diffusion_models/wan2.2_ti2v_5B_fp16.safetensors",
        },
      },
      {
        role: "text_encoder",
        path: "text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors",
        sha256:
          "c3355d30191f1f066b26d93fba017ae9809dce6c627dda5f6a66eaa651204f68",
        sizeBytes: 6_735_906_897,
        source: {
          repository: "Comfy-Org/Wan-2.2",
          file: "split_files/text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors",
        },
      },
      {
        role: "vae",
        path: "vae/wan2.2_vae.safetensors",
        sha256:
          "e40321bd36b9709991dae2530eb4ac303dd168276980d3e9bc4b6e2b75fed156",
        sizeBytes: 1_409_400_960,
        source: {
          repository: "Comfy-Org/Wan-2.2",
          file: "split_files/vae/wan2.2_vae.safetensors",
        },
      },
    ],
    license: { ...APACHE, verifiedAt: "2026-12-20" },
    minProfile: "standard",
    evaluation: {
      status: "candidate",
      summary:
        "4 s clip on Apple M4 32 GB: draft 352×608 / 12 steps 11.6 min, standard 512×896 / 20 steps 47 min (doc 58).",
    },
  },
];

export const COMFYUI_CATALOG: readonly ComfyuiCatalogEntry[] = Object.freeze(
  entries.map((entry) => ComfyuiCatalogEntrySchema.parse(entry)),
);

export function findComfyuiEntry(id: string) {
  return COMFYUI_CATALOG.find((entry) => entry.id === id) ?? null;
}

// "0.46.0" style versions; anything unparsable counts as too old.
export function versionAtLeast(actual: string | null, minimum: string) {
  const parse = (value: string) => {
    const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(value.trim());
    return match ? match.slice(1, 4).map(Number) : null;
  };
  const a = actual ? parse(actual) : null;
  const m = parse(minimum);
  if (!a || !m) return false;
  for (let index = 0; index < 3; index += 1) {
    if (a[index]! !== m[index]!) return a[index]! > m[index]!;
  }
  return true;
}
