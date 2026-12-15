"use client";

import { useState } from "react";

import {
  ActionForm,
  Field,
  fieldClass,
  textareaClass,
  type FormState,
} from "@/components/shared/action-form";
import {
  AGENT_AREAS,
  BATCH_TYPES,
  CONTENT_MODULES,
  RULE_ACTIONS,
  TASK_FREQUENCIES,
  TASK_KINDS,
  type RuleAction,
  type TaskKind,
} from "@/domain/automation/automation";
import { REPURPOSE_TARGETS } from "@/domain/repurpose/repurpose";
import {
  WORKFLOW_LABELS,
  WORKFLOW_STATUSES,
} from "@/domain/workflow/content-workflow";

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

export function RuleForm({
  action,
  wordpressConnected,
}: {
  action: Action;
  wordpressConnected: boolean;
}) {
  const [ruleAction, setRuleAction] = useState<RuleAction>("NOTIFY");
  return (
    <ActionForm action={action} resetOnSuccess submitLabel="Add rule">
      <Field id="rule-name" label="Name">
        <input
          className={fieldClass}
          id="rule-name"
          name="name"
          placeholder="Tell me when something is approved"
          required
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="rule-module" label="Content">
          <select
            className={fieldClass}
            defaultValue=""
            id="rule-module"
            name="module"
          >
            <option value="">Any module</option>
            {CONTENT_MODULES.map((module) => (
              <option key={module} value={module}>
                {module.charAt(0) + module.slice(1).toLowerCase()}
              </option>
            ))}
          </select>
        </Field>
        <Field id="rule-status" label="When it moves to">
          <select
            className={fieldClass}
            defaultValue="APPROVED"
            id="rule-status"
            name="toStatus"
          >
            {WORKFLOW_STATUSES.map((status) => (
              <option key={status} value={status}>
                {WORKFLOW_LABELS[status]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field id="rule-action" label="Then">
        <select
          className={fieldClass}
          id="rule-action"
          name="action"
          onChange={(event) => setRuleAction(event.target.value as RuleAction)}
          value={ruleAction}
        >
          {(Object.keys(RULE_ACTIONS) as RuleAction[])
            .filter((key) => key !== "WORDPRESS_DRAFT" || wordpressConnected)
            .map((key) => (
              <option key={key} value={key}>
                {RULE_ACTIONS[key]}
              </option>
            ))}
        </select>
      </Field>
      {ruleAction === "NOTIFY" ? (
        <Field
          hint="Optional. The item's title is used otherwise."
          id="rule-message"
          label="Message"
        >
          <input
            className={fieldClass}
            id="rule-message"
            maxLength={300}
            name="message"
          />
        </Field>
      ) : null}
      {ruleAction === "SET_DUE_DATE" ? (
        <Field id="rule-days" label="Due in (days)">
          <input
            className={fieldClass}
            defaultValue={3}
            id="rule-days"
            max={365}
            min={0}
            name="days"
            type="number"
          />
        </Field>
      ) : null}
      {ruleAction === "REPURPOSE" ? (
        <Field
          hint="New items arrive on the board for approval."
          id="rule-target"
          label="Create"
        >
          <select className={fieldClass} id="rule-target" name="target">
            {Object.entries(REPURPOSE_TARGETS).map(([key, value]) => (
              <option key={key} value={key}>
                {value.label}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
    </ActionForm>
  );
}

export function TaskForm({
  action,
  tasks,
  wordpressConnected,
}: {
  action: Action;
  tasks: { id: string; name: string }[];
  wordpressConnected: boolean;
}) {
  const [kind, setKind] = useState<TaskKind>("DUE_DIGEST");
  const [batchType, setBatchType] = useState("SOCIAL_POST");
  // Empty means "now"; a fixed default would differ between server and browser.
  const [firstRun, setFirstRun] = useState("");
  return (
    <ActionForm action={action} resetOnSuccess submitLabel="Schedule task">
      <Field id="task-name" label="Name">
        <input className={fieldClass} id="task-name" name="name" required />
      </Field>
      <Field id="task-kind" label="What">
        <select
          className={fieldClass}
          id="task-kind"
          name="kind"
          onChange={(event) => setKind(event.target.value as TaskKind)}
          value={kind}
        >
          {(Object.keys(TASK_KINDS) as TaskKind[])
            .filter((key) => key !== "WORDPRESS_SYNC" || wordpressConnected)
            .map((key) => (
              <option key={key} value={key}>
                {TASK_KINDS[key]}
              </option>
            ))}
        </select>
      </Field>
      {kind === "DUE_DIGEST" ? (
        <Field id="task-days" label="Items due within (days)">
          <input
            className={fieldClass}
            defaultValue={3}
            id="task-days"
            max={60}
            min={0}
            name="days"
            type="number"
          />
        </Field>
      ) : null}
      {kind === "CONTENT_BATCH" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="task-batch-type" label="Create">
              <select
                className={fieldClass}
                id="task-batch-type"
                name="batchType"
                onChange={(event) => setBatchType(event.target.value)}
                value={batchType}
              >
                {Object.entries(BATCH_TYPES).map(([key, value]) => (
                  <option key={key} value={key}>
                    {value.label}
                  </option>
                ))}
              </select>
            </Field>
            {batchType === "SOCIAL_POST" ? (
              <Field id="task-platform" label="Platform">
                <select
                  className={fieldClass}
                  id="task-platform"
                  name="platform"
                >
                  {[
                    "LINKEDIN",
                    "INSTAGRAM",
                    "FACEBOOK",
                    "X",
                    "TIKTOK",
                    "YOUTUBE",
                  ].map((platform) => (
                    <option key={platform}>{platform}</option>
                  ))}
                </select>
              </Field>
            ) : null}
          </div>
          <Field
            hint="One topic per line, up to 20. One draft per topic, each time the task runs."
            id="task-topics"
            label="Topics"
          >
            <textarea
              className={textareaClass}
              id="task-topics"
              name="topics"
              rows={5}
              required
            />
          </Field>
        </>
      ) : null}
      {kind === "AGENT_REVIEW" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="task-area" label="Area">
            <select className={fieldClass} id="task-area" name="area">
              {Object.entries(AGENT_AREAS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field id="task-max" label="Proposals per run">
            <input
              className={fieldClass}
              defaultValue={3}
              id="task-max"
              max={5}
              min={1}
              name="maxProposals"
              type="number"
            />
          </Field>
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="task-frequency" label="How often">
          <select
            className={fieldClass}
            defaultValue="WEEKLY"
            id="task-frequency"
            name="frequency"
          >
            {Object.entries(TASK_FREQUENCIES).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          hint="Leave empty to start now."
          id="task-first"
          label="First run"
        >
          <input
            className={fieldClass}
            id="task-first"
            onChange={(event) => setFirstRun(event.target.value)}
            type="datetime-local"
            value={firstRun}
          />
          <input
            name="firstRunAt"
            type="hidden"
            value={firstRun ? new Date(firstRun).toISOString() : ""}
          />
        </Field>
      </div>
      {tasks.length ? (
        <Field
          hint="Chained tasks run right after the chosen task succeeds, instead of on their own schedule."
          id="task-after"
          label="Run after (optional)"
        >
          <select
            className={fieldClass}
            defaultValue=""
            id="task-after"
            name="afterTaskId"
          >
            <option value="">On its own schedule</option>
            {tasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
    </ActionForm>
  );
}
