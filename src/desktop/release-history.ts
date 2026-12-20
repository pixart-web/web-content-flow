import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

import { createSnapshot, restoreSnapshot } from "./backups";
import { compareVersions, parseVersion } from "./shell/updates";

// Fase 40 (Release): the desktop edition keeps a history of installed
// versions. An update that brings migrations takes a pre-migration snapshot
// first; rolling back to the previous version restores that snapshot, since
// an older app cannot run on a newer schema. A rollback with no snapshot
// for a schema change is refused. The data dir must be stopped.

export type ReleaseEntry = Readonly<{
  version: string;
  installedAt: string;
  migrations: readonly string[];
  snapshotDir: string | null; // taken before this version's migrations
}>;

export type ReleaseHistory = Readonly<{
  format: 1;
  entries: readonly ReleaseEntry[];
}>;

export const historyFile = (root: string) => join(root, "releases.json");

export function readHistory(root: string): ReleaseHistory {
  const file = historyFile(root);
  return existsSync(file)
    ? (JSON.parse(readFileSync(file, "utf8")) as ReleaseHistory)
    : { format: 1, entries: [] };
}

function writeHistory(root: string, history: ReleaseHistory) {
  const file = historyFile(root);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(history, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}

export const currentRelease = (root: string) =>
  readHistory(root).entries.at(-1) ?? null;

export function recordInstall(
  root: string,
  version: string,
  migrations: readonly string[],
  now = new Date(),
) {
  const history = readHistory(root);
  if (history.entries.length)
    throw new Error("Already installed: use an update.");
  writeHistory(root, {
    format: 1,
    entries: [
      {
        version,
        installedAt: now.toISOString(),
        migrations: [...migrations],
        snapshotDir: null,
      },
    ],
  });
}

export function applyUpdate(input: {
  root: string;
  dataDir: string;
  backupsDir: string;
  version: string;
  migrations: readonly string[];
  now?: Date;
}) {
  const history = readHistory(input.root);
  const current = history.entries.at(-1);
  if (!current) throw new Error("Nothing installed.");
  const [from, to] = [
    parseVersion(current.version),
    parseVersion(input.version),
  ];
  if (!from || !to || compareVersions(to, from) <= 0)
    throw new Error(`${input.version} is not newer than ${current.version}.`);
  const newMigrations = input.migrations.filter(
    (m) => !current.migrations.includes(m),
  );
  const snapshot = newMigrations.length
    ? createSnapshot({
        dataDir: input.dataDir,
        backupsDir: input.backupsDir,
        label: `before-${input.version}`,
        reason: "pre-migration",
        appliedMigrations: current.migrations,
        ...(input.now ? { now: input.now } : {}),
      })
    : null;
  const entry: ReleaseEntry = {
    version: input.version,
    installedAt: (input.now ?? new Date()).toISOString(),
    migrations: [...input.migrations],
    snapshotDir: snapshot?.dir ?? null,
  };
  writeHistory(input.root, { format: 1, entries: [...history.entries, entry] });
  return { entry, newMigrations };
}

export function rollback(input: { root: string; dataDir: string; now?: Date }) {
  const history = readHistory(input.root);
  const current = history.entries.at(-1);
  const previous = history.entries.at(-2);
  if (!current || !previous)
    throw new Error("There is no earlier version to go back to.");
  const schemaChanged =
    current.migrations.length !== previous.migrations.length ||
    current.migrations.some((m) => !previous.migrations.includes(m));
  let restored: ReturnType<typeof restoreSnapshot> | null = null;
  if (schemaChanged) {
    if (!current.snapshotDir || !existsSync(current.snapshotDir))
      throw new Error(
        `No snapshot from before ${current.version}; rolling back would leave a newer schema.`,
      );
    restored = restoreSnapshot({
      snapshotDir: current.snapshotDir,
      dataDir: input.dataDir,
      ...(input.now ? { now: input.now } : {}),
    });
  }
  writeHistory(input.root, {
    format: 1,
    entries: history.entries.slice(0, -1),
  });
  return {
    from: current.version,
    to: previous.version,
    restoredData: restored !== null,
    previousDataDir: restored?.previousDataDir ?? null,
  };
}

// Called at every launch of the desktop app, after the migrations ran.
// The snapshot is the one prepareLocalDatabase took before migrating.
export function recordLaunch(input: {
  root: string;
  version: string;
  migrations: readonly string[];
  snapshotDir: string | null;
  now?: Date;
}) {
  const history = readHistory(input.root);
  const current = history.entries.at(-1);
  const now = (input.now ?? new Date()).toISOString();
  if (!current) {
    writeHistory(input.root, {
      format: 1,
      entries: [
        {
          version: input.version,
          installedAt: now,
          migrations: [...input.migrations],
          snapshotDir: null,
        },
      ],
    });
    return "installed" as const;
  }
  if (current.version === input.version) return "same" as const;
  const [from, to] = [
    parseVersion(current.version),
    parseVersion(input.version),
  ];
  // An older app after a rollback: the history already says so.
  if (!from || !to || compareVersions(to, from) < 0) return "older" as const;
  writeHistory(input.root, {
    format: 1,
    entries: [
      ...history.entries,
      {
        version: input.version,
        installedAt: now,
        migrations: [...input.migrations],
        snapshotDir: input.snapshotDir,
      },
    ],
  });
  return "updated" as const;
}

// An older app was installed over a newer one: undo the newer versions'
// data changes, newest first, before PostgreSQL starts. Data from after
// each snapshot is moved aside, never deleted.
export function rollbackToVersion(input: {
  root: string;
  dataDir: string;
  version: string;
  now?: Date;
}) {
  const target = parseVersion(input.version);
  const steps: ReturnType<typeof rollback>[] = [];
  if (!target) return steps;
  for (;;) {
    const current = currentRelease(input.root);
    const version = current ? parseVersion(current.version) : null;
    if (!current || !version || compareVersions(version, target) <= 0)
      return steps;
    if (readHistory(input.root).entries.length < 2) return steps;
    steps.push(
      rollback({
        root: input.root,
        dataDir: input.dataDir,
        ...(input.now ? { now: input.now } : {}),
      }),
    );
  }
}
