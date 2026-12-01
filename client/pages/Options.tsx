import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Edit3, Layers3, LoaderCircle, Plus, Tags, Trash2, X } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { confirmWithPassword } from "@/components/DeletePasswordGate";

type OptionKind = "category" | "variation" | "unit";
type InventoryOption = { kind: OptionKind; value: string };

const groups: { kind: OptionKind; title: string; description: string }[] = [
  { kind: "category", title: "Categories", description: "Group products by type." },
  { kind: "variation", title: "Variations", description: "Manage product sizes and styles." },
  { kind: "unit", title: "Units", description: "Set the units used for stock counts." },
];

function OptionCard({
  kind,
  title,
  description,
  values,
  refresh,
  setError,
}: {
  kind: OptionKind;
  title: string;
  description: string;
  values: string[];
  refresh: () => Promise<void>;
  setError: (message: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [saving, setSaving] = useState(false);

  async function addOption() {
    const value = draft.trim();
    if (!value) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/inventory/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ kind, value }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message ?? "Couldn't add this option.");
      setDraft("");
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn't add this option.");
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit(oldValue: string) {
    const value = editValue.trim();
    if (!value) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/inventory/options", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ kind, oldValue, value }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message ?? "Couldn't update this option.");
      setEditing(null);
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn't update this option.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteOption(value: string) {
    if (!(await confirmWithPassword(`Delete ${value} from ${title.toLowerCase()}?`))) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/inventory/options", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ kind, value }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message ?? "Couldn't delete this option.");
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn't delete this option.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-[18px] border border-white/[0.08] bg-[#020B1F] p-4 sm:p-5">
      <div className="mb-4 flex items-start gap-3 border-b border-white/[0.07] pb-4"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#2563EB]/[0.09] text-[#2563EB]"><Tags size={16} /></span><span className="min-w-0"><h2 className="text-[12px] font-semibold">{title}</h2><p className="mt-1 text-[10px] text-white/35">{description}</p></span><span className="ml-auto rounded-full border border-white/[0.07] px-2 py-1 text-[9px] text-white/35">{values.length}</span></div>
      <form onSubmit={(event) => { event.preventDefault(); void addOption(); }} className="mb-3 flex gap-2"><input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={40} placeholder={`Add ${kind}`} aria-label={`Add ${kind}`} className="h-10 min-w-0 flex-1 rounded-xl border border-white/[0.09] bg-[#020B1F] px-3 text-[11px] text-white outline-none placeholder:text-white/25 focus:border-[#2563EB]/60" /><button type="submit" disabled={saving || !draft.trim()} className="flex h-10 items-center gap-1.5 rounded-xl bg-[#2563EB] px-3 text-[10px] font-semibold text-white transition hover:bg-[#2563EB]/90 disabled:opacity-50"><Plus size={14} /> Add</button></form>
      <div className="divide-y divide-white/[0.055]">
        {values.map((value) => <div key={value} className="flex min-h-12 items-center gap-2 py-1.5">
          {editing === value ? <><input autoFocus value={editValue} onChange={(event) => setEditValue(event.target.value)} maxLength={40} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void saveEdit(value); } }} className="h-10 min-w-0 flex-1 rounded-lg border border-[#2563EB]/35 sm:h-9 bg-[#020B1F] px-3 text-[11px] text-white outline-none" /><button type="button" onClick={() => void saveEdit(value)} disabled={saving} aria-label={`Save ${value}`} className="grid h-10 w-10 place-items-center rounded-lg sm:h-8 sm:w-8 text-[#2563EB] hover:bg-[#2563EB]/[0.1]"><Check size={14} /></button><button type="button" onClick={() => setEditing(null)} aria-label={`Cancel editing ${value}`} className="grid h-10 w-10 place-items-center rounded-lg sm:h-8 sm:w-8 text-white/35 hover:bg-white/[0.05]"><X size={14} /></button></> : <><span className="min-w-0 flex-1 truncate text-[11px] text-white/70">{value}</span><button type="button" onClick={() => { setEditing(value); setEditValue(value); setError(""); }} aria-label={`Edit ${value}`} className="grid h-10 w-10 place-items-center rounded-lg sm:h-8 sm:w-8 text-white/35 hover:bg-[#2563EB]/[0.1] hover:text-[#2563EB]"><Edit3 size={13} /></button><button type="button" onClick={() => void deleteOption(value)} disabled={saving} aria-label={`Delete ${value}`} className="grid h-10 w-10 place-items-center rounded-lg sm:h-8 sm:w-8 text-white/35 hover:bg-[#e58b7e]/[0.1] hover:text-[#f0a297]"><Trash2 size={13} /></button></>}
        </div>)}
      </div>
    </section>
  );
}

export default function Options() {
  const navigate = useNavigate();
  const [options, setOptions] = useState<InventoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadOptions() {
    setError("");
    try {
      const response = await fetch("/api/inventory/options", { credentials: "same-origin" });
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      const result = await response.json() as InventoryOption[] | { message?: string };
      if (!response.ok || !Array.isArray(result)) throw new Error(!Array.isArray(result) ? result.message ?? "Couldn't load options." : "Couldn't load options.");
      setOptions(result);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn't load options.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadOptions(); }, []);

  return (
    <InventoryLayout>
      <section className="px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <div className="mb-7"><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Inventory setup</p><h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">Manage options</h1><p className="mt-2 text-[12px] text-white/40">Edit dropdown choices used across your products.</p></div>
        {error && <p role="alert" className="mb-5 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
        {loading ? <div className="flex min-h-[220px] items-center justify-center text-[#2563EB]"><LoaderCircle size={20} className="animate-spin" /></div> : <div className="grid gap-4 xl:grid-cols-3">{groups.map((group) => <OptionCard key={group.kind} {...group} values={options.filter((option) => option.kind === group.kind).map((option) => option.value)} refresh={loadOptions} setError={setError} />)}</div>}
        <div className="mt-5 flex items-start gap-2 text-[10px] leading-5 text-white/35"><Layers3 size={14} className="mt-0.5 shrink-0 text-[#2563EB]" /> Options already used by a product can’t be deleted. Edit the option instead to update existing products.</div>
      </section>
    </InventoryLayout>
  );
}
