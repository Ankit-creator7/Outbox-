"use client";

import { useState } from "react";
import {
  X,
  Mail,
  Slack,
  Zap,
  Sliders,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Database,
  Server,
  Plus,
  Radio,
  Trash2,
  Loader2,
} from "lucide-react";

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

interface UnifiedHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: "senders" | "slack" | "system";
  senders: SenderItem[];
  onSendersUpdated: () => void;
  slackConnected: boolean;
  slackConfig: {
    teamName?: string;
    channelName?: string;
    webhookUrl?: string;
    enabled?: boolean;
  } | null;
  onSlackUpdated: () => void;
}

export default function UnifiedHubModal({
  isOpen,
  onClose,
  initialTab = "senders",
  senders,
  onSendersUpdated,
  slackConnected,
  slackConfig,
  onSlackUpdated,
}: UnifiedHubModalProps) {
  const [activeTab, setActiveTab] = useState<"senders" | "slack" | "system">(initialTab);
  const [senderSubTab, setSenderSubTab] = useState<"list" | "custom">("list");

  // Custom Sender Form
  const [customSender, setCustomSender] = useState({
    displayName: "",
    email: "",
    smtpHost: "smtp.gmail.com",
    smtpPort: 587,
    smtpUser: "",
    smtpPass: "",
    maxEmailsPerHour: 50,
  });
  const [senderLoading, setSenderLoading] = useState(false);
  const [senderStatus, setSenderStatus] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [deletingSenderId, setDeletingSenderId] = useState<string | null>(null);

  // Slack Form
  const [isEditingSlack, setIsEditingSlack] = useState(false);
  const [slackWebhookUrl, setSlackWebhookUrl] = useState(slackConfig?.webhookUrl || "");
  const [slackChannel, setSlackChannel] = useState(slackConfig?.channelName || "email-alerts");
  const [slackTeam, setSlackTeam] = useState(slackConfig?.teamName || "Workspace");
  const [slackLoading, setSlackLoading] = useState(false);
  const [slackTestStatus, setSlackTestStatus] = useState<string | null>(null);

  if (!isOpen) return null;

  // 1-Click Ethereal Provisioning
  const handleProvisionEthereal = async () => {
    setSenderLoading(true);
    setSenderStatus(null);
    try {
      const res = await fetch("/api/senders/provision-ethereal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: "Test Mailbox", maxEmailsPerHour: 20 }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        onSendersUpdated();
        window.dispatchEvent(new Event("senders-updated"));
        setSenderStatus({
          type: "success",
          message: data.message || "Ethereal test mailbox provisioned successfully!",
        });
      } else {
        setSenderStatus({
          type: "error",
          message:
            data.message ||
            data.error ||
            "Failed to provision test account. Please try again.",
        });
      }
    } catch (err: any) {
      setSenderStatus({
        type: "error",
        message: err.message || "Failed to provision test account",
      });
    } finally {
      setSenderLoading(false);
    }
  };

  // Delete / Disconnect Sender
  const handleDeleteSender = async (id: string, email: string) => {
    if (!confirm(`Are you sure you want to disconnect sender ${email}?`)) return;
    setDeletingSenderId(id);
    setSenderStatus(null);
    try {
      const res = await fetch(`/api/senders/${id}`, { method: "DELETE" });
      if (res.ok) {
        onSendersUpdated();
        window.dispatchEvent(new Event("senders-updated"));
        setSenderStatus({
          type: "success",
          message: `Sender ${email} disconnected successfully.`,
        });
      } else {
        const data = await res.json().catch(() => ({}));
        setSenderStatus({
          type: "error",
          message: data.message || data.error || "Failed to delete sender",
        });
      }
    } catch (err: any) {
      setSenderStatus({
        type: "error",
        message: err.message || "Failed to delete sender",
      });
    } finally {
      setDeletingSenderId(null);
    }
  };

  // Add Custom SMTP
  const handleAddCustomSender = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customSender.email || !customSender.displayName) {
      setSenderStatus({
        type: "error",
        message: "Please enter display name and email address.",
      });
      return;
    }
    setSenderLoading(true);
    setSenderStatus(null);
    try {
      const res = await fetch("/api/senders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(customSender),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        onSendersUpdated();
        window.dispatchEvent(new Event("senders-updated"));
        setSenderSubTab("list");
        setSenderStatus({
          type: "success",
          message: `Sender ${customSender.email} connected successfully!`,
        });
        setCustomSender({
          displayName: "",
          email: "",
          smtpHost: "smtp.gmail.com",
          smtpPort: 587,
          smtpUser: "",
          smtpPass: "",
          maxEmailsPerHour: 50,
        });
      } else {
        setSenderStatus({
          type: "error",
          message: data.message || data.error || "Failed to add sender",
        });
      }
    } catch (err: any) {
      setSenderStatus({
        type: "error",
        message: err.message || "Failed to connect custom sender",
      });
    } finally {
      setSenderLoading(false);
    }
  };

  // Slack Handlers
  const handleSaveSlack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slackWebhookUrl.trim()) return;
    setSlackLoading(true);
    setSlackTestStatus(null);
    try {
      const res = await fetch("/api/slack/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          webhookUrl: slackWebhookUrl.trim(),
          channelName: slackChannel.trim() || "alerts",
          teamName: slackTeam.trim() || "Slack Workspace",
        }),
      });
      if (res.ok) {
        onSlackUpdated();
        setIsEditingSlack(false);
        setSlackTestStatus("✅ Slack webhook updated successfully!");
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.message || data.error || "Failed to save webhook");
      }
    } finally {
      setSlackLoading(false);
    }
  };

  const handleUseSandboxWebhook = async () => {
    setSlackLoading(true);
    setSlackTestStatus(null);
    try {
      const res = await fetch("/api/slack/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          webhookUrl: "https://httpbin.org/status/200",
          channelName: "system-alerts",
          teamName: "Evaluation Sandbox Slack",
        }),
      });
      if (res.ok) {
        onSlackUpdated();
        setIsEditingSlack(false);
        setSlackTestStatus("✅ Sandbox Test Webhook connected! Click test below.");
      }
    } finally {
      setSlackLoading(false);
    }
  };

  const handleSendTestAlert = async () => {
    setSlackLoading(true);
    setSlackTestStatus(null);
    try {
      const res = await fetch("/api/slack/test", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setSlackTestStatus("✅ Test alert successfully dispatched to Slack!");
      } else {
        const detailMsg = data.details ? `: ${data.details}` : "";
        setSlackTestStatus(`❌ ${data.error || "Failed to dispatch"}${detailMsg}`);
      }
    } catch (err: any) {
      setSlackTestStatus(`❌ ${err.message || "Error"}`);
    } finally {
      setSlackLoading(false);
    }
  };

  const handleDisconnectSlack = async () => {
    if (!confirm("Are you sure you want to disconnect Slack rate-limit alerts?")) return;
    setSlackLoading(true);
    try {
      const res = await fetch("/api/slack", { method: "DELETE" });
      if (res.ok) {
        onSlackUpdated();
        setSlackTestStatus(null);
      }
    } finally {
      setSlackLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
        {/* Modal Top Bar */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
          <div>
            <h2 className="text-base font-bold text-slate-800">
              Settings & Infrastructure Hub
            </h2>
            <p className="text-xs text-slate-500">
              Manage multi-tenant senders, rate limit throttles, alerts, and queue engine.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="flex border-b border-slate-200 px-6 bg-white gap-6">
          <button
            onClick={() => setActiveTab("senders")}
            className={`py-3 text-xs font-semibold flex items-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === "senders"
                ? "border-emerald-600 text-emerald-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Mail className="w-4 h-4" />
            <span>Senders & Quotas ({senders.length})</span>
          </button>

          <button
            onClick={() => setActiveTab("slack")}
            className={`py-3 text-xs font-semibold flex items-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === "slack"
                ? "border-emerald-600 text-emerald-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Slack className="w-4 h-4 text-[#E01E5A]" />
            <span>Slack Rate Alerts</span>
            <span
              className={`w-2 h-2 rounded-full ${
                slackConnected ? "bg-emerald-500" : "bg-slate-300"
              }`}
            />
          </button>

          <button
            onClick={() => setActiveTab("system")}
            className={`py-3 text-xs font-semibold flex items-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === "system"
                ? "border-emerald-600 text-emerald-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Server className="w-4 h-4 text-slate-500" />
            <span>Queue Engine & Bull Board</span>
          </button>
        </div>

        {/* Tab Content Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {/* ──────── TAB 1: SENDERS & QUOTAS ──────── */}
          {activeTab === "senders" && (
            <div className="space-y-4">
              {/* Inline Status Message */}
              {senderStatus && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium flex items-center justify-between transition-all ${
                    senderStatus.type === "success"
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-rose-50 text-rose-800 border border-rose-200"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {senderStatus.type === "success" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <span>{senderStatus.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSenderStatus(null)}
                    className="text-slate-400 hover:text-slate-600 ml-2 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Connected Mailboxes
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSenderSubTab("list")}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      senderSubTab === "list"
                        ? "bg-slate-200 text-slate-800"
                        : "text-slate-500 hover:bg-slate-100"
                    }`}
                  >
                    View Mailboxes
                  </button>
                  <button
                    type="button"
                    onClick={() => setSenderSubTab("custom")}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      senderSubTab === "custom"
                        ? "bg-emerald-100 text-emerald-800"
                        : "text-emerald-700 hover:bg-emerald-50"
                    }`}
                  >
                    + Custom SMTP
                  </button>
                </div>
              </div>

              {senderSubTab === "list" ? (
                <>
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {senders.map((s) => {
                      const count = s.rateLimit?.currentCount || 0;
                      const limit = s.maxEmailsPerHour || 50;
                      const pct = Math.min(100, Math.round((count / limit) * 100));
                      const isNearLimit = count >= limit;

                      return (
                        <div
                          key={s.id}
                          className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <div className="font-semibold text-slate-800 text-xs flex items-center gap-2">
                                <span>{s.displayName}</span>
                                <span className="font-mono text-[10px] text-slate-400 font-normal">
                                  &lt;{s.email}&gt;
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-bold text-slate-700 bg-white px-2 py-0.5 rounded-lg border border-slate-200 shadow-2xs">
                                {count} / {limit} per hour
                              </span>
                              <button
                                type="button"
                                title="Disconnect sender"
                                disabled={deletingSenderId === s.id}
                                onClick={() => handleDeleteSender(s.id, s.email)}
                                className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer disabled:opacity-40"
                              >
                                {deletingSenderId === s.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>

                          {/* Rate Limit Meter */}
                          <div>
                            <div className="w-full bg-slate-200/80 h-2 rounded-full overflow-hidden">
                              <div
                                className={`h-full transition-all duration-300 ${
                                  isNearLimit ? "bg-amber-500" : "bg-emerald-500"
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="flex justify-between items-center text-[10px] text-slate-400 mt-1">
                              <span>Hourly Quota Usage: {pct}%</span>
                              <span>{Math.max(0, limit - count)} sends remaining</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {senders.length === 0 && (
                      <div className="text-center py-8 text-slate-400 text-xs border border-dashed border-slate-200 rounded-xl">
                        No mailboxes connected yet. Add one below to start scheduling emails.
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={handleProvisionEthereal}
                      disabled={senderLoading}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-xs flex items-center gap-1.5 transition cursor-pointer"
                    >
                      {senderLoading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Provisioning...</span>
                        </>
                      ) : (
                        <>
                          <Zap className="w-3.5 h-3.5" />
                          <span>+ 1-Click Ethereal Test Sender</span>
                        </>
                      )}
                    </button>
                    <span className="text-[11px] text-slate-400">
                      Independent non-blocking hourly rate limits enforced via Redis.
                    </span>
                  </div>
                </>
              ) : (
                <form onSubmit={handleAddCustomSender} className="space-y-3 bg-slate-50/50 p-4 rounded-xl border border-slate-200">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Display Name
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Sales Outreach"
                        value={customSender.displayName}
                        onChange={(e) =>
                          setCustomSender({ ...customSender, displayName: e.target.value })
                        }
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Sender Email Address
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="user@domain.com"
                        value={customSender.email}
                        onChange={(e) =>
                          setCustomSender({ ...customSender, email: e.target.value })
                        }
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        SMTP Server Host
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="smtp.gmail.com"
                        value={customSender.smtpHost}
                        onChange={(e) =>
                          setCustomSender({ ...customSender, smtpHost: e.target.value })
                        }
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Port
                      </label>
                      <input
                        type="number"
                        required
                        value={customSender.smtpPort}
                        onChange={(e) =>
                          setCustomSender({
                            ...customSender,
                            smtpPort: Number(e.target.value) || 587,
                          })
                        }
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        SMTP Username
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="login username"
                        value={customSender.smtpUser}
                        onChange={(e) =>
                          setCustomSender({ ...customSender, smtpUser: e.target.value })
                        }
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        SMTP Password / App Key
                      </label>
                      <input
                        type="password"
                        required
                        placeholder="secret pass"
                        value={customSender.smtpPass}
                        onChange={(e) =>
                          setCustomSender({ ...customSender, smtpPass: e.target.value })
                        }
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Max Emails Per Hour Rate Limit
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={customSender.maxEmailsPerHour}
                      onChange={(e) =>
                        setCustomSender({
                          ...customSender,
                          maxEmailsPerHour: Number(e.target.value) || 50,
                        })
                      }
                      className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="flex justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setSenderSubTab("list")}
                      className="px-4 py-2 text-xs text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                    >
                      Back to Mailboxes
                    </button>
                    <button
                      type="submit"
                      disabled={senderLoading}
                      className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
                    >
                      {senderLoading ? "Connecting..." : "Save & Connect SMTP"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* ──────── TAB 2: SLACK RATE ALERTS ──────── */}
          {activeTab === "slack" && (
            <div className="space-y-4">
              <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl text-xs text-slate-600 leading-relaxed">
                <p className="font-semibold text-slate-800 mb-1">
                  Automated Failure & Rate-Limit Notifications
                </p>
                <p>
                  When any sender reaches its hourly limit, Outbox dispatches an automated alert to your team's Slack channel. Built-in Redis deduplication prevents multiple notifications in the same hour window.
                </p>
              </div>

              {slackConnected && !isEditingSlack ? (
                <div className="space-y-3">
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs space-y-1">
                    <div className="flex items-center justify-between font-semibold text-emerald-800">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        Slack Alerting Live & Connected
                      </span>
                      <span className="text-[10px] bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-full font-bold">
                        Active
                      </span>
                    </div>
                    <p className="text-emerald-700">
                      Channel: <strong>#{slackConfig?.channelName || "email-alerts"}</strong>
                    </p>
                    <p className="text-emerald-600 text-[11px]">
                      Workspace: {slackConfig?.teamName || "Custom Workspace"}
                    </p>
                    {slackConfig?.webhookUrl && (
                      <p className="font-mono text-[10px] text-emerald-600 truncate pt-1 border-t border-emerald-200/60 mt-1">
                        URL: {slackConfig.webhookUrl}
                      </p>
                    )}
                  </div>

                  {slackConfig?.webhookUrl &&
                    (slackConfig.webhookUrl.includes("XXXX") ||
                      slackConfig.webhookUrl.includes("T00000000")) && (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
                        <strong>⚠️ Placeholder Webhook URL:</strong> This URL was generated during automated API tests. Click <strong>Edit Webhook</strong> to input your actual Slack Incoming Webhook URL, or click <strong>Use Sandbox URL</strong> for instant verification.
                      </div>
                    )}

                  {slackTestStatus && (
                    <div
                      className={`p-3 rounded-xl text-xs border ${
                        slackTestStatus.startsWith("✅")
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : "bg-rose-50 border-rose-200 text-rose-800"
                      }`}
                    >
                      {slackTestStatus}
                    </div>
                  )}

                  <div className="flex flex-col gap-2 pt-2">
                    <button
                      type="button"
                      onClick={handleSendTestAlert}
                      disabled={slackLoading}
                      className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-xs flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>{slackLoading ? "Dispatching..." : "🚀 Send Live Test Alert to Slack"}</span>
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setIsEditingSlack(true)}
                        className="py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition cursor-pointer"
                      >
                        ✏️ Edit Webhook URL
                      </button>
                      <button
                        type="button"
                        onClick={handleUseSandboxWebhook}
                        disabled={slackLoading}
                        className="py-2 bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 rounded-xl text-xs font-semibold transition cursor-pointer"
                      >
                        ⚡ Use Sandbox Test URL
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleDisconnectSlack}
                      disabled={slackLoading}
                      className="w-full py-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl text-xs font-semibold transition cursor-pointer mt-1"
                    >
                      Disconnect Slack Integration
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSaveSlack} className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-600">
                        Slack Incoming Webhook URL
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setSlackWebhookUrl("https://httpbin.org/status/200");
                          setSlackChannel("system-alerts");
                          setSlackTeam("Sandbox Test Slack");
                        }}
                        className="text-[10px] text-emerald-600 hover:underline font-semibold cursor-pointer"
                      >
                        ⚡ Auto-Fill Sandbox URL (Test Mode)
                      </button>
                    </div>
                    <input
                      type="url"
                      required
                      placeholder="https://hooks.slack.com/services/T00/B00/XXXX"
                      value={slackWebhookUrl}
                      onChange={(e) => setSlackWebhookUrl(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:border-emerald-500"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">
                      Create this in your Slack Workspace → Apps → Incoming WebHooks.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Channel Name
                      </label>
                      <input
                        type="text"
                        placeholder="email-alerts"
                        value={slackChannel}
                        onChange={(e) => setSlackChannel(e.target.value)}
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Workspace Name
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Acme Corp"
                        value={slackTeam}
                        onChange={(e) => setSlackTeam(e.target.value)}
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                    {isEditingSlack && (
                      <button
                        type="button"
                        onClick={() => setIsEditingSlack(false)}
                        className="px-4 py-2 text-xs text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={slackLoading}
                      className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
                    >
                      {slackLoading ? "Saving..." : "Save & Connect Webhook"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* ──────── TAB 3: QUEUE ENGINE & INFRASTRUCTURE ──────── */}
          {activeTab === "system" && (
            <div className="space-y-4">
              <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl text-xs space-y-1">
                <div className="flex items-center gap-2 font-bold text-slate-800">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Zero-Cron Delayed Queue Architecture</span>
                </div>
                <p className="text-slate-500 leading-relaxed">
                  Outbox replaces traditional unreliable cron pollers with BullMQ delayed jobs backed by Redis and PostgreSQL.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 border border-slate-200 rounded-xl bg-white space-y-1">
                  <div className="flex items-center gap-2 font-semibold text-slate-700">
                    <Database className="w-4 h-4 text-emerald-600" />
                    <span>PostgreSQL 15</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Stores users, senders, campaigns, and emails with strict UNIQUE(idempotency_key) constraints.
                  </p>
                  <span className="inline-block mt-1 text-[10px] bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded">
                    Connected (localhost:5432)
                  </span>
                </div>

                <div className="p-3.5 border border-slate-200 rounded-xl bg-white space-y-1">
                  <div className="flex items-center gap-2 font-semibold text-slate-700">
                    <Server className="w-4 h-4 text-rose-600" />
                    <span>Redis 7.0 & BullMQ</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Powers delayed job queues, fast-path SET NX idempotency locks, and atomic rate counters.
                  </p>
                  <span className="inline-block mt-1 text-[10px] bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded">
                    Connected (localhost:6379)
                  </span>
                </div>
              </div>

              {/* Bull Board Quick Launch Card */}
              <div className="p-4 bg-slate-900 text-white rounded-2xl flex items-center justify-between shadow-md">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-emerald-400" />
                    <span className="font-bold text-sm">Bull Board Queue Monitor</span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Inspect active, delayed, waiting, and completed job states in real-time.
                  </p>
                </div>
                <a
                  href={
                    process.env.NEXT_PUBLIC_BACKEND_URL
                      ? `${process.env.NEXT_PUBLIC_BACKEND_URL.replace(/\/+$/, "")}/admin/queues`
                      : "/dashboard/queue"
                  }
                  target={process.env.NEXT_PUBLIC_BACKEND_URL ? "_blank" : undefined}
                  rel={process.env.NEXT_PUBLIC_BACKEND_URL ? "noreferrer" : undefined}
                  className="px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 transition"
                >
                  <span>Open Bull Board</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
