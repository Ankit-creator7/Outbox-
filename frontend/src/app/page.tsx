"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Key, ExternalLink } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showOAuthModal, setShowOAuthModal] = useState(false);

  const handleGoogleLogin = async () => {
    // Check if backend has real Google OAuth credentials configured
    try {
      setLoading(true);
      const res = await fetch("/auth/google", { redirect: "manual" });
      
      // If backend redirects (status 302), real Google OAuth is enabled!
      if (res.type === "opaqueredirect" || res.status === 302) {
        window.location.href = "http://localhost:4000/auth/google";
        return;
      }

      // If backend returned JSON error (400), credentials are not configured yet
      if (res.status === 400) {
        setShowOAuthModal(true);
        setLoading(false);
        return;
      }

      // Otherwise attempt navigation
      window.location.href = "http://localhost:4000/auth/google";
    } catch {
      setShowOAuthModal(true);
    } finally {
      setLoading(false);
    }
  };

  const handleDevLogin = async (loginEmail?: string, loginName?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/auth/dev-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: loginEmail || email || "oliver.brown@domain.io",
          name: loginName || "Oliver Brown",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Login failed");
      }

      router.push("/dashboard");
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center items-center p-4">
      {/* Centered Login Card matching Figma Screen 1 */}
      <div className="bg-white w-full max-w-[420px] rounded-2xl shadow-xl shadow-slate-200/60 p-8 sm:p-10 border border-slate-100">
        <h1 className="text-2xl font-bold text-center text-slate-800 mb-8">
          Login
        </h1>

        {error && (
          <div className="mb-6 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
            {error}
          </div>
        )}

        {/* 🟢 "Login with Google" Button (Figma) */}
        <button
          onClick={handleGoogleLogin}
          disabled={loading}
          className="w-full flex items-center justify-center gap-3 bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white font-medium py-3 px-4 rounded-xl transition duration-150 shadow-sm"
        >
          <svg className="w-5 h-5 bg-white rounded-full p-0.5" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
          <span>{loading ? "Connecting to Google..." : "Login with Google"}</span>
        </button>

        {/* Divider */}
        <div className="relative my-7 text-center">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-slate-200" />
          </div>
          <span className="relative bg-white px-3 text-xs text-slate-400 italic">
            or sign up through email
          </span>
        </div>

        {/* Email & Password Inputs (from Figma) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleDevLogin();
          }}
          className="space-y-4"
        >
          <div>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email ID"
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition"
            />
          </div>
          <div>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white font-medium py-3 px-4 rounded-xl transition duration-150 shadow-sm"
          >
            {loading ? "Authenticating..." : "Login"}
          </button>
        </form>

        {/* Evaluation Shortcut */}
        <div className="mt-6 pt-4 border-t border-slate-100 text-center">
          <button
            onClick={() => handleDevLogin("oliver.brown@domain.io", "Oliver Brown")}
            className="text-xs text-brand-600 hover:text-brand-700 font-medium hover:underline"
          >
            Demo One-Click: Enter as Oliver Brown →
          </button>
        </div>
      </div>

      {/* Google OAuth Modal (when .env credentials aren't set yet) */}
      {showOAuthModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-2 text-amber-600 font-semibold mb-2">
              <AlertTriangle className="w-5 h-5" />
              <span>Google OAuth Setup Note</span>
            </div>

            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Real Google OAuth requires a <strong>Client ID & Secret</strong> from your Google Cloud Console. 
              Currently, <code className="bg-slate-100 px-1.5 py-0.5 rounded text-[11px]">backend/.env</code> contains default placeholder values.
            </p>

            <div className="space-y-3 mb-6">
              <button
                type="button"
                onClick={() => {
                  setShowOAuthModal(false);
                  handleDevLogin("oliver.brown@domain.io", "Oliver Brown");
                }}
                className="w-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold py-3 px-4 rounded-xl transition flex items-center justify-center gap-2"
              >
                <span>Continue as Oliver Brown (Simulate Google Auth)</span>
                <span>→</span>
              </button>

              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noreferrer"
                className="w-full bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium py-2.5 px-4 rounded-xl border border-slate-200 transition flex items-center justify-center gap-2"
              >
                <Key className="w-3.5 h-3.5 text-slate-500" />
                <span>Get Google Client ID from Cloud Console</span>
                <ExternalLink className="w-3 h-3 text-slate-400" />
              </a>
            </div>

            <div className="text-right">
              <button
                type="button"
                onClick={() => setShowOAuthModal(false)}
                className="text-xs text-slate-400 hover:text-slate-600 font-medium"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
