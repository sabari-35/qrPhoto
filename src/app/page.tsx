"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Camera,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  QrCode,
  ShieldCheck,
  Sparkles,
  Ticket,
} from "lucide-react";
import { ThemeShell } from "@/components/ThemeShell";
import {
  createBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

type PortalTab = "photographer" | "guest";
type GuestSubMode = "event" | "pass";

export default function HomePage() {
  const router = useRouter();
  const supabaseReady = isSupabaseConfigured();

  const [activeTab, setActiveTab] = useState<PortalTab>("guest");
  const [guestMode, setGuestMode] = useState<GuestSubMode>("event");

  // Guest Event Access state
  const [eventCode, setEventCode] = useState("");
  const [eventPin, setEventPin] = useState("");
  const [passCode, setPassCode] = useState("");
  const [showPin, setShowPin] = useState(false);

  // Photographer Auth state
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [studioName, setStudioName] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  function extractSlug(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return "";
    try {
      if (trimmed.startsWith("http")) {
        const url = new URL(trimmed);
        const parts = url.pathname.split("/").filter(Boolean);
        const eIdx = parts.indexOf("e");
        if (eIdx >= 0 && parts[eIdx + 1]) return parts[eIdx + 1];
        return parts[parts.length - 1] || "";
      }
    } catch {
      // Fallback to raw slug
    }
    return trimmed.replace(/^\/+/, "").replace(/^e\//, "");
  }

  function handleGuestSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (guestMode === "pass") {
      const code = passCode.trim().toUpperCase();
      if (!code) {
        setError("Please enter your Personal Pass Code (e.g. PASS-8F3K9A).");
        return;
      }
      router.push(`/pass/${encodeURIComponent(code)}`);
      return;
    }

    const slug = extractSlug(eventCode);
    if (!slug) {
      setError("Please enter an Event Code or paste your Event QR link.");
      return;
    }
    const qs = eventPin.trim()
      ? `?pin=${encodeURIComponent(eventPin.trim())}`
      : "";
    router.push(`/e/${encodeURIComponent(slug)}${qs}`);
  }

  async function handlePhotographerSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!supabaseReady) {
      router.push("/admin");
      return;
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      router.push("/admin");
      return;
    }

    if (!email.trim() || !password) {
      setError("Enter your studio email and password.");
      return;
    }

    setLoading(true);
    try {
      if (authMode === "signup") {
        const { error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { studio_name: studioName.trim() || "Imagekit Studio" },
          },
        });
        if (signUpErr) throw signUpErr;
        setInfo(
          "Account created! Check your inbox if email confirmation is enabled, or sign in now."
        );
        setAuthMode("signin");
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
        router.push("/admin");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <ThemeShell subtitle="SMART EVENT GALLERY & FACE QR">
      <div className="w-full max-w-[460px] mx-auto my-auto pb-8">
        <div className="neu-card p-6 sm:p-8">
          {/* Segmented Portal Switcher matching reference UI */}
          <div className="neu-track p-1.5 grid grid-cols-2 gap-1.5 mb-7">
            <button
              type="button"
              onClick={() => {
                setActiveTab("photographer");
                setError(null);
                setInfo(null);
              }}
              className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                activeTab === "photographer" ? "neu-tab-active" : ""
              }`}
              style={{
                color:
                  activeTab === "photographer"
                    ? "var(--accent-orange)"
                    : "var(--neu-muted)",
              }}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Photographer</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("guest");
                setError(null);
                setInfo(null);
              }}
              className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                activeTab === "guest" ? "neu-tab-active" : ""
              }`}
              style={{
                color:
                  activeTab === "guest"
                    ? "var(--accent-orange)"
                    : "var(--neu-muted)",
              }}
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span>Guest Access</span>
            </button>
          </div>

          {activeTab === "guest" ? (
            <form onSubmit={handleGuestSubmit} className="space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-xl font-extrabold tracking-tight">
                    Guest Photo Access
                  </h2>
                  <p
                    className="text-xs mt-1"
                    style={{ color: "var(--neu-muted)" }}
                  >
                    Scan your face to unlock only the photos you appear in
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setGuestMode(guestMode === "event" ? "pass" : "event")
                  }
                  className="neu-pill px-3 py-1.5 text-[11px] font-bold shrink-0 flex items-center gap-1.5"
                  style={{ color: "var(--accent-orange)" }}
                >
                  <Ticket className="w-3.5 h-3.5" />
                  {guestMode === "event" ? "Have a Pass?" : "Event Code"}
                </button>
              </div>

              {guestMode === "event" ? (
                <>
                  <div>
                    <label
                      htmlFor="event-code"
                      className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-2"
                      style={{ color: "var(--neu-muted)" }}
                    >
                      EVENT CODE
                    </label>
                    <div className="relative">
                      <Camera
                        className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                        style={{ color: "var(--neu-muted)" }}
                      />
                      <input
                        id="event-code"
                        type="text"
                        value={eventCode}
                        onChange={(e) => setEventCode(e.target.value)}
                        placeholder="e.g. arjun-meera-2026"
                        className="neu-input w-full pl-10 pr-4 py-3 text-sm font-medium"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="event-pin"
                      className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-2"
                      style={{ color: "var(--neu-muted)" }}
                    >
                      PASSCODE{" "}
                      <span className="opacity-70 font-normal">
                        (IF PROTECTED)
                      </span>
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                        style={{ color: "var(--neu-muted)" }}
                      />
                      <input
                        id="event-pin"
                        type={showPin ? "text" : "password"}
                        value={eventPin}
                        onChange={(e) => setEventPin(e.target.value)}
                        placeholder="••••••"
                        className="neu-input w-full pl-10 pr-11 py-3 text-sm font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1"
                        style={{ color: "var(--neu-muted)" }}
                        aria-label={showPin ? "Hide passcode" : "Show passcode"}
                      >
                        {showPin ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <label
                    htmlFor="pass-code"
                    className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-2"
                    style={{ color: "var(--neu-muted)" }}
                  >
                    PERSONAL PASS CODE
                  </label>
                  <div className="relative">
                    <KeyRound
                      className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                      style={{ color: "var(--neu-muted)" }}
                    />
                    <input
                      id="pass-code"
                      type="text"
                      value={passCode}
                      onChange={(e) => setPassCode(e.target.value)}
                      placeholder="PASS-8F3K9A"
                      className="neu-input w-full pl-10 pr-4 py-3 text-sm font-semibold uppercase tracking-wider"
                    />
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-red-500/10 text-red-600 dark:text-red-400">
                  {error}
                </div>
              )}

              <button
                type="submit"
                className="neu-btn-primary w-full py-3.5 px-5 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {guestMode === "event"
                    ? "Enter Face Scan Gallery"
                    : "Open My Private Pass"}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div
                className="pt-2 flex items-center justify-between text-[11px]"
                style={{ color: "var(--neu-muted)" }}
              >
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                  Unmatched photos stay 100% hidden
                </span>
                <button
                  type="button"
                  onClick={() => router.push("/admin")}
                  className="font-bold hover:underline cursor-pointer"
                  style={{ color: "var(--accent-orange)" }}
                >
                  Open Studio →
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handlePhotographerSubmit} className="space-y-5">
              <div>
                <h2 className="text-xl font-extrabold tracking-tight">
                  {supabaseReady
                    ? authMode === "signin"
                      ? "Studio Admin Access"
                      : "Create Studio Account"
                    : "Local Studio Sandbox"}
                </h2>
                <p
                  className="text-xs mt-1"
                  style={{ color: "var(--neu-muted)" }}
                >
                  {supabaseReady
                    ? "Manage events, generate QR posters & index faces"
                    : "Supabase keys not set yet — test full AI face matching locally"}
                </p>
              </div>

              {supabaseReady ? (
                <>
                  {authMode === "signup" && (
                    <div>
                      <label
                        htmlFor="studio-name"
                        className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-2"
                        style={{ color: "var(--neu-muted)" }}
                      >
                        STUDIO NAME
                      </label>
                      <div className="relative">
                        <Camera
                          className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                          style={{ color: "var(--neu-muted)" }}
                        />
                        <input
                          id="studio-name"
                          type="text"
                          value={studioName}
                          onChange={(e) => setStudioName(e.target.value)}
                          placeholder="Imagekit Photography"
                          className="neu-input w-full pl-10 pr-4 py-3 text-sm font-medium"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="admin-email"
                      className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-2"
                      style={{ color: "var(--neu-muted)" }}
                    >
                      STUDIO EMAIL
                    </label>
                    <div className="relative">
                      <Mail
                        className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                        style={{ color: "var(--neu-muted)" }}
                      />
                      <input
                        id="admin-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="studio@imagekit.app"
                        className="neu-input w-full pl-10 pr-4 py-3 text-sm font-medium"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-password"
                      className="block text-[11px] font-bold uppercase tracking-[0.12em] mb-2"
                      style={{ color: "var(--neu-muted)" }}
                    >
                      PASSWORD
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                        style={{ color: "var(--neu-muted)" }}
                      />
                      <input
                        id="admin-password"
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••"
                        className="neu-input w-full pl-10 pr-11 py-3 text-sm font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1"
                        style={{ color: "var(--neu-muted)" }}
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="neu-track p-4 text-xs leading-relaxed space-y-1.5">
                  <p className="font-bold text-orange-500">
                    Instant Local AI Mode Ready
                  </p>
                  <p style={{ color: "var(--neu-muted)" }}>
                    Create events, generate printable QR codes, upload photos
                    with in-browser AI face detection, and test guest selfie
                    matching right away. Add <code>.env.local</code> anytime to
                    sync to Supabase Cloud.
                  </p>
                </div>
              )}

              {error && (
                <div className="rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-red-500/10 text-red-600 dark:text-red-400">
                  {error}
                </div>
              )}
              {info && (
                <div className="rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  {info}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="neu-btn-primary w-full py-3.5 px-5 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {loading
                    ? "Signing in..."
                    : supabaseReady
                    ? authMode === "signin"
                      ? "Sign In to Studio"
                      : "Create Studio Account"
                    : "Launch Studio Dashboard"}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {supabaseReady && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setAuthMode(authMode === "signin" ? "signup" : "signin")
                    }
                    className="text-xs font-bold hover:underline cursor-pointer"
                    style={{ color: "var(--accent-orange)" }}
                  >
                    {authMode === "signin"
                      ? "New photographer? Create a free studio account"
                      : "Already registered? Sign in instead"}
                  </button>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Bottom feature pills */}
        <div
          className="mt-6 flex flex-wrap items-center justify-center gap-2.5 text-[11px] font-semibold"
          style={{ color: "var(--neu-muted)" }}
        >
          <span className="neu-pill px-3 py-1.5">100% Free Vercel + Supabase</span>
          <span className="neu-pill px-3 py-1.5">On-Device Face AI</span>
          <span className="neu-pill px-3 py-1.5">Zero-Leakage QR Privacy</span>
        </div>
      </div>
    </ThemeShell>
  );
}
