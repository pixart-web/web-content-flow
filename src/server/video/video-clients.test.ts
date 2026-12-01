import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { comfyPoll, comfyStatus, comfySubmit } from "./comfyui-client";
import { miniMaxCreate, miniMaxPoll } from "./minimax-client";
import { open, seal } from "./secret-box";

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

afterEach(() => vi.unstubAllGlobals());

describe("ComfyUI client", () => {
  it("submits, polls and finds the video output", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: URL | string, init?: RequestInit) => {
        calls.push(`${init?.method ?? "GET"} ${String(url)}`);
        if (String(url).endsWith("/prompt")) return reply({ prompt_id: "p1" });
        return reply({
          p1: {
            status: { status_str: "success", completed: true },
            outputs: {
              "13": {
                images: [
                  { filename: "clip.webm", subfolder: "wcf", type: "output" },
                ],
              },
            },
          },
        });
      }),
    );
    const base = "http://127.0.0.1:8188/";
    expect(
      await comfySubmit(base, { "1": { class_type: "X", inputs: {} } }),
    ).toBe("p1");
    expect(await comfyPoll(base, "p1")).toEqual({
      state: "done",
      file: { filename: "clip.webm", subfolder: "wcf", type: "output" },
    });
    expect(calls[0]).toBe("POST http://127.0.0.1:8188/prompt");
    expect(calls[1]).toBe("GET http://127.0.0.1:8188/history/p1");
  });

  it("reports a workflow error and a stopped ComfyUI", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        reply({
          p2: {
            status: {
              status_str: "error",
              messages: [
                ["execution_error", { exception_message: "Model missing" }],
              ],
            },
          },
        }),
      ),
    );
    expect(await comfyPoll("http://127.0.0.1:8188/", "p2")).toEqual({
      state: "failed",
      error: "Model missing",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new TypeError("refused"))),
    );
    expect((await comfyStatus("http://127.0.0.1:8188/")).ok).toBe(false);
  });
});

describe("MiniMax client", () => {
  it("creates an H3 task with the V2 body and reads the URL", async () => {
    let body: Record<string, unknown> = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/v2/video_generation")) {
          body = JSON.parse(String(init?.body));
          expect((init?.headers as Record<string, string>).Authorization).toBe(
            "Bearer key-123",
          );
          return reply({ task_id: "t1", base_resp: { status_code: 0 } });
        }
        return reply({
          task: { status: "succeeded", content: { url: "https://cdn/x.mp4" } },
        });
      }),
    );
    expect(
      await miniMaxCreate("key-123", {
        model: "MiniMax-H3-Lite",
        prompt: "A bridge at dawn",
        resolution: "768P",
        durationSeconds: 6,
        ratio: "9:16",
        generateAudio: false,
      }),
    ).toBe("t1");
    expect(body).toEqual({
      model: "MiniMax-H3-Lite",
      content: [{ type: "text", text: "A bridge at dawn" }],
      resolution: "768P",
      duration: 6,
      ratio: "9:16",
      generate_audio: false,
    });
    expect(await miniMaxPoll("key-123", "t1")).toEqual({
      state: "done",
      url: "https://cdn/x.mp4",
    });
  });

  it("surfaces API errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        reply(
          { base_resp: { status_code: 1004, status_msg: "invalid api key" } },
          401,
        ),
      ),
    );
    await expect(miniMaxPoll("bad", "t1")).rejects.toThrow("invalid api key");
  });
});

describe("secret box", () => {
  it("round-trips and refuses another secret", () => {
    const sealed = seal("sk-test", "a".repeat(32));
    expect(sealed).not.toContain("sk-test");
    expect(open(sealed, "a".repeat(32))).toBe("sk-test");
    expect(() => open(sealed, "b".repeat(32))).toThrow();
  });
});
