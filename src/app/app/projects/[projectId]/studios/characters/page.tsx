import { characterPrompt } from "@/domain/character/character";
import {
  generateShotsAction,
  saveCharacterAction,
} from "@/features/studios/character-actions";
import {
  Check,
  field,
  MediaPreview,
  Notice,
  Panel,
  primaryButton,
  searchText,
  secondaryButton,
  StudioHeader,
} from "@/features/studios/studio-ui";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import {
  getCharacter,
  listCharacters,
  reviewShots,
} from "@/server/studios/character-studio";
import { ownedAssets } from "@/server/studios/studio-runs";

export default async function CharactersPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const { userId, project } = await requireProjectOwner(projectId);
  const prisma = getPrisma();
  const owner = { userId, projectId };
  const [characters, images] = await Promise.all([
    listCharacters(prisma, owner),
    ownedAssets(prisma, { ...owner, mimePrefix: "image/" }),
  ]);
  const runId = searchText(query.run) ?? characters[0]?.id;
  const run = runId ? await getCharacter(prisma, owner, runId) : null;
  const picked = [1, 2, 3]
    .map((i) => searchText(query[`shot${i}`]))
    .filter((v): v is string => !!v);
  const shotIds = picked.length ? picked : (run?.metadata.generated ?? []);
  const review =
    run && shotIds.length
      ? await reviewShots(prisma, owner, run.metadata.sheet, shotIds)
      : null;
  return (
    <div className="max-w-5xl">
      <StudioHeader
        phases="23"
        projectId={projectId}
        projectName={project.name}
        title="Characters"
      >
        An original character is a sheet of fixed traits, colours and a seed.
        Every shot uses the same sheet, and the review checks that each shot
        still shows the character&apos;s colours.
      </StudioHeader>
      <Notice message={searchText(query.message)} />
      <Panel title="Character sheet">
        <form
          action={saveCharacterAction.bind(null, projectId)}
          className="grid gap-3 sm:grid-cols-2"
        >
          <label className="text-sm font-semibold">
            Name
            <input
              className={field}
              defaultValue={run?.metadata.sheet.name ?? "Rita"}
              maxLength={60}
              name="name"
            />
          </label>
          <label className="text-sm font-semibold">
            Seed (keeps the look)
            <input
              className={field}
              defaultValue={run?.metadata.sheet.seed ?? 4242}
              name="seed"
              type="number"
            />
          </label>
          <label className="text-sm font-semibold sm:col-span-2">
            Traits, one per line
            <textarea
              className={field}
              defaultValue={(
                run?.metadata.sheet.traits ?? [
                  "young baker with short curly red hair",
                  "green raincoat",
                  "yellow boots",
                ]
              ).join("\n")}
              name="traits"
              rows={3}
            />
          </label>
          <fieldset className="flex gap-4 sm:col-span-2">
            <legend className="text-sm font-semibold">
              Colours that must stay visible
            </legend>
            {[0, 1, 2].map((i) => (
              <input
                aria-label={`Colour ${i + 1}`}
                className="h-10 w-16"
                defaultValue={
                  run?.metadata.sheet.palette[i] ??
                  ["#C0392B", "#1E8449", "#F4D03F"][i]
                }
                key={i}
                name={`colour${i + 1}`}
                type="color"
              />
            ))}
          </fieldset>
          {[0, 1, 2].map((i) => (
            <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2" key={i}>
              <label className="text-sm font-semibold">
                Shot {i + 1}: action
                <input
                  className={field}
                  defaultValue={
                    run?.metadata.shots[i]?.action ??
                    [
                      "unlocks the bakery door",
                      "kneads dough",
                      "hands a loaf to a customer",
                    ][i]
                  }
                  name={`action${i + 1}`}
                />
              </label>
              <label className="text-sm font-semibold">
                Setting
                <input
                  className={field}
                  defaultValue={
                    run?.metadata.shots[i]?.setting ??
                    ["street at dawn", "bakery kitchen", "shop counter"][i]
                  }
                  name={`setting${i + 1}`}
                />
              </label>
            </div>
          ))}
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <input name="original" type="checkbox" /> This character is
            original: not a real person and not someone else&apos;s character.
          </label>
          <div className="sm:col-span-2">
            <button className={primaryButton}>Save sheet</button>
          </div>
        </form>
      </Panel>
      {run ? (
        <Panel title={`${run.metadata.sheet.name}: three shots`}>
          <ol className="text-secondary list-decimal space-y-1 pl-5 text-sm">
            {run.metadata.shots.map((shot, i) => (
              <li key={i}>{characterPrompt(run.metadata.sheet, shot)}</li>
            ))}
          </ol>
          <form
            action={generateShotsAction.bind(null, projectId, run.id)}
            className="mt-3"
          >
            <button className={secondaryButton}>
              Generate the three shots locally
            </button>
          </form>
          <form className="mt-4 grid gap-3 sm:grid-cols-4 sm:items-end">
            <input name="run" type="hidden" value={run.id} />
            {[1, 2, 3].map((i) => (
              <label className="text-sm font-semibold" key={i}>
                Shot {i}
                <select
                  className={field}
                  defaultValue={shotIds[i - 1] ?? ""}
                  name={`shot${i}`}
                >
                  <option value="">—</option>
                  {images.map((image) => (
                    <option key={image.id} value={image.id}>
                      {image.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <button className={primaryButton}>Review continuity</button>
          </form>
          {review ? (
            <ul className="mt-4 grid gap-4 sm:grid-cols-3">
              {review.review.map((shot, i) => (
                <li
                  className="border-default rounded-control border p-3"
                  key={shot.shotId}
                >
                  <MediaPreview
                    assetId={shot.shotId}
                    label={`Shot ${i + 1}`}
                    mimeType="image/png"
                  />
                  <ul className="mt-2">
                    <Check ok={shot.consistent}>
                      {shot.consistent
                        ? "All the sheet's colours are present."
                        : `Needs review: missing ${shot.missing.join(", ")}.`}
                    </Check>
                  </ul>
                  <div className="mt-2 flex gap-1" aria-label="Main colours">
                    {review.colours[i]?.colours.slice(0, 6).map((c) => (
                      <span
                        className="h-4 w-4 rounded"
                        key={c.hex}
                        style={{ background: c.hex }}
                        title={`${c.hex} ${(c.share * 100).toFixed(0)}%`}
                      />
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </Panel>
      ) : null}
    </div>
  );
}
