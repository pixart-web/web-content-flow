import {
  scheduleAction,
  triggerAction,
} from "@/features/studios/autopilot-actions";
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
  approvedItems,
  scheduleState,
} from "@/server/studios/autopilot-studio";

const local = (d: Date) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);

export default async function AutopilotPage({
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
  const [items, state] = await Promise.all([
    approvedItems(prisma, owner),
    scheduleState(prisma, owner),
  ]);
  const now = new Date();
  return (
    <div className="max-w-5xl">
      <StudioHeader
        phases="37"
        projectId={projectId}
        projectName={project.name}
        title="Autopilot schedule"
      >
        Only approved content can be scheduled. Each publication has its own
        key, so a repeated or simultaneous trigger never publishes it twice.
        Publishing here is simulated; the link to Kiko is still a decision
        (D-5).
      </StudioHeader>
      <Notice message={searchText(query.message)} />
      <Panel title="Schedule approved content">
        {items.length ? (
          <form
            action={scheduleAction.bind(null, projectId)}
            className="grid gap-3 sm:grid-cols-3"
          >
            <fieldset className="grid gap-1 sm:col-span-3">
              <legend className="text-sm font-semibold">
                Approved content
              </legend>
              {items.map((item) => (
                <label
                  className="flex items-center gap-2 text-sm"
                  key={item.id}
                >
                  <input name="item" type="checkbox" value={item.id} />{" "}
                  {item.title}{" "}
                  <span className="text-secondary">
                    · {item.module.toLowerCase()}
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="text-sm font-semibold">
              Name
              <input
                className={field}
                defaultValue="Winter campaign"
                name="title"
              />
            </label>
            <label className="text-sm font-semibold">
              First publication
              <input
                className={field}
                defaultValue={local(new Date(now.getTime() - 60_000))}
                name="start"
                type="datetime-local"
              />
            </label>
            <label className="text-sm font-semibold">
              Then every (hours)
              <input
                className={field}
                defaultValue={2}
                min={0}
                name="every"
                type="number"
              />
            </label>
            <div>
              <button className={primaryButton}>Schedule</button>
            </div>
          </form>
        ) : (
          <p className="text-secondary text-sm">
            There is no approved content in this project. Approve something on
            the Board first.
          </p>
        )}
      </Panel>
      <Panel title="Trigger">
        <form
          action={triggerAction.bind(null, projectId)}
          className="flex flex-wrap items-end gap-3"
        >
          <label className="text-sm font-semibold">
            As if it were
            <input
              className={field}
              defaultValue={local(now)}
              name="at"
              type="datetime-local"
            />
          </label>
          <button className={primaryButton} name="copies" value="1">
            Trigger once
          </button>
          <button className={secondaryButton} name="copies" value="3">
            Trigger 3 times at once
          </button>
        </form>
        {state.triggers.length ? (
          <ul className="text-secondary mt-3 space-y-1 text-xs">
            {state.triggers.map((t) => (
              <li key={t.id}>
                {t.createdAt.toLocaleString("en-GB")}: ×{t.metadata.copies},{" "}
                {t.metadata.sent.length} sent
              </li>
            ))}
          </ul>
        ) : null}
      </Panel>
      {state.schedules.map((schedule) => (
        <Panel key={schedule.id} title={schedule.metadata.title}>
          <ul className="divide-default divide-y text-sm">
            {schedule.metadata.publications.map((p) => {
              const done = state.published.get(p.key);
              return (
                <li
                  className="flex flex-wrap justify-between gap-2 py-2"
                  key={p.key}
                >
                  <span>
                    {new Date(p.at).toLocaleString("en-GB")} · {p.channel} ·{" "}
                    {items.find((i) => i.id === p.itemId)?.title ?? p.itemId}
                  </span>
                  <span
                    className={
                      done
                        ? done.count === 1
                          ? "text-success"
                          : "text-danger"
                        : "text-secondary"
                    }
                  >
                    {done
                      ? `Published ${done.count === 1 ? "once" : `${done.count} times`} · ${done.remoteId}`
                      : new Date(p.at) <= now
                        ? "Due"
                        : "Waiting"}
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
      ))}
    </div>
  );
}
