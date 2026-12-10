import { useEffect } from "react";
import { MoonIcon, SunIcon } from "./LabIcons";

function getSystemScheme(): "light" | "dark" {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function getStoredScheme(): "light" | "dark" | null {
  try {
    const val = localStorage.getItem("color-scheme");
    return val === "light" || val === "dark" ? val : null;
  } catch {
    return null;
  }
}

function applyMetaScheme(scheme: "light" | "dark" | null) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", scheme ?? "light dark");
  }
}

/**
 * Two-state theme toggle backed by <meta name="color-scheme"> and localStorage.
 * Reverts to system default (removes stored value) when toggling back to OS preference.
 */
export function ThemeToggle() {
  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === "color-scheme") {
        applyMetaScheme(getStoredScheme());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const handleToggle = () => {
    const system = getSystemScheme();
    const currentRendered = getStoredScheme() ?? system;
    const target = currentRendered === "dark" ? "light" : "dark";

    if (target === system) {
      try {
        localStorage.removeItem("color-scheme");
      } catch {
        /* ignore storage block */
      }
      applyMetaScheme(null);
    } else {
      try {
        localStorage.setItem("color-scheme", target);
      } catch {
        /* ignore storage block */
      }
      applyMetaScheme(target);
    }
  };

  return (
    <button type="button" className="btn btn-icon" onClick={handleToggle} title="切换浅色 / 深色主题">
      <span className="theme-toggle-icon-dark">
        <MoonIcon />
        <span className="sr-only">切换到深色主题</span>
      </span>
      <span className="theme-toggle-icon-light">
        <SunIcon />
        <span className="sr-only">切换到浅色主题</span>
      </span>
    </button>
  );
}
