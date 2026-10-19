import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoUser } from "@/lib/demo-data";

export async function GET(req: NextRequest) {
  return proxyOrFallback(req, "/auth/google", async () => {
    // If real backend is not connected on Vercel, simulate OAuth success with Oliver Brown
    const res = NextResponse.redirect(new URL("/dashboard", req.url));
    res.cookies.set("outbox_user", JSON.stringify(demoUser), {
      path: "/",
      maxAge: 86400 * 7,
      sameSite: "lax",
    });
    return res;
  });
}
