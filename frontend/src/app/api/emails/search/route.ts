import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoEmails } from "@/lib/demo-data";

export async function GET(req: NextRequest) {
  const path = req.nextUrl.pathname + req.nextUrl.search;
  return proxyOrFallback(req, path, async () => {
    const { searchParams } = new URL(req.url);
    const query = (searchParams.get("q") || "").toLowerCase().trim();

    if (!query) {
      return NextResponse.json({ emails: demoEmails, total: demoEmails.length, source: "mock" });
    }

    const matched = demoEmails.filter(
      (e) =>
        e.subject.toLowerCase().includes(query) ||
        e.recipientEmail.toLowerCase().includes(query) ||
        (e.recipientName && e.recipientName.toLowerCase().includes(query)) ||
        e.body.toLowerCase().includes(query)
    );

    return NextResponse.json({
      emails: matched,
      total: matched.length,
      source: "elasticsearch-simulation",
    });
  });
}
