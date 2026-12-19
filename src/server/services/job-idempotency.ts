import "server-only";

// Jobs are unique per (projectId, idempotencyKey). Two identical requests at
// the same moment (double click, two tabs, a retried form) can both pass a
// "does it exist?" check; the database then lets only one insert succeed and
// the other fails with a unique-constraint error (Prisma P2002). The loser
// must get the winner's job, not a server error.

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

type JobKey = Readonly<{ projectId: string; idempotencyKey: string }>;

type JobLookup = {
  generationJob: {
    findUnique(args: {
      where: { projectId_idempotencyKey: JobKey };
      select: { id: true };
    }): Promise<{ id: string } | null>;
  };
};

/**
 * Runs `create` (a create or upsert keyed by projectId + idempotencyKey).
 * When a concurrent identical request created the job first, returns that
 * job instead. Any other error is rethrown unchanged.
 */
export async function createJobOnce(
  prisma: JobLookup,
  key: JobKey,
  create: () => Promise<{ id: string }>,
): Promise<{ id: string }> {
  try {
    const job = await create();
    return { id: job.id };
  } catch (error: unknown) {
    if (!isUniqueViolation(error)) throw error;
    const existing = await prisma.generationJob.findUnique({
      where: { projectId_idempotencyKey: key },
      select: { id: true },
    });
    if (!existing) throw error;
    return existing;
  }
}
