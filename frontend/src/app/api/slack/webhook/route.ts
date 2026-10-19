import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoSlackConfig } from "@/lib/demo-data";

export async function POST(req: NextRequest) {
  return proxyOrFallback(req, "/api/slack/webhook", async () => {
    try {
      const body = await req.json();
      demoSlackConfig.connected = true;
      demoSlackConfig.config = {
        webhookUrl: body.webhookUrl || "https://httpbin.org/status/200",
        channelName: body.channelName || "system-alerts",
        teamName: body.teamName || "Custom Workspace",
        enabled: true,
      };
      return NextResponse.json({ success: true, config: demoSlackConfig.config });
    } catch {
      return NextResponse.json({ error: "Failed to configure Slack webhook" }, { status: 400 });
    }
  });
}
