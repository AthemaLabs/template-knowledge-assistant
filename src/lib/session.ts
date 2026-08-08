import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";

// Server-side session helpers — the app's auth gate. Pages and API routes for
// signed-in surfaces call one of these; there is no middleware gate (simpler
// to follow, and API routes must check the session themselves anyway).

export async function getSession() {
  return getAuth().api.getSession({ headers: await headers() });
}

/** Page gate: redirect to /signin when signed out. */
export async function requireSession() {
  const session = await getSession();
  if (!session) {
    redirect("/signin");
  }
  return session;
}
