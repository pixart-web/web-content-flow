import Link from "next/link";
import {
  addKnowledgeDocumentAction,
  deleteKnowledgeDocumentAction,
} from "@/features/knowledge/knowledge-actions";
import { CompanyProfileSection } from "@/features/company-intelligence/company-profile-section";
import { KnowledgeForm } from "@/features/knowledge/knowledge-form";
import { importWordPressAction } from "@/features/wordpress/wordpress-actions";
import { WordPressImportForm } from "@/features/wordpress/wordpress-forms";
import { getServerEnv } from "@/lib/env/server";
import { requireProjectOwner } from "@/server/auth/authorization";
import { buildCompanyProfile } from "@/server/company-intelligence/company-profile-service";
import { getPrisma } from "@/server/db/prisma";
import { listKnowledgeDocuments } from "@/server/knowledge/knowledge-service";
import { getWordPressSettings } from "@/server/wordpress/wordpress-settings";

// L6 (doc 53): the client's own documents for this project — catalogues,
// price lists, FAQs, tone of voice. They stay on this computer and are only
// used for this project.
export default async function ProjectKnowledgePage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const { project, userId } = await requireProjectOwner(projectId);
  const [documents, wordpress, profile] = await Promise.all([
    listKnowledgeDocuments(getPrisma(), projectId),
    getWordPressSettings(getPrisma(), userId),
    buildCompanyProfile(getPrisma(), { userId, projectId }),
  ]);
  const indexing = Boolean(getServerEnv().KNOWLEDGE_EMBEDDING_MODEL);
  return (
    <div className="max-w-4xl">
      <header>
        <p className="text-secondary text-sm">{project.name}</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">Knowledge</h1>
        <p className="text-secondary mt-3 max-w-prose">
          Documents from this client: catalogues, price lists, FAQs, care
          guides. They are used only for this project and never leave this
          computer.
        </p>
        {!indexing ? (
          <p
            className="border-default bg-surface-subtle rounded-control mt-4 border p-3 text-sm"
            role="status"
          >
            Documents are saved but not searchable yet: local knowledge needs
            the embedding model (bge-m3) on this computer.
            {getServerEnv().APP_MODE === "local" ? (
              <>
                {" "}
                <Link
                  className="text-link font-semibold underline"
                  href="/app/settings/local-ai"
                >
                  Set it up in Local AI settings
                </Link>
                .
              </>
            ) : null}
          </p>
        ) : null}
      </header>
      <KnowledgeForm
        action={addKnowledgeDocumentAction.bind(null, projectId)}
        extractUrl={`/api/projects/${projectId}/knowledge/extract`}
      />
      {wordpress.configured && wordpress.siteUrl ? (
        <WordPressImportForm
          action={importWordPressAction.bind(null, projectId)}
          siteUrl={wordpress.siteUrl}
        />
      ) : null}
      <section className="mt-8">
        <h2 className="font-display text-xl font-semibold">Documents</h2>
        {documents.length === 0 ? (
          <p className="text-secondary mt-3 text-sm">No documents yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {documents.map((document) => (
              <li
                className="border-default bg-surface rounded-card flex flex-wrap items-center justify-between gap-3 border p-4"
                key={document.id}
              >
                <div>
                  <p className="font-semibold">{document.title}</p>
                  <p className="text-secondary text-sm">
                    {Math.ceil(document.byteSize / 1024)} KB ·{" "}
                    {document.indexedChunks}/{document.chunks} passages indexed
                  </p>
                </div>
                <form
                  action={deleteKnowledgeDocumentAction.bind(
                    null,
                    projectId,
                    document.id,
                  )}
                >
                  <button className="border-strong bg-surface hover:bg-surface-subtle rounded-control min-h-11 border px-4 text-sm font-semibold">
                    Remove
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
      {documents.length > 0 ? (
        <CompanyProfileSection facts={profile?.facts ?? []} />
      ) : null}
    </div>
  );
}
