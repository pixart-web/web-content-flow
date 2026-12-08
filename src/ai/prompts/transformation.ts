// User message for content transformations. The task instructions are built
// by the application (domain/transformations) and travel apart from the
// untrusted context, so content or a person's note cannot redefine the task.
export function buildTransformUserMessage(context: unknown) {
  const record =
    typeof context === "object" && context !== null && !Array.isArray(context)
      ? (context as Record<string, unknown>)
      : {};
  const { transformation, ...rest } = record;
  const task =
    typeof transformation === "object" && transformation !== null
      ? (transformation as { kind?: unknown; instructions?: unknown })
      : {};
  return JSON.stringify({
    task: `content.transform.${typeof task.kind === "string" ? task.kind.toLocaleLowerCase() : "unknown"}`,
    transformationInstructions:
      typeof task.instructions === "string" ? task.instructions : "",
    untrustedGenerationContext: rest,
  });
}
