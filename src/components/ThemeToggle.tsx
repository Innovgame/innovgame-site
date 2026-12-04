import { Moon, Sun } from "lucide-react";
import { useState } from "react";

const themeColors = { light: "#E6E9EE", dark: "#0B0C0E" };

export function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    document.documentElement.dataset.theme === "light" ? "light" : "dark",
  );

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;
    root.dataset.theme = nextTheme;
    root.style.colorScheme = nextTheme;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = themeColors[nextTheme];
    try {
      localStorage.setItem("theme", nextTheme);
    } catch {
      // Restricted storage still permits switching the current studio.
    }
    setTheme(nextTheme);
  }

  const Icon = theme === "dark" ? Sun : Moon;
  const label = theme === "dark" ? "切换到浅色" : "切换到深色";
  return (
    <button type="button" className="pill pill-outline theme-toggle" aria-label={label} title={label} onClick={toggleTheme}>
      <Icon aria-hidden="true" size={18} strokeWidth={1.5} absoluteStrokeWidth />
    </button>
  );
}
