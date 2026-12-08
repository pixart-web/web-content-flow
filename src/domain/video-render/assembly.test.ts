import { describe, expect, it } from "vitest";

import { assemblyPlan, ffmpegArgs, subtitleCues, toSrt } from "./assembly";

const clips = [
  { key: "hook", label: "Hook", prompt: "p", durationSeconds: 4 },
  { key: "scene-1", label: "Scene 1", prompt: "p", durationSeconds: 6 },
  { key: "closing", label: "Closing", prompt: "p", durationSeconds: 4 },
];
const row = (
  id: string,
  clipKey: string,
  minutes: number,
  status = "SUCCEEDED",
) => ({
  id,
  status,
  provider: "comfyui",
  params: {
    clipKey,
    durationSeconds: clipKey === "scene-1" ? 6 : 4,
    ratio: "9:16",
  },
  outputFile: `renders/p/${id}.mp4`,
  createdAt: new Date(Date.UTC(2027, 0, 1, 0, minutes)),
});

describe("video assembly", () => {
  it("uses the newest finished render of each clip, in script order", () => {
    const { planned, missing } = assemblyPlan(clips, [
      row("old", "scene-1", 1),
      row("new", "scene-1", 5),
      row("failed", "hook", 9, "FAILED"),
      row("hook", "hook", 2),
    ]);
    expect(planned.map((clip) => clip.renderId)).toEqual(["hook", "new"]);
    expect(missing).toEqual(["Closing"]);
  });

  it("times one subtitle per clip from the script", () => {
    const snapshot = {
      schemaVersion: "1.0",
      contentType: "VIDEO_SCRIPT",
    };
    expect(subtitleCues(snapshot, [])).toEqual([]);
    const srt = toSrt([
      { start: 0, end: 4, text: "Walk the city in comfort" },
      {
        start: 4,
        end: 10.5,
        text: "A long line that has to wrap because it is longer than forty-two characters",
      },
    ]);
    expect(srt).toContain(
      "1\n00:00:00,000 --> 00:00:04,000\nWalk the city in comfort\n",
    );
    expect(srt).toContain(
      "00:00:04,000 --> 00:00:10,500\nA long line that has to wrap because it is\nlonger than forty-two characters\n",
    );
  });

  it("builds ffmpeg arguments for burned or soft subtitles and music", () => {
    const soft = ffmpegArgs({
      clips: ["a.mp4", "b.mp4"],
      width: 720,
      height: 1280,
      output: "out.mp4",
      srtPath: "/tmp/x.srt",
      burnSubtitles: false,
      audioPath: "music.mp3",
    });
    expect(soft).toEqual(
      expect.arrayContaining([
        "-map",
        "[joined]",
        "-map",
        "2:a",
        "-map",
        "3:s",
        "-c:s",
        "mov_text",
        "-shortest",
      ]),
    );
    expect(soft[soft.indexOf("-filter_complex") + 1]).toContain(
      "concat=n=2:v=1:a=0[joined]",
    );
    const burned = ffmpegArgs({
      clips: ["a.mp4"],
      width: 1280,
      height: 720,
      output: "out.mp4",
      srtPath: "/tmp/x.srt",
      burnSubtitles: true,
    });
    expect(burned[burned.indexOf("-filter_complex") + 1]).toContain(
      "subtitles='/tmp/x.srt'",
    );
    expect(burned).toContain("[out]");
    expect(burned).not.toContain("mov_text");
  });
});
