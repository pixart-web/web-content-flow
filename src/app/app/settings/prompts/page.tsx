import { BRAND_AUTHORITY_INSTRUCTIONS } from "@/ai/prompts/shared/instructions";
import {
  CURRENT_PROMPT_VERSION,
  loadPromptCatalog,
} from "@/ai/prompts/registry";
import { savePromptOverrideAction } from "@/features/prompts/prompt-actions";
import { PromptOverrideForm } from "@/features/prompts/prompt-override-form";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { listOverrides } from "@/server/prompts/prompt-library-service";

const MODULE_LABELS: Record<string, string> = {
  BRAND_PROFILE: "Brand Profile",
  WEBSITE: "Website",
  SOCIAL: "Social",
  ADS: "Ads & Creative",
  VIDEO: "Video & Reels",
  COPY: "General Copy",
  CALENDAR: "Content Calendar",
};

const pretty = (value: string) =>
  value
    .toLocaleLowerCase()
    .replaceAll("_", " ")
    .replace(/^\w/, (c) => c.toUpperCase());

// Prompt library: the versioned prompts in the code, read-only, plus the
// owner's own instructions per module or per prompt.
export default async function PromptLibraryPage() {
  const user = await requireUser("/app/settings/prompts");
  const [prompts, overrides] = await Promise.all([
    loadPromptCatalog(),
    listOverrides(getPrisma(), user.id),
  ]);
  const byKey = new Map(overrides.map((o) => [o.promptKey, o]));
  const modules = [...new Set(prompts.map((p) => p.module))];
  return (
    <div className="max-w-4xl">
      <header>
        <p className="text-secondary text-sm">Settings</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">
          Prompt library
        </h1>
        <p className="text-secondary mt-3">
          The prompts that generate each content type (version{" "}
          {CURRENT_PROMPT_VERSION}). They are part of the app and versioned with
          it. Add your own instructions to a whole module or to one content
          type; they apply to every project.
        </p>
      </header>
      <details className="border-default bg-surface rounded-card mt-6 border p-5">
        <summary className="cursor-pointer font-semibold">
          Shared rules for every prompt
        </summary>
        <pre className="text-secondary mt-3 text-xs whitespace-pre-wrap">
          {BRAND_AUTHORITY_INSTRUCTIONS}
        </pre>
      </details>
      {modules.map((module) => {
        const list = prompts.filter((p) => p.module === module);
        const moduleKey = `${module.toLocaleLowerCase()}.*`;
        const moduleOverride = byKey.get(moduleKey);
        return (
          <section
            aria-labelledby={`prompts-${module}`}
            className="border-default bg-surface rounded-card mt-6 border p-5"
            key={module}
          >
            <h2
              className="font-display text-xl font-semibold"
              id={`prompts-${module}`}
            >
              {MODULE_LABELS[module] ?? module}
            </h2>
            <p className="text-secondary mt-1 text-sm">
              {list.length} prompts ·{" "}
              {list.filter((p) => byKey.get(p.key)?.instructions).length +
                (moduleOverride ? 1 : 0)}{" "}
              with your instructions
            </p>
            {module !== "BRAND_PROFILE" ? (
              <div className="mt-4">
                <h3 className="text-sm font-semibold">
                  For every {MODULE_LABELS[module]} prompt
                </h3>
                <div className="mt-2">
                  <PromptOverrideForm
                    action={savePromptOverrideAction.bind(null, moduleKey)}
                    enabled={moduleOverride?.enabled ?? true}
                    id={`override-${module}`}
                    instructions={moduleOverride?.instructions ?? ""}
                  />
                </div>
              </div>
            ) : null}
            <ul className="mt-4 grid gap-2">
              {list.map((prompt) => {
                const override = byKey.get(prompt.key);
                return (
                  <li
                    className="border-default rounded-control border"
                    key={prompt.key}
                  >
                    <details className="p-3">
                      <summary className="cursor-pointer text-sm">
                        <span className="font-semibold">
                          {pretty(prompt.contentType)}
                        </span>{" "}
                        ·{" "}
                        {prompt.key.endsWith(".transform")
                          ? "transform"
                          : "generate"}
                        {override?.instructions ? " · your instructions" : ""}
                      </summary>
                      <dl className="text-secondary mt-3 grid gap-1 text-xs">
                        <div>
                          <dt className="inline font-semibold">Key: </dt>
                          <dd className="inline font-mono">{prompt.key}</dd>
                        </div>
                        <div>
                          <dt className="inline font-semibold">Model tier: </dt>
                          <dd className="inline">{prompt.modelTier}</dd>
                        </div>
                        <div>
                          <dt className="inline font-semibold">
                            Output limit:{" "}
                          </dt>
                          <dd className="inline">
                            {prompt.maximumOutputTokens} tokens
                          </dd>
                        </div>
                        <div>
                          <dt className="inline font-semibold">Repair: </dt>
                          <dd className="inline">{prompt.repairPolicy}</dd>
                        </div>
                      </dl>
                      <div className="mt-3">
                        <PromptOverrideForm
                          action={savePromptOverrideAction.bind(
                            null,
                            prompt.key,
                          )}
                          enabled={override?.enabled ?? true}
                          id={`override-${prompt.key.replaceAll(".", "-")}`}
                          instructions={override?.instructions ?? ""}
                        />
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
