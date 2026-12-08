"use client";

import { useEffect, useState } from "react";

import type { ResourceSnapshot } from "@/server/system/resources";

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;
const pct = (part: number, total: number) =>
  total ? Math.round((part / total) * 100) : 0;

function Meter({
  label,
  value,
  detail,
}: {
  label: string;
  value: number;
  detail: string;
}) {
  return (
    <div className="border-default bg-surface rounded-card border p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{label}</span>
        <span className="font-display text-2xl font-semibold">{value}%</span>
      </div>
      <div
        aria-label={`${label} ${value}%`}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={value}
        className="bg-surface-subtle mt-2 h-2 overflow-hidden rounded-full"
        role="meter"
      >
        <div
          className={
            value > 85 ? "bg-error h-full" : "bg-action-primary h-full"
          }
          style={{ width: `${Math.min(100, value)}%` }}
        />
      </div>
      <p className="text-secondary mt-2 text-xs">{detail}</p>
    </div>
  );
}

export function ResourceMonitor({ initial }: { initial: ResourceSnapshot }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = setInterval(async () => {
      const response = await fetch("/api/system/resources", {
        cache: "no-store",
      }).catch(() => null);
      if (response?.ok)
        setSnapshot((await response.json()) as ResourceSnapshot);
    }, 5000);
    return () => clearInterval(timer);
  }, [paused]);
  const used = snapshot.memory.totalBytes - snapshot.memory.freeBytes;
  const load = Math.round(
    (snapshot.cpu.load1 / Math.max(1, snapshot.cpu.cores)) * 100,
  );
  const vram = snapshot.model.loaded.reduce((sum, m) => sum + m.vramBytes, 0);
  return (
    <div className="mt-6 space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Meter
          detail={`${gb(used)} of ${gb(snapshot.memory.totalBytes)} in use · this app ${gb(snapshot.memory.appBytes)}`}
          label="Memory"
          value={pct(used, snapshot.memory.totalBytes)}
        />
        <Meter
          detail={`${snapshot.cpu.cores} cores · load ${snapshot.cpu.load1.toFixed(2)} (1 min), ${snapshot.cpu.load5.toFixed(2)} (5 min)`}
          label="Processor"
          value={load}
        />
        {snapshot.disk ? (
          <Meter
            detail={`${gb(snapshot.disk.freeBytes)} free of ${gb(snapshot.disk.totalBytes)} where files are stored`}
            label="Disk"
            value={pct(
              snapshot.disk.totalBytes - snapshot.disk.freeBytes,
              snapshot.disk.totalBytes,
            )}
          />
        ) : null}
      </div>
      <section
        aria-labelledby="model-heading"
        className="border-default bg-surface rounded-card border p-5"
      >
        <h2 className="font-semibold" id="model-heading">
          Local model
        </h2>
        <p className="text-secondary mt-1 text-sm">
          {snapshot.model.configured
            ? `${snapshot.model.configured} · runtime ${snapshot.model.reachable ? "reachable" : "not reachable"}`
            : "No local model is configured."}
        </p>
        {snapshot.model.loaded.length ? (
          <ul className="mt-3 grid gap-1 text-sm">
            {snapshot.model.loaded.map((m) => (
              <li key={m.name}>
                <span className="font-semibold">{m.name}</span> ·{" "}
                {gb(m.sizeBytes)} in memory
                {m.vramBytes ? ` (${gb(m.vramBytes)} on the GPU)` : ""}
              </li>
            ))}
          </ul>
        ) : snapshot.model.reachable ? (
          <p className="mt-3 text-sm">
            No model is loaded right now. It loads on the next generation.
          </p>
        ) : null}
        {vram ? (
          <p className="text-secondary mt-2 text-xs">
            On Apple Silicon the GPU shares the main memory, so this is part of
            the memory above.
          </p>
        ) : null}
      </section>
      <div className="flex items-center gap-3 text-sm">
        <button
          className="text-link font-semibold underline underline-offset-2"
          onClick={() => setPaused((value) => !value)}
          type="button"
        >
          {paused ? "Resume updates" : "Pause updates"}
        </button>
        <span className="text-secondary" aria-live="off">
          Updated {new Date(snapshot.takenAt).toLocaleTimeString()}
        </span>
      </div>
    </div>
  );
}
