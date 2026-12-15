import { describe, expect, it } from "vitest";

import { AssetUpdateSchema, defaultKind, sniffFileType } from "./assets";

const bytes = (values: number[]) =>
  new Uint8Array([...values, ...Array(16).fill(0)]);

describe("asset files", () => {
  it("recognises files by their content, not their name", () => {
    expect(
      sniffFileType(bytes([0x89, 0x50, 0x4e, 0x47]), "logo.jpg")?.mimeType,
    ).toBe("image/png");
    expect(
      sniffFileType(bytes([0x77, 0x4f, 0x46, 0x32]), "a.bin")?.extension,
    ).toBe("woff2");
    expect(
      sniffFileType(bytes([0x25, 0x50, 0x44, 0x46]), "x.pdf")?.kinds,
    ).toEqual(["DOCUMENT"]);
    expect(
      sniffFileType(new TextEncoder().encode("<svg xmlns='x'/>"), "a.svg")
        ?.mimeType,
    ).toBe("image/svg+xml");
    expect(
      sniffFileType(new TextEncoder().encode("<svg/>"), "a.html"),
    ).toBeNull();
    expect(sniffFileType(bytes([0x4d, 0x5a]), "setup.exe")).toBeNull();
  });

  it("keeps a requested kind only when the file fits it", () => {
    const png = sniffFileType(bytes([0x89, 0x50, 0x4e, 0x47]), "a.png")!;
    expect(defaultKind(png, "IMAGE")).toBe("IMAGE");
    expect(defaultKind(png, "FONT")).toBe("LOGO");
  });

  it("normalises tags and empty fields", () => {
    expect(
      AssetUpdateSchema.parse({
        name: "Logo",
        role: "",
        altText: " ",
        tags: "Blue, blue, Hero ,",
      }),
    ).toEqual({
      name: "Logo",
      role: null,
      altText: null,
      tags: ["blue", "hero"],
    });
  });
});

describe("audio files", () => {
  it("recognises common audio formats by content", async () => {
    const { sniffFileType } = await import("./assets");
    const bytes = (...values: number[]) =>
      new Uint8Array([...values, ...new Array(16).fill(0)]);
    expect(sniffFileType(bytes(0x49, 0x44, 0x33), "song.mp3")?.mimeType).toBe(
      "audio/mpeg",
    );
    expect(
      sniffFileType(
        bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45),
        "a.wav",
      )?.mimeType,
    ).toBe("audio/wav");
    expect(
      sniffFileType(
        bytes(0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20),
        "a.m4a",
      )?.kinds,
    ).toEqual(["AUDIO"]);
    expect(
      sniffFileType(
        bytes(0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d),
        "clip.mp4",
      )?.mimeType,
    ).toBe("video/mp4");
  });
});
