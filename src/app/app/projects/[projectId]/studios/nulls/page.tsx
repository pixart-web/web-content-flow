import {
  retryNullsAction,
  sendToNullsAction,
} from "@/features/studios/nulls-actions";
import {
  field,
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
  exportStates,
  nullsAvailable,
  nullsUrl,
  tickExports,
} from "@/server/studios/nulls-studio";
import { ownedAssets } from "@/server/studios/studio-runs";

export default async function NullsPage({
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
  const status = await nullsAvailable();
  // Opening the page resumes exports that are due.
  if (status) await tickExports(prisma, owner);
  const [videos, states] = await Promise.all([
    ownedAssets(prisma, { ...owner, mimePrefix: "video/" }),
    exportStates(prisma, owner),
  ]);
  const waiting = states.filter((s) => s.status === "pending").length;
  return (
    <div className="max-w-4xl">
      <StudioHeader
        phases="24"
        projectId={projectId}
        projectName={project.name}
        title="Send to Nulls"
      >
        Sends a finished cut to the Nulls editor on this computer. Each version
        is sent once. If Nulls is closed, the export waits and is tried again
        later.
      </StudioHeader>
      <Notice message={searchText(query.message)} />
      <p
        className="border-default rounded-control mt-4 border p-3 text-sm"
        role="status"
      >
        {status
          ? `Nulls ${status.version ?? ""} is running at ${nullsUrl()}.`
          : `Nulls is not answering at ${nullsUrl()}. Exports wait until it is open.`}
      </p>
      <Panel title="Send a video">
        {videos.length ? (
          <form
            action={sendToNullsAction.bind(null, projectId)}
            className="flex flex-wrap items-end gap-3"
          >
            <label className="min-w-64 grow text-sm font-semibold">
              Video
              <select className={field} name="assetId">
                {videos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
            <button className={primaryButton}>Send to Nulls</button>
          </form>
        ) : (
          <p className="text-secondary text-sm">
            There are no videos in Assets yet. Make one in Cinema or Vertical
            video.
          </p>
        )}
      </Panel>
      <Panel title="Exports">
        {states.length ? (
          <>
            <ul className="divide-default divide-y text-sm">
              {states.map((state) => (
                <li
                  className="flex flex-wrap justify-between gap-2 py-2"
                  key={state.key}
                >
                  <span>
                    <span className="font-semibold">{state.title}</span> ·
                    version {state.revision}
                  </span>
                  <span
                    className={
                      state.status === "done" ? "text-success" : "text-warning"
                    }
                  >
                    {state.status === "done"
                      ? `Sent after ${state.attempts} attempt(s)`
                      : `Waiting · ${state.attempts} attempt(s)${state.lastError ? ` · ${state.lastError}` : ""}${state.nextAttemptAt ? ` · next try ${new Date(state.nextAttemptAt).toLocaleTimeString("en-GB")}` : ""}`}
                  </span>
                </li>
              ))}
            </ul>
            {waiting ? (
              <form
                action={retryNullsAction.bind(null, projectId)}
                className="mt-3"
              >
                <button className={secondaryButton}>Try now</button>
              </form>
            ) : null}
          </>
        ) : (
          <p className="text-secondary text-sm">Nothing sent yet.</p>
        )}
      </Panel>
    </div>
  );
}
