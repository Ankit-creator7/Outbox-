import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoEmails } from "@/lib/demo-data";

export async function GET(req: NextRequest) {
  return proxyOrFallback(req, "/api/emails/counts", async () => {
    const scheduled = demoEmails.filter(
      (e) => e.status === "SCHEDULED" || e.status === "PENDING"
    ).length;
    const sent = demoEmails.filter((e) => e.status === "SENT").length;

    return NextResponse.json({
      scheduled,
      sent,
    });
  });
}
