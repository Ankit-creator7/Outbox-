"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  Search,
  Clock,
  CheckCircle2,
  AlertCircle,
  Plus,
  RefreshCw,
  Sliders,
  Mail,
  ChevronRight,
  ShieldCheck,
  Zap,
  Layers,
  ArrowUpRight,
  Sparkles,
} from "lucide-react";

interface EmailItem {
  id: string;
  recipientEmail: string;
  recipientName?: string | null;
  subject: string;
  body: string;
  status: string;
  createdAt: string;
  sentAt?: string | null;
  scheduledAt?: string | null;
  sender?: {
    displayName: string;
    email: string;
  };
  campaign?: {
    name: string;
    scheduledAt: string;
  };
}

function EmailListContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab") || "SCHEDULED";

  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [counts, setCounts] = useState<{ scheduled: number; sent: number }>({
    scheduled: 0,
    sent: 0,
  });
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchSource, setSearchSource] = useState<string | null>(null);

  useEffect(() => {
    fetchEmails();
  }, [tab]);

  // Debounced search
  useEffect(() => {
    const handler = setTimeout(() => {
      if (searchQuery.trim().length > 0) {
        performSearch(searchQuery);
      } else {
        fetchEmails();
      }
    }, 250);

    return () => clearTimeout(handler);
  }, [searchQuery]);

  const fetchEmails = async () => {
    setLoading(true);
    setSearchSource(null);
    try {
      const res = await fetch(`/api/emails?tab=${tab}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setEmails(data.emails || []);
        if (data.counts) {
          setCounts(data.counts);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  const performSearch = async (query: string) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/emails/search?q=${encodeURIComponent(query)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await res.json();
        setEmails(data.emails || []);
        setSearchSource(data.source);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    fetchEmails();
  };

  const getStatusBadge = (email: EmailItem) => {
    if (tab === "SENT" || email.status === "SENT") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          Delivered
        </span>
      );
    }

    if (email.status === "RATE_LIMITED") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
          <span className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-pulse" />
          Rate Limited
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
        Queued (Delayed)
      </span>
    );
  };

  const formatRelativeTime = (isoString?: string | null) => {
    if (!isoString) return "—";
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = date.getTime() - now.getTime();
    const diffSec = Math.round(diffMs / 1000);
    const diffMin = Math.round(diffSec / 60);
    const diffHour = Math.round(diffMin / 60);

    if (diffMs > 0) {
      if (diffMin < 60) return `in ${Math.max(1, diffMin)} min${diffMin === 1 ? "" : "s"}`;
      if (diffHour < 24) return `in ${diffHour} hr${diffHour === 1 ? "" : "s"}`;
      return date.toLocaleDateString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    } else {
      const pastMin = Math.abs(diffMin);
      const pastHour = Math.abs(diffHour);
      if (pastMin < 1) return "just now";
      if (pastMin < 60) return `${pastMin}m ago`;
      if (pastHour < 24) return `${pastHour}h ago`;
      return date.toLocaleDateString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F8FAFC]">
      {/* 1. Header Toolbar */}
      <header className="px-8 py-6 bg-white border-b border-slate-200/80 sticky top-0 z-10 shadow-2xs">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                {tab === "SENT" ? "Delivered History" : "Scheduled Dispatch Queue"}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold font-mono bg-slate-100 text-slate-700 border border-slate-200">
                {emails.length} {emails.length === 1 ? "email" : "emails"}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Zero-cron delayed jobs managed by BullMQ • Redis SET NX idempotency guard.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition border border-slate-200 bg-white shadow-2xs cursor-pointer"
              title="Refresh queue"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? "animate-spin text-emerald-600" : ""}`} />
            </button>

            <Link
              href="/dashboard/compose"
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-xs transition"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>New Campaign</span>
            </Link>
          </div>
        </div>

        {/* 2. Metric KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-6">
          <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Scheduled (Delayed)
              </p>
              <h3 className="text-2xl font-black text-slate-900 mt-0.5 font-mono">
                {counts.scheduled}
              </h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
              <Clock className="w-5 h-5" />
            </div>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Delivered (Sent)
              </p>
              <h3 className="text-2xl font-black text-slate-900 mt-0.5 font-mono">
                {counts.sent}
              </h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Engine Architecture
              </p>
              <h3 className="text-sm font-bold text-slate-800 mt-1 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Zero Cron • BullMQ
              </h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-slate-200/80 text-slate-700 flex items-center justify-center font-bold">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
            </div>
          </div>

          <a
            href={
              process.env.NEXT_PUBLIC_BACKEND_URL
                ? `${process.env.NEXT_PUBLIC_BACKEND_URL.replace(/\/+$/, "")}/admin/queues`
                : "/dashboard/queue"
            }
            target={process.env.NEXT_PUBLIC_BACKEND_URL ? "_blank" : undefined}
            rel={process.env.NEXT_PUBLIC_BACKEND_URL ? "noreferrer" : undefined}
            className="p-4 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl flex items-center justify-between transition group shadow-xs"
          >
            <div>
              <p className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider">
                Live Queue Dashboard
              </p>
              <h3 className="text-sm font-bold text-white mt-1 flex items-center gap-1">
                <span>Open Bull Board</span>
                <ArrowUpRight className="w-4 h-4 text-emerald-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition" />
              </h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-slate-800 text-emerald-400 flex items-center justify-center font-bold">
              <Sliders className="w-5 h-5" />
            </div>
          </a>
        </div>

        {/* 3. Search Bar & Tab Filters */}
        <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {/* Tab Switcher Pills */}
          <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-semibold gap-1">
            <button
              onClick={() => router.push("/dashboard?tab=SCHEDULED")}
              className={`px-4 py-2 rounded-lg transition flex items-center gap-2 cursor-pointer ${
                tab === "SCHEDULED"
                  ? "bg-white text-slate-900 shadow-xs font-bold"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              <span>Scheduled Queue ({counts.scheduled})</span>
            </button>

            <button
              onClick={() => router.push("/dashboard?tab=SENT")}
              className={`px-4 py-2 rounded-lg transition flex items-center gap-2 cursor-pointer ${
                tab === "SENT"
                  ? "bg-white text-slate-900 shadow-xs font-bold"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              <span>Delivered ({counts.sent})</span>
            </button>
          </div>

          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search recipients, subjects, body tokens..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-24 py-2 bg-slate-100/90 border border-slate-200/80 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition"
            />
            {searchSource && (
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                {searchSource === "elasticsearch" ? "Elasticsearch" : "Database"}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* 4. Email List Table / Stream */}
      <div className="flex-1 overflow-y-auto px-8 py-6">
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="p-5 bg-white border border-slate-200/60 rounded-2xl animate-pulse space-y-2">
                <div className="w-1/4 h-4 bg-slate-100 rounded" />
                <div className="w-2/3 h-3 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : emails.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-16 bg-white border border-slate-200/80 rounded-3xl text-center shadow-2xs mt-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center mb-4">
              <Mail className="w-7 h-7 text-emerald-600" />
            </div>
            <h3 className="text-base font-bold text-slate-800">
              {searchQuery
                ? `No emails found matching "${searchQuery}"`
                : tab === "SENT"
                ? "No delivered emails yet"
                : "No scheduled jobs in queue"}
            </h3>
            <p className="text-xs text-slate-500 max-w-sm mt-1 mb-6 leading-relaxed">
              {tab === "SENT"
                ? "Dispatched emails will appear here with full delivery logs and idempotency keys once processed."
                : "Queue a new campaign with staggered delays and hourly rate limits to see live delayed jobs."}
            </p>
            <Link
              href="/dashboard/compose"
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl shadow-xs transition flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Compose First Campaign</span>
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {emails.map((email) => {
              const targetTime =
                tab === "SENT" || email.status === "SENT"
                  ? email.sentAt || email.createdAt
                  : email.scheduledAt || email.createdAt;

              const recipientDisplayName =
                email.recipientName ||
                email.recipientEmail ||
                (email as any).recipient_name ||
                (email as any).recipient_email ||
                "Recipient";
              const recipientAddress =
                email.recipientEmail ||
                (email as any).recipient_email ||
                "";
              const avatarInitial = recipientDisplayName.charAt(0).toUpperCase() || "R";
              const senderTag =
                email.sender?.displayName ||
                email.sender?.email ||
                (email as any).sender_display_name ||
                (email as any).sender_email;
              const plainBodySnippet = email.body
                ? email.body.replace(/<[^>]*>?/gm, "").substring(0, 90)
                : "";

              return (
                <Link
                  key={email.id}
                  href={`/dashboard/email/${email.id}`}
                  className="block p-4 bg-white hover:bg-slate-50 border border-slate-200/80 hover:border-slate-300 rounded-2xl transition duration-150 shadow-2xs group cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-4">
                    {/* Left: Recipient & Subject Info */}
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 font-bold flex items-center justify-center text-xs shrink-0 border border-slate-200 group-hover:bg-emerald-100 group-hover:text-emerald-800 transition">
                        {avatarInitial}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-xs text-slate-800 truncate">
                            {recipientDisplayName}
                          </span>
                          {recipientAddress && (
                            <span className="font-mono text-[11px] text-slate-400 truncate">
                              &lt;{recipientAddress}&gt;
                            </span>
                          )}
                          {senderTag && (
                            <span className="hidden md:inline-block px-2 py-0.5 rounded text-[10px] font-mono bg-slate-100 text-slate-500 border border-slate-200 truncate max-w-[160px]">
                              via {senderTag}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 truncate mt-0.5">
                          <strong className="text-slate-800 font-semibold">{email.subject}</strong>
                          {plainBodySnippet && (
                            <span className="text-slate-400 ml-2 font-normal">
                              — {plainBodySnippet}...
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Right: Timing, Status Badge, & Chevron */}
                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <div className="text-xs font-semibold text-slate-700">
                          {formatRelativeTime(targetTime)}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {new Date(targetTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </div>
                      </div>

                      {getStatusBadge(email)}

                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-800 group-hover:translate-x-0.5 transition" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-slate-400">Loading dispatch hub...</div>}>
      <EmailListContent />
    </Suspense>
  );
}
