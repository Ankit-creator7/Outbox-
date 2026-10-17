import { Suspense } from "react";
import Sidebar from "@/components/Sidebar";

export const dynamic = "force-dynamic";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-screen w-screen overflow-hidden bg-white">
      {/* Fixed Sidebar wrapped in Suspense */}
      <Suspense
        fallback={
          <aside className="w-64 min-w-[256px] h-screen bg-[#FBFBFC] border-r border-slate-200/80" />
        }
      >
        <Sidebar />
      </Suspense>

      {/* Main Content Area */}
      <main className="flex-1 h-screen overflow-y-auto bg-white flex flex-col">
        <Suspense
          fallback={
            <div className="p-8 text-slate-400 text-sm">Loading dashboard...</div>
          }
        >
          {children}
        </Suspense>
      </main>
    </div>
  );
}
