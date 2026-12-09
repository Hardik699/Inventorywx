import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import InventoryLayout from "@/components/InventoryLayout";
import { confirmWithPassword } from "@/components/DeletePasswordGate";
import { TablePagination, usePagination } from "@/components/TablePagination";
import {
  ArrowLeft,
  Edit3,
  History,
  Boxes,
  Check,
  ChevronDown,
  CirclePlus,
  LoaderCircle,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type OptionKind = "category" | "variation" | "unit";
type InventoryOption = { kind: OptionKind; value: string };
type Product = {
  productId: string;
  productNumber?: number;
  name: string;
  category: string;
  price: number;
  variation: string;
  unitsPerCarton: number;
  unit: string;
  quantity: number;
  weightGrams: number;
  weightKg: number;
  addToTemplate?: boolean;
  createdAt: string;
};
type ProductDraft = {
  productId: string;
  productNumber: string;
  name: string;
  category: string;
  price: string;
  variation: string;
  unitsPerCarton: string;
  unit: string;
  weightGrams: string;
  addToTemplate: boolean;
};
type ProductVariationDraft = { id: string; variation: string; price: string; unit: string; weightGrams: string };

function newVariationDraft(): ProductVariationDraft {
  return { id: crypto.randomUUID(), variation: "", price: "", unit: "", weightGrams: "" };
}
type ProductChangeLogEntry = {
  auditLogId: string;
  action: "product.create" | "product.update" | "product.delete";
  actorUserId: string;
  actorRole: string;
  details: { before?: Record<string, unknown>; after?: Record<string, unknown>; product?: Record<string, unknown>; source?: string; billNumber?: string };
  createdAt: string;
};

const productAuditFields = [
  ["productNumber", "Product number"],
  ["name", "Name"],
  ["category", "Category"],
  ["price", "Price"],
  ["variation", "Variation"],
  ["unitsPerCarton", "Units per carton"],
  ["unit", "Unit"],
  ["weightGrams", "Weight (g)"],
  ["addToTemplate", "Template"],
] as const;

const optionKinds: Record<OptionKind, string[]> = {
  category: ["General", "Electronics", "Grocery", "Apparel", "Home & kitchen"],
  variation: ["Standard", "Small", "Medium", "Large"],
  unit: ["piece", "box", "pack", "kg", "litre"],
};

const inputClass = "h-12 w-full rounded-xl border border-white/[0.09] bg-[#020B1F] px-3.5 text-[13px] text-[#F1F5F9] outline-none transition placeholder:text-white/25 focus:border-[#2563EB]/60 focus:ring-4 focus:ring-[#2563EB]/[0.08]";
const labelClass = "mb-2 block text-[11px] font-semibold text-white/65";

function formatAuditValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function isWeightUnit(unit: string) {
  return ["g", "gm", "gms", "gram", "grams", "kg", "kgs", "kilogram", "kilograms"].includes(unit.trim().toLowerCase());
}

function OptionSelect({
  kind,
  value,
  options,
  onChange,
  onAdd,
}: {
  kind: OptionKind;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  onAdd: (value: string) => Promise<void>;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  async function saveOption() {
    const nextValue = draft.trim();
    if (!nextValue) return;
    setError("");
    try {
      await onAdd(nextValue);
      onChange(nextValue);
      setDraft("");
      setAdding(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn't save this option.");
    }
  }

  return (
    <div>
      <label className={labelClass}>{kind === "unit" ? "Unit" : kind[0].toUpperCase() + kind.slice(1)}</label>
      <div className="relative">
        <select required value={adding ? "" : value} onChange={(event) => {
          if (event.target.value === "__add_option__") { setAdding(true); onChange(""); }
          else { setAdding(false); onChange(event.target.value); }
        }} className={`${inputClass} appearance-none pr-10`}>
          <option value="" disabled>Select {kind}</option>
          {options.map((option) => <option key={option} value={option}>{option}</option>)}
          <option value="__add_option__">+ Add a {kind}</option>
        </select>
        <ChevronDown size={15} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-white/35" />
      </div>
      {adding && <div className="mt-2 flex gap-2">
        <input autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void saveOption(); } }} placeholder={`New ${kind} name`} maxLength={40} className={`${inputClass} h-10`} />
        <button type="button" onClick={() => void saveOption()} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#2563EB] text-white transition hover:bg-[#2563EB]/90" aria-label={`Save ${kind}`}><Check size={16} /></button>
        <button type="button" onClick={() => { setAdding(false); setDraft(""); setError(""); }} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 text-white/50 hover:bg-white/[0.05]" aria-label={`Cancel adding ${kind}`}><X size={16} /></button>
      </div>}
      {error && <p role="alert" className="mt-1.5 text-[10px] text-[#f1a198]">{error}</p>}
    </div>
  );
}

export default function Products() {
  const location = useLocation();
  const navigate = useNavigate();
  const isAddPage = location.pathname.endsWith("/new");
  const isEditPage = location.pathname.endsWith("/edit");
  const productPathParts = location.pathname.split("/");
  const editProductId = isEditPage ? decodeURIComponent(productPathParts[productPathParts.length - 2] ?? "") : "";
  const isFormPage = isAddPage || isEditPage;
  const [products, setProducts] = useState<Product[]>([]);
  const [options, setOptions] = useState<Record<OptionKind, string[]>>(optionKinds);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [changeLogProduct, setChangeLogProduct] = useState<Product | null>(null);
  const [changeLogEntries, setChangeLogEntries] = useState<ProductChangeLogEntry[]>([]);
  const [changeLogLoading, setChangeLogLoading] = useState(false);
  const [changeLogError, setChangeLogError] = useState("");
  const [draft, setDraft] = useState<ProductDraft>({
    productId: "", productNumber: "", name: "", category: "", price: "", variation: "", unitsPerCarton: "1", unit: "", weightGrams: "0", addToTemplate: false,
  });
  const [variationDrafts, setVariationDrafts] = useState<ProductVariationDraft[]>([newVariationDraft()]);

  useEffect(() => {
    let active = true;
    async function loadData() {
      try {
        const requests: Promise<Response>[] = [fetch("/api/inventory/options", { credentials: "same-origin" })];
        if (!isAddPage) requests.push(fetch("/api/inventory/products", { credentials: "same-origin" }));
        else requests.push(fetch("/api/inventory/products/next-id", { credentials: "same-origin" }));
        const [optionsResponse, dataResponse] = await Promise.all(requests);
        if (optionsResponse.status === 401 || dataResponse.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        if (!optionsResponse.ok || !dataResponse.ok) throw new Error("Couldn't load inventory. Please try again.");
        const savedOptions = await optionsResponse.json() as InventoryOption[];
        const mergedOptions: Record<OptionKind, string[]> = {
          category: [...optionKinds.category], variation: [...optionKinds.variation], unit: [...optionKinds.unit],
        };
        for (const option of savedOptions) {
          if (!(option.kind in mergedOptions)) continue;
          if (!mergedOptions[option.kind].some((value) => value.toLowerCase() === option.value.toLowerCase())) mergedOptions[option.kind].push(option.value);
        }
        if (!active) return;
        setOptions(mergedOptions);
        const data = await dataResponse.json();
        if (isAddPage) setDraft((current) => ({ ...current, productId: data.productId }));
        else {
          const loadedProducts = data as Product[];
          if (isEditPage) {
            const product = loadedProducts.find((item) => item.productId === editProductId);
            if (!product) throw new Error("Product not found.");
            setDraft({ productId: product.productId, productNumber: product.productNumber === undefined ? "" : String(product.productNumber), name: product.name, category: product.category, price: String(product.price), variation: product.variation, unitsPerCarton: String(product.unitsPerCarton), unit: product.unit, weightGrams: String(product.weightGrams), addToTemplate: product.addToTemplate === true });
          } else setProducts(loadedProducts);
        }
      } catch (error) {
        if (active) setError(error instanceof Error ? error.message : "Couldn't load inventory.");
      }
    }
    void loadData();
    return () => { active = false; };
  }, [isAddPage, isEditPage, editProductId, navigate]);

  const filteredProducts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return products;
    return products.filter((product) => `${product.productNumber ?? ""} ${product.productId} ${product.name} ${product.category} ${product.variation}`.toLowerCase().includes(normalizedQuery));
  }, [products, query]);

  const { pagedItems, page, pageCount, pageSize, setPage, setPageSize, totalItems } = usePagination(filteredProducts);

  async function addOption(kind: OptionKind, value: string) {
    const response = await fetch("/api/inventory/options", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ kind, value }),
    });
    const result = await response.json() as { message?: string; value?: string };
    if (!response.ok) throw new Error(result.message ?? "Couldn't save this option.");
    setOptions((current) => ({ ...current, [kind]: current[kind].some((option) => option.toLowerCase() === value.toLowerCase()) ? current[kind] : [...current[kind], result.value ?? value] }));
  }

  function updateDraft(field: keyof ProductDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function updateVariation(id: string, field: keyof Omit<ProductVariationDraft, "id">, value: string) {
    setVariationDrafts((current) => current.map((variation) => variation.id === id ? { ...variation, [field]: value } : variation));
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const body = isAddPage ? {
        productId: draft.productId,
        name: draft.name,
        category: draft.category,
        addToTemplate: draft.addToTemplate,
        variations: variationDrafts.map(({ variation, price, unit, weightGrams }) => ({ variation, price: Number(price), unit, weightGrams: Number(weightGrams) })),
      } : {
        ...draft,
        productNumber: draft.productNumber === "" ? null : Number(draft.productNumber),
        price: Number(draft.price),
        unitsPerCarton: Number(draft.unitsPerCarton),
        weightGrams: Number(draft.weightGrams),
      };
      const response = await fetch(isAddPage ? "/api/inventory/products" : `/api/inventory/products/${encodeURIComponent(draft.productId)}`, {
        method: isAddPage ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body),
      });
      const result = await response.json() as { message?: string };
      if (response.status === 401) { navigate("/", { replace: true }); return; }
      if (!response.ok) throw new Error(result.message ?? "Couldn't save this product.");
      navigate("/dashboard/products", { replace: true });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn't save this product.");
    } finally {
      setSaving(false);
    }
  }

  async function openProductChangeLog(product: Product) {
    setChangeLogProduct(product);
    setChangeLogEntries([]);
    setChangeLogError("");
    setChangeLogLoading(true);
    try {
      const response = await fetch(`/api/inventory/products/${encodeURIComponent(product.productId)}/change-log`, { credentials: "same-origin" });
      if (response.status === 401) { navigate("/", { replace: true }); return; }
      const result = await response.json() as ProductChangeLogEntry[] | { message?: string };
      if (!response.ok) throw new Error(!Array.isArray(result) && result.message ? result.message : "Couldn't load product history.");
      setChangeLogEntries(result as ProductChangeLogEntry[]);
    } catch (loadError) {
      setChangeLogError(loadError instanceof Error ? loadError.message : "Couldn't load product history.");
    } finally {
      setChangeLogLoading(false);
    }
  }

  async function removeProduct(product: Product) {
    if (!(await confirmWithPassword(`Delete ${product.name}? This cannot be undone.`))) return;
    setError("");
    try {
      const response = await fetch(`/api/inventory/products/${encodeURIComponent(product.productId)}`, { method: "DELETE", credentials: "same-origin" });
      const result = await response.json() as { message?: string };
      if (response.status === 401) { navigate("/", { replace: true }); return; }
      if (!response.ok) throw new Error(result.message ?? "Couldn't delete this product.");
      setProducts((current) => current.filter((item) => item.productId !== product.productId));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn't delete this product.");
    }
  }

  return (
    <InventoryLayout>
      <section className="flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        {isFormPage ? (
          <div className="mx-auto max-w-[850px]">
            <Link to="/dashboard/products" className="inline-flex items-center gap-2 text-[11px] font-medium text-white/45 transition hover:text-white"><ArrowLeft size={14} /> Back to products</Link>
            <div className="mb-7 mt-6 flex items-start justify-between gap-4">
              <div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Inventory details</p><h1 className="mt-2 font-sans text-[27px] font-semibold tracking-[-0.045em] sm:text-[34px]">{isEditPage ? "Edit product" : "Add a product"}</h1><p className="mt-2 text-[12px] text-white/40">{isEditPage ? "Update this product's inventory details." : "Add the details you need to keep this item in good order."}</p></div>
              <div className="hidden rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2 sm:block"><p className="text-[9px] uppercase tracking-[0.15em] text-white/35">{isAddPage ? "First variation ID" : "Product ID"}</p><p className="mt-1 font-mono text-[11px] text-[#2563EB]">{draft.productId || "Generating…"}</p></div>
            </div>
            <form onSubmit={saveProduct} className="rounded-[20px] border border-white/[0.08] bg-[#020B1F] p-4 sm:p-7">
              <div className="mb-6 flex items-center justify-between border-b border-white/[0.07] pb-4"><div><h2 className="text-[13px] font-semibold">Product information</h2><p className="mt-1 text-[10px] text-white/35">Fields marked required must be completed.</p></div><PackagePlus size={18} className="text-[#2563EB]" /></div>
              <div className="mb-5 rounded-xl border border-white/[0.07] bg-[#020B1F] px-3.5 py-3 sm:hidden"><p className="text-[9px] uppercase tracking-[0.15em] text-white/35">{isAddPage ? "First variation ID" : "Product ID"}</p><p className="mt-1 font-mono text-[11px] text-[#2563EB]">{draft.productId || "Generating…"}</p></div>
              <div className="grid gap-x-5 gap-y-5 sm:grid-cols-2">
                <div className="sm:col-span-2"><label htmlFor="productName" className={labelClass}>Product name <span className="text-[#F5C15D]">*</span></label><input id="productName" required maxLength={100} value={draft.name} onChange={(event) => updateDraft("name", event.target.value)} placeholder="e.g. Organic green tea" className={inputClass} /></div>
                {!isAddPage && <div><label htmlFor="productNumber" className={labelClass}>Product number</label><input id="productNumber" min="1" step="1" type="number" value={draft.productNumber} onChange={(event) => updateDraft("productNumber", event.target.value)} placeholder="Enter a numeric product number" className={inputClass} /></div>}
                <OptionSelect kind="category" value={draft.category} options={options.category} onChange={(value) => updateDraft("category", value)} onAdd={(value) => addOption("category", value)} />
                {!isAddPage && <div><label htmlFor="price" className={labelClass}>Price <span className="text-[#F5C15D]">*</span></label><div className="relative"><span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[12px] text-white/40">₹</span><input id="price" required min="0" step="0.01" type="number" value={draft.price} onChange={(event) => updateDraft("price", event.target.value)} placeholder="0.00" className={`${inputClass} pl-8`} /></div></div>}
                {!isAddPage && <OptionSelect kind="variation" value={draft.variation} options={options.variation} onChange={(value) => updateDraft("variation", value)} onAdd={(value) => addOption("variation", value)} />}
                {!isAddPage && <OptionSelect kind="unit" value={draft.unit} options={options.unit} onChange={(value) => updateDraft("unit", value)} onAdd={(value) => addOption("unit", value)} />}
              </div>
              {isAddPage && <div className="mt-7 border-t border-white/[0.07] pt-6">
                <div className="mb-4"><h3 className="text-[13px] font-semibold">Variations</h3><p className="mt-1 text-[10px] text-white/35">Add each size separately. For gm and kg units, weight is entered in grams and shown in kilograms.</p></div>
                <div className="space-y-3">{variationDrafts.map((variation, index) => <div key={variation.id} className="rounded-xl border border-white/[0.07] bg-[#020B1F] p-4">
                  <div className="mb-4 flex items-center justify-between"><p className="text-[11px] font-semibold text-white/75">Variation {index + 1}</p>{variationDrafts.length > 1 && <button type="button" onClick={() => setVariationDrafts((current) => current.filter((item) => item.id !== variation.id))} aria-label={`Remove variation ${index + 1}`} className="grid h-8 w-8 place-items-center rounded-lg text-white/40 transition hover:bg-[#e58b7e]/[0.1] hover:text-[#f0a297]"><X size={15} /></button>}</div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <OptionSelect kind="variation" value={variation.variation} options={options.variation} onChange={(value) => updateVariation(variation.id, "variation", value)} onAdd={(value) => addOption("variation", value)} />
                    <div><label htmlFor={`variant-price-${variation.id}`} className={labelClass}>Price <span className="text-[#F5C15D]">*</span></label><div className="relative"><span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[12px] text-white/40">₹</span><input id={`variant-price-${variation.id}`} required min="0" step="0.01" type="number" value={variation.price} onChange={(event) => updateVariation(variation.id, "price", event.target.value)} placeholder="0.00" className={`${inputClass} pl-8`} /></div></div>
                    <OptionSelect kind="unit" value={variation.unit} options={options.unit} onChange={(value) => updateVariation(variation.id, "unit", value)} onAdd={(value) => addOption("unit", value)} />
                    {isWeightUnit(variation.unit) && <div><label htmlFor={`variant-weight-${variation.id}`} className={labelClass}>Weight (g) <span className="text-[#F5C15D]">*</span></label><input id={`variant-weight-${variation.id}`} required min="0" step="0.01" type="number" value={variation.weightGrams} onChange={(event) => updateVariation(variation.id, "weightGrams", event.target.value)} placeholder="e.g. 100" className={inputClass} /><p className="mt-1.5 text-[10px] text-white/35">{variation.weightGrams === "" ? "Equivalent: — kg" : `Equivalent: ${(Number(variation.weightGrams) / 1000).toFixed(3)} kg`}</p></div>}
                  </div>
                </div>)}</div>
                <button type="button" onClick={() => setVariationDrafts((current) => [...current, newVariationDraft()])} className="mt-3 inline-flex h-10 items-center gap-2 rounded-xl border border-white/[0.09] px-3.5 text-[11px] font-medium text-white/65 transition hover:border-[#2563EB]/40 hover:text-[#2563EB]"><Plus size={14} /> Add variation</button>
              </div>}
              <label htmlFor="addToTemplate" className="mt-5 flex cursor-pointer items-center justify-between rounded-xl border border-white/[0.08] bg-[#020B1F] px-4 py-3.5 transition hover:border-[#2563EB]/25"><span><span className="block text-[11px] font-semibold text-white/75">Add to template</span><span className="mt-1 block text-[10px] text-white/35">Save this product as a reusable template.</span></span><input id="addToTemplate" type="checkbox" role="switch" checked={draft.addToTemplate} onChange={(event) => setDraft((current) => ({ ...current, addToTemplate: event.target.checked }))} className="peer sr-only" /><span aria-hidden="true" className="relative h-6 w-11 shrink-0 rounded-full bg-white/15 transition after:absolute after:left-1 after:top-1 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[#2563EB] peer-checked:after:translate-x-5 peer-checked:after:bg-[#020B1F] peer-focus-visible:ring-2 peer-focus-visible:ring-[#2563EB]/50" /></label>
              {error && <p role="alert" className="mt-5 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
              <div className="mt-7 flex flex-col-reverse justify-end gap-2 border-t border-white/[0.07] pt-5 sm:flex-row">
                <Link to="/dashboard/products" className="flex h-11 items-center justify-center rounded-xl border border-white/10 px-5 text-[11px] font-medium text-white/55 transition hover:bg-white/[0.04] hover:text-white">Cancel</Link>
                <button type="submit" disabled={saving || !draft.productId || (isAddPage && !variationDrafts.length)} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]/90 disabled:cursor-wait disabled:opacity-55">{saving ? <><LoaderCircle size={14} className="animate-spin" /> Saving…</> : <>{isEditPage ? <Edit3 size={14} /> : <Plus size={15} />} {isEditPage ? "Save changes" : "Save product"}</>}</button>
              </div>
            </form>
          </div>
        ) : (
          <div>
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Inventory</p><h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">Products</h1><p className="mt-2 text-[12px] text-white/40">Keep your product details and stock levels together.</p></div>
              <Link to="/dashboard/products/new" className="flex h-11 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]/90"><CirclePlus size={16} /> Add Product</Link>
            </div>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-white/[0.07] bg-[#020B1F] px-4 py-3.5">
              <div><p className="text-[12px] font-semibold">All products <span className="ml-1 text-[10px] font-normal text-white/35">{products.length} items</span></p><p className="mt-1 text-[10px] text-white/35">Add a numeric Product pain leb id to identify each item.</p></div>
              <label className="relative block w-full sm:w-[260px]"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products" aria-label="Search products" className="h-10 w-full rounded-lg border border-white/[0.08] bg-[#020B1F] pl-9 pr-9 sm:h-9 text-[11px] text-white outline-none placeholder:text-white/25 focus:border-[#2563EB]/50" />{query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-white/40 hover:text-white"><X size={13} /></button>}</label>
            </div>
            {error && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
            {filteredProducts.length ? (
              <div className="overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F]">
                <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left">
                  <thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.14em] text-white/35"><th className="px-4 py-3.5">Product</th><th className="px-4 py-3.5">Category</th><th className="px-4 py-3.5">Price</th><th className="px-4 py-3.5">Variation</th><th className="px-4 py-3.5">Stock</th><th className="px-4 py-3.5">Weight / unit</th><th className="px-4 py-3.5">Product pain leb id</th><th className="px-4 py-3.5">ID</th><th className="px-4 py-3.5">Actions</th></tr></thead>
                  <tbody>{pagedItems.map((product) => <tr key={product.productId} className="border-b border-white/[0.045] last:border-0 hover:bg-white/[0.02]"><td className="px-4 py-4"><p className="text-[11px] font-medium text-white/85">{product.name}</p></td><td className="px-4 py-4 text-[10px] text-white/55">{product.category}</td><td className="px-4 py-4 text-[11px] font-medium text-white/75">₹{product.price.toFixed(2)}</td><td className="px-4 py-4 text-[10px] text-white/55">{product.variation}</td><td className="px-4 py-4 text-[10px] text-white/65">{product.quantity} {product.unit}</td><td className="px-4 py-4 text-[10px] text-white/55">{product.weightKg} kg</td><td className="px-4 py-4 font-mono text-[10px] text-white/65">{product.productNumber ?? "—"}</td><td className="px-4 py-4 font-mono text-[9px] text-[#2563EB]/75">{product.productId}</td><td className="px-4 py-3"><div className="flex items-center gap-1"><Link to={`/dashboard/products/${encodeURIComponent(product.productId)}/edit`} aria-label={`Edit ${product.name}`} className="grid h-10 w-10 place-items-center rounded-lg text-white/40 transition sm:h-8 sm:w-8 hover:bg-[#2563EB]/[0.1] hover:text-[#2563EB]"><Edit3 size={14} /></Link><button type="button" onClick={() => void openProductChangeLog(product)} aria-label={`View change log for ${product.name}`} title="Change log" className="grid h-10 w-10 place-items-center rounded-lg text-white/40 transition sm:h-8 sm:w-8 hover:bg-[#2563EB]/[0.1] hover:text-[#2563EB]"><History size={14} /></button><button type="button" onClick={() => void removeProduct(product)} aria-label={`Delete ${product.name}`} className="grid h-10 w-10 place-items-center rounded-lg text-white/40 transition sm:h-8 sm:w-8 hover:bg-[#e58b7e]/[0.1] hover:text-[#f0a297]"><Trash2 size={14} /></button></div></td></tr>)}</tbody>
                </table></div>
                <TablePagination page={page} pageCount={pageCount} pageSize={pageSize} totalItems={totalItems} onPageChange={setPage} onPageSizeChange={setPageSize} />
              </div>
            ) : (
              <div className="flex min-h-[300px] flex-col items-center justify-center rounded-[18px] border border-dashed border-white/[0.1] bg-[#020B1F]/60 px-5 text-center">
                <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-white/[0.08] bg-white/[0.025] text-[#2563EB]"><Boxes size={20} /></div>
                <h2 className="text-[14px] font-semibold">{query ? "No matching products" : "No products yet"}</h2>
                <p className="mt-2 max-w-[300px] text-[11px] leading-5 text-white/40">{query ? "Try a different product name, category, or ID." : "Add your first product to start organizing your inventory."}</p>
                {!query && <Link to="/dashboard/products/new" className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[10px] font-semibold text-white transition hover:bg-[#2563EB]/90"><Plus size={14} /> Add your first product</Link>}
              </div>
            )}
          </div>
        )}
        <Dialog open={changeLogProduct !== null} onOpenChange={(open) => { if (!open) setChangeLogProduct(null); }}>
          <DialogContent className="max-h-[85vh] w-[calc(100%_-_2rem)] overflow-hidden border-white/[0.08] bg-[#020B1F] text-[#F1F5F9] sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle className="text-[17px]">Product change log</DialogTitle>
              <DialogDescription className="text-[11px] text-white/45">{changeLogProduct?.name} · showing the latest 100 changes</DialogDescription>
            </DialogHeader>
            <div className="max-h-[65vh] space-y-3 overflow-y-auto pr-1">
              {changeLogLoading ? <div className="flex min-h-28 items-center justify-center"><LoaderCircle size={18} className="animate-spin text-[#2563EB]" /></div> : changeLogError ? <p role="alert" className="rounded-lg border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] p-3 text-[11px] text-[#f0a297]">{changeLogError}</p> : changeLogEntries.length ? changeLogEntries.map((entry) => {
                const before = entry.details.before ?? {};
                const after = entry.details.after ?? {};
                const snapshot = entry.details.product ?? (entry.action === "product.create" ? after : before);
                const fields = entry.action === "product.update" ? productAuditFields.filter(([field]) => before[field] !== after[field]) : productAuditFields;
                const actionLabel = entry.action === "product.create" ? "Product created" : entry.action === "product.update" ? "Product updated" : "Product deleted";
                return <article key={entry.auditLogId} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-[11px] font-semibold">{actionLabel}</h3><p className="mt-1 text-[10px] text-white/45">{entry.actorUserId} · {entry.actorRole}{entry.details.source === "purchase" ? ` · Purchase bill ${entry.details.billNumber}` : ""}</p></div><time className="text-[10px] text-white/40">{new Date(entry.createdAt).toLocaleString()}</time></div>
                  <div className="mt-3 grid gap-x-5 gap-y-2 sm:grid-cols-2">{fields.map(([field, label]) => <div key={field} className="min-w-0 text-[10px]"><span className="text-white/40">{label}: </span>{entry.action === "product.update" ? <span className="break-words text-white/75">{formatAuditValue(before[field])} <span className="text-[#2563EB]">→</span> {formatAuditValue(after[field])}</span> : <span className="break-words text-white/75">{formatAuditValue(snapshot[field])}</span>}</div>)}</div>
                </article>;
              }) : <p className="rounded-lg border border-dashed border-white/[0.08] p-5 text-center text-[11px] text-white/45">No change history recorded for this product yet.</p>}
            </div>
          </DialogContent>
        </Dialog>
      </section>
    </InventoryLayout>
  );
}
