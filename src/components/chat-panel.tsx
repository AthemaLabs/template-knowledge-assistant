"use client";

import { useState } from "react";

type Citation = {
  marker: number;
  documentId: string;
  documentTitle: string;
  chunkId: string;
  snippet: string;
};

type Turn = { role: "user" | "assistant"; content: string; citations?: Citation[] };

// The agent module's UI surface — grounded chat with citations. `enabled`
// comes from the server (the dark-module truth) — when dark, render the
// honest not-connected state.
export function ChatPanel({ spaceId, enabled }: { spaceId: string; enabled: boolean }) {
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!enabled) {
    return (
      <div className="rounded-lg border border-dashed border-neutral-300 p-4 text-sm text-neutral-500">
        Assistant · not connected — set <code>ANTHROPIC_API_KEY</code> to light this up (see{" "}
        <code>adws/adw_config.json → env_manifest</code>). Search works without it.
      </div>
    );
  }

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const asked = question;
    setBusy(true);
    setError(null);
    setQuestion("");
    setTurns((t) => [...t, { role: "user", content: asked }]);
    const res = await fetch(`/api/spaces/${spaceId}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: asked, conversationId }),
    });
    setBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? `Request failed (${res.status})`);
      return;
    }
    const body = await res.json();
    setConversationId(body.conversationId);
    setTurns((t) => [
      ...t,
      { role: "assistant", content: body.answer, citations: body.citations },
    ]);
  }

  return (
    <div className="space-y-3 rounded-lg border border-neutral-200 bg-white p-4">
      {turns.length > 0 && (
        <ul className="space-y-3">
          {turns.map((turn, i) => (
            <li key={i} className={turn.role === "user" ? "text-right" : ""}>
              <div
                className={`inline-block max-w-[85%] rounded-lg px-3 py-2 text-left text-sm ${
                  turn.role === "user"
                    ? "bg-neutral-900 text-white"
                    : "bg-neutral-100 text-neutral-800"
                }`}
              >
                <p className="whitespace-pre-wrap">{turn.content}</p>
                {turn.citations && turn.citations.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {turn.citations.map((c) => (
                      <span
                        key={c.marker}
                        title={c.snippet}
                        className="rounded-full border border-neutral-300 bg-white px-2 py-0.5 text-xs text-neutral-600"
                      >
                        [{c.marker}] {c.documentTitle}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={ask} className="flex gap-2">
        <input
          className="flex-1 rounded-md border border-neutral-300 px-3 py-2 text-sm"
          placeholder="Ask about the documents in this space…"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={2000}
          required
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-neutral-900 px-3 py-2 text-sm text-white hover:bg-neutral-700 disabled:opacity-50"
        >
          {busy ? "…" : "Ask"}
        </button>
      </form>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
