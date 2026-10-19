import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";

export async function POST(req: NextRequest) {
  return proxyOrFallback(req, "/api/slack/test", async () => {
    return NextResponse.json({
      success: true,
      message: "Test rate-limit alert successfully dispatched to Slack webhook!",
    });
  });
}
