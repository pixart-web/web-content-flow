"use client";

import {
  ActionForm,
  textareaClass,
  type FormState,
} from "@/components/shared/action-form";

export function PromptOverrideForm({
  action,
  id,
  instructions,
  enabled,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  id: string;
  instructions: string;
  enabled: boolean;
}) {
  return (
    <ActionForm action={action} className="grid gap-3" submitLabel="Save">
      <div>
        <label className="text-sm font-semibold" htmlFor={id}>
          Your instructions
        </label>
        <textarea
          aria-describedby={`${id}-hint`}
          className={`${textareaClass} mt-1`}
          defaultValue={instructions}
          id={id}
          maxLength={1500}
          name="instructions"
          placeholder="For example: open with a question; keep paragraphs under three sentences; always end with the website address placeholder."
          rows={3}
        />
        <p className="text-secondary mt-1 text-xs" id={`${id}-hint`}>
          Added to the versioned prompt as guidance. They cannot override the
          safety rules or the output format. Leave empty to remove.
        </p>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input defaultChecked={enabled} name="enabled" type="checkbox" />
        Use these instructions
      </label>
    </ActionForm>
  );
}
