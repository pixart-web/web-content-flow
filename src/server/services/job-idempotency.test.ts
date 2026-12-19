import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createJobOnce, isUniqueViolation } from "./job-idempotency";

const key = { projectId: "p1", idempotencyKey: "copy:v1" };
const conflict = Object.assign(new Error("Unique constraint failed"), {
  code: "P2002",
});

function lookup(found: { id: string } | null) {
  const findUnique = vi.fn().mockResolvedValue(found);
  return { prisma: { generationJob: { findUnique } }, findUnique };
}

describe("createJobOnce", () => {
  it("returns the created job", async () => {
    const { prisma, findUnique } = lookup(null);
    await expect(
      createJobOnce(prisma, key, async () => ({ id: "job-new" })),
    ).resolves.toEqual({ id: "job-new" });
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("returns the job a concurrent request created first", async () => {
    const { prisma, findUnique } = lookup({ id: "job-winner" });
    await expect(
      createJobOnce(prisma, key, () => Promise.reject(conflict)),
    ).resolves.toEqual({ id: "job-winner" });
    expect(findUnique).toHaveBeenCalledWith({
      where: { projectId_idempotencyKey: key },
      select: { id: true },
    });
  });

  it("rethrows other errors and a conflict with no job to return", async () => {
    const other = new Error("connection lost");
    await expect(
      createJobOnce(lookup(null).prisma, key, () => Promise.reject(other)),
    ).rejects.toBe(other);
    await expect(
      createJobOnce(lookup(null).prisma, key, () => Promise.reject(conflict)),
    ).rejects.toBe(conflict);
  });

  it("recognises only Prisma unique violations", () => {
    expect(isUniqueViolation(conflict)).toBe(true);
    expect(isUniqueViolation({ code: "P2025" })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});
