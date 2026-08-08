import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { getSpaceByShareToken } from "@/lib/spaces";
import { SearchPanel } from "@/components/search-panel";

export const dynamic = "force-dynamic";

/**
 * The public share surface — token-resolved, read-only, no session. Search
 * only by design: chat stays a signed-in feature (a public model-call
 * endpoint would be an abuse vector).
 */
export default async function SharedSpacePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const space = await getSpaceByShareToken(getDb(), token);
  if (!space) notFound();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">{space.name}</h1>
        <p className="text-sm text-neutral-500">
          Shared read-only{space.description ? ` · ${space.description}` : ""}
        </p>
      </div>
      <SearchPanel endpoint={`/api/shared/${token}/search`} />
    </div>
  );
}
