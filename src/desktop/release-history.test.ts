// @vitest-environment node
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import * as backups from "./backups";
import { listSnapshots } from "./backups";
import {
  applyUpdate,
  currentRelease,
  readHistory,
  recordInstall,
  recordLaunch,
  rollback,
  rollbackToVersion,
} from "./release-history";
import { installationPaths, loadOrCreateSecrets } from "./shell/installation";

// A stand-in for a stopped PostgreSQL data directory.
function fakeData(dataDir: string, rows: string) {
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, "PG_VERSION"), "17\n");
  writeFileSync(join(dataDir, "rows.txt"), rows);
}
const cipher = {
  encrypt: async (s: string) => Buffer.from(s).reverse(),
  decrypt: async (b: Buffer) => Buffer.from(b).reverse().toString(),
};

describe("release lifecycle (fase 40)", () => {
  it("installs, updates, restores and rolls back, with two isolated installations", async () => {
    const base = mkdtempSync(join(tmpdir(), "release-"));
    const a = installationPaths(join(base, "client-a"));
    const b = installationPaths(join(base, "client-b"));

    // Install: each client gets its own data, secrets and history.
    for (const [paths, rows] of [
      [a, "a:1"],
      [b, "b:1"],
    ] as const) {
      fakeData(paths.dataDir, rows);
      recordInstall(paths.root, "1.0.0", ["0001_init"]);
    }
    const [secretsA, secretsB] = await Promise.all([
      loadOrCreateSecrets(a.secretsFile, cipher),
      loadOrCreateSecrets(b.secretsFile, cipher),
    ]);
    expect(secretsA.secrets.databasePassword).not.toBe(
      secretsB.secrets.databasePassword,
    );
    expect((await loadOrCreateSecrets(a.secretsFile, cipher)).created).toBe(
      false,
    );
    expect(() => recordInstall(a.root, "1.0.0", [])).toThrow(
      "Already installed",
    );

    // Update without schema changes: no snapshot.
    expect(
      applyUpdate({
        root: a.root,
        dataDir: a.dataDir,
        backupsDir: a.backupsDir,
        version: "1.0.1",
        migrations: ["0001_init"],
      }).entry.snapshotDir,
    ).toBeNull();
    expect(() =>
      applyUpdate({
        root: a.root,
        dataDir: a.dataDir,
        backupsDir: a.backupsDir,
        version: "1.0.0",
        migrations: [],
      }),
    ).toThrow("not newer");

    // Update with a migration: snapshot first, then the data changes.
    const update = applyUpdate({
      root: a.root,
      dataDir: a.dataDir,
      backupsDir: a.backupsDir,
      version: "1.1.0",
      migrations: ["0001_init", "0002_orders"],
      now: new Date("2026-12-20T10:00:00Z"),
    });
    expect(update.newMigrations).toEqual(["0002_orders"]);
    expect(listSnapshots(a.backupsDir)).toHaveLength(1);
    writeFileSync(join(a.dataDir, "rows.txt"), "a:1,a:2-new-schema");

    // Rollback to 1.0.1 restores the data from before the migration, and keeps the newer data aside.
    const back = rollback({
      root: a.root,
      dataDir: a.dataDir,
      now: new Date("2026-12-20T11:00:00Z"),
    });
    expect(back).toMatchObject({
      from: "1.1.0",
      to: "1.0.1",
      restoredData: true,
    });
    expect(readFileSync(join(a.dataDir, "rows.txt"), "utf8")).toBe("a:1");
    expect(readFileSync(join(back.previousDataDir!, "rows.txt"), "utf8")).toBe(
      "a:1,a:2-new-schema",
    );
    expect(currentRelease(a.root)?.version).toBe("1.0.1");

    // Rollback without a schema change leaves the data alone.
    expect(rollback({ root: a.root, dataDir: a.dataDir })).toMatchObject({
      to: "1.0.0",
      restoredData: false,
    });
    expect(() => rollback({ root: a.root, dataDir: a.dataDir })).toThrow(
      "no earlier version",
    );

    // Client B was never touched.
    expect(readFileSync(join(b.dataDir, "rows.txt"), "utf8")).toBe("b:1");
    expect(readHistory(b.root).entries.map((e) => e.version)).toEqual([
      "1.0.0",
    ]);
    expect(existsSync(b.backupsDir)).toBe(false);
  });

  it("refuses to roll back a schema change with no snapshot", () => {
    const root = mkdtempSync(join(tmpdir(), "release-"));
    const paths = installationPaths(root);
    fakeData(paths.dataDir, "x");
    recordInstall(root, "1.0.0", ["0001"]);
    const update = applyUpdate({
      root,
      dataDir: paths.dataDir,
      backupsDir: paths.backupsDir,
      version: "2.0.0",
      migrations: ["0001", "0002"],
    });
    // The snapshot is lost (deleted by hand).
    rmSync(update.entry.snapshotDir!, { recursive: true });
    expect(() => rollback({ root, dataDir: paths.dataDir })).toThrow(
      "No snapshot from before 2.0.0",
    );
    expect(currentRelease(root)?.version).toBe("2.0.0");
  });

  it("records launches and rolls back when an older version is installed", () => {
    const root = mkdtempSync(join(tmpdir(), "release-"));
    const paths = installationPaths(root);
    fakeData(paths.dataDir, "v1");
    expect(
      recordLaunch({
        root,
        version: "1.0.0",
        migrations: ["0001"],
        snapshotDir: null,
      }),
    ).toBe("installed");
    expect(
      recordLaunch({
        root,
        version: "1.0.0",
        migrations: ["0001"],
        snapshotDir: null,
      }),
    ).toBe("same");
    // 1.1.0 launches: prepareLocalDatabase took this snapshot, then migrated.
    const { createSnapshot } = backups;
    const snapshot = createSnapshot({
      dataDir: paths.dataDir,
      backupsDir: paths.backupsDir,
      label: "before-0002",
      reason: "pre-migration",
      appliedMigrations: ["0001"],
    });
    writeFileSync(join(paths.dataDir, "rows.txt"), "v1+v2");
    expect(
      recordLaunch({
        root,
        version: "1.1.0",
        migrations: ["0001", "0002"],
        snapshotDir: snapshot.dir,
      }),
    ).toBe("updated");
    // The owner reinstalls 1.0.0.
    const steps = rollbackToVersion({
      root,
      dataDir: paths.dataDir,
      version: "1.0.0",
    });
    expect(steps.map((s) => [s.from, s.to, s.restoredData])).toEqual([
      ["1.1.0", "1.0.0", true],
    ]);
    expect(readFileSync(join(paths.dataDir, "rows.txt"), "utf8")).toBe("v1");
    expect(
      recordLaunch({
        root,
        version: "1.0.0",
        migrations: ["0001"],
        snapshotDir: null,
      }),
    ).toBe("same");
    expect(
      rollbackToVersion({ root, dataDir: paths.dataDir, version: "1.0.0" }),
    ).toEqual([]);
  });
});
