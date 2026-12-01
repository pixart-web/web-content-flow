import {
  ShotListSnapshotSchema,
  VideoProductionBriefSnapshotSchema,
  VideoScriptSnapshotSchema,
} from "@/domain/video/video-schemas";

// Video Studio: turns a generated script into one visual prompt per clip.
// Video models render a few seconds at a time, so each scene or shot is a
// separate clip; spoken text and on-screen text are left to the edit.

export type ClipPrompt = {
  key: string;
  label: string;
  prompt: string;
  durationSeconds: number;
};

const MAX_PROMPT = 1800;

function join(parts: (string | undefined)[]): string {
  return parts
    .filter((part): part is string => Boolean(part?.trim()))
    .map((part) => part.trim().replace(/[.\s]+$/, ""))
    .join(". ")
    .concat(".")
    .slice(0, MAX_PROMPT);
}

function clampDuration(seconds: number) {
  return Math.min(15, Math.max(4, Math.round(seconds)));
}

export function clipPromptsFor(
  snapshot: unknown,
  style?: string | undefined,
): ClipPrompt[] {
  const script = VideoScriptSnapshotSchema.safeParse(snapshot);
  if (script.success) {
    const value = script.data;
    return [
      {
        key: "hook",
        label: "Hook",
        prompt: join([value.hook.visualDirection, style]),
        durationSeconds: 4,
      },
      ...value.scenes.map((scene) => ({
        key: scene.id,
        label: `Scene ${scene.ordinal}`,
        prompt: join([
          scene.visualDirection,
          scene.shotDescription,
          scene.presenterAction,
          style,
        ]),
        durationSeconds: clampDuration(scene.estimatedDurationSeconds),
      })),
      ...(value.closingCallToAction?.visualDirection
        ? [
            {
              key: "closing",
              label: "Closing",
              prompt: join([value.closingCallToAction.visualDirection, style]),
              durationSeconds: 4,
            },
          ]
        : []),
    ];
  }
  const shots = ShotListSnapshotSchema.safeParse(snapshot);
  if (shots.success)
    return shots.data.shots.map((shot) => ({
      key: shot.id,
      label: `Shot ${shot.ordinal}`,
      prompt: join([
        `${shot.shotType.replaceAll("_", " ").toLocaleLowerCase()} shot, ${shot.framing}`,
        `${shot.subject}: ${shot.action}`,
        shot.location,
        shot.cameraMovement && `Camera: ${shot.cameraMovement}`,
        shot.lightingDirection && `Lighting: ${shot.lightingDirection}`,
        style,
      ]),
      durationSeconds: clampDuration(shot.estimatedDurationSeconds ?? 5),
    }));
  const brief = VideoProductionBriefSnapshotSchema.safeParse(snapshot);
  if (brief.success) {
    const visual = brief.data.visualDirection;
    return [
      {
        key: "concept",
        label: "Concept",
        prompt: join([
          brief.data.concept,
          visual.style,
          visual.environment,
          visual.lightingDirection,
          visual.colorDirection,
          style,
        ]),
        durationSeconds: clampDuration(
          Math.min(brief.data.targetDurationSeconds, 10),
        ),
      },
    ];
  }
  return [];
}
