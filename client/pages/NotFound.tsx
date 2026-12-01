import { useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Moon, Sun } from "lucide-react";
import { useDashboardTheme } from "@/components/InventoryTheme";

const NotFound = () => {
  const location = useLocation();
  const { theme, toggleTheme } = useDashboardTheme();
  const isLight = theme === "light";

  useEffect(() => {
    console.error(
      "404 Error: User attempted to access non-existent route:",
      location.pathname,
    );
  }, [location.pathname]);

  return (
    <main data-theme={theme} className={`relative flex min-h-screen items-center justify-center ${isLight ? "bg-[#F1F5F9] text-[#020B1F]" : "bg-[#020B1F] text-[#F1F5F9]"}`}>
      <button type="button" onClick={toggleTheme} aria-label={`Switch to ${isLight ? "dark" : "light"} mode`} className={`absolute right-4 top-4 inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-xs sm:h-9 ${isLight ? "border-[#6A7D97]/30 bg-white text-[#6A7D97]" : "border-white/10 bg-white/[0.04] text-white/70"}`}>{isLight ? <Moon size={14} /> : <Sun size={14} />}{isLight ? "Dark" : "Light"}</button>
      <div className="text-center">
        <h1 className="mb-4 text-4xl font-bold">404</h1>
        <p className={`mb-4 text-xl ${isLight ? "text-[#6A7D97]" : "text-white/55"}`}>Oops! Page not found</p>
        <a href="/" className={`underline ${isLight ? "text-[#2563EB] hover:text-[#2563EB]" : "text-[#2563EB] hover:text-[#2563EB]"}`}>
          Return to Home
        </a>
      </div>
    </main>
  );
};

export default NotFound;
