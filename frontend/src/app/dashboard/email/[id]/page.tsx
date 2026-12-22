"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  Download,
  ShieldCheck,
  Hash,
  Copy,
  Check,
  ExternalLink,
  Zap,
  Mail,
  User,
  Server,
  ChevronRight,
  Layers,
  Sparkles,
} from "lucide-react";

interface EmailDetail {
  id: string;
  recipientEmail: string;
  recipientName?: string | null;
  subject: string;
  body: string;
  status: string;
  idempotencyKey: string;
  bullmqJobId?: string | null;
  sentAt?: string | null;
  createdAt: string;
  sender?: {
    displayName: string;
    email: string;
  };
  campaign?: {
    name: string;
    scheduledAt: string;
  };
  attachments?: Array<{
    id: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  }>;
}

export default function EmailDetailPage() {
  const params = useParams();
  const router = useRouter();
  const emailId = params.id as string;

  const [email, setEmail] = useState<EmailDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedJob, setCopiedJob] = useState(false);

  useEffect(() => {
    fetchEmailDetails();
  }, [emailId]);

  const fetchEmailDetails = async () => {
    try {
      const res = await fetch(`/api/emails/${emailId}`);
      if (res.ok) {
        const data = await res.json();
        setEmail(data.email);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text: string, type: "key" | "job") => {
    navigator.clipboard.writeText(text);
    if (type === "key") {
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } else {
      setCopiedJob(true);
      setTimeout(() => setCopiedJob(false), 2000);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 p-8 space-y-6 animate-pulse max-w-6xl mx-auto w-full">
        <div className="h-6 w-48 bg-slate-200 rounded-lg" />
        <div className="h-10 w-96 bg-slate-200 rounded-xl" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-4">
          <div className="lg:col-span-2 h-96 bg-slate-100 rounded-2xl" />
          <div className="h-96 bg-slate-100 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!email) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-12 text-center">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
          <AlertCircle className="w-7 h-7" />
        </div>
        <h2 className="text-base font-bold text-slate-900">Email Not Found</h2>
        <p className="text-xs text-slate-500 max-w-xs mt-1 mb-6">
          This email record might have been purged or does not belong to your account.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold hover:bg-slate-800 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const isSent = email.status === "SENT";

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50/60 overflow-y-auto">
      {/* 1. Systematic Top Breadcrumb & Actions Bar */}
      <header className="px-8 py-4 bg-white border-b border-slate-200/80 sticky top-0 z-20 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/dashboard"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition"
            title="Back to Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-medium">
            <Link href="/dashboard" className="hover:text-slate-700 transition">
              Dashboard
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
            <span className="text-slate-500">Emails</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
            <span className="text-slate-900 font-semibold truncate max-w-[280px]">
              {email.subject}
            </span>
          </div>
        </div>

        {/* Status Pill & Bull Board Quick Link */}
        <div className="flex items-center gap-3">
          {isSent ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Delivered Successfully
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              Delayed Queue Active
            </span>
          )}

          <a
            href={
              process.env.NEXT_PUBLIC_BACKEND_URL
                ? `${process.env.NEXT_PUBLIC_BACKEND_URL.replace(/\/+$/, "")}/admin/queues`
                : "/dashboard/queue"
            }
            target={process.env.NEXT_PUBLIC_BACKEND_URL ? "_blank" : undefined}
            rel={process.env.NEXT_PUBLIC_BACKEND_URL ? "noopener noreferrer" : undefined}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition"
          >
            <Layers className="w-3.5 h-3.5 text-indigo-500" />
            Bull Board
            <ExternalLink className="w-3 h-3 text-slate-400" />
          </a>
        </div>
      </header>

      {/* 2. Main 2-Column Responsive Body */}
      <div className="max-w-6xl mx-auto w-full px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: Envelope, Message Content & Attachments (7 of 12 cols) */}
          <div className="lg:col-span-7 space-y-5">
            {/* Subject & Meta Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-5">
              <h1 className="text-xl font-bold text-slate-900 leading-snug">
                {email.subject}
              </h1>

              {/* Envelope details */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/60 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white font-bold flex items-center justify-center text-sm shadow-xs">
                      {email.sender?.displayName?.charAt(0) || "S"}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {email.sender?.displayName || "Outbox Mailbox"}
                        </span>
                        <span className="text-xs text-slate-400 font-mono">
                          &lt;{email.sender?.email}&gt;
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-600">
                        <span className="text-slate-400 font-medium">To:</span>
                        <span className="font-semibold text-slate-800">
                          {email.recipientName || email.recipientEmail}
                        </span>
                        {email.recipientName && (
                          <span className="text-slate-400 font-mono text-[11px]">
                            &lt;{email.recipientEmail}&gt;
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[11px] font-medium text-slate-500 block">
                      {isSent ? "Dispatched" : "Created"}
                    </span>
                    <span className="text-xs font-semibold text-slate-800">
                      {email.sentAt
                        ? new Date(email.sentAt).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : new Date(email.createdAt).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                    </span>
                  </div>
                </div>

                {email.campaign && (
                  <div className="pt-2 border-t border-slate-200/50 flex items-center gap-2 text-xs text-slate-500">
                    <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md font-semibold text-[11px]">
                      Campaign
                    </span>
                    <span className="font-medium text-slate-700">
                      {email.campaign.name}
                    </span>
                  </div>
                )}
              </div>

              {/* Rendered Email Body */}
              <div className="pt-2">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">
                  Message Body
                </h3>
                <div className="p-6 bg-slate-50/50 rounded-xl border border-slate-100 min-h-[180px]">
                  <div
                    className="prose prose-slate max-w-none text-slate-800 text-sm leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: email.body }}
                  />
                </div>
              </div>

              {/* Attachments Section */}
              {email.attachments && email.attachments.length > 0 && (
                <div className="pt-4 border-t border-slate-100">
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">
                    Attachments ({email.attachments.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {email.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="p-3 bg-white border border-slate-200/80 rounded-xl flex items-center justify-between text-xs hover:border-slate-300 transition shadow-2xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="truncate">
                            <p className="font-semibold text-slate-800 truncate">
                              {att.filename}
                            </p>
                            <p className="text-[10px] text-slate-400 font-mono">
                              {Math.round(att.sizeBytes / 1024)} KB • {att.mimeType}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition"
                          title="Download attachment"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Queue Engine, Idempotency & Audit Inspector (5 of 12 cols) */}
          <div className="lg:col-span-5 space-y-5">
            {/* 1. Lifecycle Timeline Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-4">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                <Zap className="w-4 h-4 text-amber-500" />
                <span>Job Lifecycle & Execution State</span>
              </div>

              {/* Step Flow */}
              <div className="relative pl-6 space-y-5 border-l-2 border-slate-100 ml-2 py-1">
                {/* Step 1: Postgres */}
                <div className="relative">
                  <div className="absolute -left-[31px] top-0.5 w-4 h-4 rounded-full bg-emerald-500 ring-4 ring-emerald-50 flex items-center justify-center">
                    <CheckCircle2 className="w-3 h-3 text-white" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-800">
                      1. Payload Persisted & Indexed
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      PostgreSQL 15 transactional write & Elasticsearch inverted index synched.
                    </p>
                  </div>
                </div>

                {/* Step 2: BullMQ Queuing */}
                <div className="relative">
                  <div
                    className={`absolute -left-[31px] top-0.5 w-4 h-4 rounded-full ring-4 flex items-center justify-center ${
                      email.bullmqJobId
                        ? "bg-emerald-500 ring-emerald-50"
                        : "bg-amber-500 ring-amber-50"
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3 text-white" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-800">
                      2. BullMQ Delayed Queuing
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Redis 7 delayed ZSET scheduled without background cron reliance.
                    </p>
                  </div>
                </div>

                {/* Step 3: Dispatch */}
                <div className="relative">
                  <div
                    className={`absolute -left-[31px] top-0.5 w-4 h-4 rounded-full ring-4 flex items-center justify-center ${
                      isSent
                        ? "bg-emerald-500 ring-emerald-50 text-white"
                        : "bg-slate-300 ring-slate-100 text-slate-500"
                    }`}
                  >
                    {isSent ? (
                      <CheckCircle2 className="w-3 h-3 text-white" />
                    ) : (
                      <Clock className="w-2.5 h-2.5 text-white" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-800">
                      3. SMTP Delivery Handshake
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {isSent
                        ? "Delivered to remote MTA with 0 bounce."
                        : "Awaiting BullMQ concurrency slot & rate limiter."}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Idempotency & Queue Audit Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                  <ShieldCheck className="w-4 h-4 text-indigo-600" />
                  <span>2-Layer Idempotency Audit</span>
                </div>
                <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 text-[10px] font-bold rounded-full border border-emerald-200">
                  Protected
                </span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Prevents duplicate deliveries across server crashes, worker restarts, or retry spikes.
              </p>

              {/* SHA-256 Idempotency Key */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/70 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-600">
                    SHA-256 Idempotency Key
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(email.idempotencyKey, "key")}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 hover:text-indigo-700 transition"
                  >
                    {copiedKey ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="font-mono text-[10px] text-slate-700 break-all bg-white p-2 rounded-lg border border-slate-200/60 select-all">
                  {email.idempotencyKey}
                </div>
              </div>

              {/* BullMQ Job ID */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/70 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-600">
                    BullMQ Job ID (Redis)
                  </span>
                  {email.bullmqJobId && (
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(email.bullmqJobId || "", "job")
                      }
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 hover:text-indigo-700 transition"
                    >
                      {copiedJob ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <div className="font-mono text-[11px] font-medium text-slate-800 bg-white p-2 rounded-lg border border-slate-200/60 truncate">
                  {email.bullmqJobId || "Scheduled in delayed queue"}
                </div>
              </div>

              {/* Direct Monitor Button */}
              <a
                href={
                  process.env.NEXT_PUBLIC_BACKEND_URL
                    ? `${process.env.NEXT_PUBLIC_BACKEND_URL.replace(/\/+$/, "")}/admin/queues`
                    : "/dashboard/queue"
                }
                target={process.env.NEXT_PUBLIC_BACKEND_URL ? "_blank" : undefined}
                rel={process.env.NEXT_PUBLIC_BACKEND_URL ? "noopener noreferrer" : undefined}
                className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition shadow-xs"
              >
                <Server className="w-3.5 h-3.5 text-indigo-400" />
                Inspect Live in Bull Board
                <ExternalLink className="w-3 h-3 text-slate-400" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
