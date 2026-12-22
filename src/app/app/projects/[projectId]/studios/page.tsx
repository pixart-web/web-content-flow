import Link from "next/link";

import { requireProjectOwner } from "@/server/auth/authorization";

// The studios of etapas IV to VIII (doc 61, fases 18 a 40), one page each.
const STUDIOS = [
  {
    slug: "storyboard",
    title: "Storyboard",
    phases: "18 · 19",
    text: "Turn a script into scenes, reorder them safely and render a shot locally.",
  },
  {
    slug: "video-tools",
    title: "Video tools",
    phases: "18 · 22 · 34 · 35",
    text: "Local open-source tools: animated title cards, shorts from a long video, shot breakdown and delivery checks.",
  },
  {
    slug: "cinema",
    title: "Cinema, effects and motion",
    phases: "20 · 21 · 22",
    text: "Assemble shots with synced sound, add an animated mask, render a title with depth.",
  },
  {
    slug: "characters",
    title: "Characters",
    phases: "23",
    text: "Keep an original character the same across shots and review continuity.",
  },
  {
    slug: "nulls",
    title: "Send to Nulls",
    phases: "24",
    text: "Hand a finished cut to the Nulls editor; it waits and resumes if Nulls is closed.",
  },
  {
    slug: "audio",
    title: "Voice, music and sound",
    phases: "25 · 26 · 27 · 28",
    text: "Local PT-PT voice with authorisation, music, mixing, subtitles and dubbing.",
  },
  {
    slug: "site-plan",
    title: "Site plan",
    phases: "29",
    text: "A page map from the brief, with orphan pages and broken links found.",
  },
  {
    slug: "website-editor",
    title: "Website editor",
    phases: "30 · 31",
    text: "Edit the site visually at three widths, with undo, revisions, keyboard moves and reduced-motion entrances.",
  },
  {
    slug: "commerce",
    title: "Shop simulator",
    phases: "32",
    text: "Price an order with a discount and check stock after a cancellation.",
  },
  {
    slug: "publishing",
    title: "Publishing checks",
    phases: "33",
    text: "Check what WordPress shows against what was sent, and put back the previous version.",
  },
  {
    slug: "ads",
    title: "Ad formats",
    phases: "34",
    text: "One campaign in several formats; formats with cut or tiny text are not exported.",
  },
  {
    slug: "vertical-video",
    title: "Vertical video",
    phases: "35",
    text: "A 9:16 video with voice and subtitles kept inside the safe area.",
  },
  {
    slug: "email",
    title: "Email send check",
    phases: "36",
    text: "Simulate a send and see who is left out for consent or opt-out.",
  },
  {
    slug: "autopilot",
    title: "Autopilot schedule",
    phases: "37",
    text: "Schedule approved content; repeated triggers never publish twice.",
  },
  {
    slug: "analytics",
    title: "Metrics reconciliation",
    phases: "38",
    text: "Remove repeated events and compare metrics with figures you trust.",
  },
  {
    slug: "agents",
    title: "Agent budget",
    phases: "39",
    text: "Run a plan step by step and stop before the budget runs out.",
  },
  {
    slug: "releases",
    title: "Versions and rollback",
    phases: "40",
    text: "Installed versions, snapshots before updates and what a rollback restores.",
  },
] as const;

export default async function StudiosPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const { project } = await requireProjectOwner(projectId);
  return (
    <div className="max-w-5xl">
      <header>
        <p className="text-secondary text-sm">{project.name}</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">Studios</h1>
        <p className="text-secondary mt-3 max-w-prose">
          Everything here runs on this computer. Publishing, sending and shop
          orders are simulations unless a page says otherwise.
        </p>
      </header>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {STUDIOS.map((studio) => (
          <li key={studio.slug}>
            <Link
              className="border-default bg-surface hover:border-strong rounded-card block h-full border p-4"
              href={`/app/projects/${projectId}/studios/${studio.slug}`}
            >
              <p className="text-secondary text-xs tracking-wide uppercase">
                Phases {studio.phases}
              </p>
              <h2 className="font-display mt-1 text-lg font-semibold">
                {studio.title}
              </h2>
              <p className="text-secondary mt-2 text-sm">{studio.text}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
