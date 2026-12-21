// Fase 36 (Email Marketing & CRM): a simulated send. Contacts without
// recorded consent, with an opt-out, on the suppression list or with an
// invalid address are excluded, each with its reason. Nothing is sent.

export type Contact = Readonly<{
  email: string;
  name?: string;
  consent?: { at: string; source: string } | null;
  optedOutAt?: string | null;
  tags?: readonly string[];
}>;
export type Exclusion =
  "no_consent" | "opted_out" | "suppressed" | "invalid_email" | "duplicate";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function simulateSend(
  contacts: readonly Contact[],
  options: { suppression?: readonly string[]; tag?: string } = {},
) {
  const suppressed = new Set(
    (options.suppression ?? []).map((e) => e.trim().toLowerCase()),
  );
  const seen = new Set<string>();
  const recipients: Contact[] = [];
  const excluded: { email: string; reason: Exclusion }[] = [];
  for (const contact of contacts) {
    if (options.tag && !contact.tags?.includes(options.tag)) continue;
    const email = contact.email.trim().toLowerCase();
    const reason: Exclusion | null = !EMAIL.test(email)
      ? "invalid_email"
      : seen.has(email)
        ? "duplicate"
        : suppressed.has(email)
          ? "suppressed"
          : contact.optedOutAt
            ? "opted_out"
            : !contact.consent
              ? "no_consent"
              : null;
    seen.add(email);
    if (reason) excluded.push({ email, reason });
    else recipients.push({ ...contact, email });
  }
  return {
    recipients,
    excluded,
    summary: { sent: recipients.length, excluded: excluded.length },
  };
}

// "email,name,consent_at,consent_source,opted_out_at,tags" with a header.
export function parseContactsCsv(csv: string): Contact[] {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  const cols = (header ?? "").split(",").map((c) => c.trim().toLowerCase());
  const at = (row: string[], name: string) =>
    row[cols.indexOf(name)]?.trim() || undefined;
  return rows.filter(Boolean).map((line) => {
    const row = line.split(",");
    const consentAt = at(row, "consent_at");
    return {
      email: at(row, "email") ?? "",
      ...(at(row, "name") ? { name: at(row, "name")! } : {}),
      consent: consentAt
        ? { at: consentAt, source: at(row, "consent_source") ?? "import" }
        : null,
      optedOutAt: at(row, "opted_out_at") ?? null,
      tags: (at(row, "tags") ?? "")
        .split(";")
        .map((t) => t.trim())
        .filter(Boolean),
    };
  });
}
