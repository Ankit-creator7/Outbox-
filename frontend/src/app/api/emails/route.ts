import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoEmails } from "@/lib/demo-data";

export async function GET(req: NextRequest) {
  const path = req.nextUrl.pathname + req.nextUrl.search;
  return proxyOrFallback(req, path, async () => {
    const { searchParams } = new URL(req.url);
    const tab = searchParams.get("tab") || "SCHEDULED";

    const filtered = demoEmails.filter((e) => {
      if (tab === "SCHEDULED") return e.status === "SCHEDULED" || e.status === "PENDING";
      if (tab === "SENT") return e.status === "SENT";
      return true;
    });

    const scheduledCount = demoEmails.filter(
      (e) => e.status === "SCHEDULED" || e.status === "PENDING"
    ).length;
    const sentCount = demoEmails.filter((e) => e.status === "SENT").length;

    return NextResponse.json({
      emails: filtered,
      counts: {
        scheduled: scheduledCount,
        sent: sentCount,
      },
    });
  });
}
