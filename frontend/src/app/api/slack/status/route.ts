import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoSlackConfig } from "@/lib/demo-data";

export async function GET(req: NextRequest) {
  return proxyOrFallback(req, "/api/slack/status", async () => {
    return NextResponse.json(demoSlackConfig);
  });
}
