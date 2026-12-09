import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, CalendarClock, CirclePlus, Edit3, LoaderCircle, MapPin, Plus, RefreshCw, Search, ShoppingCart, Trash2 } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { confirmWithPassword } from "@/components/DeletePasswordGate";
import { TablePagination, usePagination } from "@/components/TablePagination";
import ImageAttachmentPicker from "@/components/ImageAttachmentPicker";
import { uploadImageFiles } from "@/lib/imageUpload";

type Store = { storeId: string; name: string };
type Product = { productId: string; name: string; category: string; price: number; variation: string; unitsPerCarton: number; unit: string; weightGrams: number; addToTemplate?: boolean };
type Option = { kind: string; value: string };
type PurchaseLine = { productId: string; name: string; variation: string; cartons: number; extraQuantity: number; totalQuantity: number; totalWeightKg: number; unitPrice?: number; lineAmount?: number };
type PurchaseRecord = {
  purchaseId: string;
  storeId: string;
  storeName: string;
  vendorName: string;
  billNumber: string;
  purchaseDate: string;
  items: PurchaseLine[];
  totalQuantity: number;
  totalWeightKg: number;
  totalAmount?: number;
  status: "pending" | "confirmed" | "rejected";
};
type DraftRow = { rowId: string; searchTerm: string; category: string; productName: string; baseProductId: string; productId: string; variation: string; quantity: string; unitPrice: string };

function newDraftRow(): DraftRow {
  return { rowId: crypto.randomUUID(), searchTerm: "", category: "", productName: "", baseProductId: "", productId: "", variation: "", quantity: "", unitPrice: "" };
}

function weightForVariation(variation: string, fallback: number) {
  const match = variation.match(/(\d+(?:[.,]\d+)?)\s*(kilograms?|kgs?|grams?|gms?|gm|g|kg)\b/i);
  if (!match) return fallback;
  const amount = Number(match[1].replace(",", "."));
  return /^(?:kg|kgs|kilogram|kilograms)$/i.test(match[2]) ? amount * 1000 : amount;
}

const inputClass = "h-11 w-full rounded-xl border border-white/[0.09] bg-[#020B1F] px-3 text-[12px] text-[#F1F5F9] outline-none transition placeholder:text-white/25 focus:border-[#2563EB]/60 focus:ring-4 focus:ring-[#2563EB]/[0.08]";
const labelClass = "mb-2 block text-[11px] font-semibold text-white/65";
const statusClasses: Record<PurchaseRecord["status"], string> = {
  pending: "border-[#F5C15D]/25 bg-[#F5C15D]/[0.07] text-[#F5C15D]",
  rejected: "border-[#e58b7e]/25 bg-[#e58b7e]/[0.07] text-[#f0a297]",
  confirmed: "border-[#2563EB]/25 bg-[#2563EB]/[0.07] text-[#2563EB]",
};

function currentLocalDateTime() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function localDateTimeValue(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function quantityValue(value: string) {
  return value === "" ? 0 : Math.max(0, Number(value));
}

const formatQuantity = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
const formatWeight = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(value);
const formatAmount = (value: number) => `₹${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`;
const purchaseLineAmount = (item: PurchaseLine) => item.lineAmount ?? (item.unitPrice === undefined ? null : Math.round(item.totalQuantity * item.unitPrice * 100) / 100);
const purchaseAmount = (record: PurchaseRecord) => record.totalAmount ?? (record.items.some((item) => item.unitPrice === undefined) ? null : record.items.reduce((total, item) => total + (purchaseLineAmount(item) ?? 0), 0));

function PurchaseList() {
  const navigate = useNavigate();
  const [records, setRecords] = useState<PurchaseRecord[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const startDate = fromDate ? new Date(`${fromDate}T00:00:00`) : null;
  const endDate = toDate ? new Date(`${toDate}T00:00:00`) : null;
  if (endDate) endDate.setDate(endDate.getDate() + 1);
  const filteredRecords = records.filter((record) => {
    const purchaseDate = new Date(record.purchaseDate);
    return (!startDate || purchaseDate >= startDate) && (!endDate || purchaseDate < endDate);
  });
  const purchasePagination = usePagination(filteredRecords);

  useEffect(() => {
    let active = true;
    async function loadPurchases() {
      try {
        const response = await fetch("/api/inventory/purchases", { credentials: "same-origin" });
        if (response.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        const result = await response.json() as PurchaseRecord[] | { message?: string };
        if (!response.ok) throw new Error(!Array.isArray(result) && result.message ? result.message : "Couldn't load purchases.");
        if (active) setRecords(result as PurchaseRecord[]);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load purchases.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadPurchases();
    return () => { active = false; };
  }, [navigate]);

  async function deletePurchase(record: PurchaseRecord) {
    if (!(await confirmWithPassword(`Delete purchase ${record.billNumber}? If confirmed, its received quantities will be removed from warehouse stock.`))) return;
    setError("");
    setDeletingId(record.purchaseId);
    try {
      const response = await fetch(`/api/inventory/purchases/${encodeURIComponent(record.purchaseId)}`, { method: "DELETE", credentials: "same-origin" });
      const result = await response.json() as { message?: string };
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't delete this purchase.");
      setRecords((current) => current.filter((purchase) => purchase.purchaseId !== record.purchaseId));
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Couldn't delete this purchase.");
    } finally {
      setDeletingId("");
    }
  }

  return (
    <div>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Stock in</p>
          <h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">Purchases</h1>
          <p className="mt-2 text-[12px] text-white/40">Purchases stay pending until an administrator confirms them and adds the stock.</p>
        </div>
        <Link to="/dashboard/purchases/new" className="flex h-11 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]/90"><CirclePlus size={16} /> Add Purchase</Link>
      </div>
      {error && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
      {loading ? <div className="flex min-h-[220px] items-center justify-center rounded-[18px] border border-white/[0.07] bg-[#020B1F]"><LoaderCircle size={20} className="animate-spin text-[#2563EB]" /></div> : records.length ? (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-3 rounded-[16px] border border-white/[0.07] bg-[#020B1F] p-4">
            <label className="block w-full text-[10px] font-medium text-white/45 sm:w-56">From date<input aria-label="Filter purchases from date" type="date" value={fromDate} max={toDate || undefined} onChange={(event) => setFromDate(event.target.value)} className={`${inputClass} mt-1.5`} /></label>
            <label className="block w-full text-[10px] font-medium text-white/45 sm:w-56">To date<input aria-label="Filter purchases to date" type="date" value={toDate} min={fromDate || undefined} onChange={(event) => setToDate(event.target.value)} className={`${inputClass} mt-1.5`} /></label>
            {(fromDate || toDate) && <button type="button" onClick={() => { setFromDate(""); setToDate(""); }} className="h-11 rounded-xl border border-white/[0.09] px-4 text-[11px] font-medium text-white/55 transition hover:bg-white/[0.04] hover:text-white">Clear dates</button>}
          </div>
          {filteredRecords.length ? <>
          <div className="mb-4 divide-y divide-white/[0.07] overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F] 2xl:hidden">
            {purchasePagination.pagedItems.map((record) => <article key={record.purchaseId} className="p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <Link to={`/dashboard/purchases/${encodeURIComponent(record.purchaseId)}`} aria-label={`Open purchase order ${record.billNumber}`} className="group min-w-0 flex-1 rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#2563EB]/60"><p className="text-[13px] font-semibold text-white/85 group-hover:text-[#2563EB]">Bill {record.billNumber}</p><p className="mt-1 text-[11px] text-white/55">{new Date(record.purchaseDate).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</p><p className="mt-1 break-all font-mono text-[9px] text-white/35">{record.purchaseId}</p></Link>
                <span className={`inline-flex shrink-0 rounded-full border px-2.5 py-1 text-[10px] capitalize ${statusClasses[record.status]}`}>{record.status}</span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[11px] sm:grid-cols-3">
                <div className="min-w-0"><p className="text-[9px] font-semibold uppercase tracking-wide text-white/35">Vendor</p><p className="mt-1 break-words text-white/75">{record.vendorName}</p></div>
                <div className="min-w-0"><p className="text-[9px] font-semibold uppercase tracking-wide text-white/35">Warehouse</p><p className="mt-1 flex items-center gap-1.5 break-words text-white/75"><MapPin size={12} className="shrink-0 text-white/30" />{record.storeName}</p></div>
                <div><p className="text-[9px] font-semibold uppercase tracking-wide text-white/35">Total qty</p><p className="mt-1 font-mono text-[#2563EB]">{formatQuantity(record.totalQuantity)}</p></div>
                <div><p className="text-[9px] font-semibold uppercase tracking-wide text-white/35">Weight</p><p className="mt-1 font-mono text-white/70">{formatWeight(record.totalWeightKg)} kg</p></div>
                <div><p className="text-[9px] font-semibold uppercase tracking-wide text-white/35">Amount</p><p className="mt-1 font-mono text-[#2563EB]">{purchaseAmount(record) === null ? "—" : formatAmount(purchaseAmount(record)!)}</p></div>
              </div>
              <div className="mt-4 border-t border-white/[0.06] pt-3"><p className="text-[9px] font-semibold uppercase tracking-wide text-white/35">Products</p><p className="mt-1.5 break-words text-[11px] leading-5 text-white/65">{record.items.map((item) => `${item.name} (${item.variation})`).join(", ")}</p></div>
              <div className="mt-4 flex flex-wrap gap-2 border-t border-white/[0.06] pt-3"><Link to={`/dashboard/purchases/${encodeURIComponent(record.purchaseId)}/edit`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.09] px-3 text-[11px] font-medium text-white/65 transition hover:border-[#2563EB]/40 hover:text-[#2563EB]"><Edit3 size={14} />Edit</Link><button type="button" disabled={deletingId === record.purchaseId} onClick={() => void deletePurchase(record)} className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.09] px-3 text-[11px] font-medium text-white/65 transition hover:border-[#e58b7e]/40 hover:text-[#f0a297] disabled:opacity-40"><Trash2 size={14} />Delete</button></div>
            </article>)}
            <TablePagination page={purchasePagination.page} pageCount={purchasePagination.pageCount} pageSize={purchasePagination.pageSize} totalItems={purchasePagination.totalItems} onPageChange={purchasePagination.setPage} onPageSizeChange={purchasePagination.setPageSize} />
          </div>
          <div className="hidden overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F] 2xl:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left">
              <thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.14em] text-white/35"><th className="px-4 py-3.5">Date &amp; time</th><th className="px-4 py-3.5">Bill no.</th><th className="px-4 py-3.5">Vendor</th><th className="px-4 py-3.5">Warehouse</th><th className="px-4 py-3.5">Products</th><th className="px-4 py-3.5">Total qty</th><th className="px-4 py-3.5">Weight</th><th className="px-4 py-3.5">Amount</th><th className="px-4 py-3.5">Status</th><th className="px-4 py-3.5">Actions</th></tr></thead>
              <tbody>{purchasePagination.pagedItems.map((record) => <tr key={record.purchaseId} className="border-b border-white/[0.045] last:border-0 hover:bg-white/[0.02]">
                <td className="px-4 py-4"><Link to={`/dashboard/purchases/${encodeURIComponent(record.purchaseId)}`} aria-label={`Open purchase order ${record.billNumber}`} className="group block rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#2563EB]/60"><p className="text-[10px] text-white/75 group-hover:text-[#2563EB]">{new Date(record.purchaseDate).toLocaleString()}</p><p className="mt-1 font-mono text-[9px] text-white/40">{record.purchaseId}</p></Link></td>
                <td className="px-4 py-4 font-mono text-[10px] text-white/65"><Link to={`/dashboard/purchases/${encodeURIComponent(record.purchaseId)}`} aria-label={`Open purchase order ${record.billNumber}`} className="rounded-sm transition-colors hover:text-[#2563EB] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#2563EB]/60">{record.billNumber}</Link></td>
                <td className="px-4 py-4 text-[10px] text-white/65">{record.vendorName}</td>
                <td className="px-4 py-4 text-[10px] text-white/65"><span className="inline-flex items-center gap-1.5"><MapPin size={12} className="text-white/30" />{record.storeName}</span></td>
                <td className="px-4 py-4 text-[10px] text-white/60">{record.items.map((item) => `${item.name} (${item.variation})`).join(", ")}</td>
                <td className="px-4 py-4 font-mono text-[10px] text-[#2563EB]">{formatQuantity(record.totalQuantity)}</td>
                <td className="px-4 py-4 font-mono text-[10px] text-white/65">{formatWeight(record.totalWeightKg)} kg</td>
                <td className="px-4 py-4 font-mono text-[10px] text-[#2563EB]">{purchaseAmount(record) === null ? "—" : formatAmount(purchaseAmount(record)!)}</td>
                <td className="px-4 py-4"><span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] capitalize ${statusClasses[record.status]}`}>{record.status}</span></td>
                <td className="px-4 py-3"><div className="flex items-center gap-1.5"><Link to={`/dashboard/purchases/${encodeURIComponent(record.purchaseId)}/edit`} aria-label={`Edit purchase ${record.billNumber}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-[10px] font-medium text-white/55 transition hover:bg-[#2563EB]/[0.1] hover:text-[#2563EB]"><Edit3 size={13} />Edit</Link><button type="button" disabled={deletingId === record.purchaseId} onClick={() => void deletePurchase(record)} aria-label={`Delete purchase ${record.billNumber}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-[10px] font-medium text-white/55 transition hover:bg-[#e58b7e]/[0.1] hover:text-[#f0a297] disabled:opacity-40"><Trash2 size={13} />Delete</button></div></td>
              </tr>)}</tbody>
            </table>
          </div>
          <TablePagination page={purchasePagination.page} pageCount={purchasePagination.pageCount} pageSize={purchasePagination.pageSize} totalItems={purchasePagination.totalItems} onPageChange={purchasePagination.setPage} onPageSizeChange={purchasePagination.setPageSize} />
        </div>
        </> : <div className="rounded-[16px] border border-dashed border-white/[0.1] bg-[#020B1F]/60 px-5 py-10 text-center"><h2 className="text-[13px] font-semibold">No purchases in this date range</h2><p className="mt-2 text-[11px] text-white/40">Adjust the dates or clear the filter to see all purchases.</p></div>}
        </>
      ) : (
        <div className="flex min-h-[300px] flex-col items-center justify-center rounded-[18px] border border-dashed border-white/[0.1] bg-[#020B1F]/60 px-5 text-center">
          <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-white/[0.08] bg-white/[0.025] text-[#2563EB]"><ShoppingCart size={20} /></div>
          <h2 className="text-[14px] font-semibold">No purchases yet</h2>
          <p className="mt-2 max-w-[320px] text-[11px] leading-5 text-white/40">Record a vendor purchase to send it to an administrator for approval.</p>
          <Link to="/dashboard/purchases/new" className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[10px] font-semibold text-white transition hover:bg-[#2563EB]/90"><Plus size={14} /> Add first purchase</Link>
        </div>
      )}
    </div>
  );
}

function PurchaseDetail() {
  const location = useLocation();
  const navigate = useNavigate();
  const purchaseId = decodeURIComponent(location.pathname.split("/").pop() ?? "");
  const [purchase, setPurchase] = useState<PurchaseRecord | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadPurchase() {
      try {
        const response = await fetch("/api/inventory/purchases", { credentials: "same-origin" });
        if (response.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        const result = await response.json() as PurchaseRecord[] | { message?: string };
        if (!response.ok) throw new Error(!Array.isArray(result) && result.message ? result.message : "Couldn't load this purchase order.");
        if (active) setPurchase((result as PurchaseRecord[]).find((record) => record.purchaseId === purchaseId) ?? null);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load this purchase order.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadPurchase();
    return () => { active = false; };
  }, [navigate, purchaseId]);

  return (
    <div className="mx-auto max-w-[1100px]">
      <Link to="/dashboard/purchases" className="inline-flex items-center gap-2 text-[11px] font-medium text-white/45 transition hover:text-white"><ArrowLeft size={14} /> Back to Purchases</Link>
      {loading ? <div className="mt-6 flex min-h-[220px] items-center justify-center rounded-[18px] border border-white/[0.07] bg-[#020B1F]"><LoaderCircle size={20} className="animate-spin text-[#2563EB]" /></div> : error ? <p role="alert" className="mt-6 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p> : !purchase ? <div className="mt-6 rounded-[16px] border border-dashed border-white/[0.1] bg-[#020B1F]/60 px-5 py-10 text-center"><h1 className="text-[14px] font-semibold">Purchase order not found</h1><p className="mt-2 text-[11px] text-white/40">This purchase may have been removed or is not available to your account.</p></div> : (
        <>
          <div className="mb-6 mt-6 flex flex-wrap items-end justify-between gap-4">
            <div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Purchase order</p><h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">Bill {purchase.billNumber}</h1><p className="mt-2 font-mono text-[10px] text-white/40">{purchase.purchaseId}</p></div>
            <div className="flex items-center gap-3"><span className={`inline-flex rounded-full border px-3 py-1.5 text-[10px] capitalize ${statusClasses[purchase.status]}`}>{purchase.status}</span><Link to={`/dashboard/purchases/${encodeURIComponent(purchase.purchaseId)}/edit`} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]/90"><Edit3 size={14} /> Edit order</Link></div>
          </div>
          <div className="mb-5 grid gap-3 rounded-[16px] border border-white/[0.07] bg-[#020B1F] p-4 sm:grid-cols-2 xl:grid-cols-4">
            <div><p className="text-[9px] font-semibold uppercase tracking-wide text-white/35">Date &amp; time</p><p className="mt-1.5 text-[11px] text-white/75">{new Date(purchase.purchaseDate).toLocaleString()}</p></div>
            <div><p className="text-[9px] font-semibold uppercase tracking-wide text-white/35">Vendor</p><p className="mt-1.5 text-[11px] text-white/75">{purchase.vendorName}</p></div>
            <div><p className="text-[9px] font-semibold uppercase tracking-wide text-white/35">Warehouse</p><p className="mt-1.5 text-[11px] text-white/75">{purchase.storeName}</p></div>
            <div><p className="text-[9px] font-semibold uppercase tracking-wide text-white/35">Total quantity / weight</p><p className="mt-1.5 font-mono text-[11px] text-white/75">{formatQuantity(purchase.totalQuantity)} pcs · {formatWeight(purchase.totalWeightKg)} kg</p></div>
          </div>
          <div className="overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F]">
            <div className="border-b border-white/[0.07] px-4 py-3.5"><h2 className="text-[11px] font-semibold">Products in this order</h2></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left"><thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.14em] text-white/35"><th className="px-4 py-3">Product</th><th className="px-4 py-3">Variation</th><th className="px-4 py-3">Cartons</th><th className="px-4 py-3">Extra qty</th><th className="px-4 py-3">Total qty</th><th className="px-4 py-3">Unit price</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Weight</th></tr></thead><tbody>{purchase.items.map((item) => <tr key={`${item.productId}-${item.variation}`} className="border-b border-white/[0.045] last:border-0"><td className="px-4 py-3.5 text-[10px] text-white/75">{item.name}</td><td className="px-4 py-3.5 text-[10px] text-white/60">{item.variation}</td><td className="px-4 py-3.5 font-mono text-[10px] text-white/65">{formatQuantity(item.cartons)}</td><td className="px-4 py-3.5 font-mono text-[10px] text-white/65">{formatQuantity(item.extraQuantity)}</td><td className="px-4 py-3.5 font-mono text-[10px] text-[#2563EB]">{formatQuantity(item.totalQuantity)}</td><td className="px-4 py-3.5 font-mono text-[10px] text-white/65">{item.unitPrice === undefined ? "—" : formatAmount(item.unitPrice)}</td><td className="px-4 py-3.5 font-mono text-[10px] text-white/65">{purchaseLineAmount(item) === null ? "—" : formatAmount(purchaseLineAmount(item)!)}</td><td className="px-4 py-3.5 font-mono text-[10px] text-white/65">{formatWeight(item.totalWeightKg)} kg</td></tr>)}</tbody></table></div>
            <div className="flex flex-wrap justify-end gap-x-8 gap-y-2 border-t border-white/[0.07] px-4 py-4 text-[11px]"><span className="text-white/45">Total quantity <strong className="ml-2 font-mono text-[#2563EB]">{formatQuantity(purchase.totalQuantity)}</strong></span><span className="text-white/45">Total weight <strong className="ml-2 font-mono text-white/75">{formatWeight(purchase.totalWeightKg)} kg</strong></span><span className="text-white/45">Total amount <strong className="ml-2 font-mono text-[#2563EB]">{purchaseAmount(purchase) === null ? "—" : formatAmount(purchaseAmount(purchase)!)}</strong></span></div>
          </div>
        </>
      )}
    </div>
  );
}

function PurchaseForm() {
  const navigate = useNavigate();
  const location = useLocation();
  const isEditPage = location.pathname.endsWith("/edit");
  const purchasePathParts = location.pathname.split("/");
  const purchaseId = isEditPage ? decodeURIComponent(purchasePathParts[purchasePathParts.length - 2] ?? "") : "";
  const [stores, setStores] = useState<Store[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [variationOptions, setVariationOptions] = useState<string[]>([]);
  const [refreshingProducts, setRefreshingProducts] = useState(false);
  const [vendors, setVendors] = useState<string[]>([]);
  const [lockedStoreId, setLockedStoreId] = useState("");
  const [storeId, setStoreId] = useState("");
  const [vendorName, setVendorName] = useState("");
  const [newVendorName, setNewVendorName] = useState("");
  const [addingVendor, setAddingVendor] = useState(false);
  const [billNumber, setBillNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(currentLocalDateTime);
  const purchaseDateInputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<DraftRow[]>([newDraftRow()]);
  const [activeSearchRowId, setActiveSearchRowId] = useState("");
  const [pendingImages, setPendingImages] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingPurchaseStatus, setEditingPurchaseStatus] = useState<PurchaseRecord["status"] | null>(null);

  useEffect(() => {
    let active = true;
    async function loadForm() {
      try {
        const [meResponse, storesResponse, productsResponse, optionsResponse] = await Promise.all([
          fetch("/api/auth/me", { credentials: "same-origin" }),
          fetch("/api/inventory/stores", { credentials: "same-origin" }),
          fetch("/api/inventory/products", { credentials: "same-origin" }),
          fetch("/api/inventory/options", { credentials: "same-origin" }),
        ]);
        const purchasesResponse = isEditPage ? await fetch("/api/inventory/purchases", { credentials: "same-origin" }) : null;
        if ([meResponse, storesResponse, productsResponse, optionsResponse].some((response) => response.status === 401) || purchasesResponse?.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        if (!storesResponse.ok || !productsResponse.ok || !optionsResponse.ok || (purchasesResponse && !purchasesResponse.ok)) throw new Error("Couldn't load the purchase form. Please try again.");
        const me = await meResponse.json() as { role?: string; storeId?: string };
        const loadedStores = await storesResponse.json() as Store[];
        const allProducts = await productsResponse.json() as Product[];
        const options = await optionsResponse.json() as Option[];
        const existingPurchase = purchasesResponse ? (await purchasesResponse.json() as PurchaseRecord[]).find((purchase) => purchase.purchaseId === purchaseId) : undefined;
        if (isEditPage && !existingPurchase) throw new Error("Purchase record not found.");
        if (!active) return;
        const availableProducts = allProducts;
        const lockedId = me.role !== "admin" && me.storeId ? me.storeId : "";
        setStores(lockedId ? loadedStores.filter((store) => store.storeId === lockedId) : loadedStores);
        setLockedStoreId(lockedId);
        setStoreId(existingPurchase?.storeId ?? (lockedId || (loadedStores.length === 1 ? loadedStores[0].storeId : "")));
        setVendors([...new Set([...options.filter((option) => option.kind === "vendor").map((option) => option.value), ...(existingPurchase ? [existingPurchase.vendorName] : [])])]);
        setVariationOptions([...new Set(options.filter((option) => option.kind === "variation").map((option) => option.value))].sort((a, b) => a.localeCompare(b)));
        setProducts(availableProducts);
        const availableProductsById = new Map(availableProducts.map((product) => [product.productId, product]));
        setRows(existingPurchase ? existingPurchase.items.map((item) => ({ rowId: crypto.randomUUID(), searchTerm: item.name, category: availableProductsById.get(item.productId)?.category ?? "", productName: item.name, baseProductId: item.productId, productId: item.productId, variation: item.variation, quantity: String(item.totalQuantity), unitPrice: String(item.unitPrice ?? availableProductsById.get(item.productId)?.price ?? 0) })) : [newDraftRow()]);
        if (existingPurchase) {
          setVendorName(existingPurchase.vendorName);
          setBillNumber(existingPurchase.billNumber);
          setPurchaseDate(localDateTimeValue(existingPurchase.purchaseDate));
          setEditingPurchaseStatus(existingPurchase.status);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load the purchase form.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadForm();
    return () => { active = false; };
  }, [isEditPage, navigate, purchaseId]);

  const productsById = useMemo(() => new Map(products.map((product) => [product.productId, product])), [products]);
  const calculatedRows = useMemo(() => rows.map((row) => {
    const product = productsById.get(row.productId || row.baseProductId);
    const selected = Boolean(row.productId || (row.baseProductId && row.variation));
    const totalQuantity = selected ? quantityValue(row.quantity) : 0;
    const unitPrice = quantityValue(row.unitPrice);
    const lineAmount = Math.round(totalQuantity * unitPrice * 100) / 100;
    const weightGrams = row.productId ? product?.weightGrams ?? 0 : weightForVariation(row.variation, product?.weightGrams ?? 0);
    return { ...row, product, totalQuantity, totalWeightKg: totalQuantity * weightGrams / 1000, unitPrice, lineAmount, selected };
  }), [rows, productsById]);
  const totalQuantity = calculatedRows.reduce((total, row) => total + row.totalQuantity, 0);
  const totalWeightKg = calculatedRows.reduce((total, row) => total + row.totalWeightKg, 0);
  const totalAmount = Math.round(calculatedRows.reduce((total, row) => total + row.lineAmount, 0) * 100) / 100;
  const categories = [...new Set(products.map((product) => product.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const selectedProductIds = new Set(rows.map((row) => row.productId).filter(Boolean));

  function variationAlreadySelected(rowId: string, productName: string, category: string, variation: string) {
    const normalizedVariation = variation.toLocaleLowerCase();
    return rows.some((row) => row.rowId !== rowId && row.productName === productName && row.category === category && row.variation.toLocaleLowerCase() === normalizedVariation);
  }

  function matchingProductGroups(row: Pick<DraftRow, "searchTerm" | "category" | "productId">) {
    const query = row.searchTerm.trim().toLocaleLowerCase();
    const matches = products.filter((product) =>
      (!row.category || product.category === row.category) &&
      (!query || `${product.name} ${product.category} ${product.variation}`.toLocaleLowerCase().includes(query))
    );
    return [...new Map(matches.map((product) => [`${product.name}\u0000${product.category}`, product])).values()];
  }

  function variationsForRow(row: Pick<DraftRow, "productName" | "category">) {
    const catalogVariations = products.filter((product) => product.name === row.productName && (!row.category || product.category === row.category)).map((product) => product.variation).filter(Boolean);
    const availableVariations = isEditPage ? catalogVariations : [...variationOptions, ...catalogVariations];
    return [...new Set(availableVariations)].sort((a, b) => a.localeCompare(b));
  }

  function updateRow(rowId: string, changes: Partial<DraftRow>) {
    setRows((current) => current.map((row) => row.rowId === rowId ? { ...row, ...changes } : row));
  }

  function chooseProductGroup(row: Pick<DraftRow, "rowId" | "productId">, product: Product) {
    const availableVariations = products.filter((item) => item.name === product.name && item.category === product.category && !variationAlreadySelected(row.rowId, item.name, item.category, item.variation));
    const availableOptions = isEditPage ? [] : variationOptions.filter((variation) => !variationAlreadySelected(row.rowId, product.name, product.category, variation));
    const singleVariation = availableVariations.length === 1 ? availableVariations[0].variation : availableVariations.length === 0 && availableOptions.length === 1 ? availableOptions[0] : "";
    const existingVariation = availableVariations.find((item) => item.variation === singleVariation);
    updateRow(row.rowId, {
      searchTerm: product.name,
      productName: product.name,
      category: product.category,
      baseProductId: existingVariation?.productId ?? product.productId,
      productId: existingVariation?.productId ?? "",
      variation: singleVariation,
      unitPrice: existingVariation ? String(existingVariation.price) : singleVariation ? String(product.price) : "",
      quantity: "",
    });
    setActiveSearchRowId("");
  }

  function chooseVariation(rowId: string, variation: string) {
    const row = rows.find((item) => item.rowId === rowId);
    if (!row || variationAlreadySelected(rowId, row.productName, row.category, variation)) return;
    const existingProduct = products.find((product) => product.name === row.productName && product.category === row.category && product.variation === variation);
    const baseProduct = productsById.get(row.baseProductId);
    updateRow(rowId, {
      productId: existingProduct?.productId ?? "",
      variation,
      unitPrice: String(existingProduct?.price ?? baseProduct?.price ?? 0),
      quantity: "",
    });
  }

  async function refreshProductCatalog() {
    setRefreshingProducts(true);
    setError("");
    try {
      const [productsResponse, optionsResponse] = await Promise.all([
        fetch("/api/inventory/products", { credentials: "same-origin" }),
        fetch("/api/inventory/options", { credentials: "same-origin" }),
      ]);
      if (productsResponse.status === 401 || optionsResponse.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!productsResponse.ok || !optionsResponse.ok) throw new Error("Couldn't refresh products. Please try again.");
      const [loadedProducts, options] = await Promise.all([productsResponse.json() as Promise<Product[]>, optionsResponse.json() as Promise<Option[]>]);
      setProducts(loadedProducts);
      setVariationOptions([...new Set(options.filter((option) => option.kind === "variation").map((option) => option.value))].sort((a, b) => a.localeCompare(b)));
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "Couldn't refresh products.");
    } finally {
      setRefreshingProducts(false);
    }
  }

  async function addVendor() {
    const value = newVendorName.trim();
    if (!value) return;
    setError("");
    setAddingVendor(true);
    try {
      const response = await fetch("/api/inventory/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ kind: "vendor", value }),
      });
      const result = await response.json() as { value?: string; message?: string };
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't add the vendor.");
      const savedName = result.value ?? value;
      setVendors((current) => [...current.filter((name) => name !== savedName), savedName].sort((a, b) => a.localeCompare(b)));
      setVendorName(savedName);
      setNewVendorName("");
    } catch (vendorError) {
      setError(vendorError instanceof Error ? vendorError.message : "Couldn't add the vendor.");
    } finally {
      setAddingVendor(false);
    }
  }

  async function savePurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (rows.some((row) => !(row.productId || (row.baseProductId && row.variation)) || quantityValue(row.quantity) < 1 || !Number.isFinite(Number(row.unitPrice)))) {
      setError("Choose a variation and enter a quantity for every product row.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(isEditPage ? `/api/inventory/purchases/${encodeURIComponent(purchaseId)}` : "/api/inventory/purchases", {
        method: isEditPage ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          storeId,
          vendorName,
          billNumber,
          purchaseDate: new Date(purchaseDate).toISOString(),
          items: rows.map((row) => {
            const quantity = quantityValue(row.quantity);
            const productId = row.productId || row.baseProductId;
            const product = productsById.get(productId)!;
            const unitsPerCarton = product.unitsPerCarton;
            return {
              productId,
              cartons: Math.floor(quantity / unitsPerCarton),
              extraQuantity: quantity % unitsPerCarton,
              unitPrice: quantityValue(row.unitPrice),
              ...(!row.productId ? { newVariation: { variation: row.variation, weightGrams: weightForVariation(row.variation, product.weightGrams) } } : {}),
            };
          }),
        }),
      });
      const result = await response.json() as { message?: string; purchaseId?: string };
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't save the purchase.");
      const savedPurchaseId = isEditPage ? purchaseId : result.purchaseId!;
      const failedImages = await uploadImageFiles(`/api/inventory/purchases/${encodeURIComponent(savedPurchaseId)}/images`, pendingImages);
      if (failedImages.length) window.alert(`Purchase saved, but these images could not be uploaded: ${failedImages.join(", ")}`);
      navigate("/dashboard/purchases", { replace: true });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Couldn't save the purchase.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1100px]">
      <Link to="/dashboard/purchases" className="inline-flex items-center gap-2 text-[11px] font-medium text-white/45 transition hover:text-white"><ArrowLeft size={14} /> Back to Purchases</Link>
      <div className="mb-7 mt-6">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Stock in</p>
        <h1 className="mt-2 font-sans text-[27px] font-semibold tracking-[-0.045em] sm:text-[34px]">{isEditPage ? "Edit Purchase" : "Add Purchase"}</h1>
        <p className="mt-2 text-[12px] text-white/40">{editingPurchaseStatus === "confirmed" ? "Saving changes will immediately recalculate warehouse stock and record the correction." : editingPurchaseStatus === "rejected" ? "Saving this purchase will resubmit it for administrator approval." : "The purchase stays pending until an administrator confirms it and adds the stock."}</p>
      </div>
      {loading ? <div className="flex min-h-[220px] items-center justify-center rounded-[20px] border border-white/[0.08] bg-[#020B1F]"><LoaderCircle size={20} className="animate-spin text-[#2563EB]" /></div> : (
        <form onSubmit={savePurchase} className="rounded-[20px] border border-white/[0.08] bg-[#020B1F] p-4 sm:p-7">
          <div className="mb-6 border-b border-white/[0.07] pb-4"><h2 className="text-[13px] font-semibold">Purchase details</h2><p className="mt-1 text-[10px] text-white/35">Select the warehouse, vendor and bill information.</p></div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="purchaseStore" className={labelClass}>Store / Warehouse <span className="text-[#F5C15D]">*</span></label>
              <select id="purchaseStore" required value={storeId} onChange={(event) => setStoreId(event.target.value)} disabled={Boolean(lockedStoreId) || stores.length === 1} className={`${inputClass} appearance-none disabled:opacity-60`}>
                <option value="" disabled>Select store/warehouse</option>
                {stores.map((store) => <option key={store.storeId} value={store.storeId}>{store.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="purchaseVendor" className={labelClass}>Vendor name <span className="text-[#F5C15D]">*</span></label>
              <select id="purchaseVendor" required value={vendorName} onChange={(event) => setVendorName(event.target.value)} className={`${inputClass} appearance-none`}>
                <option value="" disabled>{vendors.length ? "Select vendor" : "No vendors yet — add one below"}</option>
                {vendors.map((vendor) => <option key={vendor} value={vendor}>{vendor}</option>)}
              </select>
              <div className="mt-2 flex gap-2">
                <input aria-label="New vendor name" maxLength={40} value={newVendorName} onChange={(event) => setNewVendorName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void addVendor(); } }} placeholder="Create a new vendor" className={`${inputClass} h-10 min-w-0`} />
                <button type="button" disabled={addingVendor || !newVendorName.trim()} onClick={() => void addVendor()} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[#2563EB]/30 px-3 text-[10px] font-semibold text-[#2563EB] transition hover:bg-[#2563EB]/[0.06] disabled:opacity-40"><Plus size={13} /> {addingVendor ? "Adding…" : "Add vendor"}</button>
              </div>
            </div>
            <div>
              <label htmlFor="purchaseBill" className={labelClass}>Bill / invoice number <span className="text-[#F5C15D]">*</span></label>
              <input id="purchaseBill" required maxLength={80} value={billNumber} onChange={(event) => setBillNumber(event.target.value)} placeholder="Enter bill or invoice number" className={inputClass} />
            </div>
            <div>
              <label htmlFor="purchaseDateTime" className={labelClass}>Purchase date &amp; time <span className="text-[#F5C15D]">*</span></label>
              <div className="relative"><input ref={purchaseDateInputRef} id="purchaseDateTime" required type="datetime-local" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} className={`${inputClass} pr-10`} /><button type="button" aria-label="Open date and time picker" title="Open calendar" onClick={() => purchaseDateInputRef.current?.showPicker()} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-white/45 transition hover:bg-white/[0.06] hover:text-[#2563EB]"><CalendarClock size={15} /></button></div>
              <p className="mt-1.5 text-[10px] text-white/30">Defaults to now; change date and time if needed.</p>
            </div>
          </div>
          {!products.length && <p className="mt-5 rounded-xl border border-[#F5C15D]/20 bg-[#F5C15D]/[0.06] px-3.5 py-3 text-[11px] text-[#F5C15D]">No products are available yet.</p>}
          <div className="mt-7 border-t border-white/[0.07] pt-6">
            <div className="mb-4"><h2 className="text-[13px] font-semibold">Products purchased</h2><p className="mt-1 text-[10px] text-white/35">Search products, select a category and variation, then enter the purchase price and quantity.</p></div>
            <div className="space-y-3">
              {calculatedRows.map((row, index) => <article key={row.rowId} className="rounded-xl border border-white/[0.07] bg-[#020B1F] p-3.5 sm:p-4">
                <div className="mb-4 flex items-center justify-between"><p className="text-[11px] font-semibold text-white/65">Product {index + 1}</p>{rows.length > 1 && <button type="button" onClick={() => setRows((current) => current.filter((item) => item.rowId !== row.rowId))} aria-label={`Remove product ${index + 1}`} className="grid h-9 w-9 place-items-center rounded-lg text-white/40 transition hover:bg-[#e58b7e]/[0.1] hover:text-[#f0a297]"><Trash2 size={14} /></button>}</div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
                  <div className="relative xl:col-span-2">
                    <label htmlFor={`purchase-product-search-${row.rowId}`} className={labelClass}>Search product</label>
                    <div className="flex gap-1.5"><div className="relative min-w-0 flex-1"><Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/30" /><input id={`purchase-product-search-${row.rowId}`} role="combobox" aria-expanded={activeSearchRowId === row.rowId} aria-controls={`purchase-product-options-${row.rowId}`} autoComplete="off" value={row.searchTerm} onFocus={() => setActiveSearchRowId(row.rowId)} onBlur={() => setActiveSearchRowId("")} onChange={(event) => { updateRow(row.rowId, { searchTerm: event.target.value, productName: "", baseProductId: "", productId: "", variation: "", unitPrice: "", quantity: "" }); setActiveSearchRowId(row.rowId); }} placeholder="Type product name" className={`${inputClass} pl-9`} /></div><button type="button" aria-label="Refresh products and variations" title="Refresh products" disabled={refreshingProducts} onClick={() => void refreshProductCatalog()} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/[0.09] text-white/55 transition hover:border-[#2563EB]/40 hover:text-[#2563EB] disabled:opacity-40"><RefreshCw size={14} className={refreshingProducts ? "animate-spin" : ""} /></button></div>
                    {activeSearchRowId === row.rowId && <div id={`purchase-product-options-${row.rowId}`} role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-xl border border-white/[0.1] bg-[#071329] p-1 shadow-xl">{matchingProductGroups(row).slice(0, 12).map((product) => <button key={`${product.name}-${product.category}`} type="button" role="option" aria-selected={row.productName === product.name && row.category === product.category} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseProductGroup(row, product)} className="block w-full rounded-lg px-3 py-2 text-left text-[11px] text-white/75 transition hover:bg-white/[0.06]"><span className="block font-medium">{product.name}</span><span className="mt-0.5 block text-[9px] text-white/40">{product.category}</span></button>)}{matchingProductGroups(row).length === 0 && <p className="px-3 py-3 text-[10px] text-white/40">No matching products</p>}</div>}
                  </div>
                  <label className="text-[10px] font-medium text-white/50">Category<select aria-label={`Product ${index + 1} category`} value={row.category} onChange={(event) => updateRow(row.rowId, { category: event.target.value, searchTerm: "", productName: "", baseProductId: "", productId: "", variation: "", unitPrice: "", quantity: "" })} className={`${inputClass} mt-1.5 appearance-none`}><option value="">All categories</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
                  <label className="text-[10px] font-medium text-white/50">Variation<select aria-label={`Product ${index + 1} variation`} required value={row.variation} disabled={!row.productName} onChange={(event) => chooseVariation(row.rowId, event.target.value)} className={`${inputClass} mt-1.5 appearance-none disabled:opacity-50`}><option value="">{row.productName ? "Select variation" : "Select product first"}</option>{variationsForRow(row).map((variation) => <option key={variation} value={variation} disabled={variationAlreadySelected(row.rowId, row.productName, row.category, variation)}>{variation}</option>)}</select></label>
                  <label className="text-[10px] font-medium text-white/50">Price<input aria-label={`Product ${index + 1} purchase price`} required min="0" step="0.01" type="number" disabled={!(row.productId || (row.baseProductId && row.variation))} value={row.unitPrice} onChange={(event) => updateRow(row.rowId, { unitPrice: event.target.value })} className={`${inputClass} mt-1.5 disabled:opacity-50`} /></label>
                  <label className="text-[10px] font-medium text-white/50">Quantity<input aria-label={`Product ${index + 1} quantity`} required min="1" step="1" type="number" disabled={!(row.productId || (row.baseProductId && row.variation))} value={row.quantity} onChange={(event) => updateRow(row.rowId, { quantity: event.target.value })} placeholder="0" className={`${inputClass} mt-1.5 disabled:opacity-50`} /></label>
                  <div className="rounded-xl border border-[#2563EB]/20 bg-[#2563EB]/[0.05] px-3 py-2"><p className="text-[9px] font-medium text-white/45">Total amount</p><p className="mt-1.5 font-mono text-[12px] font-semibold text-[#2563EB]">{formatAmount(row.lineAmount)}</p></div>
                </div>
              </article>)}
            </div>
            <button type="button" onClick={() => setRows((current) => [...current, newDraftRow()])} className="mt-3 inline-flex h-10 items-center gap-2 rounded-xl border border-white/[0.09] px-3.5 text-[11px] font-medium text-white/65 transition hover:border-[#2563EB]/40 hover:text-[#2563EB]"><Plus size={14} /> Add Product</button>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Total quantity</p><p className="mt-1.5 font-mono text-[16px] font-semibold text-white/85">{formatQuantity(totalQuantity)} <span className="text-[10px] font-normal text-white/40">units</span></p></div>
              <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Total weight</p><p className="mt-1.5 font-mono text-[16px] font-semibold text-white/85">{formatWeight(totalWeightKg)} kg</p></div>
              <div className="rounded-xl border border-[#2563EB]/20 bg-[#2563EB]/[0.05] px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Total amount</p><p className="mt-1.5 font-mono text-[16px] font-semibold text-[#2563EB]">{formatAmount(totalAmount)}</p></div>
            </div>
          </div>
          <ImageAttachmentPicker files={pendingImages} onChange={setPendingImages} disabled={saving} />
          {error && <p role="alert" className="mt-5 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
          <div className="mt-7 flex flex-col-reverse justify-end gap-2 border-t border-white/[0.07] pt-5 sm:flex-row">
            <Link to="/dashboard/purchases" className="flex h-11 items-center justify-center rounded-xl border border-white/10 px-5 text-[11px] font-medium text-white/55 transition hover:bg-white/[0.04] hover:text-white">Cancel</Link>
            <button type="submit" disabled={saving || !storeId || !vendorName || !products.length || totalQuantity < 1} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]/90 disabled:cursor-not-allowed disabled:opacity-50">{saving ? <><LoaderCircle size={14} className="animate-spin" /> Saving…</> : <><ShoppingCart size={14} /> {isEditPage ? editingPurchaseStatus === "confirmed" ? "Save stock correction" : "Save changes and resubmit" : "Save & submit for approval"}</>}</button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function Purchases() {
  const location = useLocation();
  const isFormPage = location.pathname === "/dashboard/purchases/new" || location.pathname.endsWith("/edit");
  const isDetailPage = /^\/dashboard\/purchases\/[^/]+$/.test(location.pathname);
  return <InventoryLayout><section className="flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">{isFormPage ? <PurchaseForm /> : isDetailPage ? <PurchaseDetail /> : <PurchaseList />}</section></InventoryLayout>;
}
