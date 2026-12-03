import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { Activity, ArrowLeftRight, BarChart3, Bell, Boxes, Building2, ClipboardCheck, ClipboardList, FileSpreadsheet, History, LogOut, Moon, Package, Settings2, ShieldCheck, ShoppingBag, ShoppingCart, Sun, Users, VolumeX } from "lucide-react";
import DashboardLoader from "@/components/DashboardLoader";
import { useDashboardTheme } from "@/components/InventoryTheme";
import { formatLastStockUpdate, lastStockUpdateChangedEvent, type LastStockUpdate } from "@/lib/lastStockUpdate";
import { useNotificationAlerts } from "@/components/NotificationAlerts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const welcomeAfterLoginKey = "showWelcomeAfterLogin";

const navGroups = [
  { label: "Reports", items: [
    { to: "/dashboard/live-stock", label: "Live Stock", icon: Activity, end: false },
    { to: "/dashboard/variation-report", label: "Variation Report", icon: BarChart3, end: false },
    { to: "/dashboard/store-transactions", label: "Store Transactions", icon: ClipboardList, end: false },
  ] },
  { label: "Manage", items: [
    { to: "/dashboard/products", label: "Products", icon: Package, end: false },
    { to: "/dashboard/stores", label: "Stores / Warehouses", icon: Building2, end: false },
    { to: "/dashboard/notifications", label: "Notifications", icon: Bell, end: false },
  ] },
  { label: "Transactions", items: [
    { to: "/dashboard/transfers", label: "Stock Transfer", icon: ArrowLeftRight, end: false },
    { to: "/dashboard/closing-stock", label: "Closing Stock", icon: ClipboardCheck, end: false },
    { to: "/dashboard/purchases", label: "Purchases", icon: ShoppingCart, end: false },
  ] },
  { label: "Settings", items: [
    { to: "/dashboard/options", label: "Manage options", icon: Settings2, end: false },
    { to: "/dashboard/users", label: "User Management", icon: Users, end: false },
    { to: "/dashboard/login-logs", label: "Login Logs", icon: History, end: false },
  ] },
];

export default function InventoryLayout({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useDashboardTheme();
  const isLight = theme === "light";
  const navigate = useNavigate();
  const location = useLocation();
  const [authorized, setAuthorized] = useState(false);
  const [role, setRole] = useState("store");
  const [userId, setUserId] = useState("");
  const [storeName, setStoreName] = useState("");
  const [welcomeUserId, setWelcomeUserId] = useState<string | null>(null);
  const [lastStockUpdate, setLastStockUpdate] = useState<LastStockUpdate | null>(null);
  const { pendingCount, ringing, stopRinging } = useNotificationAlerts();
  const isProducts = location.pathname.startsWith("/dashboard/products");
  const isOptions = location.pathname === "/dashboard/options";
  const isStores = location.pathname.startsWith("/dashboard/stores");
  const isTransfers = location.pathname.startsWith("/dashboard/transfers");
  const isClosingStock = location.pathname.startsWith("/dashboard/closing-stock");
  const isPurchases = location.pathname.startsWith("/dashboard/purchases");
  const isLiveStock = location.pathname === "/dashboard/live-stock";
  const isNotifications = location.pathname === "/dashboard/notifications";
  const isSalesImport = location.pathname === "/dashboard/sale-data-import";
  const isSalesReport = location.pathname === "/dashboard/sales-report";
  const isUserManagement = location.pathname === "/dashboard/users";
  const isLoginLogs = location.pathname === "/dashboard/login-logs";
  const isVariationReport = location.pathname === "/dashboard/variation-report";
  const isStoreTransactions = location.pathname === "/dashboard/store-transactions";
  const isWebsiteOrders = location.pathname === "/dashboard/website-orders";
  const isWebsiteReport = location.pathname === "/dashboard/website-report";
  const isWebsiteDashboard = location.pathname === "/dashboard/website-dashboard";
  const isLocationSaleQty = location.pathname === "/dashboard/website-report/location-sale-qty";
  const isStoreInOut = location.pathname === "/dashboard/store-in-out";
  const title = isWebsiteDashboard ? "Website Dashboard" : isWebsiteOrders ? "Website Orders" : isLocationSaleQty ? "Location wise sale qty" : isStoreInOut ? "Store In Out" : isWebsiteReport ? "Website Report" : isStoreTransactions ? "Store Transactions" : isVariationReport ? "Variation Report" : isLoginLogs ? "Login Logs" : isUserManagement ? "User Management" : isSalesReport ? "Sales Report" : isSalesImport ? "Sale Data Import" : isNotifications ? "Notifications" : isLiveStock ? "Live Stock" : isPurchases ? (location.pathname.endsWith("/new") ? "Add Purchase" : "Purchases") : isClosingStock ? location.pathname.endsWith("/new") ? "Add Closing Stock" : location.pathname.endsWith("/edit") ? "Edit Closing Stock" : location.pathname === "/dashboard/closing-stock" ? "Closing Stock" : "Closing Stock Details" : isTransfers ? location.pathname.endsWith("/new") ? "Transfer Stock" : "Stock Transfer" : isStores ? location.pathname.endsWith("/new") ? "Add Store/Warehouse" : "Stores / Warehouses" : location.pathname.endsWith("/new") ? "Add product" : location.pathname.endsWith("/edit") ? "Edit product" : isProducts ? "Products" : isOptions ? "Manage options" : "Overview";

  useEffect(() => {
    let active = true;
    async function loadLastStockUpdate() {
      const response = await fetch("/api/inventory/last-stock-update", { credentials: "same-origin" }).catch(() => null);
      if (!response?.ok) return;
      const record = await response.json() as LastStockUpdate | null;
      if (active) setLastStockUpdate(record);
    }
    void loadLastStockUpdate();
    window.addEventListener(lastStockUpdateChangedEvent, loadLastStockUpdate);
    return () => {
      active = false;
      window.removeEventListener(lastStockUpdateChangedEvent, loadLastStockUpdate);
    };
  }, []);

  useEffect(() => {
    setAuthorized(false);
    fetch("/api/auth/me", { credentials: "same-origin" })
      .then(async (response) => {
        if (!response.ok) {
          navigate("/", { replace: true });
          return;
        }
        const user = (await response.json()) as { userId?: string; role?: string; storeId?: string };
        const userRole = user.role === "admin" || user.role === "store_admin" || user.role === "account" || user.role === "co" ? user.role : "store";
        setRole(userRole);
        setUserId(user.userId ?? "");
        if (sessionStorage.getItem(welcomeAfterLoginKey)) {
          sessionStorage.removeItem(welcomeAfterLoginKey);
          setWelcomeUserId(user.userId ?? "");
        }
        if (user.storeId) {
          const storesResponse = await fetch("/api/inventory/stores", { credentials: "same-origin" });
          if (storesResponse.ok) {
            const stores = await storesResponse.json() as { storeId: string; name: string }[];
            setStoreName(stores.find((store) => store.storeId === user.storeId)?.name ?? "");
          }
        }
        const defaultPath = userRole === "account" ? "/dashboard/sales-report" : "/dashboard/live-stock";
        if (location.pathname === "/dashboard") {
          navigate(defaultPath, { replace: true });
          return;
        }
        const canAccessPath = userRole === "admin" ||
          (userRole === "store_admin" && ["/dashboard/closing-stock", "/dashboard/transfers", "/dashboard/live-stock", "/dashboard/purchases"].some((path) => location.pathname.startsWith(path))) ||
          (userRole === "account" && ["/dashboard/sale-data-import", "/dashboard/sales-report"].includes(location.pathname)) ||
          (userRole === "co" && ["/dashboard", "/dashboard/live-stock", "/dashboard/sales-report", "/dashboard/website-orders", "/dashboard/website-report", "/dashboard/website-dashboard", "/dashboard/store-in-out"].includes(location.pathname)) ||
          (userRole === "co" && location.pathname.startsWith("/dashboard/website-report/")) ||
          (userRole === "store" && (location.pathname === "/dashboard" || location.pathname === "/dashboard/live-stock" || location.pathname.startsWith("/dashboard/closing-stock") || /^\/dashboard\/transfers(\/(?!new$)[^/]+)?$/.test(location.pathname)));
        if (!canAccessPath) {
          navigate(defaultPath, { replace: true });
          return;
        }
        setAuthorized(true);
      })
      .catch(() => navigate("/", { replace: true }));
  }, [navigate, location.pathname]);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    navigate("/", { replace: true });
  }

  useEffect(() => {
    if (!authorized) return;

    let timeoutId: number;
    const resetInactivityTimer = () => {
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => {
        void fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" })
          .catch(() => null)
          .finally(() => navigate("/", { replace: true }));
      }, 10 * 60 * 1000);
    };
    const activityEvents = ["pointerdown", "keydown", "scroll", "touchstart", "mousemove"] as const;
    activityEvents.forEach((event) => window.addEventListener(event, resetInactivityTimer, { passive: true }));
    resetInactivityTimer();

    return () => {
      window.clearTimeout(timeoutId);
      activityEvents.forEach((event) => window.removeEventListener(event, resetInactivityTimer));
    };
  }, [authorized, navigate]);

  if (!authorized) return <main className={`flex min-h-screen items-center justify-center ${isLight ? "bg-[#F1F5F9]" : "bg-[#020b1f]"}`}><DashboardLoader className="min-h-screen" /></main>;

  const allowedPaths = role === "admin" ? null : role === "store_admin" ? ["/dashboard/closing-stock", "/dashboard/transfers", "/dashboard/live-stock", "/dashboard/purchases"] : role === "account" ? ["/dashboard/sale-data-import", "/dashboard/sales-report"] : role === "co" ? ["/dashboard", "/dashboard/live-stock", "/dashboard/sales-report", "/dashboard/website-orders", "/dashboard/website-report", "/dashboard/website-dashboard", "/dashboard/store-in-out"] : ["/dashboard", "/dashboard/closing-stock", "/dashboard/live-stock", "/dashboard/transfers"];
  const visibleGroups = navGroups
    .map((group) => ({ ...group, items: group.items.filter(({ to }) => role === "admin" || allowedPaths?.some((path) => to === path)) }))
    .filter((group) => group.items.length > 0);
  const roleLabel = role === "admin" ? "Administrator" : role === "store_admin" ? "Store Admin" : role === "account" ? "Account" : role === "co" ? "CO" : "Store";
  const accountLabel = userId ? `${roleLabel} · ${userId}` : roleLabel;
  const workspaceLabel = `${accountLabel}${storeName ? ` · ${storeName}` : ""}`;
  const mobileNavPath = visibleGroups.flatMap((group) => group.items).find(({ to, end }) => end ? location.pathname === to : location.pathname === to || location.pathname.startsWith(`${to}/`))?.to ?? "";

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex h-10 items-center gap-3 rounded-lg px-3 text-[14px] font-medium transition-colors ${
      isActive
        ? isLight ? "bg-[#2563EB]/10 text-[#2563EB]" : "bg-[#2563EB]/20 text-[#2563EB]"
        : isLight ? "text-[#020B1F] hover:bg-[#F1F5F9] hover:text-[#020B1F]" : "text-[#F1F5F9] hover:bg-white/[0.06] hover:text-white"
    }`;

  return (
    <main data-theme={theme} className={`min-h-screen overflow-x-clip ${isLight ? "bg-white text-[#020B1F]" : "bg-[#020b1f] text-[#F1F5F9]"}`}>
      <Dialog open={welcomeUserId !== null} onOpenChange={(open) => { if (!open) setWelcomeUserId(null); }}>
        <DialogContent className="w-[calc(100%_-_2rem)] border-white/[0.08] bg-[#020B1F] text-[#F1F5F9] sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[18px] font-semibold">Welcome, {welcomeUserId}!</DialogTitle>
            <DialogDescription className="text-[12px] leading-5 text-white/50">You're signed in to your workspace. Have a productive day.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" onClick={() => setWelcomeUserId(null)} className="h-11 rounded-xl bg-[#2563EB] px-5 text-[11px] font-semibold text-white hover:bg-[#2563EB]/90">Continue</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <div className="flex min-h-screen">
        <aside className={`sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r px-4 py-6 xl:flex ${isLight ? "border-[#6A7D97]/30 bg-white" : "border-[#6A7D97]/30 bg-[#020B1F]"}`}>
          <div className="flex items-center gap-3 px-2" aria-label="Stockwell">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#2563EB] text-white shadow-[0_6px_18px_-6px_rgba(37,99,235,0.7)]"><Boxes size={20} strokeWidth={2.2} /></span>
            <span className="flex min-w-0 flex-col justify-center leading-none">
              <span className="block text-[17px] font-bold tracking-[-0.02em]">Stockwell</span>
              <span className="mt-1.5 block text-[11px] text-[#6A7D97]">Inventory Management</span>
            </span>
          </div>

          <nav className="mt-8 flex-1 space-y-6 overflow-y-auto">
            {visibleGroups.map((group) => (
              <div key={group.label}>
                <p className={`mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.08em] ${isLight ? "text-[#6A7D97]" : "text-[#6A7D97]"}`}>{group.label}</p>
                <div className="space-y-1">
                  {group.items.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} className={navLinkClass}><Icon size={18} className="shrink-0" /><span className="truncate">{label}</span></NavLink>)}
                </div>
              </div>
            ))}
          </nav>

          <div className={`mt-4 border-t pt-4 ${isLight ? "border-[#6A7D97]/30" : "border-[#6A7D97]/30"}`}>
            <div className="flex items-center gap-3 px-2">
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${isLight ? "bg-[#2563EB]/10 text-[#2563EB]" : "bg-[#2563EB]/20 text-[#2563EB]"}`}><ShieldCheck size={16} /></span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-[14px] font-semibold">{roleLabel}</span>
                {userId && <span className="block truncate text-[12px] text-[#6A7D97]">{userId}</span>}
              </span>
            </div>
            <button type="button" onClick={signOut} className={`mt-3 flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-[14px] font-medium transition-colors ${isLight ? "text-[#020B1F] hover:bg-[#F1F5F9]" : "text-[#F1F5F9] hover:bg-white/[0.06] hover:text-white"}`}><LogOut size={17} /> Sign out</button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className={`sticky top-0 z-20 flex items-center gap-3 border-b px-4 py-3 sm:px-6 lg:px-8 ${isLight ? "border-[#6A7D97]/30 bg-white" : "border-[#6A7D97]/30 bg-[#020B1F]"}`}>
            <div className="flex shrink-0 items-center gap-2.5 xl:hidden" aria-label="Stockwell">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#2563EB] text-white"><Boxes size={16} /></span>
              <span className="hidden text-[15px] font-bold tracking-[-0.02em] sm:inline">Stockwell</span>
            </div>
            <div className="min-w-0 flex-1 xl:flex-none">
              <h1 className="truncate text-[16px] font-semibold tracking-[-0.02em] lg:text-[18px]">{title}</h1>
              <p className={`truncate text-[12px] lg:text-[13px] ${isLight ? "text-[#6A7D97]" : "text-[#6A7D97]"}`}>{workspaceLabel}</p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              {role === "admin" && ringing && <button type="button" onClick={stopRinging} className="inline-flex h-9 animate-pulse items-center gap-2 rounded-lg bg-[#e58b7e] px-3 text-[14px] font-medium text-white transition-colors hover:bg-[#d9766a]"><VolumeX size={16} /><span className="hidden sm:inline">Sound off</span></button>}
              {authorized && lastStockUpdate && <div className={`hidden h-9 items-center gap-2 rounded-lg border px-3 text-[12px] md:inline-flex ${isLight ? "border-[#6A7D97]/30 bg-white text-[#020B1F]" : "border-[#6A7D97]/30 bg-[#020B1F] text-[#F1F5F9]"}`}><span className="text-[#6A7D97]">Last stock update</span><span className="font-semibold tabular-nums">{formatLastStockUpdate(lastStockUpdate)}</span></div>}
              {role === "admin" && <NavLink to="/dashboard/notifications" aria-label={`Notifications${pendingCount ? `, ${pendingCount} pending` : ""}`} title="Notifications" className={`relative inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${isLight ? "border-[#6A7D97]/30 bg-white text-[#020B1F] hover:bg-[#F1F5F9]" : "border-[#6A7D97]/30 bg-[#020B1F] text-[#F1F5F9] hover:bg-white/[0.06]"}`}><Bell size={16} className={ringing ? "animate-bounce" : ""} />{pendingCount > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#e58b7e] px-1 text-[10px] font-semibold leading-none text-white">{pendingCount}</span>}</NavLink>}
              <button type="button" onClick={toggleTheme} aria-label={`Switch to ${isLight ? "dark" : "light"} mode`} title={`Switch to ${isLight ? "dark" : "light"} mode`} className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-[14px] font-medium transition-colors ${isLight ? "border-[#6A7D97]/30 bg-white text-[#020B1F] hover:bg-[#F1F5F9]" : "border-[#6A7D97]/30 bg-[#020B1F] text-[#F1F5F9] hover:bg-[#020B1F]"}`}>{isLight ? <Moon size={16} /> : <Sun size={16} />}<span className="hidden sm:inline">{isLight ? "Dark" : "Light"}</span></button>
              <button type="button" onClick={signOut} className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-[14px] font-medium transition-colors xl:hidden ${isLight ? "border-[#6A7D97]/30 bg-white text-[#020B1F] hover:bg-[#F1F5F9]" : "border-[#6A7D97]/30 bg-[#020B1F] text-[#F1F5F9] hover:bg-[#020B1F]"}`}><LogOut size={16} /><span className="hidden sm:inline">Sign out</span></button>
            </div>
          </header>

          <nav aria-label="Mobile navigation" className={`border-b px-4 py-3 xl:hidden ${isLight ? "border-[#6A7D97]/30 bg-white" : "border-[#6A7D97]/30 bg-[#020B1F]"}`}>
            <label className="flex items-center gap-3">
              <span className="shrink-0 text-[12px] font-medium text-[#6A7D97]">Go to</span>
              <select aria-label="Navigate to page" value={mobileNavPath} onChange={(event) => navigate(event.target.value)} className={`h-10 min-w-0 flex-1 rounded-lg border px-3 text-[14px] font-medium outline-none focus:border-[#2563EB]/60 ${isLight ? "border-[#6A7D97]/30 bg-white text-[#020B1F]" : "border-[#6A7D97]/30 bg-[#020B1F] text-[#F1F5F9]"}`}>
                {!mobileNavPath && <option value="">Choose a page</option>}
                {visibleGroups.map((group) => <optgroup key={group.label} label={group.label}>{group.items.map(({ to, label }) => <option key={to} value={to}>{label}</option>)}</optgroup>)}
              </select>
            </label>
          </nav>

          <div className="min-w-0 flex-1">{children}</div>
        </div>
      </div>
    </main>
  );
}
