import { Boxes } from "lucide-react";

export default function DashboardLoader({ className }: { className: string }) {
  return (
    <div role="status" aria-label="Loading dashboard data" className={`flex flex-col items-center justify-center gap-6 ${className}`}>
      <div className="relative grid h-20 w-20 place-items-center">
        <span className="absolute inset-0 rounded-full border-[3px] border-[#2563EB]/15" />
        <span className="absolute inset-0 animate-spin rounded-full border-[3px] border-transparent border-t-[#2563EB] border-r-[#60A5FA] [animation-duration:900ms] motion-reduce:animate-none" />
        <span className="absolute inset-[9px] animate-spin rounded-full border-2 border-transparent border-b-[#8BBC83] [animation-direction:reverse] [animation-duration:1.6s] motion-reduce:animate-none" />
        <Boxes size={22} className="animate-pulse text-[#2563EB] motion-reduce:animate-none" />
      </div>
      <div className="flex flex-col items-center gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#6A7D97]">Loading inventory</p>
        <div className="flex items-center gap-1.5">
          {[0, 1, 2].map((dot) => (
            <span key={dot} className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#2563EB] motion-reduce:animate-none" style={{ animationDelay: `${dot * 150}ms` }} />
          ))}
        </div>
      </div>
    </div>
  );
}
