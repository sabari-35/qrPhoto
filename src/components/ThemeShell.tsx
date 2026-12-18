"use client";

import React, { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { Moon, Sun } from "lucide-react";

interface ThemeShellProps {
  children: React.ReactNode;
  subtitle?: string;
  compactHeader?: boolean;
  rightSlot?: React.ReactNode;
}

const THEME_EVENT = "imagekit-theme-change";

function subscribeTheme(callback: () => void) {
  window.addEventListener(THEME_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(THEME_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function getThemeSnapshot(): "light" | "dark" {
  const saved = localStorage.getItem("imagekit_theme");
  return saved === "dark" ? "dark" : "light";
}

function getServerThemeSnapshot(): "light" | "dark" {
  return "light";
}

export function ThemeShell({
  children,
  subtitle = "SMART EVENT GALLERY & FACE QR",
  compactHeader = false,
  rightSlot,
}: ThemeShellProps) {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  function switchTheme(next: "light" | "dark") {
    localStorage.setItem("imagekit_theme", next);
    document.documentElement.setAttribute("data-theme", next);
    window.dispatchEvent(new Event(THEME_EVENT));
  }

  return (
    <div className="min-h-screen flex flex-col px-4 py-5 sm:px-6 lg:px-8">
      <header className="w-full max-w-6xl mx-auto flex items-center justify-between gap-3">
        {compactHeader ? (
          <Link href="/" className="flex items-center gap-3 group">
            <span
              className="font-brand-script text-3xl sm:text-4xl tracking-tight select-none transition-transform group-hover:scale-[1.02]"
              style={{ color: "var(--accent-orange)" }}
            >
              Imagekit
            </span>
            <span
              className="hidden sm:inline-block text-[10px] font-bold tracking-[0.2em] uppercase mt-1"
              style={{ color: "var(--neu-muted)" }}
            >
              {subtitle}
            </span>
          </Link>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-3">
          {rightSlot}
          <div
            className="neu-pill p-1 flex items-center gap-1"
            role="group"
            aria-label="Theme toggle"
          >
            <button
              type="button"
              onClick={() => switchTheme("light")}
              aria-label="Light mode"
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                theme === "light" ? "neu-tab-active" : ""
              }`}
              style={{
                color:
                  theme === "light"
                    ? "var(--accent-orange)"
                    : "var(--neu-muted)",
              }}
            >
              <Sun className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => switchTheme("dark")}
              aria-label="Dark mode"
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                theme === "dark" ? "neu-tab-active" : ""
              }`}
              style={{
                color:
                  theme === "dark"
                    ? "var(--accent-orange)"
                    : "var(--neu-muted)",
              }}
            >
              <Moon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {!compactHeader && (
        <div className="text-center mt-4 mb-7 select-none">
          <Link href="/" className="inline-block">
            <h1
              className="font-brand-script text-5xl sm:text-6xl leading-none drop-shadow-sm"
              style={{ color: "var(--accent-orange)" }}
            >
              Imagekit
            </h1>
          </Link>
          <p
            className="mt-3 text-[11px] sm:text-xs font-bold tracking-[0.22em] uppercase"
            style={{ color: "var(--neu-muted)" }}
          >
            {subtitle}
          </p>
        </div>
      )}

      <main className="flex-1 w-full max-w-6xl mx-auto flex flex-col">
        {children}
      </main>
    </div>
  );
}
