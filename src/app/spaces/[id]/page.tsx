import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { requireSession } from "@/lib/session";
import { getSpace } from "@/lib/spaces";
import { listDocuments } from "@/lib/documents";
import { features } from "@/lib/env";
import { SpaceForm } from "@/components/space-form";
import { SpaceActions } from "@/components/space-actions";
import { DocumentForm } from "@/components/document-form";
import { DeleteDocumentButton } from "@/components/delete-document-button";
import { SearchPanel } from "@/components/search-panel";
import { ChatPanel } from "@/components/chat-panel";

export const dynamic = "force-dynamic";

export default async function SpaceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;
  const db = getDb();
  const space = await getSpace(db, session.user.id, id);
  if (!space) notFound();
  const documents = (await listDocuments(db, session.user.id, space.id)) ?? [];
  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">{space.name}</h1>
          <p className="text-sm text-neutral-500">
            {documents.length} document{documents.length === 1 ? "" : "s"} · created{" "}
            {space.createdAt.toLocaleDateString()}
            {space.shareToken && " · shared read-only"}
          </p>
        </div>
        <SpaceActions spaceId={space.id} shareToken={space.shareToken} />
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">Ask</h2>
        <ChatPanel spaceId={space.id} enabled={features().agent} />
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">Search</h2>
        <SearchPanel endpoint={`/api/spaces/${space.id}/search`} />
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">
          Documents
        </h2>
        {documents.length === 0 ? (
          <p className="text-sm text-neutral-500">No documents yet — add your first below.</p>
        ) : (
          <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white text-sm">
            {documents.map((doc) => (
              <li key={doc.id} className="flex items-center justify-between px-4 py-2">
                <span>
                  <span className="font-medium">{doc.title}</span>
                  <span className="text-neutral-500">
                    {" "}
                    · {doc.createdAt.toLocaleDateString()}
                  </span>
                  {doc.status === "failed" && (
                    <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700">
                      indexing failed
                    </span>
                  )}
                </span>
                <DeleteDocumentButton spaceId={space.id} documentId={doc.id} />
              </li>
            ))}
          </ul>
        )}
        <div className="rounded-lg border border-neutral-200 bg-white p-4">
          <DocumentForm spaceId={space.id} />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">Edit</h2>
        <SpaceForm
          spaceId={space.id}
          initial={{ name: space.name, description: space.description }}
        />
      </section>
    </div>
  );
}
