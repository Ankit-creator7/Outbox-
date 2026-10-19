import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoEmails, demoSenders } from "@/lib/demo-data";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return proxyOrFallback(req, `/api/emails/${id}`, async () => {
    const email = demoEmails.find((e) => e.id === id);
    if (!email) {
      // Fallback: return a synthetic email matching this id so preview never 404s
      return NextResponse.json({
        email: {
          id,
          campaignId: "camp-demo",
          senderId: demoSenders[0].id,
          recipientEmail: "lead.prospect@enterprise.com",
          recipientName: "Alex Vance",
          subject: "Enterprise Cold Outreach Schedule",
          body: "<p>Hello Alex,</p><p>This email was dispatched via Outbox's zero-cron Redis BullMQ pipeline with cryptographic SHA-256 idempotency protection.</p><p>Best regards,<br/>Oliver Brown</p>",
          status: "SENT",
          idempotencyKey: `sha256-demo-${id.substring(0, 16)}`,
          bullmqJobId: `bull:email:${id}`,
          sentAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          sender: {
            displayName: demoSenders[0].displayName,
            email: demoSenders[0].email,
          },
          campaign: {
            name: "Demo Outbound Campaign",
            scheduledAt: new Date().toISOString(),
          },
        },
      });
    }

    return NextResponse.json({ email });
  });
}
