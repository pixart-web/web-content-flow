import "server-only";

import { z } from "zod";

import type { PrismaClient } from "@/generated/prisma/client";
import type { WordPressConnection } from "@/domain/wordpress/wordpress";
import { getServerEnv } from "@/lib/env/server";
import { open, seal } from "@/server/video/secret-box";

// One WordPress site per user. The Application Password is stored encrypted
// (AES-256-GCM, key derived from AUTH_SECRET), like the MiniMax key.

const PROVIDER = "wordpress";

const ConfigSchema = z
  .object({
    siteUrl: z.string(),
    username: z.string(),
    apiBase: z.string(),
    userDisplayName: z.string().optional(),
  })
  .strip();

export type WordPressSettings =
  | { configured: false }
  | {
      configured: true;
      siteUrl: string;
      username: string;
      userDisplayName: string | null;
      passwordHint: string;
    };

export async function getWordPressSettings(
  prisma: PrismaClient,
  userId: string,
): Promise<WordPressSettings> {
  const row = await prisma.userIntegration.findUnique({
    where: { userId_provider: { userId, provider: PROVIDER } },
  });
  const config = ConfigSchema.safeParse(row?.config);
  if (!row?.encryptedSecret || !config.success) return { configured: false };
  return {
    configured: true,
    siteUrl: config.data.siteUrl,
    username: config.data.username,
    userDisplayName: config.data.userDisplayName ?? null,
    passwordHint: "•••• •••• ••••",
  };
}

/** The full connection, for server code that talks to the site. */
export async function getWordPressConnection(
  prisma: PrismaClient,
  userId: string,
): Promise<(WordPressConnection & { apiBase: string }) | null> {
  const row = await prisma.userIntegration.findUnique({
    where: { userId_provider: { userId, provider: PROVIDER } },
  });
  const config = ConfigSchema.safeParse(row?.config);
  if (!row?.encryptedSecret || !config.success) return null;
  try {
    return {
      siteUrl: config.data.siteUrl,
      username: config.data.username,
      apiBase: config.data.apiBase,
      applicationPassword: open(
        row.encryptedSecret,
        getServerEnv().AUTH_SECRET,
      ),
    };
  } catch {
    // AUTH_SECRET changed: the stored password can no longer be read.
    return null;
  }
}

export async function saveWordPressConnection(
  prisma: PrismaClient,
  userId: string,
  connection: WordPressConnection & {
    apiBase: string;
    userDisplayName: string;
  },
) {
  const config = {
    siteUrl: connection.siteUrl,
    username: connection.username,
    apiBase: connection.apiBase,
    userDisplayName: connection.userDisplayName,
  };
  const encryptedSecret = seal(
    connection.applicationPassword,
    getServerEnv().AUTH_SECRET,
  );
  await prisma.userIntegration.upsert({
    where: { userId_provider: { userId, provider: PROVIDER } },
    update: { config, encryptedSecret },
    create: { userId, provider: PROVIDER, config, encryptedSecret },
  });
}

export async function removeWordPressConnection(
  prisma: PrismaClient,
  userId: string,
) {
  await prisma.userIntegration.deleteMany({
    where: { userId, provider: PROVIDER },
  });
}
