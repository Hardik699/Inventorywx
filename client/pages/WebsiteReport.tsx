import { Link } from "react-router-dom";
import { MapPin } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { useDashboardTheme } from "@/components/InventoryTheme";

export default function WebsiteReport() {
  const { theme } = useDashboardTheme();
  const isLight = theme === "light";
  const cardClass = isLight ? "border-[#6A7D97]/30 bg-white text-[#0F172A] hover:border-[#2563EB]" : "border-[#6A7D97]/30 bg-[#0B1A33] text-white hover:border-[#2563EB]";

  return (
    <InventoryLayout>
      <section className="min-w-0 flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Link to="/dashboard/website-report/location-sale-qty" className={`flex items-center gap-3 rounded-xl border p-5 shadow-sm transition-colors ${cardClass}`}>
            <MapPin size={20} className="text-[#2563EB]" />
            <span className="text-[15px] font-semibold">Location wise sale qty</span>
          </Link>
        </div>
      </section>
    </InventoryLayout>
  );
}
