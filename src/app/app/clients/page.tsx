import Link from "next/link";

import { createClientAction } from "@/features/clients/client-actions";
import { ClientForm } from "@/features/clients/client-forms";
import { requireUser } from "@/server/auth/require-user";
import { listClients } from "@/server/clients/client-service";
import { getPrisma } from "@/server/db/prisma";

export default async function ClientsPage() {
  const user = await requireUser("/app/clients");
  const clients = await listClients(getPrisma(), user.id);
  return (
    <div>
      <header>
        <p className="text-secondary text-sm">Workspace</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">Clients</h1>
        <p className="text-secondary mt-2 max-w-2xl">
          Group projects by client. A client can have several brands and
          websites, each one its own project.
        </p>
      </header>
      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="clients-list">
          <h2 className="sr-only" id="clients-list">
            All clients
          </h2>
          {clients.length ? (
            <ul className="grid gap-4 md:grid-cols-2">
              {clients.map((client) => (
                <li
                  className="border-default bg-surface rounded-card border p-5"
                  key={client.id}
                >
                  <h3 className="font-display text-lg font-semibold">
                    <Link
                      className="hover:underline"
                      href={`/app/clients/${client.id}`}
                    >
                      {client.name}
                    </Link>
                  </h3>
                  {client.website ? (
                    <p className="text-secondary mt-1 truncate text-sm">
                      {client.website.replace(/^https?:\/\//, "")}
                    </p>
                  ) : null}
                  <p className="mt-3 text-sm">
                    {client.projects.length === 1
                      ? "1 project"
                      : `${client.projects.length} projects`}
                    {client.projects.filter((p) => p.websiteUrl).length
                      ? ` · ${client.projects.filter((p) => p.websiteUrl).length} websites`
                      : ""}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="border-default bg-surface rounded-card border p-5">
              No clients yet. Add the first one to group its projects.
            </p>
          )}
        </section>
        <section
          aria-labelledby="new-client"
          className="border-default bg-surface rounded-card h-fit border p-5"
        >
          <h2 className="font-display text-xl font-semibold" id="new-client">
            New client
          </h2>
          <div className="mt-4">
            <ClientForm action={createClientAction} submitLabel="Add client" />
          </div>
        </section>
      </div>
    </div>
  );
}
