import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet, LoaderCircle, Trash2, Upload } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { confirmWithPassword } from "@/components/DeletePasswordGate";

type WebsiteOrderImport = {
  importId: string;
  fileName: string;
  orderDate: string;
  headers: string[];
  rowCount: number;
  createdAt: string;
};

export default function WebsiteOrders() {
  const [orderDate, setOrderDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [imports, setImports] = useState<WebsiteOrderImport[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [success, setSuccess] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/inventory/website-orders/imports", { credentials: "same-origin" });
        const result = await response.json() as WebsiteOrderImport[] | { message?: string };
        if (!response.ok) throw new Error("message" in result ? result.message ?? "Couldn't load website orders." : "Couldn't load website orders.");
        if (active) setImports(result as WebsiteOrderImport[]);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load website orders.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError("");
    setErrors([]);
    setSuccess("");
    try {
      const params = new URLSearchParams({ orderDate, fileName: file.name });
      const response = await fetch(`/api/inventory/website-orders/import?${params}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
        body: file,
      });
      const result = await response.json() as WebsiteOrderImport & { message?: string; errors?: string[] };
      if (!response.ok) {
        setErrors(result.errors ?? []);
        throw new Error(result.message ?? "Couldn't import this Excel file.");
      }
      setImports((current) => [result, ...current]);
      setSuccess(`${result.rowCount} rows imported from ${result.fileName}.`);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Couldn't import this Excel file.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function deleteImport(item: WebsiteOrderImport) {
    if (!(await confirmWithPassword(`Delete ${item.fileName} and all ${item.rowCount} imported rows?`))) return;
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`/api/inventory/website-orders/imports/${encodeURIComponent(item.importId)}`, { method: "DELETE", credentials: "same-origin" });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message ?? "Couldn't delete this import.");
      setImports((current) => current.filter((existing) => existing.importId !== item.importId));
      setSuccess(`Deleted ${item.fileName}.`);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Couldn't delete this import.");
    }
  }

  async function deleteAllImports() {
    if (!(await confirmWithPassword(`Delete all ${imports.length} imports and every imported row? This cannot be undone.`))) return;
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/inventory/website-orders/imports", { method: "DELETE", credentials: "same-origin" });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message ?? "Couldn't delete the imports.");
      setImports([]);
      setSuccess("All website order imports deleted.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Couldn't delete the imports.");
    }
  }

  return (
    <InventoryLayout>
      <section className="space-y-6 p-4 sm:p-6 lg:p-8">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1.5 text-[12px] font-medium">
            Order date
            <input type="date" value={orderDate} onChange={(event) => setOrderDate(event.target.value)} className="h-10 rounded-lg border border-[#6A7D97]/30 bg-white px-3 text-[14px] text-[#020B1F]" />
          </label>
          <button type="button" disabled={uploading || !orderDate} onClick={() => fileInput.current?.click()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-[14px] font-medium text-white transition-colors hover:bg-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-50">
            {uploading ? <LoaderCircle size={16} className="animate-spin" /> : <Upload size={16} />} Import Excel
          </button>
          <button type="button" disabled={imports.length === 0 || uploading} onClick={() => void deleteAllImports()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#e58b7e]/50 px-4 text-[14px] font-medium text-[#b4493a] transition-colors hover:bg-[#e58b7e]/10 disabled:cursor-not-allowed disabled:opacity-50">
            <Trash2 size={16} /> Delete all
          </button>
          <input ref={fileInput} type="file" className="sr-only" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => void handleFile(event.target.files?.[0])} />
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-[#e58b7e]/40 bg-[#e58b7e]/10 px-4 py-3 text-[14px] text-[#b4493a]">
            <p>{error}</p>
            {errors.length > 0 && <ul className="mt-2 list-inside list-disc space-y-1 text-[13px]">{errors.slice(0, 20).map((item) => <li key={item}>{item}</li>)}</ul>}
          </div>
        )}
        {success && <div className="rounded-xl border border-[#2563EB]/30 bg-[#2563EB]/10 px-4 py-3 text-[14px] text-[#1d4ed8]">{success}</div>}

        {loading ? (
          <div className="flex min-h-[160px] items-center justify-center"><LoaderCircle size={19} className="animate-spin text-[#2563EB]" /></div>
        ) : imports.length === 0 ? (
          <div className="rounded-xl border border-[#6A7D97]/30 p-8 text-center text-[14px] text-[#6A7D97]">No website order imports yet.</div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#6A7D97]/30">
            <table className="w-full text-left text-[14px]">
              <thead className="border-b border-[#6A7D97]/30 text-[12px] uppercase tracking-[0.08em] text-[#6A7D97]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Order date</th>
                  <th className="px-4 py-3 font-semibold">File</th>
                  <th className="px-4 py-3 font-semibold">Rows</th>
                  <th className="px-4 py-3 font-semibold">Imported at</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {imports.map((item) => (
                  <tr key={item.importId} className="border-b border-[#6A7D97]/20 last:border-0">
                    <td className="px-4 py-3">{item.orderDate}</td>
                    <td className="px-4 py-3"><span className="inline-flex min-w-0 items-center gap-2 break-all"><FileSpreadsheet size={16} className="text-[#2563EB]" />{item.fileName}</span></td>
                    <td className="px-4 py-3 tabular-nums">{item.rowCount}</td>
                    <td className="px-4 py-3 text-[#6A7D97]">{new Date(item.createdAt).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => void deleteImport(item)} aria-label={`Delete import ${item.fileName}`} className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#e58b7e] transition-colors hover:bg-[#e58b7e]/10">
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </InventoryLayout>
  );
}
