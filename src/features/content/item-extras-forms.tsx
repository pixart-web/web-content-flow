"use client";

import { useState } from "react";

import {
  ActionForm,
  Field,
  fieldClass,
  textareaClass,
  type FormState,
} from "@/components/shared/action-form";
import { MEMORY_KINDS } from "@/domain/memory/memory";
import { REPURPOSE_TARGETS } from "@/domain/repurpose/repurpose";

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

export function TaskForm({
  action,
  dueDate,
  assignee,
}: {
  action: Action;
  dueDate: string | null;
  assignee: string | null;
}) {
  return (
    <ActionForm
      action={action}
      className="grid gap-3 sm:grid-cols-2"
      submitLabel="Save task"
    >
      <Field id="task-due" label="Due date">
        <input
          className={fieldClass}
          defaultValue={dueDate ?? ""}
          id="task-due"
          name="dueDate"
          type="date"
        />
      </Field>
      <Field id="task-assignee" label="Responsible">
        <input
          className={fieldClass}
          defaultValue={assignee ?? ""}
          id="task-assignee"
          maxLength={80}
          name="assignee"
          placeholder="Name"
        />
      </Field>
    </ActionForm>
  );
}

const PLATFORMS = [
  "LINKEDIN",
  "INSTAGRAM",
  "FACEBOOK",
  "X",
  "TIKTOK",
  "YOUTUBE",
];

export function RepurposeForm({ action }: { action: Action }) {
  const [target, setTarget] =
    useState<keyof typeof REPURPOSE_TARGETS>("SOCIAL_POSTS");
  const social = target.startsWith("SOCIAL_");
  return (
    <ActionForm action={action} pendingLabel="Queuing…" submitLabel="Create">
      <Field
        hint={REPURPOSE_TARGETS[target].hint}
        id="repurpose-target"
        label="Turn this into"
      >
        <select
          aria-describedby="repurpose-target-hint"
          className={fieldClass}
          id="repurpose-target"
          name="target"
          onChange={(event) =>
            setTarget(event.target.value as keyof typeof REPURPOSE_TARGETS)
          }
          value={target}
        >
          {Object.entries(REPURPOSE_TARGETS).map(([value, option]) => (
            <option key={value} value={value}>
              {option.label}
            </option>
          ))}
        </select>
      </Field>
      {social ? (
        <fieldset>
          <legend className="text-sm font-semibold">Platforms</legend>
          <div className="mt-2 flex flex-wrap gap-3">
            {PLATFORMS.map((platform, index) => (
              <label
                className="flex min-h-11 items-center gap-2 text-sm"
                key={platform}
              >
                <input
                  defaultChecked={index < 2}
                  name="platforms"
                  type="checkbox"
                  value={platform}
                />
                {platform}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
    </ActionForm>
  );
}

export function RememberForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} resetOnSuccess submitLabel="Remember">
      <Field id="memory-kind" label="Type">
        <select className={fieldClass} id="memory-kind" name="kind">
          {Object.entries(MEMORY_KINDS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field
        hint="Used in every future generation for this project."
        id="memory-text"
        label="What to remember"
      >
        <textarea
          aria-describedby="memory-text-hint"
          className={textareaClass}
          id="memory-text"
          maxLength={500}
          name="text"
          rows={2}
        />
      </Field>
    </ActionForm>
  );
}
