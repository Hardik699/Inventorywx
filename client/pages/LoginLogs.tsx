import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { History, LoaderCircle } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { TablePagination, usePagination } from "@/components/TablePagination";

type LoginLog = {
  userId: string;
  role: "admin" | "store" | "store_admin" | "account" | "co";
  storeName: string;
  loggedInAt: string;
  ipAddress: string;
  location: string;
  userAgent: string;
};

const roleLabels: Record<LoginLog["role"], string> = { admin: "Administrator", store: "Store", store_admin: "Store Admin", account: "Account", co: "CO" };

export default function LoginLogs() {
  const navigate = useNavigate();
  const [logs, setLogs] = useState<LoginLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/auth/login-logs", { credentials: "same-origin" })
      .then(async (response) => {
        if (response.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        const result = await response.json() as LoginLog[] | { message?: string };
        if (!response.ok) throw new Error("message" in result ? result.message ?? "Couldn't load login logs." : "Couldn't load login logs.");
        if (active) setLogs(result as LoginLog[]);
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load login logs.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [navigate]);

  const { pagedItems, page, pageCount, pageSize, setPage, setPageSize, totalItems } = usePagination(logs);

  return (
    <InventoryLayout>
      <section className="flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <div className="mb-7"><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Security</p><h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">Login Logs</h1><p className="mt-2 text-[12px] text-white/40">Successful sign-ins with time, IP address, location and device.</p></div>

        {error && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}

        <section className="overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F]">
          <div className="flex items-center gap-2.5 border-b border-white/[0.07] px-4 py-3.5 sm:px-5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#2563EB]/[0.08] text-[#2563EB]"><History size={15} /></span><div className="min-w-0"><h2 className="text-[12px] font-semibold">Recent sign-ins</h2><p className="mt-1 text-[9px] text-white/35">Latest 500 sign-ins, newest first.</p></div><span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/[0.07] px-2.5 py-1 text-[9px] text-white/45">{logs.length} records</span></div>
          {loading ? <div className="flex min-h-[180px] items-center justify-center"><LoaderCircle size={19} className="animate-spin text-[#2563EB]" /></div> : logs.length ? <><div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left"><thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35"><th className="px-4 py-3.5">User</th><th className="px-4 py-3.5">Role</th><th className="px-4 py-3.5">Warehouse</th><th className="px-4 py-3.5">Logged in at</th><th className="px-4 py-3.5">IP address</th><th className="px-4 py-3.5">Location</th><th className="px-4 py-3.5">Device</th></tr></thead><tbody>{pagedItems.map((log, index) => <tr key={`${log.userId}-${log.loggedInAt}-${index}`} className="border-b border-white/[0.045] last:border-0"><td className="px-4 py-3.5 text-[11px] font-medium text-white/85">{log.userId}</td><td className="px-4 py-3.5 text-[11px] text-white/65">{roleLabels[log.role] ?? log.role}</td><td className="px-4 py-3.5 text-[11px] text-white/65">{log.storeName || "—"}</td><td className="whitespace-nowrap px-4 py-3.5 text-[11px] text-white/65">{new Date(log.loggedInAt).toLocaleString()}</td><td className="px-4 py-3.5 font-mono text-[11px] text-white/65">{log.ipAddress || "—"}</td><td className="px-4 py-3.5 text-[11px] text-white/65">{log.location || "Unknown"}</td><td className="max-w-[260px] truncate px-4 py-3.5 text-[10px] text-white/45" title={log.userAgent}>{log.userAgent || "—"}</td></tr>)}</tbody></table></div><TablePagination page={page} pageCount={pageCount} pageSize={pageSize} totalItems={totalItems} onPageChange={setPage} onPageSizeChange={setPageSize} /></> : <p className="px-4 py-10 text-center text-[11px] text-white/40">{error ? "" : "No sign-ins recorded yet."}</p>}
        </section>
      </section>
    </InventoryLayout>
  );
}
