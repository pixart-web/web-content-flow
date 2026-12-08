import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || undefined)
    .optional();

/** A website address; a bare domain gets https:// so links work. */
export const WebsiteUrlSchema = z
  .string()
  .trim()
  .max(300)
  .transform((value) =>
    value && !/^https?:\/\//i.test(value) ? `https://${value}` : value,
  )
  .refine((value) => !value || URL.canParse(value), "Enter a valid address.")
  .transform((value) => value.replace(/\/+$/, "") || undefined)
  .optional();

export const ClientInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the client a name.")
    .max(120, "Use at most 120 characters."),
  website: WebsiteUrlSchema,
  notes: optionalText(2000),
});

export type ClientInput = z.infer<typeof ClientInputSchema>;

/** Projects grouped by client name, with the unassigned ones last. */
export function groupByClient<
  T extends { client?: { id: string; name: string } | null },
>(projects: T[]) {
  const groups = new Map<
    string,
    { id: string | null; name: string; items: T[] }
  >();
  for (const project of projects) {
    const key = project.client?.id ?? "";
    const group = groups.get(key) ?? {
      id: project.client?.id ?? null,
      name: project.client?.name ?? "No client",
      items: [],
    };
    group.items.push(project);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) =>
    a.id === null ? 1 : b.id === null ? -1 : a.name.localeCompare(b.name),
  );
}
