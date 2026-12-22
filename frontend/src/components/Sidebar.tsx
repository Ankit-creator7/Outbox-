"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Clock,
  CheckCircle2,
  Plus,
  Sliders,
  ExternalLink,
  LogOut,
  Slack,
  Mail,
  Zap,
  Layers,
  Settings,
  ShieldCheck,
  ChevronRight,
  Radio,
} from "lucide-react";
import UnifiedHubModal from "./UnifiedHubModal";

interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
}

interface SendersData {
  id: string;
  email: string;
  displayName: string;
  maxEmailsPerHour: number;
  rateLimit?: {
    currentCount: number;
    maxPerHour: number;
    remaining: number;
  };
}

export default function Sidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get("tab") || "SCHEDULED";

  const [user, setUser] = useState<UserProfile | null>(null);
  const [counts, setCounts] = useState<{ scheduled: number; sent: number }>({
    scheduled: 0,
    sent: 0,
  });
  const [senders, setSenders] = useState<SendersData[]>([]);
  const [slackConnected, setSlackConnected] = useState(false);
  const [slackConfig, setSlackConfig] = useState<{
    teamName?: string;
    channelName?: string;
    webhookUrl?: string;
    enabled?: boolean;
  } | null>(null);

  // Unified Hub State
  const [isHubOpen, setIsHubOpen] = useState(false);
  const [hubTab, setHubTab] = useState<"senders" | "slack" | "system">("senders");

  useEffect(() => {
    fetchProfile();
    fetchCounts();
    fetchSenders();
    fetchSlackStatus();

    const handleSendersUpdated = () => fetchSenders();
    window.addEventListener("senders-updated", handleSendersUpdated);

    // Auto-poll counts & senders every 4 seconds
    const interval = setInterval(() => {
      fetchCounts();
      fetchSenders();
    }, 4000);

    return () => {
      window.removeEventListener("senders-updated", handleSendersUpdated);
      clearInterval(interval);
    };
  }, [activeTab]);

  const fetchProfile = async () => {
    try {
      const res = await fetch("/auth/me");
      if (res.status === 401) {
        router.push("/");
        return;
      }
      const data = await res.json();
      if (data.user) setUser(data.user);
    } catch {
      // ignore
    }
  };

  const fetchCounts = async () => {
    try {
      const res = await fetch("/api/emails?tab=SCHEDULED", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.counts) {
          setCounts(data.counts);
        }
      }
    } catch {
      // ignore
    }
  };

  const fetchSenders = async () => {
    try {
      const res = await fetch("/api/senders", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.senders) {
          setSenders(data.senders);
        }
      }
    } catch {
      // ignore
    }
  };

  const fetchSlackStatus = async () => {
    try {
      const res = await fetch("/api/slack/status", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setSlackConnected(data.connected);
        setSlackConfig(data.config || null);
      }
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    await fetch("/auth/logout", { method: "POST" });
    router.push("/");
  };

  const openHub = (tab: "senders" | "slack" | "system") => {
    setHubTab(tab);
    setIsHubOpen(true);
  };

  return (
    <>
      <aside className="w-68 min-w-[272px] h-screen bg-slate-900 text-slate-200 border-r border-slate-800 flex flex-col justify-between py-5 px-4 select-none">
        <div className="space-y-6">
          {/* 1. Brand Logo & System Status */}
          <div className="flex items-center justify-between px-2 pt-1">
            <Link href="/dashboard" className="flex items-center gap-2.5 group">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center text-slate-950 font-black text-sm shadow-md group-hover:scale-105 transition">
                OX
              </div>
              <div>
                <span className="text-base font-extrabold tracking-tight text-white flex items-center gap-1.5">
                  OUTBOX
                </span>
                <span className="text-[10px] text-slate-400 font-mono tracking-wider">
                  Zero-Cron Engine
                </span>
              </div>
            </Link>
            <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-950/80 px-2 py-0.5 rounded-full border border-emerald-800/60">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live
            </span>
          </div>

          {/* 2. User Profile Widget */}
          <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-slate-800/60 border border-slate-800 shadow-xs">
            <div className="w-9 h-9 rounded-full bg-slate-700 overflow-hidden shrink-0 border border-slate-600/80 flex items-center justify-center">
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-bold text-xs text-slate-300">
                  {user?.name?.charAt(0) || "U"}
                </span>
              )}
            </div>
            <div className="overflow-hidden min-w-0 flex-1">
              <h2 className="text-xs font-semibold text-white truncate">
                {user?.name || "Oliver Brown"}
              </h2>
              <p className="text-[11px] text-slate-400 truncate font-mono">
                {user?.email || "oliver.brown@domain.io"}
              </p>
            </div>
          </div>

          {/* 3. Primary Action: Compose Button */}
          <Link
            href="/dashboard/compose"
            className="w-full flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 font-bold py-2.5 px-4 rounded-xl shadow-md transition duration-150 group cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[3] group-hover:rotate-90 transition transform" />
            <span className="text-xs tracking-wide">Compose Campaign</span>
          </Link>

          {/* 4. Core Navigation Sections */}
          <div className="space-y-1">
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-3 mb-1.5">
              Queue & Dispatch
            </div>

            {/* Scheduled Queue Tab */}
            <Link
              href="/dashboard?tab=SCHEDULED"
              className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
                pathname === "/dashboard" && activeTab === "SCHEDULED"
                  ? "bg-slate-800 text-white border border-slate-700 shadow-xs"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-amber-400" />
                <span>Scheduled Jobs</span>
              </div>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full font-bold font-mono ${
                  pathname === "/dashboard" && activeTab === "SCHEDULED"
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {counts.scheduled}
              </span>
            </Link>

            {/* Sent Tab */}
            <Link
              href="/dashboard?tab=SENT"
              className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
                pathname === "/dashboard" && activeTab === "SENT"
                  ? "bg-slate-800 text-white border border-slate-700 shadow-xs"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Delivered History</span>
              </div>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full font-bold font-mono ${
                  pathname === "/dashboard" && activeTab === "SENT"
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {counts.sent}
              </span>
            </Link>

            {/* Queue Engine Tab */}
            <Link
              href="/dashboard/queue"
              className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
                pathname === "/dashboard/queue"
                  ? "bg-slate-800 text-white border border-slate-700 shadow-xs"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Zap className="w-4 h-4 text-indigo-400" />
                <span>Queue Engine</span>
              </div>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                  pathname === "/dashboard/queue"
                    ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
                    : "bg-slate-800/80 text-slate-400"
                }`}
              >
                BullMQ
              </span>
            </Link>
          </div>

          {/* 5. Mailboxes & Rate Limits Section */}
          <div className="pt-2">
            <div className="flex items-center justify-between px-3 mb-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                Mailboxes & Quotas ({senders.length})
              </span>
              <button
                type="button"
                onClick={() => openHub("senders")}
                className="text-[11px] text-emerald-400 hover:text-emerald-300 font-semibold cursor-pointer"
              >
                Manage
              </button>
            </div>

            <div className="space-y-2 px-1">
              {senders.slice(0, 2).map((s) => {
                const count = s.rateLimit?.currentCount || 0;
                const limit = s.maxEmailsPerHour || 50;
                const pct = Math.min(100, Math.round((count / limit) * 100));

                return (
                  <div
                    key={s.id}
                    onClick={() => openHub("senders")}
                    className="p-2.5 bg-slate-800/50 hover:bg-slate-800/80 border border-slate-800 rounded-xl text-xs transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-slate-300">
                      <span className="truncate font-medium text-[11px] max-w-[130px]">
                        {s.email}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {count}/{limit}/h
                      </span>
                    </div>
                    {/* Quota Bar */}
                    <div className="w-full bg-slate-700/60 h-1.5 rounded-full mt-2 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          count >= limit ? "bg-amber-400" : "bg-emerald-400"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}

              {senders.length === 0 && (
                <button
                  type="button"
                  onClick={() => openHub("senders")}
                  className="w-full text-left p-2.5 bg-emerald-950/30 border border-emerald-800/50 text-emerald-300 rounded-xl text-xs hover:bg-emerald-950/60 transition flex items-center justify-between cursor-pointer"
                >
                  <span>+ Connect Mailbox</span>
                  <Zap className="w-3.5 h-3.5 text-emerald-400" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 6. Footer Integrations & Links */}
        <div className="space-y-1.5 pt-4 border-t border-slate-800/80">
          {/* Slack Alerts Trigger */}
          <button
            type="button"
            onClick={() => openHub("slack")}
            className="w-full flex items-center justify-between px-3 py-2 text-xs text-slate-300 rounded-xl hover:bg-slate-800/70 transition cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Slack className="w-4 h-4 text-[#E01E5A]" />
              <span>Slack Rate Alerts</span>
            </div>
            <span
              className={`w-2 h-2 rounded-full ${
                slackConnected ? "bg-emerald-400 animate-pulse" : "bg-slate-600"
              }`}
            />
          </button>

          {/* Bull Board Queue Dashboard */}
          <a
            href={
              process.env.NEXT_PUBLIC_BACKEND_URL
                ? `${process.env.NEXT_PUBLIC_BACKEND_URL.replace(/\/+$/, "")}/admin/queues`
                : "/dashboard/queue"
            }
            target={process.env.NEXT_PUBLIC_BACKEND_URL ? "_blank" : undefined}
            rel={process.env.NEXT_PUBLIC_BACKEND_URL ? "noreferrer" : undefined}
            className="flex items-center justify-between px-3 py-2 text-xs text-slate-300 rounded-xl hover:bg-slate-800/70 transition cursor-pointer group"
          >
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-emerald-400" />
              <span>Bull Board Monitor</span>
            </div>
            <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300 transition" />
          </a>

          {/* Unified Settings Hub */}
          <button
            type="button"
            onClick={() => openHub("system")}
            className="w-full flex items-center justify-between px-3 py-2 text-xs text-slate-300 rounded-xl hover:bg-slate-800/70 transition cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-slate-400" />
              <span>System & Hub</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          </button>

          {/* Logout */}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs text-rose-400 hover:bg-rose-950/30 rounded-xl transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Unified Settings & Infrastructure Hub Modal */}
      <UnifiedHubModal
        isOpen={isHubOpen}
        onClose={() => setIsHubOpen(false)}
        initialTab={hubTab}
        senders={senders}
        onSendersUpdated={fetchSenders}
        slackConnected={slackConnected}
        slackConfig={slackConfig}
        onSlackUpdated={fetchSlackStatus}
      />
    </>
  );
}
