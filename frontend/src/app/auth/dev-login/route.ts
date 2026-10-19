import { NextRequest, NextResponse } from "next/server";
import { proxyOrFallback } from "@/lib/proxy";
import { demoUser } from "@/lib/demo-data";

export async function POST(req: NextRequest) {
  return proxyOrFallback(req, "/auth/dev-login", async () => {
    try {
      const body = await req.json().catch(() => ({}));
      const user = {
        ...demoUser,
        name: body.name || demoUser.name,
        email: body.email || demoUser.email,
      };

      const res = NextResponse.json({
        user,
        message: `Logged in as ${user.name}`,
      });

      res.cookies.set("outbox_user", JSON.stringify(user), {
        path: "/",
        maxAge: 86400 * 7,
        sameSite: "lax",
      });

      return res;
    } catch {
      return NextResponse.json({ user: demoUser });
    }
  });
}
