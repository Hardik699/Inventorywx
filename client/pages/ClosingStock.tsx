import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CalendarClock, ClipboardCheck, CirclePlus, LoaderCircle, MapPin, Pencil, Plus, Trash2, X } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { confirmWithPassword } from "@/components/DeletePasswordGate";
import { TablePagination, usePagination } from "@/components/TablePagination";
import ImageAttachmentPicker from "@/components/ImageAttachmentPicker";
import { uploadImageFiles } from "@/lib/imageUpload";

type Store = { storeId: string; name: string; address: string };
type Product = { productId: string; name: string; variation: string; unitsPerCarton: number; unit: string; weightGrams: number; addToTemplate?: boolean };
type ClosingStockLine = {
  productId: string;
  name: string;
  variation: string;
  cartons: number;
  extraQuantity: number;
  testingQuantity?: number;
  unitsPerCarton: number;
  weightGrams: number;
  totalQuantity: number;
  totalWeightKg: number;
};
type ClosingStockRecord = {
  closingStockId: string;
  storeId: string;
  storeName: string;
  closingDate: string;
  recordedBy: string;
  items: ClosingStockLine[];
  totalQuantity: number;
  totalWeightKg: number;
  status?: "pending" | "confirmed" | "rejected";
};
type DraftRow = { productId: string; cartons: string; extraQuantity: string; testingQuantity: string };
type StockMovementRow = { productId: string; name: string; variationName: string; unit: string; weightGrams: number; openingQuantity: number; receivedQuantity: number; sentQuantity: number };
type TransferChallanDetail = {
  transferId: string;
  fromStoreName: string;
  toStoreName: string;
  transferDate: string;
  challanNumber: string;
  items: { productId: string; name: string; variation: string; cartons: number; extraQuantity: number; totalQuantity: number; totalWeightKg: number }[];
  totalQuantity: number;
  totalWeightKg: number;
};
type StockMovementSummary = { rows: StockMovementRow[]; receivedChallans: TransferChallanDetail[]; sentChallans: TransferChallanDetail[] };

const inputClass = "h-11 w-full rounded-xl border border-white/[0.09] bg-[#020B1F] px-3 text-[12px] text-[#F1F5F9] outline-none transition placeholder:text-white/25 focus:border-[#2563EB]/60 focus:ring-4 focus:ring-[#2563EB]/[0.08]";
const labelClass = "mb-2 block text-[11px] font-semibold text-white/65";

function currentLocalDateTime() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function quantityValue(value: string) {
  return value === "" ? 0 : Math.max(0, Number(value));
}

function localDateTime(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function localDateKey(value: string) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function currentLocalDateKey() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const formatQuantity = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
const formatWeight = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(value);

function ChallanDetailsDialog({ challan, onClose }: { challan: TransferChallanDetail; onClose: () => void }) {
  const pagination = usePagination(challan.items);
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#020B1F]/70 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="closingChallanTitle" className="max-h-[85vh] w-full max-w-[620px] overflow-y-auto rounded-[18px] border border-white/[0.1] bg-[#020B1F] p-5 shadow-2xl">
      <div className="flex items-start justify-between gap-4"><div><p className="text-[9px] font-semibold uppercase tracking-[0.15em] text-[#2563EB]">Stock transfer</p><h2 id="closingChallanTitle" className="mt-1 text-[18px] font-semibold">Challan {challan.challanNumber}</h2><p className="mt-1 text-[10px] text-white/45">{new Date(challan.transferDate).toLocaleString()}</p></div><button type="button" aria-label="Close challan details" onClick={onClose} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-white/45 hover:bg-white/[0.06] hover:text-white"><X size={16} /></button></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-white/[0.07] p-3"><p className="text-[9px] uppercase tracking-wide text-white/35">From</p><p className="mt-1 text-[11px] text-white/80">{challan.fromStoreName}</p></div><div className="rounded-xl border border-white/[0.07] p-3"><p className="text-[9px] uppercase tracking-wide text-white/35">To</p><p className="mt-1 text-[11px] text-white/80">{challan.toStoreName}</p></div></div>
      <div className="mt-5 overflow-hidden rounded-xl border border-white/[0.07]"><div className="overflow-x-auto"><table className="w-full min-w-[460px] text-left"><thead><tr className="border-b border-white/[0.07] text-[9px] uppercase tracking-wide text-white/35"><th className="px-3 py-2.5">Product</th><th className="px-3 py-2.5">Cartons</th><th className="px-3 py-2.5">Extra</th><th className="px-3 py-2.5">Total qty</th><th className="px-3 py-2.5">Weight</th></tr></thead><tbody>{pagination.pagedItems.map((item) => <tr key={item.productId} className="border-b border-white/[0.045] last:border-0"><td className="px-3 py-3 text-[10px] text-white/75">{item.name}<span className="mt-0.5 block text-[9px] text-white/35">{item.variation}</span></td><td className="px-3 py-3 font-mono text-[10px] text-white/65">{item.cartons}</td><td className="px-3 py-3 font-mono text-[10px] text-white/65">{item.extraQuantity}</td><td className="px-3 py-3 font-mono text-[10px] text-white/65">{formatQuantity(item.totalQuantity)}</td><td className="px-3 py-3 font-mono text-[10px] text-white/65">{formatWeight(item.totalWeightKg)} kg</td></tr>)}</tbody></table></div><TablePagination page={pagination.page} pageCount={pagination.pageCount} pageSize={pagination.pageSize} totalItems={pagination.totalItems} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} /></div>
      <div className="mt-4 flex flex-wrap justify-end gap-x-6 gap-y-2 text-[10px] text-white/55"><span>Total quantity: <strong className="font-mono text-white/85">{formatQuantity(challan.totalQuantity)}</strong></span><span>Total weight: <strong className="font-mono text-white/85">{formatWeight(challan.totalWeightKg)} kg</strong></span></div>
    </section>
  </div>;
}

function canManageClosingStock(record: ClosingStockRecord, isAdmin: boolean, canEdit: boolean) {
  return canEdit && ((record.status ?? "confirmed") !== "confirmed" || isAdmin);
}

function ClosingStockDetail({ record, isAdmin, canEdit, reviewing, deleting, onReview, onDelete }: { record: ClosingStockRecord; isAdmin: boolean; canEdit: boolean; reviewing: boolean; deleting: boolean; onReview: (decision: "confirm" | "reject") => void; onDelete: () => void }) {
  const isPending = record.status === "pending";
  const canManage = canManageClosingStock(record, isAdmin, canEdit);
  const status = record.status ?? "confirmed";
  const statusClass = status === "pending" ? "border-[#F5C15D]/25 bg-[#F5C15D]/[0.07] text-[#F5C15D]" : status === "rejected" ? "border-[#e58b7e]/25 bg-[#e58b7e]/[0.07] text-[#f0a297]" : "border-[#2563EB]/25 bg-[#2563EB]/[0.07] text-[#2563EB]";

  return <div className="mx-auto max-w-[1100px]">
    <Link to="/dashboard/closing-stock" className="inline-flex items-center gap-2 text-[11px] font-medium text-white/45 transition hover:text-white"><ArrowLeft size={14} /> Back to Closing Stock</Link>
    <div className="mb-7 mt-6 flex flex-wrap items-start justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Inventory count</p><h1 className="mt-2 font-sans text-[27px] font-semibold tracking-[-0.045em] sm:text-[34px]">Closing Stock Details</h1><p className="mt-2 text-[12px] text-white/40">Full record for {record.closingStockId}.</p></div><div className="flex flex-wrap gap-2">{canManage && <><Link to={`/dashboard/closing-stock/${encodeURIComponent(record.closingStockId)}/edit`} className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 px-3.5 text-[10px] font-medium text-white/65 transition hover:bg-white/[0.04]"><Pencil size={13} /> Edit</Link></>}{isAdmin && isPending && <><button type="button" disabled={reviewing} onClick={() => onReview("confirm")} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-3.5 text-[10px] font-semibold text-white disabled:opacity-50"><ClipboardCheck size={13} /> Confirm</button><button type="button" disabled={reviewing} onClick={() => onReview("reject")} className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#e58b7e]/30 px-3.5 text-[10px] font-semibold text-[#f0a297] disabled:opacity-50"><X size={13} /> Reject</button></>}{isAdmin && <button type="button" disabled={deleting} onClick={onDelete} className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#e58b7e]/30 px-3.5 text-[10px] font-semibold text-[#f0a297] transition hover:bg-[#e58b7e]/10 disabled:opacity-50"><Trash2 size={13} /> {deleting ? "Deleting…" : "Delete"}</button>}</div></div>
    <section className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] p-4"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Closing date &amp; time</p><p className="mt-2 text-[11px] text-white/80">{new Date(record.closingDate).toLocaleString()}</p></div>
      <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] p-4"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Store / warehouse</p><p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-white/80"><MapPin size={12} className="text-white/35" />{record.storeName}</p></div>
      <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] p-4"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Recorded by</p><p className="mt-2 text-[11px] text-white/80">{record.recordedBy}</p></div>
      <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] p-4"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Status</p><span className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-[10px] capitalize ${statusClass}`}>{status}</span></div>
    </section>
    <section className="overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F]"><div className="border-b border-white/[0.07] px-4 py-4"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Closing Stock ID</p><p className="mt-1 font-mono text-[11px] text-[#2563EB]">{record.closingStockId}</p><h2 className="mt-5 text-[13px] font-semibold">Counted products</h2></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35"><th className="px-4 py-3">Product</th><th className="px-4 py-3">Variation</th><th className="px-4 py-3">Cartons</th><th className="px-4 py-3">Qty / carton</th><th className="px-4 py-3">Extra qty</th><th className="px-4 py-3">Total qty</th><th className="px-4 py-3">Weight</th></tr></thead><tbody>{record.items.map((item) => <tr key={item.productId} className="border-b border-white/[0.045] last:border-0"><td className="px-4 py-3.5 text-[10px] font-medium text-white/85">{item.name}</td><td className="px-4 py-3.5 text-[10px] text-white/60">{item.variation}</td><td className="px-4 py-3.5 font-mono text-[10px] text-white/65">{formatQuantity(item.cartons)}</td><td className="px-4 py-3.5 font-mono text-[10px] text-white/65">{formatQuantity(item.unitsPerCarton)}</td><td className="px-4 py-3.5 font-mono text-[10px] text-white/65">{formatQuantity(item.extraQuantity)}</td><td className="px-4 py-3.5 font-mono text-[10px] text-[#2563EB]">{formatQuantity(item.totalQuantity)} units</td><td className="px-4 py-3.5 font-mono text-[10px] text-white/65">{formatWeight(item.totalWeightKg)} kg</td></tr>)}</tbody></table></div><div className="flex flex-wrap justify-end gap-6 border-t border-white/[0.07] px-4 py-4 text-[10px] text-white/55"><span>Total quantity: <strong className="font-mono text-white/85">{formatQuantity(record.totalQuantity)} units</strong></span><span>Total weight: <strong className="font-mono text-white/85">{formatWeight(record.totalWeightKg)} kg</strong></span></div></section>
  </div>;
}

export default function ClosingStock() {
  const location = useLocation();
  const navigate = useNavigate();
  const { closingStockId: editClosingStockId } = useParams();
  const isAddPage = location.pathname === "/dashboard/closing-stock/new";
  const isEditPage = location.pathname.endsWith("/edit") && Boolean(editClosingStockId);
  const isDetailPage = Boolean(editClosingStockId) && !isEditPage && !isAddPage;
  const isFormPage = isAddPage || isEditPage;
  const [stores, setStores] = useState<Store[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [records, setRecords] = useState<ClosingStockRecord[]>([]);
  const [filterStoreId, setFilterStoreId] = useState("");
  const [filterDateStart, setFilterDateStart] = useState("");
  const [filterDateEnd, setFilterDateEnd] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [canEditClosing, setCanEditClosing] = useState(false);
  const [reviewingId, setReviewingId] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [closingStockId, setClosingStockId] = useState("");
  const [storeId, setStoreId] = useState("");
  const [closingDate, setClosingDate] = useState(currentLocalDateTime);
  const closingDateInputRef = useRef<HTMLInputElement>(null);
  const [recordedBy, setRecordedBy] = useState("");
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [movementSummary, setMovementSummary] = useState<StockMovementSummary | null>(null);
  const [selectedChallan, setSelectedChallan] = useState<TransferChallanDetail | null>(null);
  const [movementLoading, setMovementLoading] = useState(false);
  const [movementError, setMovementError] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pendingImages, setPendingImages] = useState<File[]>([]);

  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(true);
      try {
        const requests = isFormPage
          ? [
              fetch("/api/inventory/stores", { credentials: "same-origin" }),
              fetch("/api/inventory/products", { credentials: "same-origin" }),
              fetch(isEditPage ? "/api/inventory/closing-stocks" : "/api/inventory/closing-stocks/next-id", { credentials: "same-origin" }),
            ]
          : [fetch("/api/inventory/closing-stocks", { credentials: "same-origin" }), fetch("/api/auth/me", { credentials: "same-origin" }), fetch("/api/inventory/stores", { credentials: "same-origin" })];
        const responses = await Promise.all(requests);
        if (responses.some((response) => response.status === 401)) {
          navigate("/", { replace: true });
          return;
        }
        if (responses.some((response) => !response.ok)) throw new Error("Couldn't load closing stock. Please try again.");
        if (!active) return;
        if (isFormPage) {
          const loadedStores = await responses[0].json() as Store[];
          const allProducts = await responses[1].json() as Product[];
          setStores(loadedStores);
          if (loadedStores.length === 1) setStoreId(loadedStores[0].storeId);
          if (isEditPage && editClosingStockId) {
            const loadedRecords = await responses[2].json() as ClosingStockRecord[];
            const existingRecord = loadedRecords.find((record) => record.closingStockId === editClosingStockId);
            if (!existingRecord || existingRecord.status !== "pending") throw new Error("Only pending closing stock records can be edited.");
            setProducts(allProducts);
            setClosingStockId(existingRecord.closingStockId);
            setStoreId(existingRecord.storeId);
            setClosingDate(localDateTime(existingRecord.closingDate));
            setRecordedBy(existingRecord.recordedBy);
            const itemsByProduct = new Map(existingRecord.items.map((item) => [item.productId, item]));
            setRows(allProducts.map((product) => {
              const item = itemsByProduct.get(product.productId);
              return { productId: product.productId, cartons: String(item?.cartons ?? 0), extraQuantity: String(item?.extraQuantity ?? 0), testingQuantity: String(item?.testingQuantity ?? 0) };
            }));
          } else {
            const templateProducts = allProducts.filter((product) => product.addToTemplate === true);
            const idResult = await responses[2].json() as { closingStockId: string };
            setProducts(templateProducts);
            setClosingStockId(idResult.closingStockId);
            setRows(templateProducts.map((product) => ({ productId: product.productId, cartons: "0", extraQuantity: "0", testingQuantity: "0" })));
          }
        } else {
          const [loadedRecords, currentUser, loadedStores] = await Promise.all(responses.map((response) => response.json()));
          setRecords(loadedRecords as ClosingStockRecord[]);
          setIsAdmin((currentUser as { role?: string }).role === "admin");
          setCanEditClosing((currentUser as { canEditClosingStock?: boolean }).canEditClosingStock === true);
          setStores(loadedStores as Store[]);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load closing stock.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadData();
    return () => { active = false; };
  }, [isAddPage, isEditPage, isFormPage, editClosingStockId, navigate]);

  useEffect(() => {
    const dateKey = closingDate.slice(0, 10);
    if (!isFormPage || !storeId || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      setMovementSummary(null);
      setMovementLoading(false);
      setMovementError("");
      return;
    }
    if (dateKey > currentLocalDateKey()) {
      setMovementSummary(null);
      setMovementLoading(false);
      setMovementError("");
      return;
    }
    let active = true;
    async function loadMovementSummary() {
      setMovementLoading(true);
      setMovementError("");
      try {
        const params = new URLSearchParams({ storeId, dateStart: dateKey, dateEnd: dateKey, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
        const response = await fetch(`/api/inventory/reports/variation?${params}`, { credentials: "same-origin" });
        const result = await response.json() as { days?: StockMovementSummary[]; message?: string };
        if (response.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        if (!response.ok) throw new Error(result.message ?? "Couldn't load stock movements for this date.");
        if (active) setMovementSummary(result.days?.[0] ?? null);
      } catch (movementLoadError) {
        if (active) setMovementError(movementLoadError instanceof Error ? movementLoadError.message : "Couldn't load stock movements for this date.");
      } finally {
        if (active) setMovementLoading(false);
      }
    }
    void loadMovementSummary();
    return () => { active = false; };
  }, [closingDate, isFormPage, navigate, storeId]);

  const productsById = useMemo(() => new Map(products.map((product) => [product.productId, product])), [products]);
  const calculatedRows = useMemo(() => rows.map((row) => {
    const product = productsById.get(row.productId);
    const cartons = quantityValue(row.cartons);
    const extraQuantity = quantityValue(row.extraQuantity);
    const testingQuantity = quantityValue(row.testingQuantity);
    const countedQuantity = product ? cartons * product.unitsPerCarton + extraQuantity : 0;
    const totalQuantity = Math.max(0, countedQuantity - testingQuantity);
    return {
      ...row,
      product,
      cartons,
      extraQuantity,
      testingQuantity,
      countedQuantity,
      testingExceeds: testingQuantity > countedQuantity,
      totalQuantity,
      totalWeightKg: product ? totalQuantity * product.weightGrams / 1000 : 0,
    };
  }), [rows, productsById]);
  const hasInvalidTesting = calculatedRows.some((row) => row.testingExceeds);
  const totalQuantity = calculatedRows.reduce((total, row) => total + row.totalQuantity, 0);
  const totalWeightKg = calculatedRows.reduce((total, row) => total + row.totalWeightKg, 0);
  const filteredRecords = useMemo(() => records.filter((record) => {
    const dateKey = localDateKey(record.closingDate);
    const matchesStore = !filterStoreId || record.storeId === filterStoreId;
    const matchesStart = !filterDateStart || dateKey >= filterDateStart;
    const matchesEnd = !filterDateEnd || dateKey <= filterDateEnd;
    return matchesStore && matchesStart && matchesEnd;
  }), [records, filterStoreId, filterDateStart, filterDateEnd]);
  const invalidFilterRange = Boolean(filterDateStart && filterDateEnd && filterDateStart > filterDateEnd);
  const detailRecord = isDetailPage ? records.find((record) => record.closingStockId === editClosingStockId) : undefined;

  async function reviewClosingStock(closingStockId: string, decision: "confirm" | "reject") {
    setError("");
    setReviewingId(closingStockId);
    try {
      const response = await fetch(`/api/inventory/closing-stocks/${encodeURIComponent(closingStockId)}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ decision }),
      });
      const result = await response.json() as { message?: string; status?: "confirmed" | "rejected" };
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't review closing stock.");
      setRecords((current) => current.map((record) => record.closingStockId === closingStockId ? { ...record, status: result.status } : record));
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : "Couldn't review closing stock.");
    } finally {
      setReviewingId("");
    }
  }

  async function deleteClosingStock(closingStockId: string) {
    if (!(await confirmWithPassword(`Delete closing stock ${closingStockId}? This cannot be undone.`))) return;
    setError("");
    setDeletingId(closingStockId);
    try {
      const response = await fetch(`/api/inventory/closing-stocks/${encodeURIComponent(closingStockId)}`, { method: "DELETE", credentials: "same-origin" });
      const result = await response.json() as { message?: string };
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't delete closing stock.");
      setRecords((current) => current.filter((record) => record.closingStockId !== closingStockId));
      if (isDetailPage) navigate("/dashboard/closing-stock", { replace: true });
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Couldn't delete closing stock.");
    } finally {
      setDeletingId("");
    }
  }

  function updateRow(productId: string, field: "cartons" | "extraQuantity" | "testingQuantity", value: string) {
    setRows((current) => current.map((row) => row.productId === productId ? { ...row, [field]: value } : row));
  }

  async function saveClosingStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = await fetch(isEditPage && editClosingStockId ? `/api/inventory/closing-stocks/${encodeURIComponent(editClosingStockId)}` : "/api/inventory/closing-stocks", {
        method: isEditPage ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          closingStockId,
          storeId,
          closingDate: new Date(closingDate).toISOString(),
          recordedBy,
          items: rows.map((row) => ({ productId: row.productId, cartons: quantityValue(row.cartons), extraQuantity: quantityValue(row.extraQuantity), testingQuantity: quantityValue(row.testingQuantity) })),
        }),
      });
      const result = await response.json() as { message?: string };
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't save closing stock.");
      const failedImages = await uploadImageFiles(`/api/inventory/closing-stocks/${encodeURIComponent(closingStockId)}/images`, pendingImages);
      if (failedImages.length) window.alert(`Closing stock saved, but these images could not be uploaded: ${failedImages.join(", ")}`);
      navigate("/dashboard/closing-stock", { replace: true });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Couldn't save closing stock.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <InventoryLayout>
      <section className="flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        {isFormPage ? (
          <div className="mx-auto max-w-[1100px]">
            <Link to="/dashboard/closing-stock" className="inline-flex items-center gap-2 text-[11px] font-medium text-white/45 transition hover:text-white"><ArrowLeft size={14} /> Back to Closing Stock</Link>
            <div className="mb-7 mt-6 flex flex-wrap items-start justify-between gap-4">
              <div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Inventory count</p><h1 className="mt-2 font-sans text-[27px] font-semibold tracking-[-0.045em] sm:text-[34px]">{isEditPage ? "Edit Closing Stock" : "Add Closing Stock"}</h1><p className="mt-2 text-[12px] text-white/40">{isEditPage ? "Update this pending closing stock submission." : "New closing stock stays pending until an administrator confirms it."}</p></div>
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2"><p className="text-[9px] uppercase tracking-[0.15em] text-white/35">Closing Stock ID</p><p className="mt-1 font-mono text-[11px] text-[#2563EB]">{closingStockId || "Generating…"}</p></div>
            </div>
            {loading ? <div className="flex min-h-[220px] items-center justify-center rounded-[20px] border border-white/[0.08] bg-[#020B1F]"><LoaderCircle size={20} className="animate-spin text-[#2563EB]" /></div> : (
              <form onSubmit={saveClosingStock} className="rounded-[20px] border border-white/[0.08] bg-[#020B1F] p-4 sm:p-7">
                <div className="mb-6 flex items-center justify-between border-b border-white/[0.07] pb-4"><div><h2 className="text-[13px] font-semibold">Closing stock details</h2><p className="mt-1 text-[10px] text-white/35">Select the location and who recorded the stock count.</p></div><ClipboardCheck size={18} className="text-[#2563EB]" /></div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="closingStore" className={labelClass}>Store / Warehouse <span className="text-[#F5C15D]">*</span></label>
                    <select id="closingStore" required value={storeId} onChange={(event) => setStoreId(event.target.value)} disabled={stores.length === 1} className={`${inputClass} appearance-none disabled:opacity-60`}>
                      <option value="" disabled>Select store/warehouse</option>
                      {stores.map((store) => <option key={store.storeId} value={store.storeId}>{store.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="recordedBy" className={labelClass}>Recorded by <span className="text-[#F5C15D]">*</span></label>
                    <input id="recordedBy" required maxLength={100} value={recordedBy} onChange={(event) => setRecordedBy(event.target.value)} placeholder="Enter the person's name" className={inputClass} />
                  </div>
                  <div>
                    <label htmlFor="closingDate" className={labelClass}>Date &amp; time <span className="text-[#F5C15D]">*</span></label>
                    <div className="relative"><input ref={closingDateInputRef} id="closingDate" required type="datetime-local" value={closingDate} onChange={(event) => setClosingDate(event.target.value)} className={`${inputClass} pr-10`} /><button type="button" aria-label="Open date and time picker" title="Open calendar" onClick={() => closingDateInputRef.current?.showPicker()} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-white/45 transition hover:bg-white/[0.06] hover:text-[#2563EB]"><CalendarClock size={15} /></button></div>
                    <p className="mt-1.5 text-[10px] text-white/30">Defaults to now; change date and time if needed.</p>
                  </div>
                  <div>
                    <label htmlFor="closingStockId" className={labelClass}>Closing Stock ID</label>
                    <input id="closingStockId" readOnly value={closingStockId} placeholder="Generating ID…" className={`${inputClass} font-mono read-only:cursor-not-allowed read-only:opacity-65`} />
                  </div>
                </div>
                {!stores.length && <p className="mt-5 rounded-xl border border-[#F5C15D]/20 bg-[#F5C15D]/[0.06] px-3.5 py-3 text-[11px] text-[#F5C15D]">Add a store or warehouse before recording closing stock.</p>}
                {!products.length && <p className="mt-5 rounded-xl border border-[#F5C15D]/20 bg-[#F5C15D]/[0.06] px-3.5 py-3 text-[11px] text-[#F5C15D]">No products are available to include in this closing stock.</p>}
                <section className="mt-7 border-t border-white/[0.07] pt-6">
                  <div className="mb-4"><h2 className="text-[13px] font-semibold">Opening stock &amp; daily movements</h2><p className="mt-1 text-[10px] text-white/35">Opening quantities and transfers for the selected store and date.</p></div>
                  {movementLoading ? <div className="flex min-h-[100px] items-center justify-center rounded-xl border border-white/[0.07] bg-[#020B1F]"><LoaderCircle size={18} className="animate-spin text-[#2563EB]" /></div> : movementError ? <p role="alert" className="rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[10px] text-[#f0a297]">{movementError}</p> : movementSummary ? <div className="overflow-hidden rounded-xl border border-white/[0.07]">
                    <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left"><thead><tr className="border-b border-white/[0.07] bg-white/[0.02] text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35"><th className="px-3 py-3">Product / variation</th><th className="px-3 py-3">Opening stock</th><th className="px-3 py-3">Received</th><th className="px-3 py-3">Sent</th></tr></thead><tbody>{movementSummary.rows.map((item) => <tr key={item.productId} className="border-b border-white/[0.045] last:border-0"><td className="px-3 py-3 text-[10px] text-white/75">{item.name}<span className="mt-0.5 block text-[9px] text-white/35">{item.variationName}</span></td><td className="px-3 py-3 font-mono text-[10px] text-white/65">{formatQuantity(item.openingQuantity)} {item.unit}<span className="mt-0.5 block text-[9px] text-white/35">{formatWeight(item.openingQuantity * item.weightGrams / 1000)} kg</span></td><td className="px-3 py-3 font-mono text-[10px] text-[#2563EB]">{formatQuantity(item.receivedQuantity)} {item.unit}<span className="mt-0.5 block text-[9px] text-white/35">{formatWeight(item.receivedQuantity * item.weightGrams / 1000)} kg</span></td><td className="px-3 py-3 font-mono text-[10px] text-[#F5C15D]">{formatQuantity(item.sentQuantity)} {item.unit}<span className="mt-0.5 block text-[9px] text-white/35">{formatWeight(item.sentQuantity * item.weightGrams / 1000)} kg</span></td></tr>)}</tbody></table></div>
                    <div className="grid divide-y divide-white/[0.06] border-t border-white/[0.07] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                      {([ ["Received challans", movementSummary.receivedChallans], ["Sent challans", movementSummary.sentChallans] ] as const).map(([title, challans]) => <div key={title} className="min-w-0 p-4"><h3 className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/40">{title}</h3>{challans.length ? <ul className="mt-2 space-y-2">{challans.map((challan) => <li key={challan.transferId} className="flex flex-wrap items-center justify-between gap-2 text-[10px]"><button type="button" onClick={() => setSelectedChallan(challan)} className="font-mono text-[#2563EB] underline decoration-[#2563EB]/30 underline-offset-2 hover:text-white">{challan.challanNumber}</button><span className="text-white/40">{formatQuantity(challan.totalQuantity)} units · {formatWeight(challan.totalWeightKg)} kg</span></li>)}</ul> : <p className="mt-2 text-[10px] text-white/30">No challans for this date.</p>}</div>)}
                    </div>
                  </div> : <div className="rounded-xl border border-dashed border-white/[0.1] px-4 py-6 text-center text-[10px] text-white/40">Select a store and date to view opening stock and transfer challans.</div>}
                </section>
                <div className="mt-7 border-t border-white/[0.07] pt-6">
                  <div className="mb-4"><h2 className="text-[13px] font-semibold">Products to count</h2><p className="mt-1 text-[10px] text-white/35">Totals use each product’s saved Qty per carton and gram weight. Testing qty is removed from the final qty and weight.</p></div>
                  <div className="overflow-hidden rounded-xl border border-white/[0.07]">
                    <div className="divide-y divide-white/[0.07] sm:hidden">
                      {calculatedRows.map((row) => <article key={row.productId} className="p-3.5">
                        <div className="min-w-0"><p className="text-[12px] font-medium text-white/85">{row.product?.name ?? "Product unavailable"}</p><p className="mt-1 text-[10px] leading-4 text-white/45">{row.product?.variation ?? ""} · {row.product?.unitsPerCarton ?? 0} {row.product?.unit ?? "units"} / carton</p></div>
                        <div className="mt-3 grid grid-cols-2 gap-3">
                          <label className="text-[10px] font-medium text-white/50">Cartons<input aria-label={`${row.product?.name ?? "Product"} cartons`} type="number" min="0" step="1" value={row.cartons} onChange={(event) => updateRow(row.productId, "cartons", event.target.value)} className={`${inputClass} mt-1 h-10`} /></label>
                          <label className="text-[10px] font-medium text-white/50">Extra qty<input aria-label={`${row.product?.name ?? "Product"} extra quantity`} type="number" min="0" step="1" value={row.extraQuantity} onChange={(event) => updateRow(row.productId, "extraQuantity", event.target.value)} className={`${inputClass} mt-1 h-10`} /></label>
                          <label className="text-[10px] font-medium text-white/50">Testing qty<input aria-label={`${row.product?.name ?? "Product"} testing quantity`} type="number" min="0" step="1" value={row.testingQuantity} onChange={(event) => updateRow(row.productId, "testingQuantity", event.target.value)} className={`mt-1 h-10 w-full rounded-xl border bg-[#020B1F] px-3 text-[12px] text-[#F1F5F9] outline-none focus:border-[#2563EB]/60 ${row.testingExceeds ? "border-[#e58b7e]/60" : "border-white/[0.09]"}`} /></label>
                        </div>
                        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-3 text-[10px]"><div><p className="text-[9px] uppercase tracking-wide text-white/35">Counted</p><p className="mt-1 font-mono text-white/70">{row.countedQuantity}</p></div><div><p className="text-[9px] uppercase tracking-wide text-white/35">Final qty</p><p className="mt-1 font-mono font-semibold text-[#2563EB]">{row.totalQuantity}</p></div><div><p className="text-[9px] uppercase tracking-wide text-white/35">Weight</p><p className="mt-1 font-mono text-white/70">{row.totalWeightKg.toFixed(3)} kg</p></div></div>
                      </article>)}
                    </div>
                    <div className="hidden overflow-x-auto sm:block">
                      <table className="w-full min-w-[980px] text-left">
                        <thead><tr className="border-b border-white/[0.07] bg-white/[0.02] text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35"><th className="px-3 py-3">Product / variation</th><th className="w-[130px] px-3 py-3">Cartons</th><th className="w-[130px] px-3 py-3">Extra qty</th><th className="w-[130px] px-3 py-3">Testing qty</th><th className="w-[120px] px-3 py-3">Total qty</th><th className="w-[120px] px-3 py-3">Final qty</th><th className="w-[130px] px-3 py-3">Total weight</th></tr></thead>
                        <tbody>{calculatedRows.map((row) => <tr key={row.productId} className="border-b border-white/[0.045] last:border-0">
                          <td className="px-3 py-3.5"><p className="text-[11px] font-medium text-white/85">{row.product?.name ?? "Product unavailable"}</p><p className="mt-1 text-[9px] text-white/40">{row.product?.variation ?? ""} · {row.product?.unitsPerCarton ?? 0} {row.product?.unit ?? "units"} / carton</p></td>
                          <td className="px-3 py-3"><input aria-label={`${row.product?.name ?? "Product"} cartons`} type="number" min="0" step="1" value={row.cartons} onChange={(event) => updateRow(row.productId, "cartons", event.target.value)} className="h-10 w-full rounded-lg border border-white/[0.09] bg-[#020B1F] px-2.5 text-[11px] text-white outline-none focus:border-[#2563EB]/60" /></td>
                          <td className="px-3 py-3"><input aria-label={`${row.product?.name ?? "Product"} extra quantity`} type="number" min="0" step="1" value={row.extraQuantity} onChange={(event) => updateRow(row.productId, "extraQuantity", event.target.value)} className="h-10 w-full rounded-lg border border-white/[0.09] bg-[#020B1F] px-2.5 text-[11px] text-white outline-none focus:border-[#2563EB]/60" /></td>
                          <td className="px-3 py-3"><input aria-label={`${row.product?.name ?? "Product"} testing quantity`} type="number" min="0" step="1" value={row.testingQuantity} onChange={(event) => updateRow(row.productId, "testingQuantity", event.target.value)} className={`h-10 w-full rounded-lg border bg-[#020B1F] px-2.5 text-[11px] text-white outline-none focus:border-[#2563EB]/60 ${row.testingExceeds ? "border-[#e58b7e]/60" : "border-white/[0.09]"}`} /></td>
                          <td className="px-3 py-3 font-mono text-[11px] text-white/70">{row.countedQuantity}</td>
                          <td className="px-3 py-3 font-mono text-[11px] font-semibold text-[#2563EB]">{row.totalQuantity}</td>
                          <td className="px-3 py-3 font-mono text-[11px] text-white/70">{row.totalWeightKg.toFixed(3)} kg</td>
                        </tr>)}</tbody>
                      </table>
                    </div>
                    {!products.length && <p className="px-4 py-8 text-center text-[11px] text-white/35">No products available.</p>}
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Total quantity</p><p className="mt-1.5 font-mono text-[16px] font-semibold text-white/85">{totalQuantity} <span className="text-[10px] font-normal text-white/40">units</span></p></div>
                    <div className="rounded-xl border border-[#2563EB]/20 bg-[#2563EB]/[0.05] px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Total weight</p><p className="mt-1.5 font-mono text-[16px] font-semibold text-[#2563EB]">{totalWeightKg.toFixed(3)} kg</p></div>
                  </div>
                </div>
                {hasInvalidTesting && <p role="alert" className="mt-5 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">Testing qty cannot be more than the counted qty.</p>}
                <ImageAttachmentPicker files={pendingImages} onChange={setPendingImages} disabled={saving} />
                {error && <p role="alert" className="mt-5 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
                <div className="mt-7 flex flex-col-reverse justify-end gap-2 border-t border-white/[0.07] pt-5 sm:flex-row">
                  <Link to="/dashboard/closing-stock" className="flex h-11 items-center justify-center rounded-xl border border-white/10 px-5 text-[11px] font-medium text-white/55 transition hover:bg-white/[0.04] hover:text-white">Cancel</Link>
                  <button type="submit" disabled={saving || !closingStockId || !stores.length || !products.length || totalQuantity < 1 || hasInvalidTesting} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]/90 disabled:cursor-not-allowed disabled:opacity-50">{saving ? <><LoaderCircle size={14} className="animate-spin" /> Saving…</> : <><ClipboardCheck size={14} /> {isEditPage ? "Save changes" : "Submit for approval"}</>}</button>
                </div>
              </form>
            )}
          </div>
        ) : isDetailPage ? (
          loading ? <div className="flex min-h-[300px] items-center justify-center"><LoaderCircle size={20} className="animate-spin text-[#2563EB]" /></div> : error ? <p role="alert" className="mx-auto max-w-[1100px] rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p> : detailRecord ? <ClosingStockDetail record={detailRecord} isAdmin={isAdmin} canEdit={canEditClosing} reviewing={reviewingId === detailRecord.closingStockId} deleting={deletingId === detailRecord.closingStockId} onReview={(decision) => void reviewClosingStock(detailRecord.closingStockId, decision)} onDelete={() => void deleteClosingStock(detailRecord.closingStockId)} /> : <div className="mx-auto max-w-[1100px]"><Link to="/dashboard/closing-stock" className="inline-flex items-center gap-2 text-[11px] font-medium text-white/45 transition hover:text-white"><ArrowLeft size={14} /> Back to Closing Stock</Link><p className="mt-6 text-[12px] text-white/45">Closing stock record not found.</p></div>
        ) : (
          <div>
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Inventory count</p><h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">Closing Stock</h1><p className="mt-2 text-[12px] text-white/40">Pending and rejected records do not affect live stock.</p></div><Link to="/dashboard/closing-stock/new" className="flex h-11 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]/90"><CirclePlus size={16} /> Add Closing Stock</Link></div>
            {error && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
            <div className="mb-4 flex flex-wrap items-end gap-3 rounded-[16px] border border-white/[0.07] bg-[#020B1F] p-4">
              <div className="w-full sm:w-56"><label htmlFor="closingStoreFilter" className="mb-2 block text-[10px] font-semibold text-white/55">Store / Warehouse</label><select id="closingStoreFilter" value={filterStoreId} onChange={(event) => setFilterStoreId(event.target.value)} className={`${inputClass} appearance-none`}><option value="">All stores / warehouses</option>{stores.map((store) => <option key={store.storeId} value={store.storeId}>{store.name}</option>)}</select></div>
              <div className="w-full sm:w-44"><label htmlFor="closingDateStart" className="mb-2 block text-[10px] font-semibold text-white/55">From date</label><input id="closingDateStart" type="date" value={filterDateStart} max={filterDateEnd || undefined} onChange={(event) => setFilterDateStart(event.target.value)} className={inputClass} /></div>
              <div className="w-full sm:w-44"><label htmlFor="closingDateEnd" className="mb-2 block text-[10px] font-semibold text-white/55">To date</label><input id="closingDateEnd" type="date" value={filterDateEnd} min={filterDateStart || undefined} onChange={(event) => setFilterDateEnd(event.target.value)} className={inputClass} /></div>
              {(filterStoreId || filterDateStart || filterDateEnd) && <button type="button" onClick={() => { setFilterStoreId(""); setFilterDateStart(""); setFilterDateEnd(""); }} className="h-11 rounded-xl border border-white/[0.09] px-4 text-[11px] font-medium text-white/60 transition hover:bg-white/[0.04] hover:text-white">Clear filters</button>}
              {invalidFilterRange && <p role="alert" className="w-full text-[10px] text-[#f0a297]">From date must be on or before To date.</p>}
            </div>
            {loading ? <div className="flex min-h-[220px] items-center justify-center rounded-[18px] border border-white/[0.07] bg-[#020B1F]"><LoaderCircle size={20} className="animate-spin text-[#2563EB]" /></div> : invalidFilterRange ? null : filteredRecords.length ? (
              <div className="overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F]"><div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-left">
                <thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.14em] text-white/35"><th className="px-4 py-3.5">Date / ID</th><th className="px-4 py-3.5">Store / Warehouse</th><th className="px-4 py-3.5">Recorded by</th><th className="px-4 py-3.5">Total qty</th><th className="px-4 py-3.5">Total weight</th><th className="px-4 py-3.5">Status</th><th className="px-4 py-3.5">Actions</th>{isAdmin && <th className="px-4 py-3.5">Review</th>}</tr></thead>
                <tbody>{filteredRecords.map((record) => <tr key={record.closingStockId} className="border-b border-white/[0.045] last:border-0 hover:bg-white/[0.02]"><td className="px-4 py-4"><Link to={`/dashboard/closing-stock/${encodeURIComponent(record.closingStockId)}`} aria-label={`View closing stock ${record.closingStockId}`} className="text-[10px] text-[#2563EB] transition hover:text-white">{new Date(record.closingDate).toLocaleString()}</Link><Link to={`/dashboard/closing-stock/${encodeURIComponent(record.closingStockId)}`} className="mt-1 block font-mono text-[9px] text-white/45 transition hover:text-[#2563EB]">{record.closingStockId}</Link></td><td className="px-4 py-4 text-[10px] text-white/60"><span className="inline-flex items-center gap-1.5"><MapPin size={12} className="text-white/30" />{record.storeName}</span></td><td className="px-4 py-4 text-[10px] text-white/60">{record.recordedBy}</td><td className="px-4 py-4 font-mono text-[10px] text-[#2563EB]">{record.totalQuantity}</td><td className="px-4 py-4 font-mono text-[10px] text-white/65">{record.totalWeightKg.toFixed(3)} kg</td><td className="px-4 py-4 text-[10px] text-white/65">{record.status ?? "confirmed"}</td><td className="px-4 py-4">{canManageClosingStock(record, isAdmin, canEditClosing) || isAdmin ? <div className="flex gap-2">{canManageClosingStock(record, isAdmin, canEditClosing) && <Link to={`/dashboard/closing-stock/${encodeURIComponent(record.closingStockId)}/edit`} aria-label={`Edit closing stock ${record.closingStockId}`} className="grid h-10 w-10 place-items-center rounded-lg border border-white/[0.08] text-white/55 transition hover:border-[#2563EB]/30 hover:text-[#2563EB]"><Pencil size={14} /></Link>}{isAdmin && <button type="button" aria-label={`Delete closing stock ${record.closingStockId}`} title="Delete" disabled={deletingId === record.closingStockId} onClick={() => void deleteClosingStock(record.closingStockId)} className="grid h-10 w-10 place-items-center rounded-lg border border-[#e58b7e]/25 text-[#f0a297] transition hover:bg-[#e58b7e]/10 disabled:opacity-50"><Trash2 size={14} /></button>}</div> : <span className="text-white/30">—</span>}</td>{isAdmin && <td className="px-4 py-4">{record.status === "pending" ? <div className="flex gap-2"><button type="button" disabled={reviewingId === record.closingStockId} onClick={() => void reviewClosingStock(record.closingStockId, "confirm")} className="rounded-lg bg-[#2563EB] px-2.5 py-1.5 text-[9px] font-semibold text-white disabled:opacity-50">{reviewingId === record.closingStockId ? "Saving…" : "Confirm"}</button><button type="button" disabled={reviewingId === record.closingStockId} onClick={() => void reviewClosingStock(record.closingStockId, "reject")} className="rounded-lg border border-[#e58b7e]/30 px-2.5 py-1.5 text-[9px] font-semibold text-[#f0a297] disabled:opacity-50">Reject</button></div> : <span className="text-[9px] text-white/35">Reviewed</span>}</td>}</tr>)}</tbody>
              </table></div></div>
            ) : (
              <div className="flex min-h-[300px] flex-col items-center justify-center rounded-[18px] border border-dashed border-white/[0.1] bg-[#020B1F]/60 px-5 text-center"><div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-white/[0.08] bg-white/[0.025] text-[#2563EB]"><ClipboardCheck size={20} /></div><h2 className="text-[14px] font-semibold">{records.length ? "No records match these filters" : "No closing stock records yet"}</h2><p className="mt-2 max-w-[320px] text-[11px] leading-5 text-white/40">{records.length ? "Try another store or date range, or clear the filters." : "Record a store’s closing quantities to get started."}</p>{records.length ? <button type="button" onClick={() => { setFilterStoreId(""); setFilterDateStart(""); setFilterDateEnd(""); }} className="mt-5 inline-flex h-10 items-center rounded-xl border border-white/10 px-4 text-[10px] font-semibold text-white/70 transition hover:bg-white/[0.04]">Clear filters</button> : <Link to="/dashboard/closing-stock/new" className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[10px] font-semibold text-white transition hover:bg-[#2563EB]/90"><Plus size={14} /> Add first closing stock</Link>}</div>
            )}
          </div>
        )}
      </section>
      {selectedChallan && <ChallanDetailsDialog challan={selectedChallan} onClose={() => setSelectedChallan(null)} />}
    </InventoryLayout>
  );
}
