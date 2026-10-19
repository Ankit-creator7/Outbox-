import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoEmails, demoSenders } from "@/lib/demo-data";

export async function POST(req: NextRequest) {
  return proxyOrFallback(req, "/api/campaigns", async () => {
    try {
      const body = await req.json();
      const recipients: string[] = body.recipients || [];
      const sender = demoSenders.find((s) => s.id === body.senderId) || demoSenders[0];
      const baseTime = body.scheduledAt ? new Date(body.scheduledAt).getTime() : Date.now();
      const delayBetween = (body.delayBetweenEmails || 0) * 1000;

      recipients.forEach((rec, idx) => {
        const schedTime = new Date(baseTime + idx * delayBetween).toISOString();
        demoEmails.unshift({
          id: `new-mail-${Date.now()}-${idx}`,
          campaignId: `camp-${Date.now()}`,
          senderId: sender.id,
          recipientEmail: rec,
          recipientName: rec.split("@")[0],
          subject: body.subject || "No Subject",
          body: body.body || "",
          status: body.scheduledAt ? "SCHEDULED" : "SENT",
          idempotencyKey: `sha256-demo-${Date.now()}-${idx}`,
          bullmqJobId: `bull:email:${Date.now() + idx}`,
          scheduledAt: schedTime,
          sentAt: body.scheduledAt ? undefined : new Date().toISOString(),
          createdAt: new Date().toISOString(),
          sender: {
            displayName: sender.displayName,
            email: sender.email,
          },
          campaign: {
            name: body.name || "Outreach Campaign",
            scheduledAt: schedTime,
          },
        });
      });

      return NextResponse.json(
        {
          success: true,
          count: recipients.length,
          message: `Campaign scheduled successfully with ${recipients.length} recipients!`,
        },
        { status: 201 }
      );
    } catch {
      return NextResponse.json({ error: "Failed to schedule campaign" }, { status: 400 });
    }
  });
}
