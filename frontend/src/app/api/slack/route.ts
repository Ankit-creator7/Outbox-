import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoSlackConfig } from "@/lib/demo-data";

export async function DELETE(req: NextRequest) {
  return proxyOrFallback(req, "/api/slack", async () => {
    demoSlackConfig.connected = false;
    return NextResponse.json({ success: true, message: "Slack webhook disconnected" });
  });
}
