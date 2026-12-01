import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useDashboardTheme } from "@/components/InventoryTheme";

export const pageSizeOptions = [10, 20, 30] as const;

export function usePagination<T>(items: T[]) {
  const [pageSize, setPageSizeValue] = useState<number>(pageSizeOptions[0]);
  const [requestedPage, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(requestedPage, pageCount);
  const pagedItems = useMemo(
    () => items.slice((page - 1) * pageSize, page * pageSize),
    [items, page, pageSize],
  );

  function setPageSize(size: number) {
    setPageSizeValue(size);
    setPage(1);
  }

  return { pagedItems, page, pageCount, pageSize, setPage, setPageSize, totalItems: items.length };
}

function getPageNumbers(page: number, pageCount: number) {
  const candidates = [1, pageCount, page - 1, page, page + 1].filter((value) => value >= 1 && value <= pageCount);
  const sorted = [...new Set(candidates)].sort((a, b) => a - b);
  const result: (number | "ellipsis")[] = [];
  sorted.forEach((value, index) => {
    if (index > 0 && value - sorted[index - 1] > 1) result.push("ellipsis");
    result.push(value);
  });
  return result;
}

const navButtonClass = "grid h-10 min-w-10 place-items-center sm:h-8 sm:min-w-8 rounded-lg px-2 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-30";

export function TablePagination({
  page,
  pageCount,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  pageCount: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const { theme } = useDashboardTheme();
  const isLight = theme === "light";
  if (totalItems === 0) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);
  const idleButton = isLight ? "text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]" : "text-white/55 hover:bg-white/[0.05] hover:text-white";

  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 ${isLight ? "border-[#6A7D97]/20" : "border-white/[0.07]"}`}>
      <div className={`flex items-center gap-3 text-[10px] ${isLight ? "text-[#64748B]" : "text-white/45"}`}>
        <label className="flex items-center gap-2">
          Rows per page
          <select
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
            aria-label="Rows per page"
            className={`h-10 rounded-lg border sm:h-8 px-2 text-[11px] outline-none focus:border-[#2563EB]/50 ${isLight ? "border-[#6A7D97]/35 bg-white text-[#0F172A]" : "border-white/[0.08] bg-[#020B1F] text-white"}`}
          >
            {pageSizeOptions.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <span>{start}–{end} of {totalItems}</span>
      </div>
      <nav aria-label="Table pages" className="flex items-center gap-1">
        <button type="button" onClick={() => onPageChange(page - 1)} disabled={page <= 1} aria-label="Previous page" className={`${navButtonClass} ${idleButton}`}><ChevronLeft size={14} /></button>
        {getPageNumbers(page, pageCount).map((item, index) => item === "ellipsis"
          ? <span key={`ellipsis-${index}`} className={`px-1 text-[11px] ${isLight ? "text-[#94A3B8]" : "text-white/35"}`}>…</span>
          : <button key={item} type="button" onClick={() => onPageChange(item)} aria-current={item === page ? "page" : undefined} className={`${navButtonClass} ${item === page ? "bg-[#2563EB] text-white" : idleButton}`}>{item}</button>)}
        <button type="button" onClick={() => onPageChange(page + 1)} disabled={page >= pageCount} aria-label="Next page" className={`${navButtonClass} ${idleButton}`}><ChevronRight size={14} /></button>
      </nav>
    </div>
  );
}
