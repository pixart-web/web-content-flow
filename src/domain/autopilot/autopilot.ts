// Fase 37 (Autopilot, WCF side): an approved campaign is scheduled as one
// publication per item and slot. Events that trigger publishing (a timer
// tick, a retried webhook, a second scheduler) may arrive more than once;
// each publication has an idempotency key and is sent once. The link to
// Kiko (ADR-076, D-5) is not part of this: Kiko would only send events.

export type CampaignItem = Readonly<{
  id: string;
  status: string;
  channel: string;
  title: string;
}>;
export type Campaign = Readonly<{
  id: string;
  status: string;
  items: readonly CampaignItem[];
}>;
export type Slot = Readonly<{ itemId: string; at: string }>;

export type ScheduledPublication = Readonly<{
  key: string;
  campaignId: string;
  itemId: string;
  channel: string;
  at: string;
}>;

export const publicationKey = (campaignId: string, slot: Slot) =>
  `${campaignId}:${slot.itemId}:${new Date(slot.at).toISOString()}`;

export function scheduleCampaign(campaign: Campaign, slots: readonly Slot[]) {
  if (campaign.status !== "APPROVED")
    return {
      ok: false as const,
      message: "Only an approved campaign can be scheduled.",
    };
  const items = new Map(campaign.items.map((item) => [item.id, item]));
  const notApproved = slots
    .map((slot) => items.get(slot.itemId))
    .filter((item) => !item || item.status !== "APPROVED");
  if (notApproved.length)
    return {
      ok: false as const,
      message: "Every scheduled item must be approved.",
    };
  const byKey = new Map<string, ScheduledPublication>();
  for (const slot of slots) {
    const key = publicationKey(campaign.id, slot);
    byKey.set(key, {
      key,
      campaignId: campaign.id,
      itemId: slot.itemId,
      channel: items.get(slot.itemId)!.channel,
      at: new Date(slot.at).toISOString(),
    });
  }
  return {
    ok: true as const,
    publications: [...byKey.values()].sort((a, b) => a.at.localeCompare(b.at)),
  };
}

export interface PublicationLedger {
  // Returns false if the key was already claimed.
  claim(key: string): Promise<boolean>;
  complete(key: string, result: { remoteId: string }): Promise<void>;
  release(key: string): Promise<void>;
}

export class MemoryLedger implements PublicationLedger {
  readonly done = new Map<string, string>();
  private readonly claimed = new Set<string>();
  async claim(key: string) {
    if (this.claimed.has(key)) return false;
    this.claimed.add(key);
    return true;
  }
  async complete(key: string, result: { remoteId: string }) {
    this.done.set(key, result.remoteId);
  }
  async release(key: string) {
    this.claimed.delete(key);
  }
}

export type Publisher = (
  publication: ScheduledPublication,
) => Promise<{ remoteId: string }>;

// Handles one trigger event: publishes what is due and not yet claimed.
export async function onTrigger(
  event: { at: string },
  publications: readonly ScheduledPublication[],
  ledger: PublicationLedger,
  publish: Publisher,
) {
  const now = Date.parse(event.at);
  const sent: string[] = [];
  const failed: { key: string; error: string }[] = [];
  for (const publication of publications) {
    if (Date.parse(publication.at) > now) continue;
    if (!(await ledger.claim(publication.key))) continue;
    try {
      await ledger.complete(publication.key, await publish(publication));
      sent.push(publication.key);
    } catch (error) {
      // Not published: free the key so the next event retries it.
      await ledger.release(publication.key);
      failed.push({
        key: publication.key,
        error: error instanceof Error ? error.message : "Publishing failed.",
      });
    }
  }
  return { sent, failed };
}
