"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  spaceId?: string;
  initial?: { name: string; description: string | null };
};

// Create/edit form for the exemplar entity, talking to the typed API (the
// same surface agents and integrations use).
export function SpaceForm({ spaceId, initial }: Props) {
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch(spaceId ? `/api/spaces/${spaceId}` : "/api/spaces", {
      method: spaceId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      // On edit, an emptied description must persist as a clear (null); on
      // create, omit the field entirely.
      body: JSON.stringify({
        name,
        description: description ? description : spaceId ? null : undefined,
      }),
    });
    setBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? `Request failed (${res.status})`);
      return;
    }
    const body = await res.json();
    router.push(`/spaces/${body.space.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="max-w-lg space-y-4">
      <label className="block text-sm">
        Name
        <input
          className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={200}
          required
        />
      </label>
      <label className="block text-sm">
        Description
        <textarea
          className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={2000}
          rows={3}
        />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={busy}
        className="rounded-md bg-neutral-900 px-4 py-2 text-sm text-white hover:bg-neutral-700 disabled:opacity-50"
      >
        {busy ? "…" : spaceId ? "Save changes" : "Create space"}
      </button>
    </form>
  );
}
