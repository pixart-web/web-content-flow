import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";

// Secrets of optional integrations (a MiniMax API key) are stored encrypted:
// AES-256-GCM, key derived from AUTH_SECRET with HKDF. On the desktop the
// AUTH_SECRET itself is kept by the Keychain-protected secrets file.

function key(authSecret: string) {
  return Buffer.from(
    hkdfSync("sha256", authSecret, "wcf-integrations", "secret-box-v1", 32),
  );
}

export function seal(plain: string, authSecret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(authSecret), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), body]
    .map((part) => (typeof part === "string" ? part : part.toString("base64")))
    .join(".");
}

export function open(sealed: string, authSecret: string): string {
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || !body)
    throw new Error("Unknown secret format.");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(authSecret),
    Buffer.from(iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(body, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
