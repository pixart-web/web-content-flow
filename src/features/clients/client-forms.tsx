"use client";

import {
  ActionForm,
  Field,
  fieldClass,
  textareaClass,
  type FormState,
} from "@/components/shared/action-form";

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

export function ClientForm({
  action,
  submitLabel,
  defaults,
}: {
  action: Action;
  submitLabel: string;
  defaults?: { name: string; website?: string | null; notes?: string | null };
}) {
  return (
    <ActionForm
      action={action}
      resetOnSuccess={!defaults}
      submitLabel={submitLabel}
    >
      <Field id="client-name" label="Client name">
        <input
          className={fieldClass}
          defaultValue={defaults?.name}
          id="client-name"
          maxLength={120}
          name="name"
          required
        />
      </Field>
      <Field id="client-website" label="Main website (optional)">
        <input
          className={fieldClass}
          defaultValue={defaults?.website ?? ""}
          id="client-website"
          inputMode="url"
          name="website"
          placeholder="example.com"
        />
      </Field>
      <Field id="client-notes" label="Notes (optional)">
        <textarea
          className={textareaClass}
          defaultValue={defaults?.notes ?? ""}
          id="client-notes"
          maxLength={2000}
          name="notes"
          rows={3}
        />
      </Field>
    </ActionForm>
  );
}

export function ProjectClientForm({
  action,
  clients,
  clientId,
  websiteUrl,
}: {
  action: Action;
  clients: { id: string; name: string }[];
  clientId: string | null;
  websiteUrl: string | null;
}) {
  return (
    <ActionForm action={action} submitLabel="Save">
      <Field id="project-client" label="Client">
        <select
          className={fieldClass}
          defaultValue={clientId ?? ""}
          id="project-client"
          name="clientId"
        >
          <option value="">No client</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.name}
            </option>
          ))}
        </select>
      </Field>
      <Field
        hint="The live site this project writes for, if it exists."
        id="project-website"
        label="Website address"
      >
        <input
          aria-describedby="project-website-hint"
          className={fieldClass}
          defaultValue={websiteUrl ?? ""}
          id="project-website"
          inputMode="url"
          name="websiteUrl"
          placeholder="example.com"
        />
      </Field>
    </ActionForm>
  );
}
