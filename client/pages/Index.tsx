import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useDashboardTheme } from "@/components/InventoryTheme";
import { welcomeAfterLoginKey } from "@/components/InventoryLayout";
import {
  ArrowRight,
  Boxes,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Moon,
  Package,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
} from "lucide-react";

export default function Index() {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useDashboardTheme();
  const isLight = theme === "light";
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/auth/me", { credentials: "same-origin" })
      .then(async (response) => {
        if (!response.ok) return;
        const result = (await response.json()) as { userId: string; role?: string };
        setUserId(result.userId);
        navigate("/dashboard", { replace: true });
      })
      .catch(() => undefined);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    setLoading(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ userId, password }),
      });
      const result = (await response.json()) as { message?: string; role?: string };
      if (!response.ok) throw new Error(result.message ?? "We couldn't sign you in. Please try again.");
      sessionStorage.setItem(welcomeAfterLoginKey, "1");
      navigate("/dashboard", { replace: true });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className={`min-h-screen p-3 sm:p-5 lg:p-7 ${isLight ? "bg-[#F1F5F9] text-[#020B1F]" : "bg-[#020B1F] text-[#F1F5F9]"}`}>
      <div className={`relative mx-auto grid min-h-[calc(100vh-1.5rem)] max-w-[1480px] overflow-hidden rounded-[24px] shadow-[0_18px_80px_rgba(2,11,31,0.09)] sm:min-h-[calc(100vh-2.5rem)] sm:rounded-[30px] lg:grid-cols-[1.04fr_0.96fr] ${isLight ? "bg-[#020B1F]" : "bg-[#020B1F]"}`}>
        <button type="button" onClick={toggleTheme} aria-label={`Switch to ${isLight ? "dark" : "light"} mode`} className={`absolute right-4 top-4 z-50 inline-flex h-10 items-center gap-1.5 rounded-[9px] border px-2.5 text-[10px] font-medium transition sm:h-8 sm:right-6 sm:top-6 sm:px-3 ${isLight ? "border-white/20 bg-white/[0.08] text-white hover:bg-white/[0.14]" : "border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/[0.1] hover:text-white"}`}>{isLight ? <Moon size={13} /> : <Sun size={13} />}<span>{isLight ? "Dark" : "Light"}</span></button>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_25%_5%,rgba(106,125,151,0.17),transparent_40%),radial-gradient(ellipse_at_90%_90%,rgba(106,125,151,0.22),transparent_42%)]" />
        <div className="pointer-events-none absolute right-[-230px] top-[36%] h-[560px] w-[560px] -translate-y-1/2 rounded-full border border-white/[0.07] sm:right-[-150px] sm:top-1/2 sm:h-[680px] sm:w-[680px] lg:right-[-95px] lg:h-[640px] lg:w-[640px]">
          <div className="absolute inset-8 rounded-full border border-white/[0.07]" />
          <div className="absolute inset-20 rounded-full border border-white/[0.07]" />
          <div className="absolute inset-32 rounded-full border border-white/[0.07]" />
        </div>
        <section className="relative z-10 flex min-h-[380px] flex-col overflow-hidden px-7 pb-7 pt-6 text-white sm:min-h-[440px] sm:px-10 sm:pb-9 sm:pt-8 lg:min-h-full lg:px-14 lg:pb-12 lg:pt-10">
          <div className="relative z-10 flex flex-wrap items-center gap-x-2.5 gap-y-2 pr-20 sm:pr-0">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#2563EB] text-white shadow-[0_6px_18px_-6px_rgba(37,99,235,0.7)]"><Boxes size={20} strokeWidth={2.2} /></span>
            <span className="flex min-w-0 flex-col justify-center leading-none">
              <span className="block text-[17px] font-bold tracking-[-0.02em]">Stockwell</span>
              <span className="mt-1.5 block text-[11px] text-[#6A7D97]">Inventory Management</span>
            </span>
          </div>

          <div className="relative z-10 mt-12 max-w-[510px] sm:mt-16 lg:mt-auto lg:pt-20">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[11px] font-medium tracking-wide text-[#2563EB]">
              <Sparkles size={13} /> A clearer view of what you have
            </div>
            <h1 className="max-w-[500px] text-[35px] font-semibold leading-[1.13] tracking-[-0.055em] sm:text-[43px] lg:text-[52px]">
              Good things happen when everything is <span className="text-[#2563EB]">in stock.</span>
            </h1>
            <p className="mt-4 max-w-[410px] text-[14px] leading-6 text-white/65 sm:text-[15px]">
              Bring your products, purchase orders, and day-to-day operations into one calm, connected workspace.
            </p>
          </div>

          <div className="relative z-10 mt-8 max-w-[470px] rounded-[20px] border border-white/[0.13] bg-[#F1F5F9] p-4 text-[#020B1F] shadow-[0_24px_50px_rgba(2,11,31,0.2)] sm:mt-10 sm:p-5 lg:mt-10">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#6A7D97]">Inventory overview</p>
                <p className="mt-1 text-[17px] font-bold tracking-[-0.04em]">Your stock, at a glance</p>
              </div>
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#F1F5F9] text-[#2563EB]"><ScanLine size={17} /></div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-[14px] bg-white p-3.5">
                <div className="flex items-center gap-2 text-[#6A7D97]"><Package size={14} /><span className="text-[11px] font-medium">Total products</span></div>
                <div className="mt-2 flex flex-wrap items-end justify-between gap-x-2 gap-y-1"><span className="font-sans text-[21px] font-bold tracking-[-0.06em] sm:text-[25px]">1,284</span><span className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-[#2563EB]"><TrendingUp size={12} /> 8.2%</span></div>
              </div>
              <div className="rounded-[14px] bg-white p-3.5">
                <div className="flex items-center gap-2 text-[#6A7D97]"><Boxes size={14} /><span className="text-[11px] font-medium">Stock health</span></div>
                <div className="mt-2 flex flex-wrap items-end justify-between gap-x-2 gap-y-1"><span className="font-sans text-[21px] font-bold tracking-[-0.06em] sm:text-[25px]">96.4%</span><span className="mb-1 text-[10px] font-semibold text-[#2563EB]">Healthy</span></div>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-3 rounded-[13px] bg-[#F1F5F9] px-3.5 py-3">
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#2563EB] text-white"><Check size={16} /></div>
              <div className="min-w-0"><p className="text-[11px] font-semibold">Everything is in its place</p><p className="mt-0.5 truncate text-[10px] text-[#6A7D97]">One simple view. Better decisions.</p></div>
              <ChevronRight className="ml-auto shrink-0 text-[#6A7D97]" size={16} />
            </div>
          </div>
          <div className="relative z-10 mt-auto hidden items-center justify-between pt-7 text-[10px] text-white/45 lg:flex">
            <span>Thoughtful tools for the work behind the work.</span><span>01 / 01</span>
          </div>
        </section>

        <section className="relative z-10 flex items-center justify-center px-6 py-12 sm:px-12 sm:py-14 lg:px-12 xl:px-16">
          <div className={`w-full max-w-[390px] rounded-[22px] px-6 py-7 shadow-[0_24px_50px_rgba(2,11,31,0.2)] sm:px-8 sm:py-9 ${isLight ? "bg-[#F1F5F9] text-[#020B1F]" : "bg-[#020B1F] text-[#F1F5F9]"}`}>
            <>
                <div className="mb-8">
                  <div className={`mb-5 hidden h-10 w-10 place-items-center rounded-[13px] lg:grid ${isLight ? "bg-[#F1F5F9] text-[#2563EB]" : "bg-[#2563EB]/[0.1] text-[#2563EB]"}`}><LockKeyhole size={18} /></div>
                  <p className={`text-[11px] font-semibold uppercase tracking-[0.2em] ${isLight ? "text-[#6A7D97]" : "text-[#2563EB]"}`}>Your workspace awaits</p>
                  <h2 className="mt-2 text-[32px] font-semibold tracking-[-0.055em] sm:text-[36px]">Welcome back.</h2>
                  <p className={`mt-2 text-[14px] leading-6 ${isLight ? "text-[#6A7D97]" : "text-white/55"}`}>Sign in to pick up right where you left off.</p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-[19px]">
                  <div>
                    <label htmlFor="userId" className={`mb-2 block text-[12px] font-semibold ${isLight ? "text-[#020B1F]" : "text-white/75"}`}>User ID</label>
                    <input id="userId" name="userId" autoComplete="username" required minLength={3} maxLength={40} value={userId} onChange={(event) => setUserId(event.target.value)} placeholder="Enter your user ID" className={`h-[50px] w-full rounded-[12px] border px-4 text-[13px] outline-none transition placeholder:text-[#6A7D97] focus:border-[#6A7D97] focus:ring-4 focus:ring-[#2563EB]/[0.08] ${isLight ? "border-[#6A7D97]/30 bg-[#F1F5F9] text-[#020B1F]" : "border-white/[0.1] bg-[#020B1F] text-white"}`} />
                  </div>
                  <div>
                    <div className="mb-2 flex items-center justify-between"><label htmlFor="password" className={`block text-[12px] font-semibold ${isLight ? "text-[#020B1F]" : "text-white/75"}`}>Password</label><span className={`text-[11px] ${isLight ? "text-[#6A7D97]" : "text-white/35"}`}>Keep it secure</span></div>
                    <div className="relative">
                      <input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required minLength={6} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" className={`h-[50px] w-full rounded-[12px] border px-4 pr-12 text-[13px] outline-none transition placeholder:text-[#6A7D97] focus:border-[#6A7D97] focus:ring-4 focus:ring-[#2563EB]/[0.08] ${isLight ? "border-[#6A7D97]/30 bg-[#F1F5F9] text-[#020B1F]" : "border-white/[0.1] bg-[#020B1F] text-white"}`} />
                      <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)} className={`absolute inset-y-0 right-0 grid w-12 place-items-center transition ${isLight ? "text-[#6A7D97] hover:text-[#2563EB]" : "text-white/40 hover:text-white"}`}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
                    </div>
                  </div>
                  {message && <p role="alert" className="rounded-xl border border-[#f0d4d0] bg-[#fff8f6] px-3.5 py-3 text-[12px] leading-5 text-[#a44336]">{message}</p>}
                  <button type="submit" disabled={loading} className="group flex h-[51px] w-full items-center justify-center gap-2 rounded-[12px] bg-[#020B1F] px-4 text-[13px] font-semibold text-white shadow-[0_5px_12px_rgba(2,11,31,0.12)] transition hover:bg-[#020B1F] disabled:cursor-wait disabled:opacity-65">
                    {loading ? "Please wait…" : "Sign in to your workspace"}<ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
                  </button>
                </form>

                <p className="mt-6 text-center text-[11px] text-[#6A7D97]">Need access? Contact your administrator.</p>
                <div className="mt-9 flex items-center justify-center gap-2 border-t border-[#6A7D97]/30 pt-5 text-[10px] text-[#6A7D97]"><ShieldCheck size={14} className="text-[#6A7D97]" /><span>Your password is securely hashed and protected.</span></div>
            </>
          </div>
        </section>
      </div>
      <footer className={`mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 pt-3 text-[10px] sm:px-1 sm:pt-4 ${isLight ? "text-[#6A7D97]" : "text-white/35"}`}><span>© 2025 Stockwell Inventory</span><span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-[#6A7D97]" /> Inventory, in good order.</span></footer>
    </main>
  );
}
