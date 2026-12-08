import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";

// In-app notifications for the account owner (no email, no push service).

export async function notify(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId?: string | null;
    kind: string;
    title: string;
    body?: string | null;
    href?: string | null;
  },
) {
  return prisma.notification.create({
    data: {
      userId: input.userId,
      projectId: input.projectId ?? null,
      kind: input.kind.slice(0, 60),
      title: input.title.slice(0, 200),
      body: input.body ? input.body.slice(0, 2000) : null,
      href: input.href && input.href.startsWith("/app/") ? input.href : null,
    },
  });
}

export function listNotifications(
  prisma: PrismaClient,
  userId: string,
  options: { unreadOnly?: boolean; take?: number } = {},
) {
  return prisma.notification.findMany({
    where: { userId, ...(options.unreadOnly ? { readAt: null } : {}) },
    orderBy: { createdAt: "desc" },
    take: Math.min(options.take ?? 100, 200),
  });
}

export function unreadCount(prisma: PrismaClient, userId: string) {
  return prisma.notification.count({ where: { userId, readAt: null } });
}

export async function markRead(
  prisma: PrismaClient,
  userId: string,
  notificationId?: string,
) {
  const result = await prisma.notification.updateMany({
    where: {
      userId,
      readAt: null,
      ...(notificationId ? { id: notificationId } : {}),
    },
    data: { readAt: new Date() },
  });
  return result.count;
}

/** Keeps the list short: read notifications older than 90 days go. */
export async function pruneNotifications(
  prisma: PrismaClient,
  now = new Date(),
) {
  const cutoff = new Date(now.getTime() - 90 * 86_400_000);
  const result = await prisma.notification.deleteMany({
    where: { readAt: { lt: cutoff } },
  });
  return result.count;
}
