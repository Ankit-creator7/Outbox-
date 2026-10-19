import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoQueueStats } from "@/lib/demo-data";

export async function GET(req: NextRequest) {
  return proxyOrFallback(req, "/api/queue/stats", async () => {
    return NextResponse.json(demoQueueStats);
  });
}
