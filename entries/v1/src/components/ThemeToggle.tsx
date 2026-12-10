import { MoonStars, SunHorizon } from "@phosphor-icons/react";
import { useEffect } from "react";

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
        /* ignore */
      }
      applyMetaScheme(null);
    } else {
      try {
        localStorage.setItem("color-scheme", target);
      } catch {
        /* ignore */
      }
      applyMetaScheme(target);
    }
  };

  return (
    <button
      type="button"
      className="btn btn-ghost btn-icon"
      onClick={handleToggle}
      title="切换浅色 / 深色主题"
    >
      <span className="theme-icon-dark">
        <MoonStars size={18} weight="duotone" />
        <span className="sr-only">切换到深色主题</span>
      </span>
      <span className="theme-icon-light">
        <SunHorizon size={18} weight="duotone" />
        <span className="sr-only">切换到浅色主题</span>
      </span>
    </button>
  );
}
