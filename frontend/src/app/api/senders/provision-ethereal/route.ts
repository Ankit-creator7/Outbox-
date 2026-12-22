import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoSenders, demoUser } from "@/lib/demo-data";

export async function POST(req: NextRequest) {
  return proxyOrFallback(req, "/api/senders/provision-ethereal", async () => {
    const randomSuffix = Math.random().toString(36).substring(2, 10);
    const count = demoSenders.length + 1;
    const body = await req.json().catch(() => ({}));
    const displayName =
      body.displayName && body.displayName !== "Test Mailbox"
        ? body.displayName
        : `Test Mailbox #${count}`;

    const newSender = {
      id: `ethereal-${Date.now()}`,
      userId: demoUser.id,
      email: `test.${randomSuffix}@ethereal.email`,
      displayName,
      smtpHost: "smtp.ethereal.email",
      smtpPort: 587,
      smtpUser: `test.${randomSuffix}@ethereal.email`,
      smtpPass: "demo-ethereal-pass",
      maxEmailsPerHour: Number(body.maxEmailsPerHour) || 20,
      createdAt: new Date().toISOString(),
      rateLimit: {
        currentCount: 0,
        maxPerHour: Number(body.maxEmailsPerHour) || 20,
        remaining: Number(body.maxEmailsPerHour) || 20,
      },
    };

    demoSenders.push(newSender);
    const { smtpPass, ...safeSender } = newSender;
    void smtpPass;

    return NextResponse.json(
      {
        sender: safeSender,
        webUrl: "https://ethereal.email",
        message: `Ethereal sender "${displayName}" provisioned successfully!`,
      },
      { status: 201 }
    );
  });
}
