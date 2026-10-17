"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Papa from "papaparse";
import {
  ArrowLeft,
  Clock,
  Send,
  Upload,
  X,
  Calendar,
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Code,
  Quote,
  Undo,
  Redo,
  Sparkles,
  Zap,
  Plus,
  ShieldCheck,
  Sliders,
  Mail,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Info,
} from "lucide-react";
import UnifiedHubModal from "@/components/UnifiedHubModal";

interface SenderItem {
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

export default function ComposePage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Senders & Mailbox state
  const [senders, setSenders] = useState<SenderItem[]>([]);
  const [selectedSenderId, setSelectedSenderId] = useState("");
  const [isHubOpen, setIsHubOpen] = useState(false);

  // Audience & Message state
  const [recipients, setRecipients] = useState<string[]>([]);
  const [recipientInput, setRecipientInput] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [csvLeadCount, setCsvLeadCount] = useState<number | null>(null);

  // Throttle & Timing state
  const [delaySeconds, setDelaySeconds] = useState(5);
  const [hourlyLimit, setHourlyLimit] = useState(50);
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledDate, setScheduledDate] = useState<string | null>(null);

  // Loading & feedback
  const [loading, setLoading] = useState(false);
  const [provisioningSender, setProvisioningSender] = useState(false);

  useEffect(() => {
    fetchSenders();

    const handleSendersUpdated = () => fetchSenders();
    window.addEventListener("senders-updated", handleSendersUpdated);
    window.addEventListener("focus", handleSendersUpdated);

    // Auto-sync senders every 3 seconds
    const interval = setInterval(fetchSenders, 3000);

    return () => {
      window.removeEventListener("senders-updated", handleSendersUpdated);
      window.removeEventListener("focus", handleSendersUpdated);
      clearInterval(interval);
    };
  }, []);

  const fetchSenders = async () => {
    try {
      const res = await fetch("/api/senders", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const list: SenderItem[] = data.senders || [];
        setSenders(list);
        if (list.length > 0) {
          setSelectedSenderId((prev) => {
            if (!prev || !list.some((s) => s.id === prev)) {
              setHourlyLimit(list[0].maxEmailsPerHour || 50);
              return list[0].id;
            }
            return prev;
          });
        }
      }
    } catch {
      // ignore
    }
  };

  // 1-Click Provision Test Sender right from Compose
  const handleQuickProvision = async () => {
    setProvisioningSender(true);
    try {
      const res = await fetch("/api/senders/provision-ethereal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: "Primary Mailbox", maxEmailsPerHour: 20 }),
      });
      const data = await res.json();
      if (res.ok) {
        await fetchSenders();
        if (data.sender?.id) {
          setSelectedSenderId(data.sender.id);
          setHourlyLimit(data.sender.maxEmailsPerHour || 20);
        }
        window.dispatchEvent(new Event("senders-updated"));
      } else {
        alert(data.message || data.error || "Failed to provision test mailbox");
      }
    } catch (err: any) {
      alert(err.message || "Failed to provision test mailbox");
    } finally {
      setProvisioningSender(false);
    }
  };

  // Helper to extract valid emails from comma/space/semicolon-separated text
  const addTokensFromText = (raw: string) => {
    const parts = raw
      .split(/[,;\s\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const validNew = parts.filter(
      (p) => p.includes("@") && !recipients.includes(p)
    );
    if (validNew.length > 0) {
      setRecipients((prev) => Array.from(new Set([...prev, ...validNew])));
    }
  };

  const handleRecipientChange = (val: string) => {
    if (val.includes(",") || val.includes(";") || val.includes("\n")) {
      addTokensFromText(val);
      const parts = val.split(/[,;\n]+/);
      const last = parts[parts.length - 1].trim();
      setRecipientInput(last.includes("@") ? "" : last);
    } else {
      setRecipientInput(val);
    }
  };

  // Recipient input handler
  const handleAddRecipient = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === "," || e.key === "Tab") {
      e.preventDefault();
      if (recipientInput.trim()) {
        addTokensFromText(recipientInput);
        setRecipientInput("");
      }
    }
  };

  const handleRecipientBlur = () => {
    if (recipientInput.trim()) {
      addTokensFromText(recipientInput);
      setRecipientInput("");
    }
  };

  const removeRecipient = (indexToRemove: number) => {
    setRecipients(recipients.filter((_, idx) => idx !== indexToRemove));
  };

  // CSV parsing via PapaParse
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const extracted: string[] = [];
        results.data.forEach((row: any) => {
          const emailVal =
            row.email ||
            row.Email ||
            row.EMAIL ||
            Object.values(row).find(
              (val) => typeof val === "string" && val.includes("@")
            );
          if (emailVal && typeof emailVal === "string") {
            const clean = emailVal.trim();
            if (!extracted.includes(clean)) {
              extracted.push(clean);
            }
          }
        });

        if (extracted.length > 0) {
          setRecipients((prev) => Array.from(new Set([...prev, ...extracted])));
          setCsvLeadCount(extracted.length);
        }
      },
      error: () => {
        alert("Failed to parse CSV file. Please ensure it contains an 'email' column.");
      },
    });
  };

  // Variable token inserter
  const insertToken = (token: string) => {
    setBody((prev) => prev + ` ${token} `);
  };

  // Preset Date Handlers
  const setPresetTomorrow = (hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(hour, 0, 0, 0);
    setScheduledDate(d.toISOString());
    setIsScheduled(true);
  };

  const toDateTimeLocalValue = (isoString: string | null) => {
    if (!isoString) return "";
    const d = new Date(isoString);
    const pad = (n: number) => String(n).padStart(2, "0");
    const year = d.getFullYear();
    const month = pad(d.getMonth() + 1);
    const day = pad(d.getDate());
    const hours = pad(d.getHours());
    const minutes = pad(d.getMinutes());
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  };

  const selectedSender = senders.find((s) => s.id === selectedSenderId);

  // Submit Handler
  const handleLaunchCampaign = async () => {
    if (!selectedSenderId) {
      alert("Please connect or select a sender mailbox first.");
      return;
    }

    const pending = recipientInput
      .split(/[,;\s\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes("@"));
    const allRecipients = Array.from(new Set([...recipients, ...pending]));

    if (allRecipients.length === 0) {
      alert("Please add at least one recipient email.");
      return;
    }

    if (!subject.trim()) {
      alert("Please enter an email subject line.");
      return;
    }

    setLoading(true);

    try {
      const payload = {
        name: subject,
        senderId: selectedSenderId,
        subjectTemplate: subject,
        bodyTemplate: body || "<p>Hello,</p>",
        delayBetweenEmails: Number(delaySeconds) || 0,
        scheduledAt: isScheduled && scheduledDate ? scheduledDate : undefined,
        recipients: allRecipients.map((email) => ({
          email,
          name: email.split("@")[0],
        })),
      };

      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Failed to schedule email campaign");
      }

      router.push("/dashboard?tab=SCHEDULED");
    } catch (err: any) {
      alert(err.message || "Error launching campaign");
    } finally {
      setLoading(false);
    }
  };

  // Estimated campaign duration calculation
  const pendingCount = recipientInput
    .split(/[,;\s\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.includes("@") && !recipients.includes(s)).length;
  const totalRecipientsCount = recipients.length + pendingCount;
  const totalSeconds = totalRecipientsCount > 0 ? (totalRecipientsCount - 1) * delaySeconds : 0;
  const durationText =
    totalSeconds > 60
      ? `~${Math.round(totalSeconds / 60)} minutes`
      : `${totalSeconds} seconds`;

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F8FAFC]">
      {/* 1. Header Toolbar */}
      <header className="px-8 py-4 bg-white border-b border-slate-200/80 sticky top-0 z-10 flex items-center justify-between shadow-2xs">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            className="p-2 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400 font-semibold">Dashboard</span>
              <span className="text-xs text-slate-300">/</span>
              <h1 className="text-sm font-bold text-slate-800">
                New Dispatch Campaign Studio
              </h1>
            </div>
            <p className="text-[11px] text-slate-400">
              Configure message templates, staggered BullMQ queue delay, and audience.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleLaunchCampaign}
            disabled={loading}
            className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer"
          >
            {loading ? (
              <span>Queueing in BullMQ...</span>
            ) : isScheduled && scheduledDate ? (
              <>
                <Clock className="w-4 h-4" />
                <span>Schedule Campaign</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>Launch Staggered Dispatch</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* 2. Main Studio Split Canvas */}
      <div className="flex-1 overflow-y-auto p-8">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* ─────── LEFT PANEL (7 COLUMNS) — MESSAGE & AUDIENCE ─────── */}
          <div className="lg:col-span-8 bg-white border border-slate-200/80 rounded-2xl p-6 shadow-2xs space-y-5">
            {/* Sender / From Mailbox Field */}
            <div className="space-y-1.5 pb-4 border-b border-slate-100">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  From Mailbox
                </label>
                <button
                  type="button"
                  onClick={() => setIsHubOpen(true)}
                  className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
                >
                  Manage Senders & Quotas
                </button>
              </div>

              {senders.length > 0 ? (
                <div className="flex items-center gap-3">
                  <select
                    value={selectedSenderId}
                    onChange={(e) => {
                      setSelectedSenderId(e.target.value);
                      const s = senders.find((item) => item.id === e.target.value);
                      if (s) setHourlyLimit(s.maxEmailsPerHour || 50);
                    }}
                    className="flex-1 bg-slate-50 hover:bg-slate-100/80 text-slate-800 text-xs font-semibold px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    {senders.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.displayName} &lt;{s.email}&gt; — {s.rateLimit?.currentCount || 0}/{s.maxEmailsPerHour}/h quota
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-xs text-amber-800">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>No sender mailbox connected. Create an instant test mailbox to continue.</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleQuickProvision}
                    disabled={provisioningSender}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer shrink-0"
                  >
                    {provisioningSender ? "Provisioning..." : "⚡ 1-Click Connect"}
                  </button>
                </div>
              )}
            </div>

            {/* Audience / Recipients Field */}
            <div className="space-y-2 pb-4 border-b border-slate-100">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Target Audience (To)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold border border-slate-200 flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-slate-500" />
                    <span>Import CSV Leads</span>
                  </button>
                </div>
              </div>

              {/* CSV Import Banner */}
              {csvLeadCount !== null && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-600" />
                    <span>
                      Successfully loaded <strong>{csvLeadCount} leads</strong>. Unique addresses automatically deduplicated.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCsvLeadCount(null)}
                    className="text-emerald-700 hover:underline font-bold"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Recipient Chips Container */}
              <div className="flex flex-wrap items-center gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-xl min-h-[46px]">
                {recipients.map((email, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-800 shadow-2xs"
                  >
                    <span>{email}</span>
                    <button
                      type="button"
                      onClick={() => removeRecipient(idx)}
                      className="text-slate-400 hover:text-rose-600 font-bold"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}

                <input
                  type="text"
                  value={recipientInput}
                  onChange={(e) => handleRecipientChange(e.target.value)}
                  onKeyDown={handleAddRecipient}
                  onBlur={handleRecipientBlur}
                  placeholder={
                    recipients.length === 0
                      ? "Enter recipient email(s) separated by commas, or hit Enter..."
                      : "Add more..."
                  }
                  className="flex-1 min-w-[200px] bg-transparent text-xs text-slate-800 focus:outline-none px-1"
                />
              </div>
            </div>

            {/* Subject Line & Variable Tokens */}
            <div className="space-y-2 pb-4 border-b border-slate-100">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Subject Line
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate-400 font-semibold uppercase">Insert Token:</span>
                  {["{{firstName}}", "{{company}}", "{{email}}"].map((token) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => setSubject((prev) => prev + ` ${token}`)}
                      className="px-2 py-0.5 rounded bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 font-mono text-[10px] font-semibold border border-slate-200 transition cursor-pointer"
                    >
                      {token}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="text"
                placeholder="e.g. Quick follow-up regarding our meeting - {{company}}"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-500 transition"
              />
            </div>

            {/* Rich Email Body Editor */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Email Body Template (HTML / Plain)
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate-400 font-semibold uppercase">Tokens:</span>
                  {["{{firstName}}", "{{company}}"].map((token) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => insertToken(token)}
                      className="px-2 py-0.5 rounded bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 font-mono text-[10px] font-semibold border border-slate-200 transition cursor-pointer"
                    >
                      {token}
                    </button>
                  ))}
                </div>
              </div>

              {/* Formatting Toolbar */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden focus-within:border-emerald-500 focus-within:ring-1 focus-within:ring-emerald-500 transition">
                <div className="flex items-center gap-1 px-3 py-2 bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                  <button type="button" className="p-1 hover:bg-slate-200 rounded">
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" className="p-1 hover:bg-slate-200 rounded">
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" className="p-1 hover:bg-slate-200 rounded">
                    <Underline className="w-3.5 h-3.5" />
                  </button>
                  <div className="w-[1px] h-4 bg-slate-300 mx-1" />
                  <button type="button" className="p-1 hover:bg-slate-200 rounded">
                    <List className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" className="p-1 hover:bg-slate-200 rounded">
                    <ListOrdered className="w-3.5 h-3.5" />
                  </button>
                  <div className="w-[1px] h-4 bg-slate-300 mx-1" />
                  <button type="button" className="p-1 hover:bg-slate-200 rounded">
                    <Code className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" className="p-1 hover:bg-slate-200 rounded">
                    <Quote className="w-3.5 h-3.5" />
                  </button>
                </div>

                <textarea
                  rows={10}
                  placeholder="Hi {{firstName}},&#10;&#10;I wanted to follow up with {{company}} regarding our discussion...&#10;&#10;Best regards,&#10;Your Team"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className="w-full p-4 bg-white text-xs leading-relaxed text-slate-800 placeholder-slate-400 focus:outline-none font-sans resize-y"
                />
              </div>
            </div>
          </div>

          {/* ─────── RIGHT PANEL (5 COLUMNS) — DISPATCH INSPECTOR & THROTTLE ─────── */}
          <div className="lg:col-span-4 space-y-5">
            {/* Card 1: Staggered Delay & Rate Limit Throttle */}
            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs space-y-4">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-xs text-slate-800 uppercase tracking-wider">
                  Staggered Delivery Throttle
                </h3>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-600">Delay between 2 emails:</span>
                  <span className="font-bold font-mono text-emerald-700">{delaySeconds} seconds</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={1}
                  value={delaySeconds}
                  onChange={(e) => setDelaySeconds(Number(e.target.value))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400 mt-1">
                  <span>0s (Burst)</span>
                  <span>5s (Recommended)</span>
                  <span>60s (Slow)</span>
                </div>
              </div>

              {/* Visual timeline */}
              <div className="p-3 bg-slate-50 border border-slate-200/70 rounded-xl text-xs space-y-1.5">
                <p className="font-semibold text-slate-700 text-[11px]">
                  Redis Delay Calculation:
                </p>
                <div className="space-y-1 font-mono text-[10px] text-slate-500">
                  <div className="flex justify-between">
                    <span>Email #1:</span>
                    <span className="text-emerald-600 font-bold">Instant (0s offset)</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Email #2:</span>
                    <span>+{delaySeconds}s offset</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Email #3:</span>
                    <span>+{delaySeconds * 2}s offset</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Card 2: Timing Schedule */}
            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs space-y-4">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-500" />
                <h3 className="font-bold text-xs text-slate-800 uppercase tracking-wider">
                  Dispatch Schedule
                </h3>
              </div>

              {/* Mode switch */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setIsScheduled(false);
                    setScheduledDate(null);
                  }}
                  className={`py-2 rounded-lg transition cursor-pointer ${
                    !isScheduled
                      ? "bg-white text-slate-800 shadow-xs font-bold"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Send Now
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsScheduled(true);
                    if (!scheduledDate) setPresetTomorrow(9);
                  }}
                  className={`py-2 rounded-lg transition cursor-pointer ${
                    isScheduled
                      ? "bg-white text-slate-800 shadow-xs font-bold"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Send Later
                </button>
              </div>

              {isScheduled && (
                <div className="space-y-3 pt-2">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Pick Date & Time
                    </label>
                    <input
                      type="datetime-local"
                      value={toDateTimeLocalValue(scheduledDate)}
                      onChange={(e) =>
                        setScheduledDate(
                          e.target.value ? new Date(e.target.value).toISOString() : null
                        )
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  {/* Quick Presets */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setPresetTomorrow(9)}
                      className="p-2 bg-slate-50 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 rounded-xl text-[11px] font-semibold text-slate-700 transition cursor-pointer text-left"
                    >
                      Tomorrow, 9 AM
                    </button>
                    <button
                      type="button"
                      onClick={() => setPresetTomorrow(10)}
                      className="p-2 bg-slate-50 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 rounded-xl text-[11px] font-semibold text-slate-700 transition cursor-pointer text-left"
                    >
                      Tomorrow, 10 AM
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Card 3: Pre-Flight Safety Summary */}
            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-xs text-slate-800 uppercase tracking-wider">
                  Pre-Flight Audit
                </h3>
              </div>

              <div className="space-y-2 text-xs divide-y divide-slate-100">
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Total Recipients:</span>
                  <span className="font-bold text-slate-800 font-mono">{totalRecipientsCount}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Dispatch Duration:</span>
                  <span className="font-bold text-slate-800 font-mono">{durationText}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Hourly Rate Limit:</span>
                  <span className="font-bold text-slate-800 font-mono">
                    {selectedSender?.maxEmailsPerHour || 50}/hr
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Restart Idempotency:</span>
                  <span className="font-bold text-emerald-600 font-mono">Guaranteed</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLaunchCampaign}
                disabled={loading}
                className="w-full mt-3 py-3 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Zap className="w-4 h-4" />
                <span>
                  {loading
                    ? "Dispatching..."
                    : isScheduled
                    ? "Queue Scheduled Campaign"
                    : "Launch Staggered Dispatch Now"}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Unified Hub Modal for Senders & Settings */}
      <UnifiedHubModal
        isOpen={isHubOpen}
        onClose={() => setIsHubOpen(false)}
        initialTab="senders"
        senders={senders}
        onSendersUpdated={fetchSenders}
        slackConnected={false}
        slackConfig={null}
        onSlackUpdated={() => {}}
      />
    </div>
  );
}
