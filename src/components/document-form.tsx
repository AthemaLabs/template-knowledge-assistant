"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

// Add a document by pasting text (or loading a local .txt/.md file into the
// textarea). Ingestion is synchronous: when the request returns, the document
// is chunked, indexed, and searchable.
export function DocumentForm({ spaceId }: { spaceId: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadFile(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    setContent(text);
    if (!title) setTitle(file.name.replace(/\.(txt|md|markdown)$/i, ""));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/spaces/${spaceId}/documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, content }),
    });
    setBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? `Request failed (${res.status})`);
      return;
    }
    setTitle("");
    setContent("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm">
        Title
        <input
          className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={300}
          required
        />
      </label>
      <label className="block text-sm">
        Content
        <textarea
          className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 font-mono text-xs"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          maxLength={500000}
          rows={8}
          placeholder="Paste text or markdown…"
          required
        />
      </label>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm text-white hover:bg-neutral-700 disabled:opacity-50"
        >
          {busy ? "Indexing…" : "Add document"}
        </button>
        <label className="cursor-pointer text-sm text-neutral-600 hover:text-neutral-900">
          Load .txt/.md file
          <input
            type="file"
            accept=".txt,.md,.markdown,text/plain,text/markdown"
            className="hidden"
            onChange={(e) => loadFile(e.target.files?.[0])}
          />
        </label>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </form>
  );
}
