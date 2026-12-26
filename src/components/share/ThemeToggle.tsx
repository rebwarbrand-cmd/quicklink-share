import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

type Theme = "dark" | "light";

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("dark");

  useEffect(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem("theme", next);
    } catch {
      // The choice still applies for this visit when storage is unavailable.
    }
    setTheme(next);
  };

  const Icon = theme === "dark" ? Sun : Moon;

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-10 shrink-0 rounded-xl text-muted-foreground hover:text-foreground"
      aria-label={theme === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
      onClick={toggle}
    >
      <Icon className="size-5" aria-hidden="true" />
    </Button>
  );
}
