"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = { spaceId: string; shareToken: string | null };

// Share-link controls + delete. The share token is a capability URL: enabling
// mints it, disabling revokes every previously shared link.
export function SpaceActions({ spaceId, shareToken }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function call(method: "POST" | "DELETE", path: string) {
    setBusy(true);
    setError(null);
    const res = await fetch(path, { method });
    setBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? `Request failed (${res.status})`);
      return false;
    }
    router.refresh();
    return true;
  }

  async function copyLink() {
    if (!shareToken) return;
    await navigator.clipboard.writeText(`${window.location.origin}/s/${shareToken}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function remove() {
    if (!window.confirm("Delete this space and every document in it?")) return;
    const ok = await call("DELETE", `/api/spaces/${spaceId}`);
    if (ok) router.push("/spaces");
  }

  return (
    <div className="space-y-2">
      {shareToken && (
        <p className="text-right text-xs text-neutral-500">
          Share link: <code className="select-all">/s/{shareToken}</code>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {shareToken ? (
          <>
            <button
              onClick={copyLink}
              className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50"
            >
              {copied ? "Copied!" : "Copy share link"}
            </button>
            <button
              disabled={busy}
              onClick={() => call("DELETE", `/api/spaces/${spaceId}/share`)}
              className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50 disabled:opacity-50"
            >
              Stop sharing
            </button>
          </>
        ) : (
          <button
            disabled={busy}
            onClick={() => call("POST", `/api/spaces/${spaceId}/share`)}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50 disabled:opacity-50"
          >
            Share read-only
          </button>
        )}
        <button
          disabled={busy}
          onClick={remove}
          className="rounded-md border border-red-200 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
        >
          Delete
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
