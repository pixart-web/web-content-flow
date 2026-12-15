import { NextResponse } from "next/server";

import { requireUser } from "@/server/auth/require-user";
import { resourceSnapshot } from "@/server/system/resources";

export async function GET() {
  await requireUser("/app/settings/resources");
  return NextResponse.json(await resourceSnapshot(), {
    headers: { "Cache-Control": "no-store" },
  });
}
