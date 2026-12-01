import {
  saveComfySettingsAction,
  saveMiniMaxSettingsAction,
} from "@/features/video-render/render-actions";
import {
  ComfySettingsForm,
  MiniMaxSettingsForm,
} from "@/features/video-render/video-settings-forms";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { comfyStatus } from "@/server/video/comfyui-client";
import { getVideoSettings } from "@/server/video/video-settings";

// Settings → Video: the local ComfyUI and the optional MiniMax account.
export default async function VideoSettingsPage() {
  const user = await requireUser("/app/settings/video");
  const settings = await getVideoSettings(getPrisma(), user.id);
  const comfy = await comfyStatus(settings.comfy.baseUrl);
  return (
    <div className="max-w-2xl">
      <header>
        <p className="text-secondary text-sm">Settings</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">Video</h1>
        <p className="text-secondary mt-3">
          Turn video scripts into clips. ComfyUI runs on this computer and is
          free. MiniMax H3 is an optional cloud service you pay per second.
        </p>
      </header>

      <section className="border-default bg-surface rounded-card mt-8 border p-5">
        <h2 className="font-display text-xl font-semibold">
          ComfyUI (this computer)
        </h2>
        <p
          className={`mt-2 text-sm font-semibold ${comfy.ok ? "text-success" : "text-warning"}`}
          role="status"
        >
          {comfy.ok
            ? `Running${comfy.version ? ` · ComfyUI ${comfy.version}` : ""}${comfy.device ? ` · ${comfy.device}` : ""}`
            : comfy.error}
        </p>
        {!comfy.ok ? (
          <p className="text-secondary mt-2 text-sm">
            Install ComfyUI (the desktop app or from source) and start it. The
            recommended starter is Wan 2.2 TI2V 5B (Apache-2.0): put{" "}
            <code>wan2.2_ti2v_5B_fp16.safetensors</code>,{" "}
            <code>umt5_xxl_fp8_e4m3fn_scaled.safetensors</code> and{" "}
            <code>wan2.2_vae.safetensors</code>{" "}
            (Comfy-Org/Wan_2.2_ComfyUI_Repackaged) in ComfyUI’s models folders.
            Video needs a Mac with 32 GB or more.
          </p>
        ) : null}
        <ComfySettingsForm
          action={saveComfySettingsAction}
          baseUrl={settings.comfy.baseUrl}
          custom={settings.comfy.custom}
          starter={settings.comfy.starter}
          workflowName={settings.comfy.workflowName}
        />
      </section>

      <section className="border-default bg-surface rounded-card mt-6 border p-5">
        <h2 className="font-display text-xl font-semibold">
          MiniMax H3 (cloud, optional)
        </h2>
        <p className="text-secondary mt-2 text-sm">
          The visual prompt of each clip is sent to MiniMax. Every render shows
          its estimated cost and waits for your confirmation. The key is stored
          encrypted on this computer.
        </p>
        <MiniMaxSettingsForm
          action={saveMiniMaxSettingsAction}
          keyHint={settings.minimax.keyHint}
          model={settings.minimax.model}
        />
      </section>
    </div>
  );
}
