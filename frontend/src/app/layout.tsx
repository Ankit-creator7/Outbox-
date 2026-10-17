import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Outbox — Full-stack Email Job Scheduler",
  description: "Enterprise-grade multi-tenant email scheduling platform with per-sender rate limiting.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
