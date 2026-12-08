import { ResourceMonitor } from "@/features/system/resource-monitor";
import { requireUser } from "@/server/auth/require-user";
import { resourceSnapshot } from "@/server/system/resources";

export default async function ResourcesPage() {
  await requireUser("/app/settings/resources");
  const initial = await resourceSnapshot();
  return (
    <div className="max-w-4xl">
      <header>
        <p className="text-secondary text-sm">Settings</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">Resources</h1>
        <p className="text-secondary mt-3">
          Memory, processor and disk on the computer running Web Content Flow,
          and the local model in memory. Updates every 5 seconds.
        </p>
      </header>
      <ResourceMonitor initial={initial} />
    </div>
  );
}
