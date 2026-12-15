import {
  rememberAction,
  repurposeAction,
  updateTaskAction,
} from "./item-extras-actions";
import { RememberForm, RepurposeForm, TaskForm } from "./item-extras-forms";

// Task details, repurposing and project memory for one content item.
export function ItemExtras({
  item,
  path,
  projectId,
}: {
  item: { id: string; dueDate?: Date | null; assignee?: string | null };
  path: string;
  projectId: string;
}) {
  const ref = { itemId: item.id, path };
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <section
        aria-labelledby="task-heading"
        className="border-default bg-surface rounded-card border p-5"
      >
        <h3 className="font-semibold" id="task-heading">
          Task
        </h3>
        <p className="text-secondary mt-1 text-sm">
          Who is responsible and when it is due. Shown on the board.
        </p>
        <div className="mt-3">
          <TaskForm
            action={updateTaskAction.bind(null, ref)}
            assignee={item.assignee ?? null}
            dueDate={
              item.dueDate ? item.dueDate.toISOString().slice(0, 10) : null
            }
          />
        </div>
      </section>
      <section
        aria-labelledby="repurpose-heading"
        className="border-default bg-surface rounded-card border p-5"
      >
        <h3 className="font-semibold" id="repurpose-heading">
          Repurpose
        </h3>
        <p className="text-secondary mt-1 text-sm">
          Create new pieces from this one. This piece does not change.
        </p>
        <div className="mt-3">
          <RepurposeForm action={repurposeAction.bind(null, ref)} />
        </div>
      </section>
      <section
        aria-labelledby="memory-heading"
        className="border-default bg-surface rounded-card border p-5"
      >
        <h3 className="font-semibold" id="memory-heading">
          Remember for this project
        </h3>
        <div className="mt-3">
          <RememberForm
            action={rememberAction.bind(null, { projectId, path })}
          />
        </div>
      </section>
    </div>
  );
}
