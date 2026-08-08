import { getAuth } from "@/lib/auth";

// Better Auth's catch-all endpoint. Lazy (per-request) so builds never need
// env/database.
async function handler(req: Request): Promise<Response> {
  return getAuth().handler(req);
}

export { handler as GET, handler as POST };
