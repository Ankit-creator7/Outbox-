import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoUser } from "@/lib/demo-data";

export async function GET(req: NextRequest) {
  return proxyOrFallback(req, "/auth/me", async () => {
    const cookie = req.cookies.get("outbox_user");
    if (cookie?.value) {
      try {
        const user = JSON.parse(cookie.value);
        return NextResponse.json({ user });
      } catch {
        // ignore
      }
    }
    return NextResponse.json({ user: demoUser });
  });
}
