import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpFromLine, CheckCircle2, FileSpreadsheet, LoaderCircle, Trash2, Upload, X } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { confirmWithPassword } from "@/components/DeletePasswordGate";
import { TablePagination, usePagination } from "@/components/TablePagination";

type SalesImportBatch = {
  saleImportId: string;
  fileName: string;
  saleDate: string;
  saleDateKey?: string;
  importedBy: string;
  rowCount: number;
  totalQuantity: number;
  totalNetSales: number;
  canDelete?: boolean;
  createdAt: string;
};

type ImportResponse = {
  message?: string;
  errors?: string[];
  canSkipUnmatched?: boolean;
  skippedRowCount?: number;
  saleImportId?: string;
  fileName?: string;
  saleDate?: string;
  saleDateKey?: string;
  rowCount?: number;
  totalQuantity?: number;
  totalNetSales?: number;
  createdAt?: string;
};

const localDateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const defaultDateStart = () => {
  const start = new Date();
  start.setDate(start.getDate() - 29);
  return localDateKey(start);
};

export default function SaleDataImport() {
  const navigate = useNavigate();
  const [dateStart, setDateStart] = useState(defaultDateStart);
  const [dateEnd, setDateEnd] = useState(() => localDateKey(new Date()));
  const [file, setFile] = useState<File | null>(null);
  const [imports, setImports] = useState<SalesImportBatch[]>([]);
  const [showUpload, setShowUpload] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [rowErrors, setRowErrors] = useState<string[]>([]);
  const [canSkipUnmatched, setCanSkipUnmatched] = useState(false);
  const [success, setSuccess] = useState("");
  const [deletingImportId, setDeletingImportId] = useState("");
  const { pagedItems, page, pageCount, pageSize, setPage, setPageSize, totalItems } = usePagination(imports);

  useEffect(() => {
    let active = true;
    async function loadImports() {
      setLoading(true);
      try {
        if (!dateStart || !dateEnd || dateStart > dateEnd) {
          setImports([]);
          setError("Choose a valid start and end date.");
          return;
        }
        setError("");
        const params = new URLSearchParams({ dateStart, dateEnd, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
        const response = await fetch(`/api/inventory/sales/imports?${params}`, { credentials: "same-origin" });
        if (response.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        const result = await response.json() as SalesImportBatch[] | { message?: string };
        if (!response.ok) throw new Error("message" in result ? result.message ?? "Couldn't load sale imports." : "Couldn't load sale imports.");
        if (active) setImports(result as SalesImportBatch[]);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load sale imports.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadImports();
    return () => { active = false; };
  }, [navigate, dateStart, dateEnd]);

  async function deleteImport(batch: SalesImportBatch) {
    if (!(await confirmWithPassword(`Delete ${batch.fileName} and all ${batch.rowCount} imported sales rows? Sales reports will exclude them and live stock calculations will update. Confirmed closing stock balances will stay unchanged.`))) return;
    setError("");
    setSuccess("");
    setDeletingImportId(batch.saleImportId);
    try {
      const response = await fetch(`/api/inventory/sales/imports/${encodeURIComponent(batch.saleImportId)}`, { method: "DELETE", credentials: "same-origin" });
      const result = await response.json() as { message?: string };
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't delete this sales import.");
      setImports((current) => current.filter((item) => item.saleImportId !== batch.saleImportId));
      setSuccess(`Deleted ${batch.fileName} and its ${batch.rowCount} sales rows. Sales reports and live stock calculations are updated.`);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Couldn't delete this sales import.");
    } finally {
      setDeletingImportId("");
    }
  }

  async function uploadSales(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await importWorkbook(false);
  }

  async function importWorkbook(skipUnmatched: boolean) {
    if (!file || !dateStart || !dateEnd || dateStart > dateEnd) return;
    setError("");
    setRowErrors([]);
    setCanSkipUnmatched(false);
    setSuccess("");
    setUploading(true);
    try {
      const params = new URLSearchParams({ dateStart, dateEnd, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, fileName: file.name, ...(skipUnmatched ? { skipUnmatched: "true" } : {}) });
      const response = await fetch(`/api/inventory/sales/import?${params}`, {
        method: "POST",
        headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
        credentials: "same-origin",
        body: file,
      });
      const result = await response.json() as ImportResponse;
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) {
        setRowErrors(result.errors ?? []);
        setCanSkipUnmatched(Boolean(result.canSkipUnmatched));
        throw new Error(result.message ?? "Couldn't import this Excel file.");
      }
      const imported = result as SalesImportBatch & { skippedRowCount?: number };
      setImports((current) => [imported, ...current]);
      setFile(null);
      setShowUpload(false);
      const skippedText = imported.skippedRowCount ? ` ${imported.skippedRowCount} rows were skipped because their store or product is not saved.` : "";
      setSuccess(`${imported.rowCount} sales rows imported successfully.${skippedText}`);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Couldn't import this Excel file.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <InventoryLayout>
      <section className="flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Inventory movement</p>
            <h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">Sale Data Import</h1>
            <p className="mt-2 text-[12px] text-white/40">Import store-wise product sales from an Excel report.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div><label htmlFor="saleDateStart" className="mb-2 block text-[10px] font-semibold text-white/55">From date <span className="text-[#F5C15D]">*</span></label><input id="saleDateStart" required type="date" value={dateStart} max={dateEnd || undefined} onChange={(event) => setDateStart(event.target.value)} className="h-10 rounded-xl border border-white/[0.09] bg-[#020B1F] px-3 text-[11px] text-white outline-none focus:border-[#2563EB]/60" /></div>
            <div><label htmlFor="saleDateEnd" className="mb-2 block text-[10px] font-semibold text-white/55">To date <span className="text-[#F5C15D]">*</span></label><input id="saleDateEnd" required type="date" value={dateEnd} min={dateStart || undefined} onChange={(event) => setDateEnd(event.target.value)} className="h-10 rounded-xl border border-white/[0.09] bg-[#020B1F] px-3 text-[11px] text-white outline-none focus:border-[#2563EB]/60" /></div>
            <button type="button" onClick={() => { setError(""); setRowErrors([]); setSuccess(""); setShowUpload((current) => !current); }} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]/90"><ArrowUpFromLine size={15} /> Add Sale</button>
          </div>
        </div>

        {showUpload && <form onSubmit={uploadSales} className="mb-6 rounded-[18px] border border-[#2563EB]/20 bg-[#020B1F] p-4 sm:p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div><h2 className="text-[13px] font-semibold">Upload sales workbook</h2><p className="mt-1 text-[10px] leading-5 text-white/40">Upload one-day .xlsx files whose Date Range falls inside the selected range. Required columns: storeID, productID, netQuantity, and netSales. Each row is checked by store, product, and calendar day.</p></div>
            <button type="button" aria-label="Close upload panel" onClick={() => { setShowUpload(false); setFile(null); }} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-white/40 sm:h-8 sm:w-8 hover:bg-white/[0.05] hover:text-white"><X size={15} /></button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-white/10 px-3.5 text-[10px] font-medium text-white/70 transition hover:bg-white/[0.04]">
              <FileSpreadsheet size={15} className="text-[#2563EB]" />
              {file ? file.name : "Choose Excel file"}
              <input className="sr-only" required type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setError(""); setRowErrors([]); }} />
            </label>
            <button type="submit" disabled={uploading || !file || !dateStart || !dateEnd || dateStart > dateEnd} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[10px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{uploading ? <><LoaderCircle size={14} className="animate-spin" /> Checking &amp; importing…</> : <><Upload size={14} /> Upload &amp; import</>}</button>
            <span className="text-[9px] text-white/35">.xlsx · up to 10 MB · report date must be within {dateStart} – {dateEnd}</span>
          </div>
        </form>}

        {error && <div role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]"><p>{error}</p>{rowErrors.length > 0 && <ul className="mt-2 list-inside list-disc space-y-1 text-[10px]">{rowErrors.map((rowError) => <li key={rowError}>{rowError}</li>)}</ul>}{canSkipUnmatched && <div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" disabled={uploading} onClick={() => void importWorkbook(true)} className="inline-flex h-10 items-center rounded-xl bg-[#2563EB] px-3.5 sm:h-9 text-[10px] font-semibold text-white disabled:opacity-50">Import matched rows and skip the rest</button><Link to="/dashboard/stores" className="inline-flex h-10 items-center rounded-xl border border-white/10 px-3.5 sm:h-9 text-[10px] font-medium text-white/70 transition hover:bg-white/[0.04]">Add missing store</Link><Link to="/dashboard/products" className="inline-flex h-10 items-center rounded-xl border border-white/10 px-3.5 sm:h-9 text-[10px] font-medium text-white/70 transition hover:bg-white/[0.04]">Add missing product</Link></div>}</div>}
        {success && <p role="status" className="mb-4 inline-flex items-center gap-2 rounded-xl border border-[#2563EB]/20 bg-[#2563EB]/[0.06] px-3.5 py-3 text-[11px] text-[#2563EB]"><CheckCircle2 size={14} />{success}</p>}

        <div className="mb-3"><h2 className="text-[13px] font-semibold">Import history</h2><p className="mt-1 text-[10px] text-white/35">Imports with sales rows from {dateStart} through {dateEnd}.</p></div>
        {loading ? <div className="flex min-h-[180px] items-center justify-center rounded-[18px] border border-white/[0.07] bg-[#020B1F]"><LoaderCircle size={19} className="animate-spin text-[#2563EB]" /></div> : imports.length ? (
          <div className="overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F]"><div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left">
            <thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.14em] text-white/35"><th className="px-4 py-3.5">Sale date / import</th><th className="px-4 py-3.5">Workbook</th><th className="px-4 py-3.5">Rows</th><th className="px-4 py-3.5">Net quantity</th><th className="px-4 py-3.5">Net sales</th><th className="px-4 py-3.5">Imported by</th><th className="px-4 py-3.5">Action</th></tr></thead>
            <tbody>{pagedItems.map((batch) => <tr key={batch.saleImportId} className="border-b border-white/[0.045] last:border-0 hover:bg-white/[0.02]"><td className="px-4 py-4"><p className="text-[10px] text-white/75">{batch.saleDateKey ? new Date(`${batch.saleDateKey}T00:00:00`).toLocaleDateString() : new Date(batch.saleDate).toLocaleString()}</p><p className="mt-1 font-mono text-[9px] text-white/35">{batch.saleImportId}</p></td><td className="px-4 py-4 text-[10px] text-white/65">{batch.fileName}</td><td className="px-4 py-4 font-mono text-[10px] text-white/65">{batch.rowCount}</td><td className="px-4 py-4 font-mono text-[10px] text-white/65">{batch.totalQuantity}</td><td className="px-4 py-4 font-mono text-[10px] text-[#2563EB]">₹{batch.totalNetSales.toFixed(2)}</td><td className="px-4 py-4 text-[10px] text-white/55">{batch.importedBy}</td><td className="px-4 py-4">{batch.canDelete === false ? <span className="text-[9px] text-white/35">Mixed warehouse</span> : <button type="button" aria-label={`Delete import ${batch.fileName}`} disabled={deletingImportId === batch.saleImportId} onClick={() => void deleteImport(batch)} className="grid h-10 w-10 place-items-center rounded-lg border border-white/[0.08] text-white/45 sm:h-8 sm:w-8 transition hover:border-[#e58b7e]/30 hover:text-[#f0a297] disabled:cursor-wait disabled:opacity-40"><Trash2 size={14} /></button>}</td></tr>)}</tbody>
          </table></div>
          <TablePagination page={page} pageCount={pageCount} pageSize={pageSize} totalItems={totalItems} onPageChange={setPage} onPageSizeChange={setPageSize} />
          </div>
        ) : <div className="flex min-h-[260px] flex-col items-center justify-center rounded-[18px] border border-dashed border-white/[0.1] bg-[#020B1F]/60 px-5 text-center"><div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-white/[0.08] bg-white/[0.025] text-[#2563EB]"><FileSpreadsheet size={20} /></div><h2 className="text-[14px] font-semibold">No sale imports yet</h2><p className="mt-2 max-w-[320px] text-[11px] leading-5 text-white/40">Choose a date range, then add one-day Excel workbooks whose sales are within it.</p></div>}
      </section>
    </InventoryLayout>
  );
}
