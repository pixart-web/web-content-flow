import { describe, expect, it } from "vitest";

import { parseContactsCsv, simulateSend } from "./email-crm";

describe("email marketing (fase 36)", () => {
  it("simulates a send and excludes contacts without consent or with opt-out", () => {
    const contacts =
      parseContactsCsv(`email,name,consent_at,consent_source,opted_out_at,tags
ana@example.pt,Ana,2026-11-02,shop form,,newsletter
rui@example.pt,Rui,,,,newsletter
marta@example.pt,Marta,2026-10-01,event,2026-12-01,newsletter
ANA@example.pt,Ana again,2026-11-02,shop form,,newsletter
not-an-email,X,2026-11-02,form,,newsletter
joao@example.pt,João,2026-09-09,form,,newsletter
blocked@example.pt,B,2026-09-09,form,,newsletter
other@example.pt,O,2026-09-09,form,,wholesale`);
    const result = simulateSend(contacts, {
      suppression: ["blocked@example.pt"],
      tag: "newsletter",
    });
    expect(result.recipients.map((c) => c.email)).toEqual([
      "ana@example.pt",
      "joao@example.pt",
    ]);
    expect(result.excluded).toEqual([
      { email: "rui@example.pt", reason: "no_consent" },
      { email: "marta@example.pt", reason: "opted_out" },
      { email: "ana@example.pt", reason: "duplicate" },
      { email: "not-an-email", reason: "invalid_email" },
      { email: "blocked@example.pt", reason: "suppressed" },
    ]);
    expect(result.summary).toEqual({ sent: 2, excluded: 5 });
  });
});
