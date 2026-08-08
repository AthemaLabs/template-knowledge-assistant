"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function DeleteDocumentButton({
  spaceId,
  documentId,
}: {
  spaceId: string;
  documentId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!window.confirm("Delete this document?")) return;
    setBusy(true);
    const res = await fetch(`/api/spaces/${spaceId}/documents/${documentId}`, {
      method: "DELETE",
    });
    setBusy(false);
    if (res.ok) router.refresh();
  }

  return (
    <button
      disabled={busy}
      onClick={remove}
      className="text-sm text-neutral-400 hover:text-red-600 disabled:opacity-50"
      aria-label="Delete document"
    >
      Delete
    </button>
  );
}
