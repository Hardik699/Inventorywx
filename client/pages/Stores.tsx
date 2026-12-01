import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Building2, CirclePlus, Edit3, LoaderCircle, MapPin, Plus, Trash2 } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { confirmWithPassword } from "@/components/DeletePasswordGate";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { TablePagination, usePagination } from "@/components/TablePagination";

type Store = {
  storeId: string;
  storeNumber?: number;
  name: string;
  address: string;
  createdAt: string;
};

const inputClass = "h-12 w-full rounded-xl border border-white/[0.09] bg-[#020B1F] px-3.5 text-[13px] text-[#F1F5F9] outline-none transition placeholder:text-white/25 focus:border-[#2563EB]/60 focus:ring-4 focus:ring-[#2563EB]/[0.08]";
const labelClass = "mb-2 block text-[11px] font-semibold text-white/65";

export default function Stores() {
  const location = useLocation();
  const navigate = useNavigate();
  const isAddPage = location.pathname === "/dashboard/stores/new";
  const isEditPage = location.pathname.endsWith("/edit");
  const isFormPage = isAddPage || isEditPage;
  const storePathParts = location.pathname.split("/");
  const editStoreId = isEditPage ? decodeURIComponent(storePathParts[storePathParts.length - 2] ?? "") : "";
  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState("");
  const [storeNumber, setStoreNumber] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [storeToRemove, setStoreToRemove] = useState<Store | null>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadStores() {
      try {
        const response = await fetch(isAddPage ? "/api/inventory/stores/next-id" : "/api/inventory/stores", { credentials: "same-origin" });
        if (response.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        if (!response.ok) throw new Error("Couldn't load stores. Please try again.");
        const result = await response.json();
        if (!active) return;
        if (isAddPage) setStoreId(result.storeId as string);
        else {
          const loadedStores = result as Store[];
          setStores(loadedStores);
          if (isEditPage) {
            const store = loadedStores.find((item) => item.storeId === editStoreId);
            if (!store) throw new Error("Store or warehouse not found.");
            setStoreId(store.storeId);
            setStoreNumber(store.storeNumber === undefined ? "" : String(store.storeNumber));
            setName(store.name);
            setAddress(store.address);
          }
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load stores.");
      }
    }
    void loadStores();
    return () => { active = false; };
  }, [isAddPage, isEditPage, editStoreId, navigate]);

  const { pagedItems, page, pageCount, pageSize, setPage, setPageSize, totalItems } = usePagination(stores);

  async function saveStore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = await fetch(isAddPage ? "/api/inventory/stores" : `/api/inventory/stores/${encodeURIComponent(storeId)}`, {
        method: isAddPage ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(isAddPage ? { storeId, storeNumber: Number(storeNumber), name, address } : { storeNumber: storeNumber === "" ? null : Number(storeNumber), name, address }),
      });
      const result = await response.json() as { message?: string };
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't save this store.");
      navigate("/dashboard/stores", { replace: true });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Couldn't save this store.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmRemoveStore() {
    if (!storeToRemove) return;
    const store = storeToRemove;
    if (!(await confirmWithPassword(`Delete ${store.name}?`))) return;
    setRemoving(true);
    setError("");
    try {
      const response = await fetch(`/api/inventory/stores/${encodeURIComponent(store.storeId)}`, { method: "DELETE", credentials: "same-origin" });
      const result = await response.json() as { message?: string };
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't delete this store.");
      setStores((current) => current.filter((item) => item.storeId !== store.storeId));
      setStoreToRemove(null);
    } catch (removeError) {
      setStoreToRemove(null);
      setError(removeError instanceof Error ? removeError.message : "Couldn't delete this store.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <InventoryLayout>
      <section className="flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        {isFormPage ? (
          <div className="mx-auto max-w-[850px]">
            <Link to="/dashboard/stores" className="inline-flex items-center gap-2 text-[11px] font-medium text-white/45 transition hover:text-white"><ArrowLeft size={14} /> Back to stores</Link>
            <div className="mb-7 mt-6">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Workspace locations</p>
              <h1 className="mt-2 font-sans text-[27px] font-semibold tracking-[-0.045em] sm:text-[34px]">{isEditPage ? "Edit Store/Warehouse" : "Add Store/Warehouse"}</h1>
              <p className="mt-2 text-[12px] text-white/40">{isEditPage ? "Update this location’s name and address." : "Add a location and its address to your workspace."}</p>
            </div>
            <form onSubmit={saveStore} className="rounded-[20px] border border-white/[0.08] bg-[#020B1F] p-4 sm:p-7">
              <div className="mb-6 flex items-center justify-between border-b border-white/[0.07] pb-4">
                <div><h2 className="text-[13px] font-semibold">Store/Warehouse details</h2><p className="mt-1 text-[10px] text-white/35">All fields are required.</p></div>
                <Building2 size={18} className="text-[#2563EB]" />
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="storeName" className={labelClass}>Store/Warehouse name <span className="text-[#F5C15D]">*</span></label>
                  <input id="storeName" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Papine Labs" className={inputClass} />
                </div>
                <div>
                  <label htmlFor="storeNumber" className={labelClass}>Store / Warehouse pain leb id {isAddPage && <span className="text-[#F5C15D]">*</span>}</label>
                  <input id="storeNumber" required={isAddPage} min="1" step="1" type="number" value={storeNumber} onChange={(event) => setStoreNumber(event.target.value)} placeholder="Enter a numeric Store / Warehouse pain leb id" className={inputClass} />
                </div>
                <div>
                  <label htmlFor="storeId" className={labelClass}>Store ID <span className="text-[#F5C15D]">*</span></label>
                  <input id="storeId" required maxLength={40} value={storeId} onChange={(event) => setStoreId(event.target.value)} readOnly={isEditPage} placeholder="Generating ID…" className={`${inputClass} font-mono read-only:cursor-not-allowed read-only:opacity-65`} />
                  <p className="mt-1.5 text-[10px] text-white/30">{isEditPage ? "Store ID cannot be changed." : "Generated automatically. You can edit this ID before saving."}</p>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="storeAddress" className={labelClass}>Store/Warehouse address <span className="text-[#F5C15D]">*</span></label>
                  <textarea id="storeAddress" required maxLength={500} rows={4} value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Enter the complete address" className="w-full resize-y rounded-xl border border-white/[0.09] bg-[#020B1F] px-3.5 py-3 text-[13px] text-[#F1F5F9] outline-none transition placeholder:text-white/25 focus:border-[#2563EB]/60 focus:ring-4 focus:ring-[#2563EB]/[0.08]" />
                </div>
              </div>
              {error && <p role="alert" className="mt-5 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
              <div className="mt-7 flex flex-col-reverse justify-end gap-2 border-t border-white/[0.07] pt-5 sm:flex-row">
                <Link to="/dashboard/stores" className="flex h-11 items-center justify-center rounded-xl border border-white/10 px-5 text-[11px] font-medium text-white/55 transition hover:bg-white/[0.04] hover:text-white">Cancel</Link>
                <button type="submit" disabled={saving || !storeId} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]/90 disabled:cursor-wait disabled:opacity-55">{saving ? <><LoaderCircle size={14} className="animate-spin" /> Saving…</> : <>{isEditPage ? <Edit3 size={14} /> : <Plus size={15} />} {isEditPage ? "Save changes" : "Save Store/Warehouse"}</>}</button>
              </div>
            </form>
          </div>
        ) : (
          <div>
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Workspace locations</p><h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">Stores / Warehouses</h1><p className="mt-2 text-[12px] text-white/40">Manage the locations where your inventory is held.</p></div>
              <Link to="/dashboard/stores/new" className="flex h-11 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]/90"><CirclePlus size={16} /> Add Store/Warehouse</Link>
            </div>
            {error && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
            {stores.length ? (
              <div className="overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F]">
                <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left">
                  <thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.14em] text-white/35"><th className="px-4 py-3.5">Store/Warehouse</th><th className="px-4 py-3.5">Store / Warehouse pain leb id</th><th className="px-4 py-3.5">Store ID</th><th className="px-4 py-3.5">Address</th><th className="px-4 py-3.5">Actions</th></tr></thead>
                  <tbody>{pagedItems.map((store) => <tr key={store.storeId} className="border-b border-white/[0.045] last:border-0 hover:bg-white/[0.02]"><td className="px-4 py-4 text-[11px] font-medium text-white/85">{store.name}</td><td className="px-4 py-4 font-mono text-[10px] text-white/65">{store.storeNumber ?? "—"}</td><td className="px-4 py-4 font-mono text-[10px] text-[#2563EB]/75">{store.storeId}</td><td className="px-4 py-4 text-[10px] text-white/55"><span className="inline-flex items-start gap-2"><MapPin size={13} className="mt-0.5 shrink-0 text-white/30" />{store.address}</span></td><td className="px-4 py-3"><div className="flex items-center gap-1"><Link to={`/dashboard/stores/${encodeURIComponent(store.storeId)}/edit`} aria-label={`Edit ${store.name}`} className="grid h-10 w-10 place-items-center rounded-lg text-white/40 sm:h-8 sm:w-8 transition hover:bg-[#2563EB]/[0.1] hover:text-[#2563EB]"><Edit3 size={14} /></Link><button type="button" onClick={() => setStoreToRemove(store)} aria-label={`Delete ${store.name}`} className="grid h-10 w-10 place-items-center rounded-lg text-white/40 sm:h-8 sm:w-8 transition hover:bg-[#e58b7e]/[0.1] hover:text-[#f0a297]"><Trash2 size={14} /></button></div></td></tr>)}</tbody>
                </table></div>
                <TablePagination page={page} pageCount={pageCount} pageSize={pageSize} totalItems={totalItems} onPageChange={setPage} onPageSizeChange={setPageSize} />
              </div>
            ) : (
              <div className="flex min-h-[300px] flex-col items-center justify-center rounded-[18px] border border-dashed border-white/[0.1] bg-[#020B1F]/60 px-5 text-center">
                <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-white/[0.08] bg-white/[0.025] text-[#2563EB]"><Building2 size={20} /></div>
                <h2 className="text-[14px] font-semibold">No stores or warehouses yet</h2>
                <p className="mt-2 max-w-[300px] text-[11px] leading-5 text-white/40">Add a location to start organizing where your inventory is kept.</p>
                <Link to="/dashboard/stores/new" className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[10px] font-semibold text-white transition hover:bg-[#2563EB]/90"><Plus size={14} /> Add your first location</Link>
              </div>
            )}
          </div>
        )}
      </section>
      <AlertDialog open={storeToRemove !== null} onOpenChange={(open) => { if (!open && !removing) setStoreToRemove(null); }}>
        <AlertDialogContent className="w-[calc(100%_-_2rem)] border-white/[0.08] bg-[#020B1F] text-[#F1F5F9]">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[15px] font-semibold">Delete {storeToRemove?.name}?</AlertDialogTitle>
            <AlertDialogDescription className="text-[12px] leading-5 text-white/50">
              Is store ke saare stock transfers, closing stock, purchases aur sales records bhi permanently delete ho jayenge. Is store se assigned users unassign ho jayenge. Ye action undo nahi ho sakta.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing} className="h-11 rounded-xl border-white/10 bg-transparent px-5 text-[11px] font-medium text-white/55 hover:bg-white/[0.04] hover:text-white">Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={removing}
              onClick={(event) => { event.preventDefault(); void confirmRemoveStore(); }}
              className="h-11 rounded-xl bg-[#e58b7e] px-5 text-[11px] font-semibold text-[#020B1F] hover:bg-[#e58b7e]/90"
            >
              {removing ? "Deleting…" : "Delete store"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </InventoryLayout>
  );
}
