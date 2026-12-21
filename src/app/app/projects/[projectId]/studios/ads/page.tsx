import {
  AD_FORMATS,
  AD_TEXT_LIMITS,
  buildAdCampaign,
} from "@/domain/ads/ad-campaign";
import {
  layoutComposition,
  renderCompositionSvg,
} from "@/domain/graphic/composition";
import { exportAdsAction } from "@/features/studios/ads-actions";
import {
  Check,
  field,
  Notice,
  Panel,
  primaryButton,
  searchText,
  secondaryButton,
  StudioHeader,
} from "@/features/studios/studio-ui";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { loadBrandKit } from "@/server/graphic/brand-kit-service";

export default async function AdsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const { userId, project } = await requireProjectOwner(projectId);
  const loaded = await loadBrandKit(getPrisma(), { userId, projectId });
  const title = searchText(query.title) ?? "Fresh sourdough daily";
  const body = searchText(query.body) ?? "Baked in Porto before sunrise.";
  const cta = searchText(query.cta) ?? "Order now";
  const asked = ([] as string[])
    .concat(query.format ?? ["feed", "story"])
    .filter((id): id is keyof typeof AD_FORMATS => id in AD_FORMATS);
  const campaign =
    loaded && title
      ? buildAdCampaign(
          { title, ...(body ? { body } : {}), ...(cta ? { cta } : {}) },
          loaded.kit,
          asked.map((id) => AD_FORMATS[id]),
        )
      : null;
  return (
    <div className="max-w-6xl">
      <StudioHeader
        phases="34"
        projectId={projectId}
        projectName={project.name}
        title="Ad formats"
      >
        One campaign laid out with the brand kit in each format. A format whose
        text is cut, does not fit, is too long for the platform or too small to
        read (under 10 px) blocks the export.
      </StudioHeader>
      <Notice message={searchText(query.message)} />
      {/* Preview is a plain GET form; the export form sends exactly what was previewed. */}
      <form
        action={`/app/projects/${projectId}/studios/ads`}
        className="mt-6 grid gap-3 sm:grid-cols-3"
      >
        <label className="text-sm font-semibold">
          Title (up to {AD_TEXT_LIMITS.title})
          <input className={field} defaultValue={title} name="title" />
        </label>
        <label className="text-sm font-semibold">
          Text (up to {AD_TEXT_LIMITS.body})
          <input className={field} defaultValue={body} name="body" />
        </label>
        <label className="text-sm font-semibold">
          Button (up to {AD_TEXT_LIMITS.cta})
          <input className={field} defaultValue={cta} name="cta" />
        </label>
        <fieldset className="flex flex-wrap gap-4 sm:col-span-3">
          <legend className="text-sm font-semibold">Formats</legend>
          {Object.values(AD_FORMATS).map((format) => (
            <label className="flex items-center gap-1 text-sm" key={format.id}>
              <input
                defaultChecked={asked.includes(format.id)}
                name="format"
                type="checkbox"
                value={format.id}
              />{" "}
              {format.label}
            </label>
          ))}
        </fieldset>
        <div className="sm:col-span-3">
          <button className={secondaryButton}>Preview</button>
        </div>
      </form>
      <form action={exportAdsAction.bind(null, projectId)} className="mt-3">
        <input name="title" type="hidden" value={title} />
        {body ? <input name="body" type="hidden" value={body} /> : null}
        {cta ? <input name="cta" type="hidden" value={cta} /> : null}
        {asked.map((id) => (
          <input key={id} name="format" type="hidden" value={id} />
        ))}
        <button className={primaryButton} disabled={!campaign?.exportable}>
          Export the previewed formats to Assets
        </button>
      </form>
      {campaign ? (
        <Panel
          title={
            campaign.exportable
              ? "Every format can be exported"
              : "Export blocked"
          }
        >
          <ul className="grid gap-4 md:grid-cols-2">
            {campaign.results.map((result) => (
              <li
                className="border-default rounded-control border p-3"
                key={result.format.id}
              >
                <p className="font-semibold">
                  {result.format.label} · {result.format.width}×
                  {result.format.height}
                </p>
                {/* Blocked formats are still shown, so the problem can be seen. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  alt={`${result.format.label} preview`}
                  className="bg-surface-subtle mt-2 max-h-80 rounded object-contain"
                  src={`data:image/svg+xml;base64,${Buffer.from(result.svg ?? renderCompositionSvg(layoutComposition({ title, ...(body ? { body } : {}), ...(cta ? { cta } : {}) }, loaded!.kit, result.format))).toString("base64")}`}
                />
                <ul className="mt-2 space-y-1">
                  {result.issues.length ? (
                    result.issues.map((issue) => (
                      <Check key={issue} ok={false}>
                        {issue}
                      </Check>
                    ))
                  ) : (
                    <Check ok>
                      Text fits, nothing is cut, and it can be read.
                    </Check>
                  )}
                </ul>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
