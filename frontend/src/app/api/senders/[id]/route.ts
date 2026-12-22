import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoSenders } from "@/lib/demo-data";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return proxyOrFallback(req, `/api/senders/${id}`, async () => {
    const idx = demoSenders.findIndex((s) => s.id === id);
    if (idx !== -1) {
      demoSenders.splice(idx, 1);
    }
    return NextResponse.json({ success: true, message: "Sender disconnected" });
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return proxyOrFallback(req, `/api/senders/${id}`, async () => {
    const body = await req.json().catch(() => ({}));
    const sender = demoSenders.find((s) => s.id === id);
    if (sender) {
      if (body.displayName) sender.displayName = body.displayName;
      if (body.maxEmailsPerHour) {
        sender.maxEmailsPerHour = body.maxEmailsPerHour;
        sender.rateLimit.maxPerHour = body.maxEmailsPerHour;
      }
    }
    if (!sender) {
      return NextResponse.json({ error: "Sender not found" }, { status: 404 });
    }
    const { smtpPass, ...safeSender } = sender;
    void smtpPass;
    return NextResponse.json({ sender: safeSender });
  });
}
