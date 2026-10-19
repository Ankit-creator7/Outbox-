import { NextRequest, NextResponse } from "next/server";

export async function proxyOrFallback(
  req: NextRequest,
  backendPath: string,
  fallback: () => Promise<NextResponse> | NextResponse
): Promise<NextResponse> {
  const backendUrl =
    process.env.NEXT_PUBLIC_BACKEND_URL ||
    process.env.BACKEND_URL ||
    (!process.env.VERCEL ? "http://localhost:4000" : null);

  if (backendUrl) {
    try {
      const url = `${backendUrl.replace(/\/+$/, "")}${backendPath}`;
      const headers = new Headers();
      req.headers.forEach((value, key) => {
        if (key.toLowerCase() !== "host") {
          headers.set(key, value);
        }
      });

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);

      const body =
        req.method !== "GET" && req.method !== "HEAD"
          ? await req.clone().arrayBuffer()
          : undefined;

      const res = await fetch(url, {
        method: req.method,
        headers,
        body,
        signal: controller.signal,
      });

      clearTimeout(timeout);

      // If backend responded with 502 or 503 or HTML on Vercel, fall back
      const contentType = res.headers.get("content-type") || "";
      if (res.status >= 500 && !contentType.includes("application/json")) {
        return fallback();
      }

      const resHeaders = new Headers();
      res.headers.forEach((val, key) => {
        resHeaders.set(key, val);
      });

      return new NextResponse(res.body, {
        status: res.status,
        headers: resHeaders,
      });
    } catch {
      // Backend is unreachable, offline, or timed out
    }
  }

  return fallback();
}
