import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";

export async function POST(req: NextRequest) {
  return proxyOrFallback(req, "/auth/logout", async () => {
    const res = NextResponse.json({ success: true });
    res.cookies.delete("outbox_user");
    return res;
  });
}

export async function GET(req: NextRequest) {
  return proxyOrFallback(req, "/auth/logout", async () => {
    const res = NextResponse.redirect(new URL("/", req.url));
    res.cookies.delete("outbox_user");
    return res;
  });
}
