"use client";

import { useState } from "react";

type Hit = {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  seq: number;
  content: string;
  score: number;
};

// Corpus search — the secretless retrieval surface (Postgres FTS; semantic
// rerank when the embeddings module is lit). `endpoint` lets the owner page
// and the public share page reuse one panel.
export function SearchPanel({ endpoint }: { endpoint: string }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch(`${endpoint}?q=${encodeURIComponent(query)}`);
    setBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? `Request failed (${res.status})`);
      return;
    }
    const body = await res.json();
    setHits(body.hits);
  }

  return (
    <div className="space-y-3">
      <form onSubmit={search} className="flex gap-2">
        <input
          className="flex-1 rounded-md border border-neutral-300 px-3 py-2 text-sm"
          placeholder="Search this space…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={500}
          required
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-neutral-900 px-3 py-2 text-sm text-white hover:bg-neutral-700 disabled:opacity-50"
        >
          {busy ? "…" : "Search"}
        </button>
      </form>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {hits !== null &&
        (hits.length === 0 ? (
          <p className="text-sm text-neutral-500">No matches in this space.</p>
        ) : (
          <ul className="space-y-2">
            {hits.map((hit) => (
              <li key={hit.chunkId} className="rounded-lg border border-neutral-200 bg-white p-3">
                <p className="text-xs font-medium text-neutral-500">{hit.documentTitle}</p>
                <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-sm text-neutral-800">
                  {hit.content}
                </p>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
