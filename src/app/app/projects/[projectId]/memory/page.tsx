import { MEMORY_KINDS, type MemoryKind } from "@/domain/memory/memory";
import { rememberAction } from "@/features/content/item-extras-actions";
import { RememberForm } from "@/features/content/item-extras-forms";
import {
  acceptSuggestionAction,
  changeMemoryAction,
} from "@/features/memory/memory-actions";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { listMemories, suggestFromEdits } from "@/server/memory/memory-service";

export default async function ProjectMemoryPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const { userId } = await requireProjectOwner(projectId);
  const prisma = getPrisma();
  const [memories, suggestions] = await Promise.all([
    listMemories(prisma, userId, projectId),
    suggestFromEdits(prisma, userId, projectId),
  ]);
  const path = `/app/projects/${projectId}/memory`;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section
        aria-labelledby="memory-list"
        className="border-default bg-surface rounded-panel border p-6"
      >
        <h2 className="font-display text-xl font-semibold" id="memory-list">
          Project memory
        </h2>
        <p className="text-secondary mt-2 text-sm">
          Preferences, decisions and words to avoid. Every generation for this
          project receives up to 20 of them, pinned first, as guidance next to
          the Brief and the Brand Profile.
        </p>
        {memories.length ? (
          <ul className="mt-4 grid gap-2">
            {memories.map((memory) => (
              <li
                className="border-default rounded-control flex flex-wrap items-start justify-between gap-3 border p-3"
                key={memory.id}
              >
                <div className="min-w-0">
                  <p className="text-sm">
                    <span className="font-semibold">
                      {MEMORY_KINDS[memory.kind as MemoryKind] ?? memory.kind}:
                    </span>{" "}
                    {memory.text}
                  </p>
                  <p className="text-secondary text-xs">
                    {memory.pinned ? "Pinned · " : ""}
                    {memory.source === "EDIT"
                      ? "Learned from your edits"
                      : "Added by you"}
                  </p>
                </div>
                <div className="flex gap-3 text-sm">
                  <form
                    action={changeMemoryAction.bind(null, {
                      projectId,
                      memoryId: memory.id,
                      pinned: !memory.pinned,
                    })}
                  >
                    <button className="text-link font-semibold underline underline-offset-2">
                      {memory.pinned ? "Unpin" : "Pin"}
                    </button>
                  </form>
                  <form
                    action={changeMemoryAction.bind(null, {
                      projectId,
                      memoryId: memory.id,
                      remove: true,
                    })}
                  >
                    <button className="text-error font-semibold underline underline-offset-2">
                      Forget
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-secondary mt-4 text-sm">Nothing remembered yet.</p>
        )}
      </section>
      <div className="space-y-6">
        <section
          aria-labelledby="memory-add"
          className="border-default bg-surface rounded-panel border p-6"
        >
          <h2 className="font-display text-lg font-semibold" id="memory-add">
            Add
          </h2>
          <div className="mt-3">
            <RememberForm
              action={rememberAction.bind(null, { projectId, path })}
            />
          </div>
        </section>
        <section
          aria-labelledby="memory-learned"
          className="border-default bg-surface rounded-panel border p-6"
        >
          <h2
            className="font-display text-lg font-semibold"
            id="memory-learned"
          >
            From your edits
          </h2>
          {suggestions.length ? (
            <>
              <p className="text-secondary mt-2 text-sm">
                Words you removed from generated text in more than one piece.
              </p>
              <ul className="mt-3 grid gap-2">
                {suggestions.map((s) => (
                  <li
                    className="flex items-center justify-between gap-2 text-sm"
                    key={s.word}
                  >
                    <span>
                      “{s.word}” · {s.count} pieces
                    </span>
                    <form
                      action={acceptSuggestionAction.bind(null, {
                        projectId,
                        word: s.word,
                      })}
                    >
                      <button className="text-link font-semibold underline underline-offset-2">
                        Avoid it
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-secondary mt-2 text-sm">
              Nothing yet. When you edit generated text, words you keep removing
              appear here.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
