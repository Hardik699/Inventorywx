import { useRef } from "react";
import { CalendarDays } from "lucide-react";
import { useDashboardTheme } from "@/components/InventoryTheme";

export function useReportInputClass() {
  const { theme } = useDashboardTheme();
  return theme === "light"
    ? "h-11 w-full rounded-xl border border-[#6A7D97]/35 bg-white px-3 text-[12px] text-[#020B1F] outline-none transition focus:border-[#2563EB]/60 focus:ring-4 focus:ring-[#2563EB]/10"
    : "h-11 w-full rounded-xl border border-white/[0.09] bg-[#020B1F] px-3 text-[12px] text-[#F1F5F9] outline-none transition focus:border-[#2563EB]/60 focus:ring-4 focus:ring-[#2563EB]/[0.08]";
}

export const dateKeyOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const todayDateKey = () => dateKeyOf(new Date());

export function DateField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { theme } = useDashboardTheme();
  const isLight = theme === "light";
  const inputClass = useReportInputClass();
  return <div>
    <label htmlFor={id} className={`mb-2 block text-[10px] font-semibold ${isLight ? "text-[#64748B]" : "text-white/55"}`}>{label}</label>
    <div className="relative">
      <input ref={inputRef} id={id} required type="date" value={value} max={todayDateKey()} onChange={(event) => onChange(event.target.value)} onClick={() => inputRef.current?.showPicker?.()} className={`${inputClass} cursor-pointer pr-10 ${isLight ? "" : "[color-scheme:dark]"}`} />
      <CalendarDays size={15} className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 ${isLight ? "text-[#64748B]" : "text-white/45"}`} />
    </div>
  </div>;
}
