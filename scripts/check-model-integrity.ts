import {
  constants,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  writeSync,
  closeSync,
  existsSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { COMFYUI_CATALOG } from "../src/desktop/ai/comfyui-catalog";
import {
  activateComfyuiModel,
  comfyuiVersion,
} from "../src/desktop/ai/comfyui-models";
import { MODEL_CATALOG } from "../src/desktop/ai/model-catalog";
import {
  ModelIntegrityError,
  ollamaManifestPath,
  verifyFiles,
  verifyOllamaModel,
  type ModelIntegrity,
} from "../src/desktop/ai/model-integrity";

// Phase 03 acceptance (docs/technical/61): check version, licence and hash
// before activating a model, and reject a changed file — with the real
// models on this computer, not fixtures.
//
//   pnpm models:verify [--tamper-proof]
//
// 1. Hashes every catalog model that is installed: the ComfyUI image and
//    video models and the Ollama text models.
// 2. --tamper-proof: clones one real ComfyUI file and one real Ollama model
//    into a temporary folder (APFS copy-on-write clones, so the originals
//    are never written), changes one byte of each clone and shows that the
//    activation is refused. The clones are deleted at the end.
//
// COMFYUI_MODELS_DIR (default ../ComfyUI/models), OLLAMA_MODELS (default
// ~/.ollama/models) and COMFYUI_BASE_URL (default http://127.0.0.1:8188)
// override the locations. Read-only for both runtimes; downloads nothing.
// Exit 1 when an installed model fails or the tampered copy is accepted.

const comfyRoot =
  process.env.COMFYUI_MODELS_DIR ??
  join(process.cwd(), "..", "ComfyUI", "models");
const ollamaRoot =
  process.env.OLLAMA_MODELS?.trim() || join(homedir(), ".ollama", "models");
const comfyUrl = process.env.COMFYUI_BASE_URL ?? "http://127.0.0.1:8188";
const tamperProof = process.argv.includes("--tamper-proof");

type Row = {
  model: string;
  runtime: string;
  result: string;
  seconds: number;
  detail?: string;
};
const rows: Row[] = [];
let failed = false;

const summary = (integrity: ModelIntegrity) =>
  integrity.files
    .filter((file) => file.status !== "verified")
    .map((file) => `${file.path.replace(homedir(), "~")}: ${file.status}`)
    .join("; ");

async function timed<T>(work: () => Promise<T>) {
  const started = performance.now();
  const value = await work();
  return {
    value,
    seconds: Math.round((performance.now() - started) / 100) / 10,
  };
}

// Flip one byte in the middle of a file: same size, so only the hash can tell.
function flipByte(path: string, size: number) {
  const offset = Math.floor(size / 2);
  const fd = openSync(path, "r+");
  try {
    const byte = Buffer.alloc(1);
    readSync(fd, byte, 0, 1, offset);
    byte[0] = byte[0]! ^ 0xff;
    writeSync(fd, byte, 0, 1, offset);
  } finally {
    closeSync(fd);
  }
}

// APFS clone where possible: the clone shares blocks until it is written.
const cloneFile = (from: string, to: string) => {
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to, constants.COPYFILE_FICLONE);
};

async function main() {
  const version = await comfyuiVersion(comfyUrl);
  console.warn(
    `ComfyUI models: ${comfyRoot} (server ${version ?? "not running"})`,
  );
  console.warn(`Ollama models:  ${ollamaRoot.replace(homedir(), "~")}\n`);

  for (const entry of COMFYUI_CATALOG) {
    const installed = entry.files.some((file) =>
      existsSync(join(comfyRoot, file.path)),
    );
    if (!installed) {
      rows.push({
        model: entry.id,
        runtime: "comfyui",
        result: "not installed",
        seconds: 0,
      });
      continue;
    }
    const { value, seconds } = await timed(() =>
      verifyFiles({ modelId: entry.id, root: comfyRoot, files: entry.files }),
    );
    rows.push({
      model: entry.id,
      runtime: "comfyui",
      result: value.verified ? "verified" : "REJECTED",
      seconds,
      ...(value.verified ? {} : { detail: summary(value) }),
    });
    if (!value.verified) failed = true;
  }

  for (const entry of MODEL_CATALOG) {
    if (!existsSync(ollamaManifestPath(ollamaRoot, entry.tag))) {
      rows.push({
        model: entry.tag,
        runtime: "ollama",
        result: "not installed",
        seconds: 0,
      });
      continue;
    }
    const { value, seconds } = await timed(() =>
      verifyOllamaModel({
        modelId: entry.id,
        modelsDir: ollamaRoot,
        tag: entry.tag,
        manifestDigest: entry.manifestDigest,
      }),
    );
    rows.push({
      model: entry.tag,
      runtime: "ollama",
      result: value.verified ? "verified" : "REJECTED",
      seconds,
      ...(value.verified ? {} : { detail: summary(value) }),
    });
    if (!value.verified) failed = true;
  }

  if (tamperProof) {
    const scratch = mkdtempSync(join(tmpdir(), "wcf-tamper-"));
    try {
      // ComfyUI: the smallest file of the image model, through the real
      // activation path (licence, version, hashes).
      const entry = COMFYUI_CATALOG.find(
        (candidate) => candidate.kind === "image",
      )!;
      const file = [...entry.files].sort(
        (a, b) => a.sizeBytes - b.sizeBytes,
      )[0]!;
      const fakeRoot = join(scratch, "comfyui");
      for (const each of entry.files)
        cloneFile(join(comfyRoot, each.path), join(fakeRoot, each.path));
      const activate = () =>
        activateComfyuiModel({
          entry,
          modelsRoot: fakeRoot,
          comfyuiVersion: version ?? entry.minComfyuiVersion,
          licenseAcceptedAt: new Date(),
        });
      const before = await timed(activate);
      rows.push({
        model: `${entry.id} (clone)`,
        runtime: "comfyui",
        result: "activated",
        seconds: before.seconds,
      });
      flipByte(join(fakeRoot, file.path), file.sizeBytes);
      const after = await timed(() =>
        activate().then(
          () => "ACCEPTED",
          (error: unknown) =>
            error instanceof ModelIntegrityError
              ? `rejected: ${summary(error.integrity)}`
              : `error: ${String(error)}`,
        ),
      );
      rows.push({
        model: `${entry.id} (1 byte changed in ${file.path})`,
        runtime: "comfyui",
        result: after.value.startsWith("rejected") ? "rejected" : after.value,
        seconds: after.seconds,
        detail: after.value.replace(scratch, "<tmp>"),
      });
      if (!after.value.startsWith("rejected")) failed = true;

      // Ollama: the smallest installed catalog model.
      const installed = MODEL_CATALOG.filter((candidate) =>
        existsSync(ollamaManifestPath(ollamaRoot, candidate.tag)),
      ).sort((a, b) => a.sizeBytes - b.sizeBytes)[0];
      if (installed) {
        const fakeOllama = join(scratch, "ollama");
        const manifestFile = ollamaManifestPath(ollamaRoot, installed.tag);
        cloneFile(manifestFile, ollamaManifestPath(fakeOllama, installed.tag));
        const manifest = JSON.parse(readFileSync(manifestFile, "utf8")) as {
          config: { digest: string };
          layers: { digest: string; size: number; mediaType: string }[];
        };
        for (const blob of [manifest.config, ...manifest.layers]) {
          const name = `sha256-${blob.digest.slice(7)}`;
          cloneFile(
            join(ollamaRoot, "blobs", name),
            join(fakeOllama, "blobs", name),
          );
        }
        const verify = () =>
          verifyOllamaModel({
            modelId: installed.id,
            modelsDir: fakeOllama,
            tag: installed.tag,
            manifestDigest: installed.manifestDigest,
          });
        const ok = await timed(verify);
        rows.push({
          model: `${installed.tag} (clone)`,
          runtime: "ollama",
          result: ok.value.verified ? "verified" : "REJECTED",
          seconds: ok.seconds,
        });
        if (!ok.value.verified) failed = true;
        const weights = manifest.layers.find(
          (layer) => layer.mediaType === "application/vnd.ollama.image.model",
        )!;
        flipByte(
          join(fakeOllama, "blobs", `sha256-${weights.digest.slice(7)}`),
          weights.size,
        );
        const bad = await timed(verify);
        rows.push({
          model: `${installed.tag} (1 byte changed in the weights)`,
          runtime: "ollama",
          result: bad.value.verified ? "ACCEPTED" : "rejected",
          seconds: bad.seconds,
          detail: summary(bad.value).replace(scratch, "<tmp>"),
        });
        if (bad.value.verified) failed = true;
      }
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }

  for (const row of rows)
    console.warn(
      `${row.result.padEnd(14)} ${`${row.seconds} s`.padStart(7)}  ${row.runtime.padEnd(8)} ${row.model}`,
    );
  for (const row of rows)
    if (row.detail) console.warn(`- ${row.model}: ${row.detail}`);
  console.warn(failed ? "\nFAIL" : "\nPASS");
  process.exit(failed ? 1 : 0);
}

void main();
