import Link from "next/link";
import { notFound } from "next/navigation";

import {
  deleteClientAction,
  updateClientAction,
} from "@/features/clients/client-actions";
import { ClientForm } from "@/features/clients/client-forms";
import { requireUser } from "@/server/auth/require-user";
import { getClient } from "@/server/clients/client-service";
import { getPrisma } from "@/server/db/prisma";

export default async function ClientPage({
  params,
}: {
  params: Promise<{ clientId: string }>;
}) {
  const { clientId } = await params;
  const user = await requireUser(`/app/clients/${clientId}`);
  const prisma = getPrisma();
  const client = await getClient(prisma, user.id, clientId);
  if (!client) notFound();
  const unassigned = await prisma.project.count({
    where: { userId: user.id, clientId: null },
  });
  return (
    <div>
      <header>
        <p className="text-secondary text-sm">
          <Link className="hover:underline" href="/app/clients">
            Clients
          </Link>
        </p>
        <h1 className="font-display mt-1 text-3xl font-semibold">
          {client.name}
        </h1>
        {client.website ? (
          <a
            className="text-link mt-2 inline-block text-sm underline underline-offset-2"
            href={client.website}
            rel="noreferrer"
            target="_blank"
          >
            {client.website.replace(/^https?:\/\//, "")}
          </a>
        ) : null}
      </header>
      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="client-projects">
          <h2
            className="font-display text-xl font-semibold"
            id="client-projects"
          >
            Projects and websites
          </h2>
          {client.projects.length ? (
            <ul className="mt-4 grid gap-3">
              {client.projects.map((project) => (
                <li
                  className="border-default bg-surface rounded-card flex flex-wrap items-center justify-between gap-3 border p-4"
                  key={project.id}
                >
                  <div className="min-w-0">
                    <Link
                      className="font-semibold hover:underline"
                      href={`/app/projects/${project.id}`}
                    >
                      {project.name}
                    </Link>
                    <p className="text-secondary text-sm">
                      {project.brandName} · {project._count.contentItems} pieces
                    </p>
                  </div>
                  {project.websiteUrl ? (
                    <a
                      className="text-link text-sm underline underline-offset-2"
                      href={project.websiteUrl}
                      rel="noreferrer"
                      target="_blank"
                    >
                      {project.websiteUrl.replace(/^https?:\/\//, "")}
                    </a>
                  ) : (
                    <span className="text-secondary text-sm">No website</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-secondary mt-4">No projects yet.</p>
          )}
          <p className="text-secondary mt-4 text-sm">
            To add a project, open it and choose this client on its overview
            page.
            {unassigned
              ? ` ${unassigned} ${unassigned === 1 ? "project has" : "projects have"} no client.`
              : ""}
          </p>
        </section>
        <section
          aria-labelledby="client-details"
          className="border-default bg-surface rounded-card h-fit border p-5"
        >
          <h2
            className="font-display text-xl font-semibold"
            id="client-details"
          >
            Details
          </h2>
          <div className="mt-4">
            <ClientForm
              action={updateClientAction.bind(null, client.id)}
              defaults={client}
              submitLabel="Save"
            />
          </div>
          <form
            action={deleteClientAction.bind(null, client.id)}
            className="mt-6"
          >
            <button className="text-error text-sm font-semibold underline underline-offset-2">
              Remove client
            </button>
            <p className="text-secondary mt-1 text-xs">
              Its projects stay, without a client.
            </p>
          </form>
        </section>
      </div>
    </div>
  );
}
