import { NextResponse } from "next/server";
import { APP_NAME } from "@/lib/app-name";
import { features } from "@/lib/env";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    ok: true,
    app: APP_NAME,
    features: features(),
    time: new Date().toISOString(),
  });
}
