import Link from "next/link";
import { getDb } from "@/db";
import { requireSession } from "@/lib/session";
import { listSpaces } from "@/lib/spaces";

export const dynamic = "force-dynamic";

export default async function SpacesPage() {
  const session = await requireSession();
  const spaces = await listSpaces(getDb(), session.user.id);
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Spaces</h1>
        <Link
          href="/spaces/new"
          className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700"
        >
          New space
        </Link>
      </div>
      {spaces.length === 0 ? (
        <p className="text-neutral-500">No spaces yet — create your first one.</p>
      ) : (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {spaces.map((s) => (
            <li key={s.id}>
              <Link href={`/spaces/${s.id}`} className="block px-4 py-3 hover:bg-neutral-50">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{s.name}</span>
                  {s.shareToken && (
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs text-sky-700">
                      shared
                    </span>
                  )}
                </div>
                {s.description && (
                  <p className="mt-1 truncate text-sm text-neutral-600">{s.description}</p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
