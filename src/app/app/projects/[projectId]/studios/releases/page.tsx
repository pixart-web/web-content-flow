import { existsSync } from "node:fs";
import { join } from "node:path";

import { listSnapshots } from "@/desktop/backups";
import { readHistory } from "@/desktop/release-history";
import { Check, Panel, StudioHeader } from "@/features/studios/studio-ui";
import { requireProjectOwner } from "@/server/auth/authorization";

// Fase 40: read-only. The desktop app records each version at launch and,
// if an older version is installed, restores the snapshot taken before
// the newer one migrated (src/desktop/shell/main.ts).
export default async function ReleasesPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const { project } = await requireProjectOwner(projectId);
  const root = process.env.WCF_INSTALL_ROOT;
  const history = root ? readHistory(root) : null;
  const snapshots = root ? listSnapshots(join(root, "backups")) : [];
  const entries = history ? [...history.entries].reverse() : [];
  const current = entries[0];
  const previous = entries[1];
  const schemaChanged =
    current && previous
      ? current.migrations.join() !== previous.migrations.join()
      : false;
  const canRollBack =
    !!previous &&
    (!schemaChanged ||
      (!!current?.snapshotDir && existsSync(current.snapshotDir)));
  return (
    <div className="max-w-4xl">
      <StudioHeader
        phases="40"
        projectId={projectId}
        projectName={project.name}
        title="Versions and rollback"
      >
        The desktop app records every version it runs. Before an update changes
        the database it takes a snapshot; installing the previous version again
        puts the data back from that snapshot, and keeps the newer data aside.
      </StudioHeader>
      {!root ? (
        <Panel title="Web edition">
          <p className="text-secondary text-sm">
            This history exists in the desktop app. In the web edition, versions
            and backups are handled by the server&apos;s deployment.
          </p>
        </Panel>
      ) : (
        <>
          <Panel title="Rollback">
            <ul className="space-y-1">
              <Check ok={!!current}>
                {current
                  ? `Running ${current.version}, installed ${current.installedAt.slice(0, 10)}.`
                  : "No version recorded yet."}
              </Check>
              {previous ? (
                <Check ok={canRollBack}>
                  {canRollBack
                    ? `Installing ${previous.version} again would ${schemaChanged ? "restore the snapshot from before this update" : "keep the data as it is (same database schema)"}.`
                    : `Going back to ${previous.version} is not possible: the snapshot from before this update is missing.`}
                </Check>
              ) : (
                <Check ok>There is no earlier version to go back to.</Check>
              )}
            </ul>
          </Panel>
          <Panel title="History">
            <ol className="divide-default divide-y text-sm">
              {entries.map((entry) => (
                <li
                  className="py-2"
                  key={`${entry.version}-${entry.installedAt}`}
                >
                  <span className="font-semibold">{entry.version}</span> ·{" "}
                  {entry.installedAt.slice(0, 16).replace("T", " ")} ·{" "}
                  {entry.migrations.length} migrations
                  {entry.snapshotDir ? (
                    <span className="text-secondary">
                      {" "}
                      · snapshot before update
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          </Panel>
          <Panel title="Snapshots">
            {snapshots.length ? (
              <ul className="text-sm">
                {snapshots.map((s) => (
                  <li key={s.dir}>
                    {s.manifest.createdAt.slice(0, 16).replace("T", " ")} ·{" "}
                    {s.manifest.reason} · {s.manifest.label} ·{" "}
                    {(s.manifest.bytes / 1_048_576).toFixed(1)} MB
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-secondary text-sm">No snapshots.</p>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
