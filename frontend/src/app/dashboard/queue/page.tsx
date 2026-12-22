"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Layers,
  Zap,
  Server,
  Clock,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Cpu,
  Database,
  ArrowUpRight,
  ShieldCheck,
  PauseCircle,
  PlayCircle,
  Flame,
  Mail,
  ChevronRight,
} from "lucide-react";

interface QueueCounts {
  active: number;
  delayed: number;
  waiting: number;
  completed: number;
  failed: number;
  paused: number;
  total: number;
}

interface DelayedJob {
  id: string;
  name: string;
  delay: number;
  timestamp: number;
  attemptsMade: number;
  recipientEmail?: string;
  senderId?: string;
}

interface ActiveJob {
  id: string;
  name: string;
  recipientEmail?: string;
}

interface QueueStatsResponse {
  counts: QueueCounts;
  isPaused: boolean;
  redis: {
    memory: string;
    connectedClients: number;
    status: string;
  };
  delayedJobs: DelayedJob[];
  activeJobs: ActiveJob[];
}

export default function QueueDashboardPage() {
  const [data, setData] = useState<QueueStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState<"overview" | "bullboard">("overview");

  useEffect(() => {
    fetchStats();
    // Auto-refresh every 3 seconds for real-time queue monitoring
    const interval = setInterval(fetchStats, 3000);
    return () => clearInterval(interval);
  }, []);

  const fetchStats = async () => {
    try {
      const res = await fetch("/api/queue/stats", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleManualRefresh = () => {
    setRefreshing(true);
    fetchStats();
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50/60 overflow-y-auto">
      {/* 1. Header Bar */}
      <header className="px-8 py-5 bg-white border-b border-slate-200/80 sticky top-0 z-20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <span>Queue Engine Monitor</span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full border border-indigo-200">
                  BullMQ 5.0
                </span>
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Real-time delayed queue state, Redis 7 memory footprint, and rate-limiting throttles.
              </p>
            </div>
          </div>
        </div>

        {/* View mode toggle & Actions */}
        <div className="flex items-center gap-2.5">
          <div className="flex bg-slate-100 p-0.5 rounded-xl border border-slate-200/80 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode("overview")}
              className={`px-3 py-1.5 rounded-lg transition ${
                viewMode === "overview"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Overview & Jobs
            </button>
            <button
              type="button"
              onClick={() => setViewMode("bullboard")}
              className={`px-3 py-1.5 rounded-lg transition ${
                viewMode === "bullboard"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Live Bull Board
            </button>
          </div>

          <button
            type="button"
            onClick={handleManualRefresh}
            className="p-2 bg-white hover:bg-slate-50 border border-slate-200/80 rounded-xl text-slate-600 hover:text-slate-900 transition shadow-2xs"
            title="Refresh metrics"
          >
            <RefreshCw
              className={`w-4 h-4 ${refreshing ? "animate-spin text-indigo-600" : ""}`}
            />
          </button>

          {process.env.NEXT_PUBLIC_BACKEND_URL ? (
            <a
              href={`${process.env.NEXT_PUBLIC_BACKEND_URL.replace(/\/+$/, "")}/admin/queues`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold transition shadow-xs"
            >
              <span>External Window</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </a>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-semibold">
              Preview Mode
            </span>
          )}
        </div>
      </header>

      {/* 2. Main Content */}
      {viewMode === "bullboard" ? (
        /* Embedded Bull Board Full-Height Frame */
        <div className="flex-1 w-full h-[calc(100vh-80px)] bg-slate-950 p-4 flex flex-col space-y-3">
          {/* Helpful Navigation & Environment Info Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <Server className="w-4 h-4 text-indigo-400 shrink-0" />
              <div className="text-xs">
                <span className="font-semibold text-slate-200">Bull Board Queue Engine</span>
                <span className="text-slate-400 mx-1.5">•</span>
                <span className="text-slate-400">
                  {process.env.NEXT_PUBLIC_BACKEND_URL ? (
                    <>
                      Served by Express on{" "}
                      <code className="bg-slate-800 text-indigo-300 px-1.5 py-0.5 rounded font-mono text-[11px]">
                        {process.env.NEXT_PUBLIC_BACKEND_URL.replace(/\/+$/, "")}/admin/queues
                      </code>
                    </>
                  ) : (
                    "Requires the Express + Redis backend running (NEXT_PUBLIC_BACKEND_URL)"
                  )}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("overview")}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-medium transition cursor-pointer"
              >
                ← Back to Overview &amp; Jobs
              </button>
              {process.env.NEXT_PUBLIC_BACKEND_URL && (
                <a
                  href={`${process.env.NEXT_PUBLIC_BACKEND_URL.replace(/\/+$/, "")}/admin/queues`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-semibold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <span>Open in Tab</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>

          {process.env.NEXT_PUBLIC_BACKEND_URL ? (
            <div className="flex-1 w-full rounded-2xl overflow-hidden border border-slate-800 shadow-xl bg-slate-900">
              <iframe
                src={`${process.env.NEXT_PUBLIC_BACKEND_URL.replace(/\/+$/, "")}/admin/queues`}
                title="Bull Board"
                className="w-full h-full border-0"
              />
            </div>
          ) : (
            <div className="flex-1 w-full rounded-2xl border border-slate-800 shadow-xl bg-slate-900/90 flex items-center justify-center p-8 text-center">
              <div className="max-w-md space-y-3">
                <Server className="w-10 h-10 text-indigo-400 mx-auto" />
                <h3 className="text-base font-bold text-white">
                  Live Bull Board Runs With the Backend Worker
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  This hosted Vercel preview runs in resilient demo mode without a live Redis/PostgreSQL
                  instance attached. Switch to <strong className="text-slate-200">Overview &amp; Jobs</strong> to
                  inspect sample queue metrics, or run <code className="bg-slate-800 text-indigo-300 px-1.5 py-0.5 rounded font-mono text-[11px]">docker compose up -d</code> locally
                  to launch the full BullMQ engine and Bull Board dashboard.
                </p>
                <button
                  type="button"
                  onClick={() => setViewMode("overview")}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold transition cursor-pointer"
                >
                  View Overview &amp; Jobs
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Overview & Live Metrics Dashboard */
        <div className="max-w-7xl mx-auto w-full px-6 lg:px-8 py-8 space-y-6">
          {/* 5 Status Cards Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
            {/* 1. Active */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold">Active Workers</span>
                <span className="w-2 h-2 rounded-full bg-sky-500 animate-pulse" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 font-mono">
                  {data?.counts.active ?? 0}
                </span>
                <span className="text-[11px] font-medium text-slate-400">processing</span>
              </div>
            </div>

            {/* 2. Delayed (Staggered Queue) */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold">Delayed Queue</span>
                <Clock className="w-3.5 h-3.5 text-purple-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 font-mono">
                  {data?.counts.delayed ?? 0}
                </span>
                <span className="text-[11px] font-medium text-purple-600">staggered</span>
              </div>
            </div>

            {/* 3. Waiting */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold">Waiting</span>
                <span className="w-2 h-2 rounded-full bg-amber-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 font-mono">
                  {data?.counts.waiting ?? 0}
                </span>
                <span className="text-[11px] font-medium text-slate-400">in buffer</span>
              </div>
            </div>

            {/* 4. Completed */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold">Completed</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 font-mono">
                  {data?.counts.completed ?? 0}
                </span>
                <span className="text-[11px] font-medium text-emerald-600">delivered</span>
              </div>
            </div>

            {/* 5. Failed / Throttled */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold">Failed / Retries</span>
                <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 font-mono">
                  {data?.counts.failed ?? 0}
                </span>
                <span className="text-[11px] font-medium text-slate-400">bounced</span>
              </div>
            </div>
          </div>

          {/* Infrastructure Health & Architecture Bar */}
          <div className="bg-slate-900 rounded-2xl p-6 text-white shadow-md relative overflow-hidden">
            <div className="absolute -right-12 -top-12 w-48 h-48 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 grid grid-cols-1 md:grid-cols-4 gap-6 items-center">
              <div className="space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Engine Architecture
                </span>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Database className="w-4 h-4 text-emerald-400" />
                  Zero-Cron Staggered
                </h3>
                <p className="text-xs text-slate-400">
                  Precision Redis delayed ZSETs with per-sender rate limiting.
                </p>
              </div>

              <div className="border-t md:border-t-0 md:border-l border-slate-800 pt-4 md:pt-0 md:pl-6 space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Redis 7.0 Memory
                </span>
                <div className="text-lg font-bold font-mono text-indigo-300">
                  {data?.redis.memory || "Active"}
                </div>
                <p className="text-xs text-slate-400">In-memory queue state & lock storage</p>
              </div>

              <div className="border-t md:border-t-0 md:border-l border-slate-800 pt-4 md:pt-0 md:pl-6 space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Connected Clients
                </span>
                <div className="text-lg font-bold font-mono text-emerald-300">
                  {data?.redis.connectedClients ?? 1} Workers
                </div>
                <p className="text-xs text-slate-400">BullMQ worker concurrency active</p>
              </div>

              <div className="border-t md:border-t-0 md:border-l border-slate-800 pt-4 md:pt-0 md:pl-6 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Queue Quick Launch
                </span>
                <button
                  type="button"
                  onClick={() => setViewMode("bullboard")}
                  className="w-full py-2 px-3 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-xs font-bold text-white transition flex items-center justify-center gap-1.5"
                >
                  <Layers className="w-3.5 h-3.5" />
                  Inspect Bull Board
                </button>
              </div>
            </div>
          </div>

          {/* Staggered Delayed Queue Jobs Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Delayed Staggered Queue Jobs ({data?.delayedJobs.length ?? 0})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Scheduled email deliveries currently waiting for their calculated delay offset.
                </p>
              </div>

              <Link
                href="/dashboard/compose"
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
              >
                <span>+ Enqueue Campaign</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {loading ? (
              <div className="p-12 text-center text-slate-400 text-xs">
                Scanning BullMQ delayed ZSET...
              </div>
            ) : data?.delayedJobs && data.delayedJobs.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {data.delayedJobs.map((job) => {
                  const targetTime = job.timestamp + job.delay;
                  const secondsRemaining = Math.max(
                    0,
                    Math.round((targetTime - Date.now()) / 1000)
                  );

                  return (
                    <div
                      key={job.id}
                      className="px-6 py-3.5 flex items-center justify-between hover:bg-slate-50/70 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center font-bold text-xs">
                          <Mail className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 truncate">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-800 truncate">
                              {job.recipientEmail || "Queued Dispatch"}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              #{job.id}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 font-mono">
                            Delay: {Math.round(job.delay / 1000)}s offset
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                          {secondsRemaining > 0
                            ? `Fires in ${secondsRemaining}s`
                            : "Firing..."}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-12 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-bold text-slate-800">
                  Delayed Queue is Clear
                </h4>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  All staggered email payloads have been consumed and delivered by the active BullMQ worker.
                </p>
                <Link
                  href="/dashboard/compose"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold hover:bg-slate-800 transition"
                >
                  Schedule New Campaign
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
