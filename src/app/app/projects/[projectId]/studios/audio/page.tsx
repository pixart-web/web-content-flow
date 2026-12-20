import {
  authorizeVoiceAction,
  dubAction,
  mixAction,
  musicAction,
  voiceAction,
} from "@/features/studios/audio-actions";
import {
  Check,
  field,
  MediaPreview,
  Notice,
  Panel,
  primaryButton,
  searchText,
  secondaryButton,
  StudioHeader,
} from "@/features/studios/studio-ui";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import {
  listAudioRuns,
  listEffectsAndMusic,
  voiceProfile,
} from "@/server/studios/audio-studio-service";

export default async function AudioPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const { userId, project } = await requireProjectOwner(projectId);
  const prisma = getPrisma();
  const owner = { userId, projectId };
  const [profile, runs, sounds] = await Promise.all([
    voiceProfile(prisma, owner),
    listAudioRuns(prisma, owner),
    listEffectsAndMusic(prisma, owner),
  ]);
  const mac = process.platform === "darwin";
  const num = (
    name: string,
    label: string,
    value: number | string,
    step = 1,
  ) => (
    <label className="text-sm font-semibold">
      {label}
      <input
        className={field}
        defaultValue={value}
        name={name}
        step={step}
        type="number"
      />
    </label>
  );
  return (
    <div className="max-w-5xl">
      <StudioHeader
        phases="25 · 26 · 27 · 28"
        projectId={projectId}
        projectName={project.name}
        title="Voice, music and sound"
      >
        Everything is made on this computer. The voice is the macOS voice Joana
        (Portuguese, Portugal) and is refused until someone records an
        authorisation for this project.
      </StudioHeader>
      <Notice message={searchText(query.message)} />
      {!mac ? (
        <Notice message="The voice needs macOS. Music and mixing work everywhere." />
      ) : null}
      <Panel title={`Voice authorisation · ${profile.label}`}>
        {profile.authorization ? (
          <form
            action={authorizeVoiceAction.bind(null, projectId)}
            className="flex flex-wrap items-center gap-3 text-sm"
          >
            <span>
              Authorised by <strong>{profile.authorization.grantedBy}</strong>{" "}
              on {profile.authorization.grantedAt.slice(0, 10)} ·{" "}
              {profile.authorization.scope}
            </span>
            <button className={secondaryButton} name="withdraw" value="1">
              Withdraw
            </button>
          </form>
        ) : (
          <form
            action={authorizeVoiceAction.bind(null, projectId)}
            className="grid gap-3 sm:grid-cols-2"
          >
            <label className="text-sm font-semibold">
              Authorised by
              <input
                className={field}
                maxLength={80}
                name="grantedBy"
                placeholder="Name of the person responsible"
              />
            </label>
            <label className="text-sm font-semibold">
              Scope
              <input
                className={field}
                defaultValue="This project"
                maxLength={120}
                name="scope"
              />
            </label>
            <label className="flex items-start gap-2 text-sm sm:col-span-2">
              <input name="confirm" type="checkbox" /> I confirm this voice may
              be used for this project. Whether macOS voices can be used in
              client work is the owner&apos;s decision (D-4).
            </label>
            <div>
              <button className={primaryButton}>Record authorisation</button>
            </div>
          </form>
        )}
      </Panel>
      <Panel title="Speak a text (PT-PT)">
        <form action={voiceAction.bind(null, projectId)} className="grid gap-3">
          <textarea
            className={field}
            defaultValue="Pão fresco todas as manhãs, feito com calma no Porto."
            maxLength={1000}
            name="text"
            rows={3}
          />
          <div>
            <button className={primaryButton}>Speak</button>
          </div>
        </form>
      </Panel>
      <div className="grid gap-x-6 md:grid-cols-2">
        <Panel title="Music">
          <form
            action={musicAction.bind(null, projectId)}
            className="grid grid-cols-3 gap-3"
          >
            {num("seconds", "Seconds", 15)}
            {num("seed", "Seed", 7)}
            {num("tempo", "BPM (optional)", "")}
            <div className="col-span-3">
              <button className={primaryButton}>Make a track</button>
            </div>
          </form>
        </Panel>
        <Panel title="Mix effects over music">
          <form
            action={mixAction.bind(null, projectId)}
            className="grid grid-cols-2 gap-3"
          >
            <label className="col-span-2 text-sm font-semibold">
              Music
              <select className={field} name="music">
                {sounds.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-2 text-sm font-semibold">
              Effect
              <select className={field} defaultValue="" name="effect">
                <option value="">A test boom</option>
                {sounds.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-2 text-sm font-semibold">
              Effect at (seconds, comma separated)
              <input className={field} defaultValue="1, 3, 5" name="at" />
            </label>
            {num("musicDb", "Music gain dB", 4)}
            {num("effectDb", "Effect gain dB", 6)}
            <div className="col-span-2">
              <button className={primaryButton} disabled={!sounds.length}>
                Mix
              </button>
            </div>
          </form>
        </Panel>
      </div>
      <Panel title="Subtitles and dub">
        <form action={dubAction.bind(null, projectId)} className="grid gap-3">
          <label className="text-sm font-semibold">
            One shot per line: start-end text (seconds)
            <textarea
              className={field}
              defaultValue={
                "0-3 Bom dia.\n3-6.5 O nosso pão leva vinte e quatro horas a fermentar.\n6.5-7.5 Esta frase é demasiado longa para caber num plano tão curto como este."
              }
              name="cues"
              rows={4}
            />
          </label>
          <div>
            <button className={primaryButton}>Make subtitles and dub</button>
          </div>
        </form>
      </Panel>
      {runs.length ? (
        <Panel title="Recent">
          <ul className="grid gap-4 md:grid-cols-2">
            {runs.map((run) => (
              <li
                className="border-default rounded-control border p-3"
                key={run.id}
              >
                <p className="font-semibold">{run.summary}</p>
                <p className="text-secondary text-xs">
                  {run.createdAt.toLocaleString("en-GB")}
                </p>
                {run.subjectId ? (
                  <MediaPreview
                    assetId={run.subjectId}
                    label={run.summary}
                    mimeType="audio/wav"
                  />
                ) : null}
                <ul className="mt-2 space-y-1">
                  {run.metadata.checks?.map((check) => (
                    <Check key={check.label} ok={check.ok}>
                      {check.label}
                    </Check>
                  ))}
                </ul>
                {run.metadata.transcript ? (
                  <p className="text-secondary mt-2 text-xs">
                    Heard back by Whisper: “{run.metadata.transcript}”
                  </p>
                ) : null}
                {run.metadata.srt ? (
                  <label className="mt-2 block text-xs font-semibold">
                    Subtitles (SRT)
                    <textarea
                      className={`${field} font-mono text-xs`}
                      readOnly
                      rows={6}
                      value={run.metadata.srt}
                    />
                  </label>
                ) : null}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
