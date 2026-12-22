import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoSenders, demoUser } from "@/lib/demo-data";

export async function GET(req: NextRequest) {
  return proxyOrFallback(req, "/api/senders", async () => {
    return NextResponse.json({
      senders: demoSenders.map(({ smtpPass, ...safe }) => {
        void smtpPass;
        return safe;
      }),
    });
  });
}

export async function POST(req: NextRequest) {
  return proxyOrFallback(req, "/api/senders", async () => {
    try {
      const body = await req.json();
      const newSender = {
        id: `sender-${Date.now()}`,
        userId: demoUser.id,
        email: body.email,
        displayName: body.displayName,
        smtpHost: body.smtpHost || "smtp.gmail.com",
        smtpPort: body.smtpPort || 587,
        smtpUser: body.smtpUser || body.email,
        smtpPass: body.smtpPass || "demo-pass",
        maxEmailsPerHour: body.maxEmailsPerHour || 50,
        createdAt: new Date().toISOString(),
        rateLimit: {
          currentCount: 0,
          maxPerHour: body.maxEmailsPerHour || 50,
          remaining: body.maxEmailsPerHour || 50,
        },
      };

      demoSenders.unshift(newSender);
      const { smtpPass, ...safeSender } = newSender;
      void smtpPass;
      return NextResponse.json({ sender: safeSender }, { status: 201 });
    } catch {
      return NextResponse.json({ error: "Failed to connect sender" }, { status: 400 });
    }
  });
}
