import { requireSession } from "@/lib/session";
import { SpaceForm } from "@/components/space-form";

export const dynamic = "force-dynamic";

export default async function NewSpacePage() {
  await requireSession();
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">New space</h1>
      <SpaceForm />
    </div>
  );
}
